import { useEffect, useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";
import { paraIso } from "@/lib/calendario";

interface MembroOpcao {
    id: number;
    nome: string;
    status: string;
}

type Erros = Partial<Record<"membro" | "valor" | "vencimento", string>>;

const inputClass =
    "w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00] min-w-0 max-w-full appearance-none";
const labelClass = "block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5";

function FieldError({ message }: { message?: string }) {
    if (!message) return null;
    return <p className="text-red-500 text-xs mt-1">{message}</p>;
}

// Cria uma fatura por pagar (fica "pendente" e passa a "atrasada" sozinha depois do vencimento)
export default function NovaFaturaModal({ onClose, onSuccess }: { onClose: () => void; onSuccess: () => void }) {
    const [membros, setMembros] = useState<MembroOpcao[] | null>(null);
    const [erroCarga, setErroCarga] = useState(false);
    const [membroId, setMembroId] = useState("");
    const [valor, setValor] = useState("");
    const [vencimento, setVencimento] = useState(() => paraIso(new Date()));
    const [descricao, setDescricao] = useState("");
    const [erros, setErros] = useState<Erros>({});
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        let cancelado = false;
        api
            .getMembrosOpcoes()
            .then((lista) => {
                if (!cancelado) setMembros(lista);
            })
            .catch((err: unknown) => {
                if (cancelado) return;
                setMembros([]);
                setErroCarga(true);
                toast.error(err instanceof Error ? err.message : "Erro ao carregar os membros");
            });
        return () => {
            cancelado = true;
        };
    }, []);

    const confirmar = async () => {
        const novos: Erros = {};
        const valorNumerico = Number(valor.replace(",", "."));
        if (!membroId) novos.membro = "Escolha o membro";
        if (!valor.trim() || !Number.isFinite(valorNumerico) || valorNumerico <= 0) novos.valor = "Indique um valor maior que zero";
        if (!vencimento) novos.vencimento = "Indique a data de vencimento";
        setErros(novos);
        if (Object.keys(novos).length > 0) return;

        setSaving(true);
        try {
            await api.createFatura({
                membro_id: Number(membroId),
                descricao: descricao.trim(),
                valor: valorNumerico,
                data_vencimento: vencimento,
            });
            toast.success("Fatura criada!");
            onSuccess();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Erro ao criar a fatura");
        } finally {
            setSaving(false);
        }
    };

    const ativos = (membros ?? []).filter((m) => m.status === "ativo");

    return (
        <Modal
            titulo="Nova Fatura"
            onClose={onClose}
            rodape={
                <>
                    <button onClick={onClose} className="px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] hover:text-[#F2F2F2] hover:bg-[#404040] transition-all cursor-pointer">
                        Cancelar
                    </button>
                    <button
                        onClick={confirmar}
                        disabled={saving || membros === null || erroCarga}
                        className="px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
                    >
                        {saving ? "A criar..." : "Criar Fatura"}
                    </button>
                </>
            }
        >
            {erroCarga ? (
                <p className="text-red-500 text-sm text-center py-6">Não foi possível carregar os membros. Feche a janela e tente outra vez.</p>
            ) : (
                <>
                    <div>
                        <label className={labelClass} htmlFor="nf-membro">Membro *</label>
                        <select id="nf-membro" value={membroId} onChange={(e) => setMembroId(e.target.value)} className={`${inputClass} cursor-pointer`}>
                            <option value="">{membros === null ? "Carregando..." : "Selecionar membro"}</option>
                            {ativos.map((m) => (
                                <option key={m.id} value={m.id}>
                                    {m.nome}
                                </option>
                            ))}
                        </select>
                        <FieldError message={erros.membro} />
                    </div>
                    <div>
                        <label className={labelClass} htmlFor="nf-valor">Valor (CVE) *</label>
                        <input id="nf-valor" type="number" min="0" step="0.01" value={valor} onChange={(e) => setValor(e.target.value)} placeholder="3500" className={`${inputClass} font-mono-cve`} />
                        <FieldError message={erros.valor} />
                    </div>
                    <div>
                        <label className={labelClass} htmlFor="nf-venc">Data de vencimento *</label>
                        <input id="nf-venc" type="date" value={vencimento} onChange={(e) => setVencimento(e.target.value)} className={inputClass} />
                        <FieldError message={erros.vencimento} />
                    </div>
                    <div>
                        <label className={labelClass} htmlFor="nf-desc">Descrição</label>
                        <input id="nf-desc" type="text" value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Ex: Mensalidade Junho (vazio = Mensalidade)" className={inputClass} />
                    </div>
                </>
            )}
        </Modal>
    );
}