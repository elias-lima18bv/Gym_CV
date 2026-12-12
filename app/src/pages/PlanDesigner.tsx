import { useEffect, useState } from "react";
import { Check, Edit2, Layers, Plus, ToggleLeft, ToggleRight } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";
import type { AreaGinasio, CicloPlano, PlanoGestao } from "@/services/api";
import { formatCVE } from "@/lib/utils";
import { CICLOS_PLANO, CORES_PLANO, rotuloCiclo, sufixoCiclo } from "@/lib/planos";

type Erros = Partial<Record<"nome" | "preco" | "areas", string>>;

const MAX_NOME = 60;
const inputClass =
    "w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00]";
const labelClass = "block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-red-500 text-xs mt-1">{message}</p>;
}

// Planos de adesão, lidos da base de dados (tabela "planos"). O preço é o valor cobrado em cada ciclo
// (mensal = 30 dias, trimestral = 90, anual = 365). As áreas são as que o plano dá acesso.
export default function PlanDesigner() {
  const [planos, setPlanos] = useState<PlanoGestao[] | null>(null);
  const [areas, setAreas] = useState<AreaGinasio[]>([]);
  const [erroCarga, setErroCarga] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [acaoEmCurso, setAcaoEmCurso] = useState<number | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [editando, setEditando] = useState<PlanoGestao | null>(null);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [preco, setPreco] = useState("");
  const [ciclo, setCiclo] = useState<CicloPlano | "">("mensal");
  const [cor, setCor] = useState(CORES_PLANO[0]);
  const [areasEscolhidas, setAreasEscolhidas] = useState<string[]>([]);
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelado = false;
    Promise.all([api.getPlanosGestao(), api.getAreas()])
        .then(([listaPlanos, listaAreas]) => {
          if (cancelado) return;
          setPlanos(listaPlanos);
          setAreas(listaAreas);
          setErroCarga(false);
        })
        .catch((err: unknown) => {
          if (cancelado) return;
          setErroCarga(true);
          toast.error(err instanceof Error ? err.message : "Erro ao carregar os planos");
        });
    return () => {
      cancelado = true;
    };
  }, [refreshKey]);

  const recarregar = () => setRefreshKey((k) => k + 1);
  const nomeDaArea = (id: string) => areas.find((a) => a.id === id)?.nome ?? id;

  const abrirModal = (plano?: PlanoGestao) => {
    setEditando(plano ?? null);
    setNome(plano?.nome ?? "");
    setDescricao(plano?.descricao ?? "");
    setPreco(plano ? String(plano.preco) : "");
    setCiclo(plano ? (plano.ciclo ?? "") : "mensal"); // "" = manter a duração atual (fora do normal)
    setCor(plano?.cor ?? CORES_PLANO[0]);
    setAreasEscolhidas(plano?.areas ?? []);
    setErros({});
    setErroGeral("");
    setShowModal(true);
  };

  const alternarArea = (id: string) => {
    setAreasEscolhidas((atuais) => (atuais.includes(id) ? atuais.filter((a) => a !== id) : [...atuais, id]));
  };

  const guardar = async () => {
    const novos: Erros = {};
    if (nome.trim().length < 3 || nome.trim().length > MAX_NOME) novos.nome = `O nome deve ter entre 3 e ${MAX_NOME} caracteres`;
    const valor = Number(preco.replace(",", "."));
    if (!preco.trim() || !Number.isFinite(valor) || valor <= 0) novos.preco = "Indique um preço maior que zero";
    if (areasEscolhidas.length === 0) novos.areas = "Escolha pelo menos uma área de acesso";
    setErros(novos);
    setErroGeral("");
    if (Object.keys(novos).length > 0) return;

    const payload = { nome: nome.trim(), descricao: descricao.trim(), preco: valor, ciclo: ciclo || undefined, areas: areasEscolhidas, cor };
    setSaving(true);
    try {
      if (editando) {
        await api.updatePlano(editando.id, payload);
        toast.success("Plano atualizado!");
      } else {
        await api.createPlano(payload);
        toast.success("Plano criado com sucesso!");
      }
      setShowModal(false);
      recarregar();
    } catch (err: unknown) {
      const mensagem = err instanceof Error ? err.message : "Erro ao guardar o plano";
      setErroGeral(mensagem);
      toast.error(mensagem);
    } finally {
      setSaving(false);
    }
  };

  const alternarEstado = async (plano: PlanoGestao) => {
    const ativo = plano.status !== "inativo";
    setAcaoEmCurso(plano.id);
    try {
      await api.ativarPlano(plano.id, !ativo);
      toast.success(ativo ? "Plano desativado" : "Plano ativado");
      recarregar();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar o estado do plano");
    } finally {
      setAcaoEmCurso(null);
    }
  };

  return (
      <div className="p-4 lg:p-6 animate-fade-in">
        <div className="flex justify-between items-center mb-5">
          <p className="text-[#B0AEAA] text-sm">
            {planos === null ? "" : `${planos.length} plano${planos.length !== 1 ? "s" : ""} configurado${planos.length !== 1 ? "s" : ""}`}
          </p>
          <button
              onClick={() => abrirModal()}
              className="flex items-center gap-2 px-4 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold uppercase tracking-wide hover:brightness-110 transition-all cursor-pointer"
          >
            <Plus size={16} />
            <span className="hidden sm:inline">Novo Plano</span>
          </button>
        </div>

        {erroCarga && planos === null ? (
            <p className="text-red-500 text-sm text-center py-10">Não foi possível carregar os planos. Recarregue a página e tente outra vez.</p>
        ) : planos === null ? (
            <p className="text-[#B0AEAA] text-sm text-center py-10">Carregando...</p>
        ) : planos.length === 0 ? (
            <p className="text-[#B0AEAA] text-sm text-center py-10">Ainda não há planos. Use &quot;Novo Plano&quot; para criar o primeiro.</p>
        ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {planos.map((plano) => {
                const ativo = plano.status !== "inativo";
                return (
                    <div
                        key={plano.id}
                        className={`bg-[#353535] border border-[#4A4A4A] rounded-xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[rgba(255,107,0,0.2)] hover:shadow-lg group ${ativo ? "" : "opacity-60"}`}
                    >
                      <div className="flex items-start justify-between mb-3">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-[4px] flex items-center justify-center" style={{ backgroundColor: `${plano.cor}20`, border: `2px solid ${plano.cor}` }}>
                            <Layers size={18} style={{ color: plano.cor }} />
                          </div>
                          <div>
                            <h3 className="text-[#F2F2F2] font-semibold">{plano.nome}</h3>
                            <p className="text-[#B0AEAA] text-xs">
                              {rotuloCiclo(plano)}
                              {!ativo && " · Inativo"}
                            </p>
                          </div>
                        </div>
                        <button
                            onClick={() => abrirModal(plano)}
                            aria-label={`Editar o plano ${plano.nome}`}
                            className="p-1.5 text-[#B0AEAA] hover:text-[#FF6B00] transition-colors lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                        >
                          <Edit2 size={14} />
                        </button>
                      </div>

                      {plano.descricao && <p className="text-[#B0AEAA] text-sm mb-3">{plano.descricao}</p>}

                      <div className="flex items-baseline gap-1 mb-3">
                        <span className="text-[#FF6B00] font-bold text-2xl font-mono-cve">{formatCVE(plano.preco)}</span>
                        <span className="text-[#B0AEAA] text-xs">/ {sufixoCiclo(plano)}</span>
                      </div>

                      <div className="flex flex-wrap gap-1 mb-3">
                        {plano.areas.length === 0 ? (
                            <span className="text-[#B0AEAA] text-[10px]">Sem áreas definidas: acesso a todas</span>
                        ) : (
                            plano.areas.map((id) => (
                                <span key={id} className="px-2 py-0.5 bg-[#2B2B2B] border border-[#4A4A4A] rounded text-[#B0AEAA] text-[10px]">
                        {nomeDaArea(id)}
                      </span>
                            ))
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-3 border-t border-[#4A4A4A]">
                  <span className="text-[#B0AEAA] text-xs">
                    {plano.membros} membro{plano.membros !== 1 ? "s" : ""}
                  </span>
                        <button
                            onClick={() => alternarEstado(plano)}
                            disabled={acaoEmCurso === plano.id}
                            aria-label={ativo ? `Desativar o plano ${plano.nome}` : `Ativar o plano ${plano.nome}`}
                            aria-pressed={ativo}
                            className="cursor-pointer disabled:opacity-50"
                        >
                          {ativo ? <ToggleRight size={22} className="text-[#22C55E]" /> : <ToggleLeft size={22} className="text-[#4A4A4A]" />}
                        </button>
                      </div>
                    </div>
                );
              })}
            </div>
        )}

        {showModal && (
            <Modal
                titulo={editando ? "Editar Plano" : "Novo Plano"}
                onClose={() => setShowModal(false)}
                rodape={
                  <>
                    <button onClick={() => setShowModal(false)} className="px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] cursor-pointer hover:bg-[#404040]">
                      Cancelar
                    </button>
                    <button
                        onClick={guardar}
                        disabled={saving}
                        className="px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold cursor-pointer hover:brightness-110 disabled:opacity-50"
                    >
                      {saving ? "A guardar..." : editando ? "Guardar" : "Criar Plano"}
                    </button>
                  </>
                }
            >
              <div>
                <label htmlFor="plano-nome" className={labelClass}>Nome *</label>
                <input id="plano-nome" type="text" value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} placeholder="Ex: Premium" />
                <FieldError message={erros.nome} />
              </div>
              <div>
                <label htmlFor="plano-descricao" className={labelClass}>Descrição</label>
                <input id="plano-descricao" type="text" value={descricao} onChange={(e) => setDescricao(e.target.value)} className={inputClass} placeholder="Descrição do plano" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="plano-preco" className={labelClass}>Preço (CVE) *</label>
                  <input id="plano-preco" type="number" min="0" step="0.01" value={preco} onChange={(e) => setPreco(e.target.value)} className={`${inputClass} font-mono-cve`} />
                  <FieldError message={erros.preco} />
                </div>
                <div>
                  <label htmlFor="plano-ciclo" className={labelClass}>Ciclo</label>
                  <select id="plano-ciclo" value={ciclo} onChange={(e) => setCiclo(e.target.value as CicloPlano | "")} className={`${inputClass} cursor-pointer`}>
                    {editando && editando.ciclo === null && <option value="">Atual ({editando.duracao_dias} dias)</option>}
                    {CICLOS_PLANO.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                    ))}
                  </select>
                </div>
              </div>
              <p className="text-[#B0AEAA] text-xs -mt-2">O preço é o valor cobrado em cada ciclo. Quem já tem este plano mantém o valor que pagou.</p>
              <div>
                <span className={labelClass}>Cor</span>
                <div className="flex gap-2 flex-wrap">
                  {CORES_PLANO.map((c) => (
                      <button
                          key={c}
                          type="button"
                          onClick={() => setCor(c)}
                          aria-label={`Cor ${c}`}
                          aria-pressed={cor === c}
                          className={`w-8 h-8 rounded-full transition-all cursor-pointer ${cor === c ? "ring-2 ring-white ring-offset-2 ring-offset-[#353535] scale-110" : ""}`}
                          style={{ backgroundColor: c }}
                      />
                  ))}
                </div>
              </div>
              <div>
                <span className={labelClass}>Áreas de acesso *</span>
                {areas.length === 0 ? (
                    <p className="text-[#F59E0B] text-xs">Ainda não há áreas. Crie-as primeiro na página &quot;Áreas&quot;.</p>
                ) : (
                    <div className="grid grid-cols-2 gap-2">
                      {areas.map((area) => {
                        const escolhida = areasEscolhidas.includes(area.id);
                        return (
                            <button
                                key={area.id}
                                type="button"
                                onClick={() => alternarArea(area.id)}
                                aria-pressed={escolhida}
                                className={`flex items-center gap-2 p-2.5 rounded-md text-xs font-medium transition-all cursor-pointer border ${
                                    escolhida ? "border-[#FF6B00] bg-[rgba(255,107,0,0.1)] text-[#FF6B00]" : "border-[#4A4A4A] bg-[#2B2B2B] text-[#B0AEAA]"
                                }`}
                            >
                              {escolhida && <Check size={12} />}
                              {area.nome}
                            </button>
                        );
                      })}
                    </div>
                )}
                <FieldError message={erros.areas} />
              </div>
              {erroGeral && <p className="text-red-500 text-sm">{erroGeral}</p>}
            </Modal>
        )}
      </div>
  );
}