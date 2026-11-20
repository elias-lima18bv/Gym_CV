import { useState } from "react";
import { toast } from "sonner";
import Modal from "@/components/Modal";
import { api } from "@/services/api";
import type { Fatura } from "@/services/api";
import { formatCVE, formatDate } from "@/lib/utils";
import { METODOS_PAGAMENTO } from "@/lib/pagamentos";

// Confirma o recebimento de uma fatura: o valor é o da fatura, só se escolhe o método de pagamento
export default function PagarFaturaModal({ fatura, onClose, onSuccess }: { fatura: Fatura; onClose: () => void; onSuccess: () => void }) {
    const [metodo, setMetodo] = useState("");
    const [erro, setErro] = useState("");
    const [saving, setSaving] = useState(false);

    const confirmar = async () => {
        if (!metodo) {
            setErro("Escolha o método de pagamento");
            return;
        }
        setSaving(true);
        try {
            await api.pagarFatura(fatura.id, metodo);
            toast.success(`Pagamento de ${formatCVE(fatura.valor)} registado!`);
            onSuccess();
        } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : "Erro ao registar o pagamento");
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            titulo="Registar pagamento"
            onClose={onClose}
            rodape={
                <>
                    <button onClick={onClose} className="px-4 py-2.5 border border-[#4A4A4A] rounded-md text-sm font-medium text-[#B0AEAA] hover:text-[#F2F2F2] hover:bg-[#404040] transition-all cursor-pointer">
                        Cancelar
                    </button>
                    <button
                        onClick={confirmar}
                        disabled={saving}
                        className="px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold hover:brightness-110 disabled:opacity-50 transition-all cursor-pointer"
                    >
                        {saving ? "A registar..." : "Confirmar pagamento"}
                    </button>
                </>
            }
        >
            <div className="bg-[#2B2B2B] rounded-lg p-3">
                <p className="text-[#F2F2F2] text-sm font-medium">{fatura.nome}</p>
                <p className="text-[#B0AEAA] text-xs">{fatura.descricao}</p>
                <p className="text-[#F59E0B] text-lg font-semibold font-mono-cve mt-2">{formatCVE(fatura.valor)}</p>
                <p className={`text-xs mt-1 ${fatura.estado === "atrasada" ? "text-[#EF4444]" : "text-[#B0AEAA]"}`}>
                    Vencimento: {formatDate(fatura.data_vencimento)}
                    {fatura.estado === "atrasada" ? " (em atraso)" : ""}
                </p>
            </div>
            <div>
                <label htmlFor="pf-metodo" className="block text-xs font-semibold text-[#B0AEAA] uppercase mb-1.5">Método de pagamento *</label>
                <select
                    id="pf-metodo"
                    value={metodo}
                    onChange={(e) => {
                        setMetodo(e.target.value);
                        setErro("");
                    }}
                    className="w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00] cursor-pointer"
                >
                    <option value="">Selecionar método</option>
                    {METODOS_PAGAMENTO.map((m) => (
                        <option key={m.value} value={m.value}>
                            {m.label}
                        </option>
                    ))}
                </select>
                {erro && <p className="text-red-500 text-xs mt-1">{erro}</p>}
            </div>
        </Modal>
    );
}