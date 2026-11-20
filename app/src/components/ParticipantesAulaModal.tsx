import { useEffect, useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";
import type { Aula, ParticipantesAula } from "@/services/api";
import { formatDate, getDayName, getInitials } from "@/lib/utils";

interface MembroOpcao {
    id: number;
    nome: string;
    status: string;
}

// Inscritos de uma aula semanal e presenças DESTA semana. A inscrição repete-se todas as semanas;
// a presença conta só para a semana atual (na semana seguinte começa tudo por marcar).
export default function ParticipantesAulaModal({ aula, onClose, onChange }: { aula: Aula; onClose: () => void; onChange: () => void }) {
    const [dados, setDados] = useState<ParticipantesAula | null>(null);
    const [membros, setMembros] = useState<MembroOpcao[] | null>(null);
    const [erroCarga, setErroCarga] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);
    const [novoMembro, setNovoMembro] = useState("");
    const [ocupado, setOcupado] = useState<number | "inscrever" | null>(null);

    useEffect(() => {
        let cancelado = false;
        api
            .getParticipantes(aula.id)
            .then((d) => {
                if (cancelado) return;
                setDados(d);
                setErroCarga(false);
            })
            .catch((err: unknown) => {
                if (cancelado) return;
                setErroCarga(true);
                toast.error(err instanceof Error ? err.message : "Erro ao carregar os participantes");
            });
        return () => {
            cancelado = true;
        };
    }, [aula.id, refreshKey]);

    // Membros para inscrever: se falhar, só se perde a opção de inscrever (a lista e as presenças funcionam)
    useEffect(() => {
        let cancelado = false;
        api
            .getMembrosOpcoes()
            .then((lista) => {
                if (!cancelado) setMembros(lista);
            })
            .catch(() => {
                if (!cancelado) setMembros([]);
            });
        return () => {
            cancelado = true;
        };
    }, []);

    const recarregar = () => {
        setRefreshKey((k) => k + 1);
        onChange();
    };

    const participantes = dados?.participantes ?? [];
    const inscritosIds = new Set(participantes.map((p) => p.membro_id));
    const disponiveis = (membros ?? []).filter((m) => m.status === "ativo" && !inscritosIds.has(m.id));
    const limite = dados?.aula.capacidade_max ?? null;
    const cheia = limite !== null && participantes.length >= limite;
    const presentes = participantes.filter((p) => p.presente).length;
    const jaComecou = dados?.aula.ja_comecou ?? false;

    const inscrever = async () => {
        if (!novoMembro) {
            toast.error("Escolha o membro a inscrever");
            return;
        }
        setOcupado("inscrever");
        try {
            await api.inscreverMembro(aula.id, Number(novoMembro));
            toast.success("Membro inscrito!");
            setNovoMembro("");
            recarregar();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Erro ao inscrever o membro");
        } finally {
            setOcupado(null);
        }
    };

    const alternarPresenca = async (membroId: number, presente: boolean) => {
        setOcupado(membroId);
        try {
            await api.marcarPresenca(aula.id, membroId, presente);
            recarregar();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Erro ao registar a presença");
        } finally {
            setOcupado(null);
        }
    };

    const remover = async (membroId: number, nome: string) => {
        if (!window.confirm(`Tirar ${nome} da aula "${aula.nome}"? Deixa de estar inscrito em todas as semanas.`)) return;
        setOcupado(membroId);
        try {
            await api.removerInscricao(aula.id, membroId);
            toast.success("Inscrição removida");
            recarregar();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Erro ao remover a inscrição");
        } finally {
            setOcupado(null);
        }
    };

    return (
        <Modal
            titulo={`Participantes - ${aula.nome}`}
            onClose={onClose}
            larga
            rodape={
                <button onClick={onClose} className="px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] hover:text-[#F2F2F2] hover:bg-[#404040] transition-all cursor-pointer">
                    Fechar
                </button>
            }
        >
            {erroCarga && dados === null ? (
                <p className="text-red-500 text-sm text-center py-6">Não foi possível carregar os participantes. Feche a janela e tente outra vez.</p>
            ) : dados === null ? (
                <p className="text-[#B0AEAA] text-sm text-center py-6">Carregando...</p>
            ) : (
                <>
                    <div className="bg-[#2B2B2B] rounded-lg p-3 text-xs text-[#B0AEAA] space-y-1">
                        <p>
                            {getDayName(aula.dia_semana ?? 0)}, {dados.aula.hora_inicio}–{dados.aula.hora_fim} · Semana de {formatDate(dados.aula.semana)}
                        </p>
                        <p>
              <span className="text-[#F2F2F2] font-semibold">
                {participantes.length}
                  {limite !== null ? `/${limite}` : ""} inscritos
              </span>
                            {" · "}
                            <span className="text-[#22C55E] font-semibold">{presentes} presentes esta semana</span>
                        </p>
                        {!jaComecou && <p className="text-[#F59E0B]">A presença só pode ser marcada depois de a aula começar nesta semana.</p>}
                    </div>

                    {participantes.length === 0 ? (
                        <p className="text-[#B0AEAA] text-sm text-center py-4">Ainda não há membros inscritos nesta aula.</p>
                    ) : (
                        <ul className="divide-y divide-[#4A4A4A]">
                            {participantes.map((p) => (
                                <li key={p.membro_id} className="flex items-center gap-3 py-2.5">
                                    {p.foto_url ? (
                                        <img src={p.foto_url} alt={p.nome} className="w-8 h-8 rounded-[4px] object-cover shrink-0" />
                                    ) : (
                                        <div className="w-8 h-8 rounded-[4px] bg-[#FF6B00] flex items-center justify-center text-white font-semibold text-xs shrink-0">{getInitials(p.nome)}</div>
                                    )}
                                    <span className="flex-1 min-w-0 text-[#F2F2F2] text-sm truncate">{p.nome}</span>
                                    <button
                                        onClick={() => alternarPresenca(p.membro_id, !p.presente)}
                                        disabled={ocupado === p.membro_id || (!p.presente && !jaComecou)}
                                        aria-pressed={p.presente}
                                        aria-label={`${p.presente ? "Desmarcar presença de" : "Marcar presença de"} ${p.nome}`}
                                        className={`px-2.5 py-1 text-xs font-medium rounded-md disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-all ${
                                            p.presente
                                                ? "bg-[rgba(34,197,94,0.2)] text-[#22C55E] hover:bg-[rgba(34,197,94,0.3)]"
                                                : "bg-[#404040] text-[#B0AEAA] hover:text-[#F2F2F2]"
                                        }`}
                                    >
                                        {p.presente ? "Presente" : "Marcar presente"}
                                    </button>
                                    <button
                                        onClick={() => remover(p.membro_id, p.nome)}
                                        disabled={ocupado === p.membro_id}
                                        aria-label={`Remover ${p.nome} da aula`}
                                        className="text-[#EF4444] text-xs hover:underline disabled:opacity-50 cursor-pointer"
                                    >
                                        Remover
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    <div className="border-t border-[#4A4A4A] pt-4">
                        <label htmlFor="inscrever-membro" className="block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5">
                            Inscrever membro
                        </label>
                        {cheia ? (
                            <p className="text-[#F59E0B] text-sm">A aula está cheia ({limite} vagas).</p>
                        ) : (
                            <div className="flex gap-2">
                                <select
                                    id="inscrever-membro"
                                    value={novoMembro}
                                    onChange={(e) => setNovoMembro(e.target.value)}
                                    className="flex-1 min-w-0 bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00] cursor-pointer"
                                >
                                    <option value="">{membros === null ? "Carregando..." : disponiveis.length === 0 ? "Não há mais membros ativos" : "Selecionar membro"}</option>
                                    {disponiveis.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.nome}
                                        </option>
                                    ))}
                                </select>
                                <button
                                    onClick={inscrever}
                                    disabled={ocupado === "inscrever"}
                                    className="px-4 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 cursor-pointer"
                                >
                                    {ocupado === "inscrever" ? "A inscrever..." : "Inscrever"}
                                </button>
                            </div>
                        )}
                    </div>
                </>
            )}
        </Modal>
    );
}