import { useEffect, useState } from "react";
import { CalendarCheck, CalendarClock, CalendarPlus, Percent, Users } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/services/api";
import type { PainelTreinadorDados } from "@/services/api";
import { formatDate, formatTime, getInitials } from "@/lib/utils";
import { rotuloTipo } from "@/lib/sessoes";
import NovaSessaoModal from "@/components/NovaSessaoModal";
import { useAcessos } from "@/hooks/useAcessos";

// O painel do personal trainer: só os SEUS atletas, sessões e aulas. Não mostra finanças nem números do ginásio todo
// (o servidor também não os dá: GET /api/dashboard/treinador devolve só o que é dele).
export default function PainelTreinador() {
    const { pode } = useAcessos();
    const podeAgendar = pode("sessoes.gerir");
    const [dados, setDados] = useState<PainelTreinadorDados | null>(null);
    const [erro, setErro] = useState(false);
    const [modal, setModal] = useState(false);
    const [refreshKey, setRefreshKey] = useState(0);

    useEffect(() => {
        let cancelado = false;
        api
            .getDashboardTreinador()
            .then((d) => {
                if (cancelado) return;
                setDados(d);
                setErro(false);
            })
            .catch((err: unknown) => {
                if (cancelado) return;
                setErro(true);
                toast.error(err instanceof Error ? err.message : "Erro ao carregar o painel");
            });
        return () => {
            cancelado = true;
        };
    }, [refreshKey]);

    const vazio = erro ? "Não foi possível carregar os dados" : "Carregando...";

    return (
        <div className="p-4 lg:p-6 space-y-5 animate-fade-in">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <Cartao icone={<Users size={22} className="text-[#FF6B00]" />} rotulo="Os meus atletas" valor={dados ? String(dados.totalAtletas) : "—"} nota="Sessão nos últimos 90 dias ou inscritos nas minhas aulas" />
                <Cartao icone={<CalendarCheck size={22} className="text-[#3B82F6]" />} rotulo="Sessões hoje" valor={dados ? String(dados.sessoesHoje) : "—"} nota={dados ? `${dados.agendadasSemana} por fazer esta semana` : undefined} />
                <Cartao icone={<CalendarClock size={22} className="text-[#22C55E]" />} rotulo="Concluídas no mês" valor={dados ? String(dados.concluidasMes) : "—"} nota={dados ? `${dados.faltasMes} falta${dados.faltasMes === 1 ? "" : "s"} no mês` : undefined} />
                <Cartao
                    icone={<Percent size={22} className="text-[#F59E0B]" />}
                    rotulo="Assiduidade do mês"
                    valor={dados ? (dados.assiduidadeMes === null ? "—" : `${dados.assiduidadeMes}%`) : "—"}
                    nota={dados && dados.assiduidadeMes === null ? "Ainda sem sessões terminadas" : "Concluídas sobre concluídas + faltas"}
                />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <Caixa titulo="Próximas sessões">
                    {!dados ? (
                        <Vazio texto={vazio} />
                    ) : dados.proximasSessoes.length === 0 ? (
                        <Vazio texto="Não tem sessões agendadas" />
                    ) : (
                        dados.proximasSessoes.map((s, i) => (
                            <Linha key={s.id} ultima={i === dados.proximasSessoes.length - 1} nome={s.atleta} foto={s.foto_url} detalhe={`${rotuloTipo(s.tipo_treino)} · ${s.duracao_min} min`} direita={`${formatDate(s.data)} ${s.hora}`} />
                        ))
                    )}
                </Caixa>

                <Caixa titulo="As minhas aulas de hoje">
                    {!dados ? (
                        <Vazio texto={vazio} />
                    ) : dados.aulasHoje.length === 0 ? (
                        <Vazio texto="Hoje não tem aulas" />
                    ) : (
                        dados.aulasHoje.map((a, i) => (
                            <div key={a.id} className={`flex items-center gap-3 py-2.5 ${i < dados.aulasHoje.length - 1 ? "border-b border-[#4A4A4A]" : ""}`}>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[#F2F2F2] text-sm font-medium truncate">{a.nome}</p>
                                    <p className="text-[#B0AEAA] text-xs">
                                        {a.hora_inicio} - {a.hora_fim}
                                    </p>
                                </div>
                                <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full ${a.inscritos >= a.capacidade_max ? "bg-[rgba(239,68,68,0.15)] text-[#EF4444]" : "bg-[#404040] text-[#B0AEAA]"}`}>
                  {a.inscritos}/{a.capacidade_max} inscritos
                </span>
                            </div>
                        ))
                    )}
                </Caixa>
            </div>

            <Caixa titulo="Atividade de hoje dos meus atletas">
                {!dados ? (
                    <Vazio texto={vazio} />
                ) : dados.atividadeRecente.length === 0 ? (
                    <Vazio texto="Nenhum dos seus atletas fez check-in hoje" />
                ) : (
                    dados.atividadeRecente.map((a, i) => (
                        <Linha key={a.id} ultima={i === dados.atividadeRecente.length - 1} nome={a.nome} foto={a.foto_url} detalhe={`${a.tipo === "saida" ? "Saída" : "Entrada"} via ${a.metodo === "qr_code" ? "QR" : "PIN"}`} direita={formatTime(a.data_hora)} />
                    ))
                )}
            </Caixa>

            {podeAgendar && (
                <button
                    onClick={() => setModal(true)}
                    className="text-left w-full sm:w-auto sm:min-w-[320px] bg-[#353535] border border-[#4A4A4A] rounded-xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[rgba(255,107,0,0.2)] hover:shadow-lg cursor-pointer group"
                >
                    <div className="mb-3 group-hover:scale-105 transition-transform">
                        <CalendarPlus size={28} className="text-[#3B82F6]" />
                    </div>
                    <h4 className="text-[#F2F2F2] font-semibold mb-1">Nova Sessão</h4>
                    <p className="text-[#B0AEAA] text-sm">Agenda uma sessão de treino com um atleta</p>
                </button>
            )}

            {modal && (
                <NovaSessaoModal
                    onClose={() => {
                        setModal(false);
                        setRefreshKey((k) => k + 1); // pode ter agendado, concluído ou cancelado sessões
                    }}
                />
            )}
        </div>
    );
}

function Cartao({ icone, rotulo, valor, nota }: { icone: React.ReactNode; rotulo: string; valor: string; nota?: string }) {
    return (
        <div className="bg-[#353535] border border-[#4A4A4A] rounded-xl p-4 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg hover:border-[rgba(255,107,0,0.3)]">
            <div className="mb-2">{icone}</div>
            <p className="text-[#B0AEAA] text-xs uppercase font-medium tracking-wide mb-1">{rotulo}</p>
            <p className="text-2xl lg:text-3xl font-bold text-[#F2F2F2] font-mono-cve">{valor}</p>
            {nota && <p className="text-[#B0AEAA] text-xs mt-1">{nota}</p>}
        </div>
    );
}

function Caixa({ titulo, children }: { titulo: string; children: React.ReactNode }) {
    return (
        <div className="bg-[#353535] border border-[#4A4A4A] rounded-xl p-5">
            <h3 className="text-[#F2F2F2] font-semibold mb-4">{titulo}</h3>
            <div>{children}</div>
        </div>
    );
}

function Vazio({ texto }: { texto: string }) {
    return (
        <div className="text-center py-8">
            <p className="text-[#B0AEAA] text-sm">{texto}</p>
        </div>
    );
}

function Linha({ nome, foto, detalhe, direita, ultima }: { nome: string; foto: string | null; detalhe: string; direita: string; ultima: boolean }) {
    return (
        <div className={`flex items-center gap-3 py-2.5 ${ultima ? "" : "border-b border-[#4A4A4A]"}`}>
            {foto ? (
                <img src={foto} alt={nome} className="w-8 h-8 rounded-[4px] object-cover shrink-0" />
            ) : (
                <div className="w-8 h-8 rounded-[4px] bg-[#FF6B00] flex items-center justify-center text-white font-semibold text-xs shrink-0">{getInitials(nome)}</div>
            )}
            <div className="flex-1 min-w-0">
                <p className="text-[#F2F2F2] text-sm truncate">{nome}</p>
                <p className="text-[#B0AEAA] text-xs">{detalhe}</p>
            </div>
            <span className="text-[#B0AEAA] text-xs shrink-0 font-mono-cve">{direita}</span>
        </div>
    );
}