const API_URL = '/api';

// Helper para headers com token (requisições JSON)
const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
};

// Helper para requisições multipart (upload de foto) — NUNCA definir Content-Type
// manualmente aqui, o navegador precisa gerar o boundary correto sozinho.
const getAuthHeaderOnly = () => {
    const token = localStorage.getItem('token');
    return {
        Authorization: `Bearer ${token || ''}`,
    };
};

// Lê o corpo da resposta como JSON. Se o servidor devolver outra coisa (tipicamente a página HTML
// "Cannot GET ...", quando a rota não existe ou o backend não foi reiniciado), diz o que se passou
// em vez de mostrar "Unexpected token '<'".
async function lerJson(res: Response): ReturnType<Response['json']> {
    try {
        return await res.json();
    } catch {
        const caminho = (res.url || '').replace(/^https?:\/\/[^/]+/, '');
        throw new Error(
            `Resposta inesperada do servidor (HTTP ${res.status}) em ${caminho || 'pedido'}. ` +
            'Confirme que o backend está a correr e que foi reiniciado depois de acrescentar rotas novas.'
        );
    }
}

export interface RegisterData {
    nome: string;
    email: string;
    telefone: string;
    senha: string;
    data_nascimento: string | null;
    genero: string | null;
    bi: string;
    gym_id: number;
}

export interface FaturaPendente {
    id: number;
    membro_id: number;
    nome: string;
    descricao: string;
    valor: number;
    data_vencimento: string;
    vencida: boolean;
}

export type EstadoFatura = 'pago' | 'pendente' | 'atrasada';

export interface Fatura {
    id: number;
    membro_id: number;
    nome: string;
    descricao: string;
    valor: number;
    data_vencimento: string;
    data_pagamento: string | null;
    metodo_pagamento: string | null;
    estado: EstadoFatura;
}

export interface ResumoFaturacao {
    recebido: number;
    pendente: number;
    atrasado: number;
}

export interface NovaFatura {
    membro_id: number;
    descricao: string;
    valor: number;
    data_vencimento: string;
}

export interface PagamentoAvulso {
    membro_id: number;
    descricao: string;
    valor: number;
    metodo_pagamento: string;
}

export interface RelatorioLinha {
    id: number;
    data: string;
    membro: string | null;
    descricao: string | null;
    tipo: 'Plano' | 'Extra';
    valor: number;
    moeda: string | null;
    metodo_pagamento: string | null;
    status: string;
    data_vencimento: string | null;
    registado_por: string | null;
}

export interface RelatorioFinanceiro {
    de: string;
    ate: string;
    resumo: {
        quantidade: number;
        total_pago: number;
        total_pendente: number;
        pago_planos: number;
        pago_extras: number;
    };
    linhas: RelatorioLinha[];
}

export interface Treinador {
    id: number;
    nome: string;
    proximas: number; // sessões agendadas que ainda tem pela frente
}

export interface Sessao {
    id: number;
    membro_id: number;
    atleta: string;
    foto_url: string | null;
    treinador_id: number | null;
    treinador: string | null;
    tipo_treino: string;
    data: string; // AAAA-MM-DD
    hora: string; // HH:MM
    duracao_min: number;
    estado: string;
    observacoes: string | null;
    cancelada_por: string | null; // quem cancelou (só nas canceladas depois da migração; senão null)
    cancelada_data: string | null; // AAAA-MM-DD
    cancelada_hora: string | null; // HH:MM
    iniciada: boolean; // já passou a hora de início
    atrasada: boolean; // já acabou e continua "agendada" (falta concluir ou marcar falta)
}

export interface SessaoNova {
    membro_id: number;
    treinador_id: number | null;
    tipo_treino: string;
    data: string;
    hora: string;
    duracao_min: number;
    observacoes: string;
}

export interface ResumoSessoes {
    total: number;
    agendadas: number;
    proximas: number;
    hoje: number;
}

export interface Aula {
    id: number;
    nome: string;
    descricao: string | null;
    tipo: string;
    dia_semana: number | null; // 0 = domingo ... 6 = sábado
    hora_inicio: string; // HH:MM
    hora_fim: string; // HH:MM
    capacidade_max: number | null; // null = sem limite de vagas
    status: string;
    instrutor_id: number;
    instrutor: string;
    inscritos: number;
}

export interface Participante {
    membro_id: number;
    nome: string;
    foto_url: string | null;
    inscrito_em: string; // AAAA-MM-DD
    presente: boolean; // esteve presente ESTA semana
}

export interface AulaDaSemana {
    id: number;
    nome: string;
    dia_semana: number | null;
    hora_inicio: string;
    hora_fim: string;
    capacidade_max: number | null;
    status: string;
    semana: string; // AAAA-MM-DD: a segunda-feira da semana atual
    ja_comecou: boolean; // a aula já começou nesta semana (só então se marca presença)
}

export interface ParticipantesAula {
    aula: AulaDaSemana;
    participantes: Participante[];
}

export type EstadoArea = 'ativo' | 'inativo' | 'manutencao';

export interface AreaGinasio {
    id: string;
    nome: string;
    descricao: string | null;
    icon: string;
    capacidade: number;
    status: EstadoArea;
    ocupacao: number; // pessoas lá dentro agora (calculado pelos check-ins de hoje)
}

export interface AreaPayload {
    nome: string;
    descricao: string;
    icon: string;
    capacidade: number;
    status: EstadoArea;
}

export type CicloPlano = 'mensal' | 'trimestral' | 'anual';

export interface PlanoGestao {
    id: number;
    nome: string;
    descricao: string | null;
    status: string; // 'ativo' | 'inativo' | 'promocional'
    duracao_dias: number;
    ciclo: CicloPlano | null; // null = duração fora do normal (mostra-se em dias)
    preco: number; // valor cobrado em cada ciclo
    moeda: string;
    cor: string;
    areas: string[]; // ids das áreas a que dá acesso
    membros: number; // assinaturas ativas
}

export interface PlanoPayload {
    nome: string;
    descricao: string;
    preco: number;
    ciclo?: CicloPlano; // sem ciclo mantém a duração atual (só ao editar)
    areas: string[];
    cor: string;
}

export interface AulaNova {
    nome: string;
    tipo: string;
    dia_semana: number;
    hora_inicio: string;
    hora_fim: string;
    capacidade_max: number;
    instrutor_id: number;
}

export interface MembroEquipa {
    id: number;
    nome: string;
    email: string;
    telefone: string | null;
    status: string; // 'ativo' | 'inativo'
    foto_url: string | null;
    perfil_id: number | null; // null = conta ainda sem função
    perfil_nome: string | null;
    ultimo_acesso: string | null;
    created_at: string;
    aulas_ativas: number;
    sessoes_por_dar: number;
    e_voce: boolean; // é a pessoa com sessão iniciada
    gerivel: boolean; // a pessoa com sessão iniciada pode alterá-la (tem nível de acesso superior)
}

export interface PerfilEquipa {
    id: number;
    nome: string;
    nivel_acesso: number;
}

export interface NovaPessoaEquipa {
    nome: string;
    email: string;
    telefone: string;
    perfil_id: number;
}

// Devolvida ao criar uma pessoa ou repor a palavra-passe: só aparece esta vez
export interface SenhaTemporaria {
    id: number;
    nome: string;
    senha_temporaria: string;
}

export interface PainelTreinadorDados {
    totalAtletas: number;
    sessoesHoje: number;
    agendadasSemana: number;
    concluidasMes: number;
    faltasMes: number;
    assiduidadeMes: number | null; // % de sessões do mês a que o atleta compareceu
    proximasSessoes: { id: number; atleta: string; foto_url: string | null; tipo_treino: string; duracao_min: number; data: string; hora: string }[];
    aulasHoje: { id: number; nome: string; tipo: string; hora_inicio: string; hora_fim: string; capacidade_max: number; inscritos: number }[];
    atividadeRecente: { id: number; nome: string; foto_url: string | null; data_hora: string; metodo: string; tipo: string }[];
}

export const api = {
    // Auth
    async login(email: string, senha: string) {
        const res = await fetch(`${API_URL}/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, senha }), // ← estava "password", agora é "senha"
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error);
        localStorage.setItem('token', data.token);
        return data;
    },

    async register(userData: RegisterData) {
        const res = await fetch(`${API_URL}/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(userData),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error);
        localStorage.setItem('token', data.token);
        return data;
    },

    // Entrar (ou criar conta de Membro) com o ID token devolvido pelo botão do Google
    async loginGoogle(credential: string) {
        const res = await fetch(`${API_URL}/auth/google`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ credential }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao entrar com o Google');
        localStorage.setItem('token', data.token);
        return data as { token: string; user: any; novo: boolean };
    },

    // A própria pessoa muda a sua palavra-passe
    async alterarSenha(senha_atual: string, senha_nova: string) {
        const res = await fetch(`${API_URL}/auth/alterar-senha`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ senha_atual, senha_nova }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao alterar a palavra-passe');
        return data as { ok: true };
    },

    async getMe() {
        const res = await fetch(`${API_URL}/auth/me`, {
            headers: getHeaders(),
        });
        if (!res.ok) throw new Error('Não autenticado');
        return lerJson(res);
    },

    // Dashboard
    async getDashboardStats() {
        const res = await fetch(`${API_URL}/dashboard/stats`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao carregar dashboard');
        return data;
    },

    // Painel do treinador: só os seus atletas, sessões e aulas
    async getDashboardTreinador() {
        const res = await fetch(`${API_URL}/dashboard/treinador`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao carregar o painel');
        return data as PainelTreinadorDados;
    },

    // Gráfico de receitas: periodo = '7d' | '30d' | '90d' | '1y'
    async getReceitas(periodo: string) {
        const res = await fetch(`${API_URL}/dashboard/receitas?periodo=${periodo}`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao carregar receitas');
        return data as { data: string; planos: number; extras: number }[];
    },

    // Pagamentos (Ações Rápidas do dashboard)
    async getFaturasPendentes() {
        const res = await fetch(`${API_URL}/pagamentos/pendentes`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar faturas pendentes');
        return data as FaturaPendente[];
    },

    // Página de Faturação: todas as faturas (pagas, por pagar e atrasadas) + totais
    async getFaturas() {
        const res = await fetch(`${API_URL}/pagamentos`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar faturas');
        return data as { resumo: ResumoFaturacao; faturas: Fatura[] };
    },

    async createFatura(payload: NovaFatura) {
        const res = await fetch(`${API_URL}/pagamentos`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao criar a fatura');
        return data;
    },

    // Planos (ecrã de gestão)
    async getPlanosGestao() {
        const res = await fetch(`${API_URL}/planos/todos`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar os planos');
        return data as PlanoGestao[];
    },

    async createPlano(payload: PlanoPayload) {
        const res = await fetch(`${API_URL}/planos`, { method: 'POST', headers: getHeaders(), body: JSON.stringify(payload) });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao criar o plano');
        return data as { plano: PlanoGestao };
    },

    async updatePlano(id: number, payload: PlanoPayload) {
        const res = await fetch(`${API_URL}/planos/${id}`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(payload) });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao atualizar o plano');
        return data as { plano: PlanoGestao };
    },

    async ativarPlano(id: number, ativo: boolean) {
        const res = await fetch(`${API_URL}/planos/${id}/estado`, { method: 'PATCH', headers: getHeaders(), body: JSON.stringify({ ativo }) });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao alterar o estado do plano');
        return data;
    },

    // Áreas do ginásio (com a ocupação de agora)
    async getAreas() {
        const res = await fetch(`${API_URL}/areas`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar as áreas');
        return data as AreaGinasio[];
    },

    async createArea(payload: AreaPayload) {
        const res = await fetch(`${API_URL}/areas`, { method: 'POST', headers: getHeaders(), body: JSON.stringify(payload) });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao criar a área');
        return data;
    },

    async updateArea(id: string, payload: AreaPayload) {
        const res = await fetch(`${API_URL}/areas/${id}`, { method: 'PUT', headers: getHeaders(), body: JSON.stringify(payload) });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao atualizar a área');
        return data;
    },

    async pagarFatura(id: number, metodo_pagamento: string) {
        const res = await fetch(`${API_URL}/pagamentos/${id}/pagar`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ metodo_pagamento }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao registar o pagamento');
        return data;
    },

    async createPagamentoAvulso(payload: PagamentoAvulso) {
        const res = await fetch(`${API_URL}/pagamentos/avulso`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao registar o pagamento');
        return data;
    },

    // Relatório financeiro: datas no formato AAAA-MM-DD
    async getRelatorioFinanceiro(de: string, ate: string) {
        const res = await fetch(`${API_URL}/relatorios/financeiro?de=${de}&ate=${ate}`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao gerar o relatório');
        return data as RelatorioFinanceiro;
    },

    // Equipa (utilizadores que não são membros)
    async getEquipa() {
        const res = await fetch(`${API_URL}/equipa`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar a equipa');
        return data as MembroEquipa[];
    },

    // As funções que a pessoa com sessão iniciada pode atribuir
    async getPerfisEquipa() {
        const res = await fetch(`${API_URL}/equipa/perfis`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar funções');
        return data as PerfilEquipa[];
    },

    async createEquipa(payload: NovaPessoaEquipa) {
        const res = await fetch(`${API_URL}/equipa`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao adicionar à equipa');
        return data as SenhaTemporaria;
    },

    async updateEquipa(id: number, dados: { nome?: string; telefone?: string; perfil_id?: number; status?: 'ativo' | 'inativo' }) {
        const res = await fetch(`${API_URL}/equipa/${id}`, {
            method: 'PATCH',
            headers: getHeaders(),
            body: JSON.stringify(dados),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao atualizar a pessoa');
        return data;
    },

    async reporSenhaEquipa(id: number) {
        const res = await fetch(`${API_URL}/equipa/${id}/repor-senha`, { method: 'POST', headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao repor a palavra-passe');
        return data as SenhaTemporaria;
    },

    // Aulas em grupo (a grelha semanal)
    async getAulas() {
        const res = await fetch(`${API_URL}/aulas`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar aulas');
        return data as Aula[];
    },

    async createAula(payload: AulaNova) {
        const res = await fetch(`${API_URL}/aulas`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao criar a aula');
        return data;
    },

    // Participantes de uma aula e presenças da semana atual
    async getParticipantes(aulaId: number) {
        const res = await fetch(`${API_URL}/aulas/${aulaId}/participantes`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar os participantes');
        return data as ParticipantesAula;
    },

    async inscreverMembro(aulaId: number, membro_id: number) {
        const res = await fetch(`${API_URL}/aulas/${aulaId}/participantes`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify({ membro_id }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao inscrever o membro');
        return data;
    },

    async removerInscricao(aulaId: number, membroId: number) {
        const res = await fetch(`${API_URL}/aulas/${aulaId}/participantes/${membroId}`, { method: 'DELETE', headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao remover a inscrição');
        return data;
    },

    async marcarPresenca(aulaId: number, membroId: number, presente: boolean) {
        const res = await fetch(`${API_URL}/aulas/${aulaId}/participantes/${membroId}/presenca`, {
            method: 'PUT',
            headers: getHeaders(),
            body: JSON.stringify({ presente }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao registar a presença');
        return data;
    },

    async cancelarAula(id: number) {
        const res = await fetch(`${API_URL}/aulas/${id}/estado`, {
            method: 'PATCH',
            headers: getHeaders(),
            body: JSON.stringify({ estado: 'cancelada' }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao cancelar a aula');
        return data;
    },

    // Sessões de treino
    // Todos os filtros são opcionais; "de" e "ate" (AAAA-MM-DD) incluem o próprio dia
    async getSessoes(estado?: string, de?: string, ate?: string) {
        const params = new URLSearchParams();
        if (estado) params.set('estado', estado);
        if (de) params.set('de', de);
        if (ate) params.set('ate', ate);
        const query = params.toString() ? `?${params.toString()}` : '';
        const res = await fetch(`${API_URL}/sessoes${query}`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar sessões');
        return data as Sessao[];
    },

    async getResumoSessoes() {
        const res = await fetch(`${API_URL}/sessoes/resumo`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao carregar o resumo das sessões');
        return data as ResumoSessoes;
    },

    async getTreinadores() {
        const res = await fetch(`${API_URL}/sessoes/treinadores`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar treinadores');
        return data as Treinador[];
    },

    async createSessao(payload: SessaoNova) {
        const res = await fetch(`${API_URL}/sessoes`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao agendar a sessão');
        return data;
    },

    // estado: 'concluida' | 'faltou' | 'cancelada'
    async atualizarEstadoSessao(id: number, estado: string) {
        const res = await fetch(`${API_URL}/sessoes/${id}/estado`, {
            method: 'PATCH',
            headers: getHeaders(),
            body: JSON.stringify({ estado }),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao atualizar a sessão');
        return data;
    },

    // Planos
    async getPlanos() {
        const res = await fetch(`${API_URL}/planos`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar planos');
        return data;
    },

    // Membros
    // Lista leve (id, nome, estado) para os seletores de atleta/membro: não traz dados pessoais
    async getMembrosOpcoes() {
        const res = await fetch(`${API_URL}/membros/opcoes`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar membros');
        return data as { id: number; nome: string; status: string }[];
    },

    async getMembros() {
        const res = await fetch(`${API_URL}/membros`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar membros');
        return data;
    },

    // Recebe um FormData já montado pelo componente (campos + arquivo 'foto' opcional)
    async createMembro(formData: FormData) {
        const res = await fetch(`${API_URL}/membros`, {
            method: 'POST',
            headers: getAuthHeaderOnly(),
            body: formData,
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao cadastrar membro');
        return data;
    },

    async updateMembro(id: number | string, formData: FormData) {
        const res = await fetch(`${API_URL}/membros/${id}`, {
            method: 'PUT',
            headers: getAuthHeaderOnly(),
            body: formData,
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao atualizar membro');
        return data;
    },

    async deleteMembro(id: number | string) {
        const res = await fetch(`${API_URL}/membros/${id}`, {
            method: 'DELETE',
            headers: getHeaders(),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao desativar membro');
        return data;
    },

    // Assinaturas (trocar/renovar plano)
    async assignPlano(payload: { membro_id: number | string; plano_id: number | string; valor_pago?: string; metodo_pagamento?: string }) {
        const res = await fetch(`${API_URL}/assinaturas`, {
            method: 'POST',
            headers: getHeaders(),
            body: JSON.stringify(payload),
        });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao trocar/renovar plano');
        return data;
    },

    async getHistoricoAssinaturas(membroId: number | string) {
        const res = await fetch(`${API_URL}/assinaturas/membro/${membroId}`, { headers: getHeaders() });
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao buscar histórico de assinaturas');
        return data;
    },

    // Check-in por QR ou PIN
    async checkin(credencial: string, method: 'qr' | 'pin', area_id?: string | null) {
        let res: Response;
        try {
            res = await fetch(`${API_URL}/checkin`, {
                method: 'POST',
                headers: getHeaders(),
                body: JSON.stringify({ credencial, method, area_id: area_id ?? undefined }),
            });
        } catch {
            throw new Error('Falha na conexão com o servidor');
        }
        const data = await lerJson(res);
        if (!res.ok) throw new Error(data.error ?? 'Erro ao processar check-in');
        return data as {
            success: boolean;
            type: 'entrada' | 'saida';
            member: { name: string };
            timestamp: string;
        };
    },

    // Upload
    async uploadPhoto(file: File) {
        const formData = new FormData();
        formData.append('photo', file);

        const res = await fetch(`${API_URL}/upload/photo`, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
            },
            body: formData,
        });
        if (!res.ok) throw new Error('Erro no upload');
        return lerJson(res);
    },
};