import { useEffect, useMemo, useState } from "react";
import { Clock, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import ParticipantesAulaModal from "@/components/ParticipantesAulaModal";
import { api } from "@/services/api";
import type { Aula, Treinador } from "@/services/api";
import { getDayName, getShortDayName } from "@/lib/utils";
import { TIPOS_AULA, corTipoAula, rotuloTipoAula } from "@/lib/aulas";
import { useAcessos } from "@/hooks/useAcessos";

const diasDaGrelha = [1, 2, 3, 4, 5, 6]; // segunda a sábado (0 = domingo)
const HORA_INICIAL = 7;
const HORA_FINAL = 20;
const MAX_NOME = 60;
const MAX_VAGAS = 200;

type Erros = Partial<Record<"nome" | "tipo" | "treinador" | "inicio" | "fim" | "vagas", string>>;

const inputClass =
    "w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00]";
const labelClass = "block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5";

function FieldError({ message }: { message?: string }) {
    if (!message) return null;
    return <p className="text-red-500 text-xs mt-1">{message}</p>;
}

const doisDigitos = (n: number) => String(n).padStart(2, "0");

// Grelha semanal de aulas em grupo, lida da base de dados (tabela "aulas").
// Cada aula repete-se todas as semanas no seu dia e hora.
export default function AulasSemana() {
    const { pode, utilizadorId } = useAcessos();
    const podeGerir = pode("aulas.gerir"); // criar e cancelar aulas (os outros só consultam)
    const podeInscrever = pode("aulas.inscricoes"); // inscrever membros e marcar presenças
    // O treinador só vê e gere as SUAS aulas (o servidor garante-o; aqui só se explica e se preenche o formulário)
    const soAsMinhas = !pode("aulas.todas");
    const [aulas, setAulas] = useState<Aula[] | null>(null);
    const [treinadores, setTreinadores] = useState<Treinador[]>([]);
    const [erroCarga, setErroCarga] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    // Abre no dia de hoje (ao domingo, que não tem aulas na grelha, abre na segunda)
    const [selectedDay, setSelectedDay] = useState(() => {
        const hoje = new Date().getDay();
        return hoje === 0 ? 1 : hoje;
    });

    const [showAdd, setShowAdd] = useState(false);
    const [nome, setNome] = useState("");
    const [tipo, setTipo] = useState("");
    const [instrutorId, setInstrutorId] = useState("");
    const [horaInicio, setHoraInicio] = useState("");
    const [horaFim, setHoraFim] = useState("");
    const [vagas, setVagas] = useState("10");
    const [erros, setErros] = useState<Erros>({});
    const [erroGeral, setErroGeral] = useState("");
    const [saving, setSaving] = useState(false);
    const [acaoEmCurso, setAcaoEmCurso] = useState<number | null>(null);
    const [aulaAberta, setAulaAberta] = useState<Aula | null>(null); // aula cujos participantes estão a ser vistos

    useEffect(() => {
        let cancelado = false;
        api
            .getAulas()
            .then((lista) => {
                if (cancelado) return;
                setAulas(lista);
                setErroCarga(false);
            })
            .catch((err: unknown) => {
                if (cancelado) return;
                setErroCarga(true);
                toast.error(err instanceof Error ? err.message : "Erro ao carregar as aulas");
            });
        return () => {
            cancelado = true;
        };
    }, [refreshKey]);

    // Treinadores para o formulário: se falhar, a grelha continua a funcionar
    useEffect(() => {
        let cancelado = false;
        api
            .getTreinadores()
            .then((lista) => {
                if (!cancelado) setTreinadores(lista);
            })
            .catch(() => {
                if (!cancelado) setTreinadores([]);
            });
        return () => {
            cancelado = true;
        };
    }, []);

    const doDia = useMemo(() => (aulas ?? []).filter((a) => a.dia_semana === selectedDay), [aulas, selectedDay]);

    // Linhas da grelha: das 07:00 às 20:00, alargando se houver aulas mais cedo ou mais tarde
    const horas = useMemo(() => {
        const inicios = (aulas ?? []).map((a) => Number(a.hora_inicio.slice(0, 2)));
        const de = Math.min(HORA_INICIAL, ...inicios);
        const ate = Math.max(HORA_FINAL, ...inicios);
        return Array.from({ length: ate - de + 1 }, (_, i) => de + i);
    }, [aulas]);

    const abrirFormulario = () => {
        setNome("");
        setTipo("");
        setInstrutorId(soAsMinhas && utilizadorId !== null ? String(utilizadorId) : "");
        setHoraInicio("");
        setHoraFim("");
        setVagas("10");
        setErros({});
        setErroGeral("");
        setShowAdd(true);
    };

    const handleAddAula = async () => {
        const novos: Erros = {};
        if (nome.trim().length < 3 || nome.trim().length > MAX_NOME) novos.nome = `O nome deve ter entre 3 e ${MAX_NOME} caracteres`;
        if (!tipo) novos.tipo = "Escolha o tipo de aula";
        if (!instrutorId) novos.treinador = "Escolha o treinador";
        if (!horaInicio) novos.inicio = "Indique a hora de início";
        if (!horaFim) novos.fim = "Indique a hora de fim";
        else if (horaInicio && horaFim <= horaInicio) novos.fim = "O fim tem de ser depois do início";
        const numeroVagas = Number(vagas);
        if (!vagas.trim() || !Number.isInteger(numeroVagas) || numeroVagas < 1 || numeroVagas > MAX_VAGAS) {
            novos.vagas = `As vagas devem ser entre 1 e ${MAX_VAGAS}`;
        }
        setErros(novos);
        setErroGeral("");
        if (Object.keys(novos).length > 0) return;

        setSaving(true);
        try {
            await api.createAula({
                nome: nome.trim(),
                tipo,
                dia_semana: selectedDay,
                hora_inicio: horaInicio,
                hora_fim: horaFim,
                capacidade_max: numeroVagas,
                instrutor_id: Number(instrutorId),
            });
            toast.success("Aula adicionada!");
            setShowAdd(false);
            setRefreshKey((k) => k + 1);
        } catch (err) {
            // Ex.: 'O treinador já dá a aula "HIIT" nesse horário'
            const mensagem = err instanceof Error ? err.message : "Erro ao criar a aula";
            setErroGeral(mensagem);
            toast.error(mensagem);
        } finally {
            setSaving(false);
        }
    };

    const cancelarAula = async (aula: Aula) => {
        if (!window.confirm(`Cancelar a aula "${aula.nome}" (${getDayName(selectedDay)}, ${aula.hora_inicio})? Deixa de aparecer em todas as semanas.`)) return;
        setAcaoEmCurso(aula.id);
        try {
            await api.cancelarAula(aula.id);
            toast.success("Aula cancelada");
            setRefreshKey((k) => k + 1);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : "Erro ao cancelar a aula");
        } finally {
            setAcaoEmCurso(null);
        }
    };

    return (
        <div className="p-4 lg:p-6 animate-fade-in">
            {/* Day Tabs */}
            <div className="flex gap-1 mb-5 bg-[#353535] border border-[#4A4A4A] rounded-xl p-1 overflow-x-auto">
                {diasDaGrelha.map((day) => (
                    <button
                        key={day}
                        onClick={() => setSelectedDay(day)}
                        className={`flex-1 min-w-[80px] py-2 rounded-lg text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                            selectedDay === day ? "bg-[#FF6B00] text-white" : "text-[#B0AEAA] hover:text-[#F2F2F2]"
                        }`}
                    >
                        {getShortDayName(day)}
                    </button>
                ))}
            </div>

            <div className="flex items-center justify-between mb-4">
                <h2 className="text-[#F2F2F2] font-semibold text-lg">{getDayName(selectedDay)}</h2>
                {podeGerir && (
                    <button
                        onClick={abrirFormulario}
                        className="flex items-center gap-2 px-3 py-2 gradient-orange rounded-md text-white text-xs font-semibold uppercase tracking-wide hover:brightness-110 transition-all cursor-pointer"
                    >
                        <Plus size={14} />
                        Nova aula
                    </button>
                )}
            </div>

            {soAsMinhas && <p className="text-[#B0AEAA] text-xs mb-4">A mostrar apenas as suas aulas.</p>}

            {erroCarga && aulas === null ? (
                <p className="text-red-500 text-sm text-center py-10">Não foi possível carregar as aulas. Recarregue a página e tente outra vez.</p>
            ) : aulas === null ? (
                <p className="text-[#B0AEAA] text-sm text-center py-10">Carregando...</p>
            ) : (
                <>
                    {aulas.length === 0 && (
                        <p className="text-[#B0AEAA] text-sm mb-4">
                            {podeGerir
                                ? `${soAsMinhas ? "Ainda não tem aulas" : "Ainda não há aulas"}. Use "Nova aula" para criar a primeira.`
                                : "Ainda não há aulas."}
                        </p>
                    )}

                    {/* Time Grid */}
                    <div className="space-y-2">
                        {horas.map((hora) => {
                            const time = `${doisDigitos(hora)}:00`;
                            const slotAulas = doDia.filter((a) => Number(a.hora_inicio.slice(0, 2)) === hora);
                            return (
                                <div key={time} className="flex gap-3">
                                    <div className="w-14 shrink-0 text-right pt-2">
                                        <span className="text-[#B0AEAA] text-xs font-medium">{time}</span>
                                    </div>
                                    <div className="flex-1 min-h-[48px] bg-[#353535] border border-[#4A4A4A] rounded-lg p-2">
                                        {slotAulas.length === 0 ? (
                                            <div className="h-full flex items-center">
                                                <span className="text-[#4A4A4A] text-xs">-</span>
                                            </div>
                                        ) : (
                                            <div className="flex flex-wrap gap-2">
                                                {slotAulas.map((aula) => {
                                                    const limite = aula.capacidade_max ?? 0;
                                                    const occupancy = limite > 0 ? Math.round((aula.inscritos / limite) * 100) : null;
                                                    return (
                                                        <div key={aula.id} className={`flex-1 min-w-[200px] border-l-[3px] rounded-md p-3 ${corTipoAula(aula.tipo)}`}>
                                                            <div className="flex items-start justify-between">
                                                                <div>
                                                                    <h4 className="text-[#F2F2F2] text-sm font-semibold">{aula.nome}</h4>
                                                                    <div className="flex flex-wrap items-center gap-3 mt-1 text-[#B0AEAA] text-xs">
                                                                        <span>{rotuloTipoAula(aula.tipo)}</span>
                                                                        <span className="flex items-center gap-1">
                                      <Clock size={10} />
                                                                            {aula.hora_inicio}–{aula.hora_fim}
                                    </span>
                                                                        <span className="flex items-center gap-1">
                                      <Users size={10} />
                                                                            {limite > 0 ? `${aula.inscritos}/${limite}` : aula.inscritos}
                                    </span>
                                                                    </div>
                                                                </div>
                                                                {occupancy !== null && (
                                                                    <span
                                                                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                                                            occupancy >= 90
                                                                                ? "bg-[rgba(239,68,68,0.2)] text-[#EF4444]"
                                                                                : occupancy >= 70
                                                                                    ? "bg-[rgba(245,158,11,0.2)] text-[#F59E0B]"
                                                                                    : "bg-[rgba(34,197,94,0.2)] text-[#22C55E]"
                                                                        }`}
                                                                    >
                                    {occupancy}%
                                  </span>
                                                                )}
                                                            </div>
                                                            <div className="flex items-center justify-between mt-1.5">
                                                                <p className="text-[#B0AEAA] text-xs">{aula.instrutor}</p>
                                                                <div className="flex items-center gap-3">
                                                                    {podeInscrever && (
                                                                        <button onClick={() => setAulaAberta(aula)} className="text-[#FF6B00] text-xs hover:underline cursor-pointer">
                                                                            Participantes
                                                                        </button>
                                                                    )}
                                                                    {podeGerir && (
                                                                        <button
                                                                            onClick={() => cancelarAula(aula)}
                                                                            disabled={acaoEmCurso === aula.id}
                                                                            className="text-[#EF4444] text-xs hover:underline disabled:opacity-50 cursor-pointer"
                                                                        >
                                                                            Cancelar aula
                                                                        </button>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                </>
            )}

            {aulaAberta && (
                <ParticipantesAulaModal aula={aulaAberta} onClose={() => setAulaAberta(null)} onChange={() => setRefreshKey((k) => k + 1)} />
            )}

            {/* Add Aula Modal */}
            {showAdd && (
                <Modal
                    titulo={`Nova aula - ${getDayName(selectedDay)}`}
                    onClose={() => setShowAdd(false)}
                    rodape={
                        <>
                            <button onClick={() => setShowAdd(false)} className="px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] cursor-pointer hover:bg-[#404040]">
                                Cancelar
                            </button>
                            <button
                                onClick={handleAddAula}
                                disabled={saving}
                                className="px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold cursor-pointer hover:brightness-110 disabled:opacity-50"
                            >
                                {saving ? "A guardar..." : "Adicionar"}
                            </button>
                        </>
                    }
                >
                    <div>
                        <label className={labelClass}>Nome *</label>
                        <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} placeholder="Nome da aula" />
                        <FieldError message={erros.nome} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Tipo *</label>
                            <select value={tipo} onChange={(e) => setTipo(e.target.value)} className={`${inputClass} cursor-pointer`}>
                                <option value="">Selecionar tipo</option>
                                {TIPOS_AULA.map((t) => (
                                    <option key={t.value} value={t.value}>
                                        {t.label}
                                    </option>
                                ))}
                            </select>
                            <FieldError message={erros.tipo} />
                        </div>
                        <div>
                            <label className={labelClass}>Vagas *</label>
                            <input type="number" min="1" max={MAX_VAGAS} value={vagas} onChange={(e) => setVagas(e.target.value)} className={inputClass} />
                            <FieldError message={erros.vagas} />
                        </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className={labelClass}>Início *</label>
                            <input type="time" value={horaInicio} onChange={(e) => setHoraInicio(e.target.value)} className={inputClass} />
                            <FieldError message={erros.inicio} />
                        </div>
                        <div>
                            <label className={labelClass}>Fim *</label>
                            <input type="time" value={horaFim} onChange={(e) => setHoraFim(e.target.value)} className={inputClass} />
                            <FieldError message={erros.fim} />
                        </div>
                    </div>
                    <div>
                        <label className={labelClass}>Treinador *</label>
                        <select value={instrutorId} onChange={(e) => setInstrutorId(e.target.value)} disabled={soAsMinhas} className={`${inputClass} cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed`}>
                            <option value="">Selecionar treinador</option>
                            {treinadores.map((t) => (
                                <option key={t.id} value={t.id}>
                                    {t.nome}
                                </option>
                            ))}
                        </select>
                        <FieldError message={erros.treinador} />
                    </div>
                    {erroGeral && <p className="text-red-500 text-sm">{erroGeral}</p>}
                </Modal>
            )}
        </div>
    );
}