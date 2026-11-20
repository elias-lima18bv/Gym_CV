import { useApp } from "@/context/AppContext";
import type { Page } from "@/App";
import { CAPACIDADE_DA_PAGINA, ORDEM_DAS_PAGINAS } from "@/lib/acessos";

// O que a pessoa com sessão iniciada pode usar. A lista vem do backend (login e /auth/me): user.capacidades.
// O AppContext confirma a sessão em /auth/me ao abrir a aplicação, por isso a lista está sempre atualizada.
//  - sem lista (por exemplo, se o servidor estava em baixo ao abrir): mostra tudo; o servidor continua a recusar o que não pode
//  - lista vazia (conta sem perfil): não mostra nada
export function useAcessos() {
    const { user } = useApp();
    const lista = user?.capacidades;

    const pode = (capacidade: string): boolean => (Array.isArray(lista) ? lista.includes(capacidade) : true);
    const podeVerPagina = (pagina: Page): boolean => [CAPACIDADE_DA_PAGINA[pagina]].flat().some(pode);
    const primeiraPagina: Page | null = ORDEM_DAS_PAGINAS.find(podeVerPagina) ?? null;
    const semAcesso = Array.isArray(lista) && primeiraPagina === null;

    // utilizadorId: para os ecrãs onde o treinador só trabalha em seu nome (ver "aulas.todas" e "sessoes.todas")
    return { pode, podeVerPagina, primeiraPagina, semAcesso, utilizadorId: user?.id ?? null };
}