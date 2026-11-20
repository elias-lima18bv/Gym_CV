import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";

type Erros = Partial<Record<"atual" | "nova" | "confirmar" | "servidor", string>>;

const inputClass =
    "w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 pr-10 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00]";
const labelClass = "block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5";

// Mesmas regras do servidor (que é quem decide): 8 a 72 caracteres, com letra e número, diferente da atual
export function validarSenhaNova(atual: string, nova: string): string | null {
    if (nova.length < 8) return "Use pelo menos 8 caracteres";
    if (nova.length > 72) return "Máximo de 72 caracteres";
    if (!/[A-Za-z]/.test(nova) || !/\d/.test(nova)) return "Use pelo menos uma letra e um número";
    if (nova === atual) return "A nova palavra-passe tem de ser diferente da atual";
    return null;
}

function Campo({
                   id,
                   rotulo,
                   valor,
                   onChange,
                   autoComplete,
                   erro,
               }: {
    id: string;
    rotulo: string;
    valor: string;
    onChange: (v: string) => void;
    autoComplete: string;
    erro?: string;
}) {
    const [ver, setVer] = useState(false);
    return (
        <div>
            <label htmlFor={id} className={labelClass}>
                {rotulo}
            </label>
            <div className="relative">
                <input id={id} type={ver ? "text" : "password"} value={valor} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} className={inputClass} />
                <button
                    type="button"
                    onClick={() => setVer((v) => !v)}
                    aria-label={ver ? `Esconder ${rotulo.toLowerCase()}` : `Mostrar ${rotulo.toLowerCase()}`}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#B0AEAA] hover:text-[#F2F2F2] cursor-pointer"
                >
                    {ver ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
            </div>
            {erro && <p className="text-red-500 text-xs mt-1">{erro}</p>}
        </div>
    );
}

export default function AlterarSenhaModal({ onClose }: { onClose: () => void }) {
    const [atual, setAtual] = useState("");
    const [nova, setNova] = useState("");
    const [confirmar, setConfirmar] = useState("");
    const [erros, setErros] = useState<Erros>({});
    const [saving, setSaving] = useState(false);

    const guardar = async () => {
        const novos: Erros = {};
        if (!atual) novos.atual = "Indique a palavra-passe atual";
        const erroNova = validarSenhaNova(atual, nova);
        if (erroNova) novos.nova = erroNova;
        else if (confirmar !== nova) novos.confirmar = "As palavras-passe não coincidem";
        setErros(novos);
        if (Object.keys(novos).length > 0) return;

        setSaving(true);
        try {
            await api.alterarSenha(atual, nova);
            toast.success("Palavra-passe alterada!");
            onClose();
        } catch (err: unknown) {
            const mensagem = err instanceof Error ? err.message : "Erro ao alterar a palavra-passe";
            // "atual incorreta" fica junto do campo; o resto aparece por baixo do formulário
            setErros(/atual/i.test(mensagem) ? { atual: mensagem } : { servidor: mensagem });
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            titulo="Alterar palavra-passe"
            onClose={onClose}
            rodape={
                <>
                    <button onClick={onClose} className="px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] hover:text-[#F2F2F2] hover:bg-[#404040] transition-all cursor-pointer">
                        Cancelar
                    </button>
                    <button
                        onClick={guardar}
                        disabled={saving}
                        className="px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
                    >
                        {saving ? "A guardar..." : "Guardar"}
                    </button>
                </>
            }
        >
            <form
                className="space-y-4"
                onSubmit={(e) => {
                    e.preventDefault();
                    guardar();
                }}
            >
                <Campo id="senha-atual" rotulo="Palavra-passe atual" valor={atual} onChange={setAtual} autoComplete="current-password" erro={erros.atual} />
                <Campo id="senha-nova" rotulo="Nova palavra-passe" valor={nova} onChange={setNova} autoComplete="new-password" erro={erros.nova} />
                <Campo id="senha-confirmar" rotulo="Repetir nova palavra-passe" valor={confirmar} onChange={setConfirmar} autoComplete="new-password" erro={erros.confirmar} />
                <p className="text-[#B0AEAA] text-xs">Pelo menos 8 caracteres, com uma letra e um número.</p>
                {erros.servidor && <p className="text-red-500 text-sm">{erros.servidor}</p>}
                <button type="submit" className="hidden" tabIndex={-1} aria-hidden="true" />
            </form>
        </Modal>
    );
}