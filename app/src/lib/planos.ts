import type { CicloPlano, PlanoGestao } from "@/services/api";

// Mensal, trimestral e anual = 30, 90 e 365 dias (o servidor decide pela duração)
export const CICLOS_PLANO: { value: CicloPlano; label: string; sufixo: string }[] = [
    { value: "mensal", label: "Mensal", sufixo: "mês" },
    { value: "trimestral", label: "Trimestral", sufixo: "trimestre" },
    { value: "anual", label: "Anual", sufixo: "ano" },
];

export const CORES_PLANO = ["#FF6B00", "#3B82F6", "#22C55E", "#EF4444", "#8B5CF6", "#F59E0B", "#EC4899", "#14B8A6"];

export function rotuloCiclo(plano: Pick<PlanoGestao, "ciclo" | "duracao_dias">): string {
    return CICLOS_PLANO.find((c) => c.value === plano.ciclo)?.label ?? `${plano.duracao_dias} dias`;
}

export function sufixoCiclo(plano: Pick<PlanoGestao, "ciclo" | "duracao_dias">): string {
    return CICLOS_PLANO.find((c) => c.value === plano.ciclo)?.sufixo ?? `${plano.duracao_dias} dias`;
}