import { useEffect, useState } from "react";
import { Edit2, Plus } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";
import type { AreaGinasio, EstadoArea } from "@/services/api";
import { useAcessos } from "@/hooks/useAcessos";
import { ESTADOS_AREA, ICONES_AREA, iconeDaArea, rotuloEstadoArea } from "@/lib/areas";

type Erros = Partial<Record<"nome" | "capacidade", string>>;

const MAX_NOME = 60;
const MAX_CAPACIDADE = 1000;
const ATUALIZAR_CADA_MS = 30000; // a ocupação muda com os check-ins: vai-se renovando
const inputClass =
    "w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00]";
const labelClass = "block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-red-500 text-xs mt-1">{message}</p>;
}

// Áreas do ginásio e quantas pessoas estão em cada uma agora (pelos check-ins de hoje: entrada sem saída)
export default function GymAreas() {
  const { pode } = useAcessos();
  const podeGerir = pode("areas.gerir");
  const [areas, setAreas] = useState<AreaGinasio[] | null>(null);
  const [erroCarga, setErroCarga] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [showModal, setShowModal] = useState(false);
  const [editando, setEditando] = useState<AreaGinasio | null>(null);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [capacidade, setCapacidade] = useState("20");
  const [icon, setIcon] = useState(ICONES_AREA[0].value);
  const [estado, setEstado] = useState<EstadoArea>("ativo");
  const [erros, setErros] = useState<Erros>({});
  const [erroGeral, setErroGeral] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelado = false;
    api
        .getAreas()
        .then((lista) => {
          if (cancelado) return;
          setAreas(lista);
          setErroCarga(false);
        })
        .catch((err: unknown) => {
          if (cancelado) return;
          setErroCarga(true);
          toast.error(err instanceof Error ? err.message : "Erro ao carregar as áreas");
        });
    return () => {
      cancelado = true;
    };
  }, [refreshKey]);

  useEffect(() => {
    const temporizador = setInterval(() => setRefreshKey((k) => k + 1), ATUALIZAR_CADA_MS);
    return () => clearInterval(temporizador);
  }, []);

  const abrirModal = (area?: AreaGinasio) => {
    setEditando(area ?? null);
    setNome(area?.nome ?? "");
    setDescricao(area?.descricao ?? "");
    setCapacidade(String(area?.capacidade ?? 20));
    setIcon(area?.icon ?? ICONES_AREA[0].value);
    setEstado(area?.status ?? "ativo");
    setErros({});
    setErroGeral("");
    setShowModal(true);
  };

  const guardar = async () => {
    const novos: Erros = {};
    if (nome.trim().length < 2 || nome.trim().length > MAX_NOME) novos.nome = `O nome deve ter entre 2 e ${MAX_NOME} caracteres`;
    const lotacao = Number(capacidade);
    if (!capacidade.trim() || !Number.isInteger(lotacao) || lotacao < 1 || lotacao > MAX_CAPACIDADE) {
      novos.capacidade = `A capacidade deve ser entre 1 e ${MAX_CAPACIDADE}`;
    }
    setErros(novos);
    setErroGeral("");
    if (Object.keys(novos).length > 0) return;

    const payload = { nome: nome.trim(), descricao: descricao.trim(), icon, capacidade: lotacao, status: estado };
    setSaving(true);
    try {
      if (editando) {
        await api.updateArea(editando.id, payload);
        toast.success("Área atualizada!");
      } else {
        await api.createArea(payload);
        toast.success("Área criada!");
      }
      setShowModal(false);
      setRefreshKey((k) => k + 1);
    } catch (err: unknown) {
      const mensagem = err instanceof Error ? err.message : "Erro ao guardar a área";
      setErroGeral(mensagem);
      toast.error(mensagem);
    } finally {
      setSaving(false);
    }
  };

  return (
      <div className="p-4 lg:p-6 animate-fade-in">
        {podeGerir && (
            <div className="flex justify-end mb-5">
              <button
                  onClick={() => abrirModal()}
                  className="flex items-center gap-2 px-4 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold uppercase tracking-wide hover:brightness-110 transition-all cursor-pointer"
              >
                <Plus size={16} />
                <span className="hidden sm:inline">Nova Área</span>
              </button>
            </div>
        )}

        {erroCarga && areas === null ? (
            <p className="text-red-500 text-sm text-center py-10">Não foi possível carregar as áreas. Recarregue a página e tente outra vez.</p>
        ) : areas === null ? (
            <p className="text-[#B0AEAA] text-sm text-center py-10">Carregando...</p>
        ) : areas.length === 0 ? (
            <p className="text-[#B0AEAA] text-sm text-center py-10">
              Ainda não há áreas.{podeGerir ? ' Use "Nova Área" para criar a primeira.' : ""}
            </p>
        ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {areas.map((area, i) => {
                const Icon = iconeDaArea(area.icon);
                const aberta = area.status === "ativo";
                const ocupacaoPct = area.capacidade > 0 ? Math.round((area.ocupacao / area.capacidade) * 100) : 0;
                const quaseCheia = ocupacaoPct >= 80;
                const moderada = ocupacaoPct >= 50 && ocupacaoPct < 80;
                const larguraBarra = Math.min(ocupacaoPct, 100);

                return (
                    <div
                        key={area.id}
                        className={`bg-[#353535] border border-[#4A4A4A] rounded-xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[rgba(255,107,0,0.2)] hover:shadow-lg group ${aberta ? "" : "opacity-70"}`}
                        style={{ animationDelay: `${i * 0.08}s` }}
                    >
                      <div className="flex items-start justify-between mb-4">
                        <div className="w-12 h-12 rounded-xl bg-[#2B2B2B] border border-[#4A4A4A] flex items-center justify-center group-hover:bg-[rgba(255,107,0,0.1)] group-hover:border-[rgba(255,107,0,0.3)] transition-all">
                          <Icon size={24} className="text-[#FF6B00]" />
                        </div>
                        <div className="flex items-center gap-2">
                          {podeGerir && (
                              <button
                                  onClick={() => abrirModal(area)}
                                  aria-label={`Editar a área ${area.nome}`}
                                  className="p-1.5 text-[#B0AEAA] hover:text-[#FF6B00] transition-colors lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 cursor-pointer"
                              >
                                <Edit2 size={14} />
                              </button>
                          )}
                          {aberta ? (
                              <span
                                  className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full ${
                                      quaseCheia
                                          ? "bg-[rgba(239,68,68,0.15)] text-[#EF4444]"
                                          : moderada
                                              ? "bg-[rgba(245,158,11,0.15)] text-[#F59E0B]"
                                              : "bg-[rgba(34,197,94,0.15)] text-[#22C55E]"
                                  }`}
                              >
                        {ocupacaoPct}%
                      </span>
                          ) : (
                              <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-[rgba(176,174,170,0.15)] text-[#B0AEAA]">
                        {rotuloEstadoArea(area.status)}
                      </span>
                          )}
                        </div>
                      </div>

                      <h3 className="text-[#F2F2F2] font-semibold text-lg mb-1">{area.nome}</h3>
                      <p className="text-[#B0AEAA] text-sm mb-4">{area.descricao ?? ""}</p>

                      <div className="mb-2">
                        <div className="flex justify-between text-xs mb-1.5">
                          <span className="text-[#B0AEAA]">Ocupação</span>
                          <span className="text-[#F2F2F2] font-medium">
                      {area.ocupacao} / {area.capacidade}
                    </span>
                        </div>
                        <div className="h-2 bg-[#2B2B2B] rounded-full overflow-hidden">
                          <div
                              className={`h-full rounded-full transition-all duration-500 ${quaseCheia ? "bg-[#EF4444]" : moderada ? "bg-[#F59E0B]" : "bg-[#22C55E]"}`}
                              style={{ width: `${larguraBarra}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex gap-4 mt-3 pt-3 border-t border-[#4A4A4A]">
                        <div className="text-center flex-1">
                          <p className="text-[#F2F2F2] font-semibold text-sm">{area.capacidade}</p>
                          <p className="text-[#B0AEAA] text-[10px] uppercase">Capacidade</p>
                        </div>
                        <div className="text-center flex-1 border-x border-[#4A4A4A]">
                          <p className="text-[#22C55E] font-semibold text-sm">{area.ocupacao}</p>
                          <p className="text-[#B0AEAA] text-[10px] uppercase">Presentes</p>
                        </div>
                        <div className="text-center flex-1">
                          <p className="text-[#F2F2F2] font-semibold text-sm">{Math.max(area.capacidade - area.ocupacao, 0)}</p>
                          <p className="text-[#B0AEAA] text-[10px] uppercase">Disponível</p>
                        </div>
                      </div>
                    </div>
                );
              })}
            </div>
        )}

        {showModal && (
            <Modal
                titulo={editando ? "Editar Área" : "Nova Área"}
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
                      {saving ? "A guardar..." : editando ? "Guardar" : "Criar Área"}
                    </button>
                  </>
                }
            >
              <div>
                <label htmlFor="area-nome" className={labelClass}>Nome *</label>
                <input id="area-nome" type="text" value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} placeholder="Ex: Musculação" />
                <FieldError message={erros.nome} />
              </div>
              <div>
                <label htmlFor="area-descricao" className={labelClass}>Descrição</label>
                <input id="area-descricao" type="text" value={descricao} onChange={(e) => setDescricao(e.target.value)} className={inputClass} placeholder="Ex: Pesos livres e máquinas" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="area-capacidade" className={labelClass}>Capacidade *</label>
                  <input id="area-capacidade" type="number" min="1" max={MAX_CAPACIDADE} value={capacidade} onChange={(e) => setCapacidade(e.target.value)} className={inputClass} />
                  <FieldError message={erros.capacidade} />
                </div>
                <div>
                  <label htmlFor="area-estado" className={labelClass}>Estado</label>
                  <select id="area-estado" value={estado} onChange={(e) => setEstado(e.target.value as EstadoArea)} className={`${inputClass} cursor-pointer`}>
                    {ESTADOS_AREA.map((e) => (
                        <option key={e.value} value={e.value}>
                          {e.label}
                        </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <span className={labelClass}>Ícone</span>
                <div className="flex gap-2 flex-wrap">
                  {ICONES_AREA.map(({ value, label, Icon }) => (
                      <button
                          key={value}
                          type="button"
                          onClick={() => setIcon(value)}
                          aria-label={`Ícone ${label}`}
                          aria-pressed={icon === value}
                          title={label}
                          className={`w-10 h-10 rounded-md flex items-center justify-center border transition-all cursor-pointer ${
                              icon === value ? "border-[#FF6B00] bg-[rgba(255,107,0,0.1)] text-[#FF6B00]" : "border-[#4A4A4A] bg-[#2B2B2B] text-[#B0AEAA]"
                          }`}
                      >
                        <Icon size={18} />
                      </button>
                  ))}
                </div>
              </div>
              <p className="text-[#B0AEAA] text-xs">Uma área fechada ou em manutenção deixa de aparecer no Check-in. Não se apagam áreas: fecham-se.</p>
              {erroGeral && <p className="text-red-500 text-sm">{erroGeral}</p>}
            </Modal>
        )}
      </div>
  );
}