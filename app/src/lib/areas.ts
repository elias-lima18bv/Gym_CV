import { Activity, Dumbbell, Flame, Heart, Sparkles, Swords } from "lucide-react";
import type { ElementType } from "react";
import type { EstadoArea } from "@/services/api";

// Os "value" são os nomes de ícone que o backend aceita (server/src/routes/areas.js). Se mudares um, muda os dois.
export const ICONES_AREA: { value: string; label: string; Icon: ElementType }[] = [
    { value: "Dumbbell", label: "Pesos", Icon: Dumbbell },
    { value: "Heart", label: "Cardio", Icon: Heart },
    { value: "Flame", label: "Funcional", Icon: Flame },
    { value: "Sparkles", label: "Mente e corpo", Icon: Sparkles },
    { value: "Activity", label: "Atividade", Icon: Activity },
    { value: "Swords", label: "Lutas", Icon: Swords },
];

export function iconeDaArea(valor: string): ElementType {
    return ICONES_AREA.find((i) => i.value === valor)?.Icon ?? Dumbbell;
}

// Têm de ser iguais à restrição gym_areas_status_check da base de dados
export const ESTADOS_AREA: { value: EstadoArea; label: string }[] = [
    { value: "ativo", label: "Aberta" },
    { value: "manutencao", label: "Em manutenção" },
    { value: "inativo", label: "Fechada" },
];

export function rotuloEstadoArea(valor: string): string {
    return ESTADOS_AREA.find((e) => e.value === valor)?.label ?? valor;
}