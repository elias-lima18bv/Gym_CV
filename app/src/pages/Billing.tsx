import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle, Clock, FileText, Plus } from "lucide-react";
import { toast } from "sonner";
import NovaFaturaModal from "@/components/NovaFaturaModal";
import PagarFaturaModal from "@/components/PagarFaturaModal";
import { api } from "@/services/api";
import type { EstadoFatura, Fatura, ResumoFaturacao } from "@/services/api";
import { formatCVE, formatDate } from "@/lib/utils";
import { rotuloMetodo } from "@/lib/pagamentos";
import { useAcessos } from "@/hooks/useAcessos";

type Filtro = "all" | EstadoFatura;

const FILTROS: { key: Filtro; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "pago", label: "Pagas" },
  { key: "pendente", label: "Pendentes" },
  { key: "atrasada", label: "Atrasadas" },
];

const ESTADOS: Record<EstadoFatura, { texto: string; classes: string }> = {
  pago: { texto: "Paga", classes: "bg-[rgba(34,197,94,0.15)] text-[#22C55E]" },
  atrasada: { texto: "Atrasada", classes: "bg-[rgba(239,68,68,0.15)] text-[#EF4444]" },
  pendente: { texto: "Pendente", classes: "bg-[rgba(245,158,11,0.15)] text-[#F59E0B]" },
};

const cartao = "bg-[#353535] border border-[#4A4A4A] rounded-xl p-4";

interface Dados {
  resumo: ResumoFaturacao;
  faturas: Fatura[];
}

export default function Billing() {
  const { pode } = useAcessos();
  const podeRegistar = pode("pagamentos.registar");
  const [dados, setDados] = useState<Dados | null>(null);
  const [falhou, setFalhou] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [filtro, setFiltro] = useState<Filtro>("all");
  const [novaAberta, setNovaAberta] = useState(false);
  const [aPagar, setAPagar] = useState<Fatura | null>(null);

  useEffect(() => {
    let cancelado = false;
    api
        .getFaturas()
        .then((d) => {
          if (cancelado) return;
          setDados(d);
          setFalhou(false);
        })
        .catch((err: unknown) => {
          if (cancelado) return;
          setFalhou(true);
          toast.error(err instanceof Error ? err.message : "Erro ao carregar as faturas");
        });
    return () => {
      cancelado = true;
    };
  }, [refreshKey]);

  const recarregar = () => setRefreshKey((k) => k + 1);

  const faturas = useMemo(() => {
    const todas = dados?.faturas ?? [];
    return filtro === "all" ? todas : todas.filter((f) => f.estado === filtro);
  }, [dados, filtro]);

  const resumo = dados?.resumo;
  const valorOuTraco = (v: number | undefined) => (v === undefined ? "—" : formatCVE(v));

  return (
      <div className="p-4 lg:p-6 animate-fade-in">
        {/* Totais */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-5">
          <div className={cartao}>
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle size={18} className="text-[#22C55E]" />
              <span className="text-[#B0AEAA] text-xs uppercase font-medium">Recebido</span>
            </div>
            <p className="text-[#22C55E] font-bold text-xl font-mono-cve">{valorOuTraco(resumo?.recebido)}</p>
          </div>
          <div className={cartao}>
            <div className="flex items-center gap-2 mb-2">
              <Clock size={18} className="text-[#F59E0B]" />
              <span className="text-[#B0AEAA] text-xs uppercase font-medium">Pendente</span>
            </div>
            <p className="text-[#F59E0B] font-bold text-xl font-mono-cve">{valorOuTraco(resumo?.pendente)}</p>
          </div>
          <div className={cartao}>
            <div className="flex items-center gap-2 mb-2">
              <AlertTriangle size={18} className="text-[#EF4444]" />
              <span className="text-[#B0AEAA] text-xs uppercase font-medium">Em Atraso</span>
            </div>
            <p className="text-[#EF4444] font-bold text-xl font-mono-cve">{valorOuTraco(resumo?.atrasado)}</p>
          </div>
        </div>

        {/* Filtros e nova fatura */}
        <div className="flex flex-col sm:flex-row gap-3 mb-5">
          <div className="flex gap-1 bg-[#353535] border border-[#4A4A4A] rounded-lg p-0.5 overflow-x-auto">
            {FILTROS.map((f) => (
                <button
                    key={f.key}
                    onClick={() => setFiltro(f.key)}
                    aria-pressed={filtro === f.key}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                        filtro === f.key ? "bg-[#FF6B00] text-white" : "text-[#B0AEAA] hover:text-[#F2F2F2]"
                    }`}
                >
                  {f.label}
                </button>
            ))}
          </div>
          {podeRegistar && (
              <button
                  onClick={() => setNovaAberta(true)}
                  className="flex items-center gap-2 px-4 py-2 gradient-orange rounded-md text-white text-sm font-semibold hover:brightness-110 transition-all cursor-pointer"
              >
                <Plus size={16} />
                Nova Fatura
              </button>
          )}
        </div>

        {/* Tabela */}
        <div className="bg-[#353535] border border-[#4A4A4A] rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
              <tr className="bg-[#2B2B2B] text-[#B0AEAA] text-xs uppercase font-semibold">
                <th className="text-left px-4 py-3">Membro</th>
                <th className="text-left px-4 py-3 hidden md:table-cell">Descrição</th>
                <th className="text-right px-4 py-3">Valor</th>
                <th className="text-left px-4 py-3 hidden sm:table-cell">Vencimento</th>
                <th className="text-left px-4 py-3">Estado</th>
                <th className="text-right px-4 py-3">Ação</th>
              </tr>
              </thead>
              <tbody>
              {dados === null ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-[#B0AEAA] text-sm">
                      {falhou ? "Não foi possível carregar as faturas. Recarregue a página e tente outra vez." : "Carregando..."}
                    </td>
                  </tr>
              ) : faturas.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-12 text-[#B0AEAA]">
                      <FileText size={32} className="mx-auto mb-2 opacity-30" />
                      <p className="text-sm">Nenhuma fatura encontrada</p>
                    </td>
                  </tr>
              ) : (
                  faturas.map((f) => (
                      <tr key={f.id} className="border-t border-[#4A4A4A] hover:bg-[#404040] transition-colors">
                        <td className="px-4 py-3">
                          <span className="text-[#F2F2F2] text-sm">{f.nome}</span>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="text-[#B0AEAA] text-xs">{f.descricao}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <span className="text-[#F2F2F2] text-sm font-semibold font-mono-cve">{formatCVE(f.valor)}</span>
                        </td>
                        <td className="px-4 py-3 hidden sm:table-cell">
                          <span className={`text-xs ${f.estado === "atrasada" ? "text-[#EF4444]" : "text-[#B0AEAA]"}`}>{formatDate(f.data_vencimento)}</span>
                        </td>
                        <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full ${ESTADOS[f.estado].classes}`}>
                        {ESTADOS[f.estado].texto}
                      </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {f.estado !== "pago" ? (
                              podeRegistar && (
                                  <button
                                      onClick={() => setAPagar(f)}
                                      className="px-3 py-1 bg-[rgba(34,197,94,0.15)] text-[#22C55E] text-xs font-semibold rounded hover:bg-[rgba(34,197,94,0.25)] transition-all cursor-pointer"
                                  >
                                    Pagar
                                  </button>
                              )
                          ) : (
                              <span className="text-[#22C55E] text-xs">
                          {f.data_pagamento ? formatDate(f.data_pagamento) : ""}
                                {f.metodo_pagamento ? ` · ${rotuloMetodo(f.metodo_pagamento)}` : ""}
                        </span>
                          )}
                        </td>
                      </tr>
                  ))
              )}
              </tbody>
            </table>
          </div>
        </div>

        {novaAberta && (
            <NovaFaturaModal
                onClose={() => setNovaAberta(false)}
                onSuccess={() => {
                  setNovaAberta(false);
                  recarregar();
                }}
            />
        )}
        {aPagar && (
            <PagarFaturaModal
                fatura={aPagar}
                onClose={() => setAPagar(null)}
                onSuccess={() => {
                  setAPagar(null);
                  recarregar();
                }}
            />
        )}
      </div>
  );
}