// Os "value" são exatamente os aceites pela base de dados (restrição aulas_tipo_check)
// e pelo backend (server/src/routes/aulas.js). Se mudares um, muda os três.
// As cores dos 5 primeiros são as que a grelha já usava; os outros 4 são novos.
export const TIPOS_AULA = [
    { value: "musculacao", label: "Musculação", cor: "border-l-[#FF6B00] bg-[rgba(255,107,0,0.1)]" },
    { value: "cardio", label: "Cardio", cor: "border-l-[#22C55E] bg-[rgba(34,197,94,0.1)]" },
    { value: "crossfit", label: "CrossFit", cor: "border-l-[#EF4444] bg-[rgba(239,68,68,0.1)]" },
    { value: "yoga", label: "Yoga", cor: "border-l-[#8B5CF6] bg-[rgba(139,92,246,0.1)]" },
    { value: "pilates", label: "Pilates", cor: "border-l-[#3B82F6] bg-[rgba(59,130,246,0.1)]" },
    { value: "danca", label: "Dança", cor: "border-l-[#F59E0B] bg-[rgba(245,158,11,0.1)]" },
    { value: "spinning", label: "Spinning", cor: "border-l-[#14B8A6] bg-[rgba(20,184,166,0.1)]" },
    { value: "funcional", label: "Funcional", cor: "border-l-[#EC4899] bg-[rgba(236,72,153,0.1)]" },
    { value: "outro", label: "Outro", cor: "border-l-[#B0AEAA] bg-[rgba(176,174,170,0.1)]" },
];

const COR_POR_OMISSAO = "border-l-[#B0AEAA] bg-[rgba(176,174,170,0.1)]";

export function rotuloTipoAula(valor: string): string {
    return TIPOS_AULA.find((t) => t.value === valor)?.label ?? valor;
}

export function corTipoAula(valor: string): string {
    return TIPOS_AULA.find((t) => t.value === valor)?.cor ?? COR_POR_OMISSAO;
}