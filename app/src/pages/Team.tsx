import { useEffect, useState, type ElementType } from "react";
import { Copy, Dumbbell, Mail, Phone, Shield, UserCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";
import type { MembroEquipa, PerfilEquipa } from "@/services/api";
import { getInitials } from "@/lib/utils";
import { useAcessos } from "@/hooks/useAcessos";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ConfigFuncao {
  label: string;
  icon: ElementType;
  color: string;
}

// Como se mostra cada função (perfil) da base de dados: nome, ícone e cor.
// As chaves são os ids da tabela "perfis".
const FUNCOES: Record<number, ConfigFuncao> = {
  1: { label: "Administrador", icon: Shield, color: "#FF6B00" },
  2: { label: "Gestor Regional", icon: Shield, color: "#06B6D4" },
  3: { label: "Gerente", icon: UserCheck, color: "#3B82F6" },
  4: { label: "Rececionista", icon: Mail, color: "#8B5CF6" },
  5: { label: "Treinador", icon: Dumbbell, color: "#22C55E" },
  6: { label: "Nutricionista", icon: UserCheck, color: "#F59E0B" },
};

const SEM_FUNCAO: ConfigFuncao = { label: "Sem função", icon: UserCheck, color: "#B0AEAA" };

// perfilNome: usado se aparecer um perfil novo que ainda não está na tabela acima
function funcaoDe(perfilId: number | null, perfilNome?: string | null): ConfigFuncao {
  if (perfilId === null) return SEM_FUNCAO;
  return FUNCOES[perfilId] ?? { ...SEM_FUNCAO, label: perfilNome ? perfilNome.replace(/_/g, " ") : SEM_FUNCAO.label };
}

const inputClass =
    "w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00]";
const labelClass = "block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5";
const botaoSecundario =
    "px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] cursor-pointer hover:bg-[#404040]";
const botaoPrimario =
    "px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold cursor-pointer hover:brightness-110 disabled:opacity-50";

type Janela =
    | { tipo: "novo" }
    | { tipo: "funcao"; pessoa: MembroEquipa }
    | { tipo: "senha"; nome: string; senha: string; reposta: boolean }
    | null;

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-red-500 text-xs mt-1">{message}</p>;
}

// Botões para escolher a função (como os que a página já tinha)
function EscolhaDeFuncao({ perfis, valor, onChange }: { perfis: PerfilEquipa[]; valor: number | null; onChange: (id: number) => void }) {
  return (
      <div className="grid grid-cols-2 gap-2">
        {perfis.map((p) => {
          const cfg = funcaoDe(p.id, p.nome);
          return (
              <button
                  key={p.id}
                  type="button"
                  onClick={() => onChange(p.id)}
                  className={`flex items-center gap-2 p-2.5 rounded-md text-xs font-medium transition-all cursor-pointer border ${
                      valor === p.id ? "border-[#FF6B00] bg-[rgba(255,107,0,0.1)] text-[#FF6B00]" : "border-[#4A4A4A] bg-[#2B2B2B] text-[#B0AEAA]"
                  }`}
              >
                <cfg.icon size={14} />
                {cfg.label}
              </button>
          );
        })}
      </div>
  );
}

export default function Team() {
  const { pode } = useAcessos();
  const podeGerir = pode("equipa.gerir");

  const [equipa, setEquipa] = useState<MembroEquipa[] | null>(null);
  const [perfis, setPerfis] = useState<PerfilEquipa[]>([]);
  const [erroCarga, setErroCarga] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [janela, setJanela] = useState<Janela>(null);

  // Formulário "Adicionar"
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [telefone, setTelefone] = useState("");
  const [perfilId, setPerfilId] = useState<number | null>(null);
  const [erros, setErros] = useState<Partial<Record<"nome" | "email" | "telefone" | "funcao", string>>>({});
  const [erroGeral, setErroGeral] = useState("");
  const [saving, setSaving] = useState(false);
  const [acaoEmCurso, setAcaoEmCurso] = useState<number | null>(null);

  useEffect(() => {
    let cancelado = false;
    api
        .getEquipa()
        .then((lista) => {
          if (cancelado) return;
          setEquipa(lista);
          setErroCarga(false);
        })
        .catch((err: unknown) => {
          if (cancelado) return;
          setErroCarga(true);
          toast.error(err instanceof Error ? err.message : "Erro ao carregar a equipa");
        });
    return () => {
      cancelado = true;
    };
  }, [refreshKey]);

  // As funções que se podem atribuir (só para quem gere a equipa)
  useEffect(() => {
    if (!podeGerir) return;
    let cancelado = false;
    api
        .getPerfisEquipa()
        .then((lista) => {
          if (!cancelado) setPerfis(lista);
        })
        .catch(() => {
          if (!cancelado) setPerfis([]);
        });
    return () => {
      cancelado = true;
    };
  }, [podeGerir]);

  const abrirNovo = () => {
    setNome("");
    setEmail("");
    setTelefone("");
    setPerfilId(null);
    setErros({});
    setErroGeral("");
    setJanela({ tipo: "novo" });
  };

  const adicionar = async () => {
    const novos: typeof erros = {};
    if (nome.trim().length < 3 || nome.trim().length > 100) novos.nome = "O nome deve ter entre 3 e 100 caracteres";
    if (!EMAIL_REGEX.test(email.trim())) novos.email = "Email inválido";
    if (telefone.trim().length > 20) novos.telefone = "O telefone pode ter no máximo 20 caracteres";
    if (perfilId === null) novos.funcao = "Escolha a função";
    setErros(novos);
    setErroGeral("");
    if (Object.keys(novos).length > 0 || perfilId === null) return;

    setSaving(true);
    try {
      const resultado = await api.createEquipa({ nome: nome.trim(), email: email.trim(), telefone: telefone.trim(), perfil_id: perfilId });
      setJanela({ tipo: "senha", nome: resultado.nome, senha: resultado.senha_temporaria, reposta: false });
      setRefreshKey((k) => k + 1);
    } catch (err) {
      // Ex.: "Email já cadastrado"
      const mensagem = err instanceof Error ? err.message : "Erro ao adicionar à equipa";
      setErroGeral(mensagem);
      toast.error(mensagem);
    } finally {
      setSaving(false);
    }
  };

  const executar = async (pessoa: MembroEquipa, acao: () => Promise<void>) => {
    setAcaoEmCurso(pessoa.id);
    try {
      await acao();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar a pessoa");
    } finally {
      setAcaoEmCurso(null);
    }
  };

  const alternarEstado = async (pessoa: MembroEquipa) => {
    const desativar = pessoa.status === "ativo";
    if (desativar) {
      const pendentes = [
        pessoa.aulas_ativas > 0 ? `${pessoa.aulas_ativas} ${pessoa.aulas_ativas === 1 ? "aula" : "aulas"}` : "",
        pessoa.sessoes_por_dar > 0 ? `${pessoa.sessoes_por_dar} ${pessoa.sessoes_por_dar === 1 ? "sessão" : "sessões"} por dar` : "",
      ].filter(Boolean);
      const aviso = pendentes.length > 0 ? ` Tem ${pendentes.join(" e ")}, que ficam sem treinador ativo.` : "";
      if (!window.confirm(`Desativar ${pessoa.nome}? Deixa de poder entrar no sistema.${aviso}`)) return;
    }
    await executar(pessoa, async () => {
      await api.updateEquipa(pessoa.id, { status: desativar ? "inativo" : "ativo" });
      toast.success(desativar ? "Pessoa desativada" : "Pessoa ativada");
      setRefreshKey((k) => k + 1);
    });
  };

  const reporSenha = async (pessoa: MembroEquipa) => {
    if (!window.confirm(`Gerar uma nova palavra-passe temporária para ${pessoa.nome}? A atual deixa de funcionar.`)) return;
    await executar(pessoa, async () => {
      const resultado = await api.reporSenhaEquipa(pessoa.id);
      setJanela({ tipo: "senha", nome: resultado.nome, senha: resultado.senha_temporaria, reposta: true });
    });
  };

  const guardarFuncao = async (pessoa: MembroEquipa) => {
    if (perfilId === null || perfilId === pessoa.perfil_id) {
      setJanela(null);
      return;
    }
    setSaving(true);
    try {
      await api.updateEquipa(pessoa.id, { perfil_id: perfilId });
      toast.success("Função atualizada");
      setJanela(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setErroGeral(err instanceof Error ? err.message : "Erro ao atualizar a função");
    } finally {
      setSaving(false);
    }
  };

  const copiar = async (senha: string) => {
    try {
      await navigator.clipboard.writeText(senha);
      toast.success("Palavra-passe copiada");
    } catch {
      toast.error("Não foi possível copiar. Escreva-a à mão.");
    }
  };

  const total = equipa?.length ?? 0;

  return (
      <div className="p-4 lg:p-6 animate-fade-in">
        <div className="flex justify-between items-center mb-5">
          <p className="text-[#B0AEAA] text-sm">
            {equipa === null ? "Carregando..." : `${total} ${total === 1 ? "pessoa" : "pessoas"} na equipa`}
          </p>
          {podeGerir && (
              <button
                  onClick={abrirNovo}
                  disabled={perfis.length === 0}
                  title={perfis.length === 0 ? "Não tem permissão para atribuir nenhuma função" : undefined}
                  className="flex items-center gap-2 px-4 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold uppercase tracking-wide hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <UserPlus size={16} />
                <span className="hidden sm:inline">Adicionar</span>
              </button>
          )}
        </div>

        {erroCarga && equipa === null ? (
            <p className="text-red-500 text-sm text-center py-10">Não foi possível carregar a equipa. Recarregue a página e tente outra vez.</p>
        ) : equipa !== null && equipa.length === 0 ? (
            <p className="text-[#B0AEAA] text-sm text-center py-10">Ainda não há ninguém na equipa.</p>
        ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {(equipa ?? []).map((pessoa) => {
                const config = funcaoDe(pessoa.perfil_id, pessoa.perfil_nome);
                const RoleIcon = config.icon;
                const ativo = pessoa.status === "ativo";
                const ocupada = acaoEmCurso === pessoa.id;
                return (
                    <div key={pessoa.id} className="bg-[#353535] border border-[#4A4A4A] rounded-xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-[rgba(255,107,0,0.2)]">
                      <div className="flex items-start justify-between mb-4">
                        {pessoa.foto_url ? (
                            <img src={pessoa.foto_url} alt={pessoa.nome} className="w-14 h-14 rounded-[4px] object-cover" />
                        ) : (
                            <div className="w-14 h-14 rounded-[4px] flex items-center justify-center text-white font-bold text-lg" style={{ backgroundColor: config.color }}>
                              {getInitials(pessoa.nome)}
                            </div>
                        )}
                        <span className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded-full ${ativo ? "bg-[rgba(34,197,94,0.15)] text-[#22C55E]" : "bg-[rgba(239,68,68,0.15)] text-[#EF4444]"}`}>
                    {ativo ? "Ativo" : "Inativo"}
                  </span>
                      </div>

                      <h3 className="text-[#F2F2F2] font-semibold text-lg mb-0.5">
                        {pessoa.nome}
                        {pessoa.e_voce && <span className="ml-2 text-xs font-normal text-[#B0AEAA]">(você)</span>}
                      </h3>
                      <div className="flex items-center gap-1.5 mb-3">
                        <RoleIcon size={12} style={{ color: config.color }} />
                        <span className="text-sm" style={{ color: config.color }}>{config.label}</span>
                      </div>

                      <div className="space-y-1.5 mb-4">
                        <div className="flex items-center gap-2 text-[#B0AEAA] text-xs">
                          <Mail size={12} />
                          <span className="truncate">{pessoa.email}</span>
                        </div>
                        {pessoa.telefone && (
                            <div className="flex items-center gap-2 text-[#B0AEAA] text-xs">
                              <Phone size={12} />
                              <span>{pessoa.telefone}</span>
                            </div>
                        )}
                        {(pessoa.aulas_ativas > 0 || pessoa.sessoes_por_dar > 0) && (
                            <p className="text-[#B0AEAA] text-xs">
                              {pessoa.aulas_ativas} {pessoa.aulas_ativas === 1 ? "aula" : "aulas"} · {pessoa.sessoes_por_dar} {pessoa.sessoes_por_dar === 1 ? "sessão" : "sessões"} por dar
                            </p>
                        )}
                      </div>

                      {podeGerir && pessoa.gerivel && (
                          <div className="flex flex-wrap gap-2 pt-3 border-t border-[#4A4A4A]">
                            <button
                                onClick={() => { setPerfilId(pessoa.perfil_id); setErroGeral(""); setJanela({ tipo: "funcao", pessoa }); }}
                                disabled={ocupada}
                                className="flex-1 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer bg-[#2B2B2B] border border-[#4A4A4A] text-[#B0AEAA] hover:text-[#F2F2F2] disabled:opacity-50"
                            >
                              Alterar função
                            </button>
                            <button
                                onClick={() => reporSenha(pessoa)}
                                disabled={ocupada}
                                className="flex-1 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer bg-[#2B2B2B] border border-[#4A4A4A] text-[#B0AEAA] hover:text-[#F2F2F2] disabled:opacity-50"
                            >
                              Repor senha
                            </button>
                            <button
                                onClick={() => alternarEstado(pessoa)}
                                disabled={ocupada}
                                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer disabled:opacity-50 ${
                                    ativo ? "text-[#EF4444] bg-[rgba(239,68,68,0.1)] hover:bg-[rgba(239,68,68,0.2)]" : "text-[#22C55E] bg-[rgba(34,197,94,0.1)] hover:bg-[rgba(34,197,94,0.2)]"
                                }`}
                            >
                              {ativo ? "Desativar" : "Ativar"}
                            </button>
                          </div>
                      )}
                    </div>
                );
              })}
            </div>
        )}

        {janela?.tipo === "novo" && (
            <Modal
                titulo="Adicionar à Equipa"
                onClose={() => setJanela(null)}
                rodape={
                  <>
                    <button onClick={() => setJanela(null)} className={botaoSecundario}>Cancelar</button>
                    <button onClick={adicionar} disabled={saving} className={botaoPrimario}>{saving ? "A guardar..." : "Adicionar"}</button>
                  </>
                }
            >
              <div>
                <label className={labelClass}>Nome *</label>
                <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} className={inputClass} placeholder="Nome completo" />
                <FieldError message={erros.nome} />
              </div>
              <div>
                <label className={labelClass}>Email *</label>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="email@ginasio.cv" />
                <FieldError message={erros.email} />
              </div>
              <div>
                <label className={labelClass}>Telefone</label>
                <input type="tel" value={telefone} onChange={(e) => setTelefone(e.target.value)} className={inputClass} placeholder="+238 XXX XXX XXX" />
                <FieldError message={erros.telefone} />
              </div>
              <div>
                <label className={labelClass}>Função *</label>
                <EscolhaDeFuncao perfis={perfis} valor={perfilId} onChange={setPerfilId} />
                <FieldError message={erros.funcao} />
              </div>
              <p className="text-[#B0AEAA] text-xs">Vai ser gerada uma palavra-passe temporária, que só lhe é mostrada uma vez.</p>
              {erroGeral && <p className="text-red-500 text-sm">{erroGeral}</p>}
            </Modal>
        )}

        {janela?.tipo === "funcao" && (
            <Modal
                titulo={`Função de ${janela.pessoa.nome}`}
                onClose={() => setJanela(null)}
                rodape={
                  <>
                    <button onClick={() => setJanela(null)} className={botaoSecundario}>Cancelar</button>
                    <button onClick={() => guardarFuncao(janela.pessoa)} disabled={saving} className={botaoPrimario}>{saving ? "A guardar..." : "Guardar"}</button>
                  </>
                }
            >
              <EscolhaDeFuncao perfis={perfis} valor={perfilId} onChange={setPerfilId} />
              <p className="text-[#B0AEAA] text-xs">A nova função aplica-se de imediato ao que a pessoa pode fazer.</p>
              {erroGeral && <p className="text-red-500 text-sm">{erroGeral}</p>}
            </Modal>
        )}

        {janela?.tipo === "senha" && (
            <Modal
                titulo={janela.reposta ? "Nova palavra-passe" : "Pessoa adicionada"}
                onClose={() => setJanela(null)}
                rodape={<button onClick={() => setJanela(null)} className={botaoPrimario}>Fechar</button>}
            >
              <p className="text-[#F2F2F2] text-sm">
                Palavra-passe temporária de <strong>{janela.nome}</strong>:
              </p>
              <div className="flex items-center gap-3 bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-4 py-3">
                <code className="flex-1 text-[#FF6B00] text-xl font-mono tracking-wider select-all">{janela.senha}</code>
                <button onClick={() => copiar(janela.senha)} aria-label="Copiar palavra-passe" className="p-1.5 text-[#B0AEAA] hover:text-[#F2F2F2] cursor-pointer">
                  <Copy size={18} />
                </button>
              </div>
              <p className="text-[#F59E0B] text-xs">
                Só é mostrada agora: não há forma de a ver outra vez. Entregue-a a {janela.nome} de forma segura. Se se perder, use &quot;Repor senha&quot;.
              </p>
            </Modal>
        )}
      </div>
  );
}