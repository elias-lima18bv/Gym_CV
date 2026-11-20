import type { Page } from "@/App";

// Capacidade de que cada página do menu precisa. Os nomes vêm do backend (server/src/utils/permissoes.js),
// que os devolve no login em user.capacidades. Mostrar ou esconder é só comodidade: quem decide
// de verdade o que se pode fazer é o servidor.
// (uma lista = basta ter uma delas)
export const CAPACIDADE_DA_PAGINA: Record<Page, string | string[]> = {
    // dashboard.ver = painel geral do ginásio; dashboard.proprio = painel do treinador (só os seus atletas)
    dashboard: ["dashboard.ver", "dashboard.proprio"],
    members: "membros.ver",
    areas: "configuracoes.ver",
    checkin: "checkin.registar",
    team: "equipa.ver",
    schedule: "aulas.ver",
    plandesigner: "planos.gerir",
    billing: "pagamentos.ver",
    onboarding: "configuracoes.ver",
};

// A ordem do menu; a primeira página permitida é onde se aterra depois de entrar
export const ORDEM_DAS_PAGINAS: Page[] = [
    "dashboard",
    "members",
    "areas",
    "checkin",
    "team",
    "schedule",
    "plandesigner",
    "billing",
    "onboarding",
];