const pool = require('../config/db');

// =====================================================================================================
// QUEM PODE FAZER O QUÊ
// Uma "capacidade" é uma ação da aplicação. Define-se de uma de duas formas:
//   { recurso, valores }  -> lê a permissão do perfil na tabela "perfis" (coluna permissoes). Exemplo:
//                            'relatorios.ver' exige que o perfil tenha relatorios = all / unidades / unidade.
//   { perfis: [...] }     -> lista de perfis, para o que a tabela "perfis" não cobre (aulas e sessões)
//   { qualquerPerfil }    -> qualquer utilizador com um perfil válido
// Para mudar quem pode o quê, altera esta tabela (ou os valores na tabela "perfis").
// =====================================================================================================
const CAPACIDADES = {
    // Painel geral do ginásio (membros, receitas, pagamentos). O personal_trainer (5) NUNCA o vê, mesmo que a tabela
    // "perfis" lhe dê acesso ao recurso dashboard: ele tem o seu painel (dashboard.proprio) só com os seus atletas.
    'dashboard.ver':       { recurso: 'dashboard',  valores: ['all', 'multi_unidade', 'unidade'], excluirPerfis: [5] },
    'dashboard.proprio':   { perfis: [5] },
    'membros.ver':         { recurso: 'membros',    valores: ['crud_global', 'crud_unidade', 'visualizar_checkin'] },
    'membros.gerir':       { recurso: 'membros',    valores: ['crud_global', 'crud_unidade'] },
    // Só REGISTAR membros novos (sem editar nem desativar os existentes): a recepcionista (4), que atende o balcão.
    // Quem tem membros.gerir também pode registar. Atribuir plano ao registar exige ainda assinaturas.gerir.
    'membros.registar':    { perfis: [4] },
    // Lista leve (id, nome, estado) para os seletores de atleta/membro: sem dados pessoais
    'membros.opcoes':      { recurso: 'membros',    valores: ['crud_global', 'crud_unidade', 'visualizar_checkin', 'seus_alunos'] },
    'planos.ver':          { recurso: 'planos',     valores: ['visualizar', 'crud_global', 'crud_unidade'] },
    'pagamentos.ver':      { recurso: 'pagamentos', valores: ['all', 'unidades', 'unidade', 'registrar_visualizar'] },
    'pagamentos.registar': { recurso: 'pagamentos', valores: ['all', 'unidades', 'unidade', 'registrar_visualizar'] },
    'assinaturas.gerir':   { recurso: 'pagamentos', valores: ['all', 'unidades', 'unidade', 'registrar_visualizar'] },
    'relatorios.ver':      { recurso: 'relatorios', valores: ['all', 'unidades', 'unidade'] },
    'checkin.registar':    { recurso: 'checkin',    valores: ['all', 'unidades', 'unidade', 'registrar'] },
    // Páginas do menu que ainda não têm rotas no backend (só servem para mostrar/esconder o menu)
    // (a Equipa já tem rotas: equipa.ver e equipa.gerir)
    'configuracoes.ver':   { recurso: 'configuracoes', valores: ['all', 'limitado'] },
    'equipa.ver':          { recurso: 'funcionarios',  valores: ['crud_global', 'crud_unidade'] },
    'equipa.gerir':        { recurso: 'funcionarios',  valores: ['crud_global', 'crud_unidade'] },
    'planos.gerir':        { recurso: 'planos',        valores: ['crud_global', 'crud_unidade'] },
    // Criar e editar as áreas do ginásio (ver a lista de áreas basta configuracoes.ver, checkin.registar ou planos.gerir)
    'areas.gerir':         { recurso: 'configuracoes', valores: ['all', 'limitado'] },
    // Aulas e sessões não estão na coluna permissoes: 1 super_admin, 2 gestor, 3 gerente, 4 recepcionista, 5 personal_trainer
    'aulas.ver':           { qualquerPerfil: true },
    // "Todas": ver e gerir as aulas/sessões de TODOS os treinadores. Quem tem aulas.gerir mas não tem "todas"
    // (o personal_trainer, perfil 5) só vê e gere as SUAS: as que dá ele próprio.
    'aulas.todas':         { perfis: [1, 2, 3, 4, 6, 7] },
    'aulas.gerir':         { perfis: [1, 2, 3, 5] },
    // Inscrever membros numa aula, tirá-los e marcar presenças (o personal_trainer só nas SUAS aulas, como em aulas.gerir)
    'aulas.inscricoes':    { perfis: [1, 2, 3, 4, 5] },
    'sessoes.ver':         { perfis: [1, 2, 3, 4, 5] },
    'sessoes.gerir':       { perfis: [1, 2, 3, 4, 5] },
    'sessoes.todas':       { perfis: [1, 2, 3, 4] },
};

// =====================================================================================================
// ROTA -> CAPACIDADE. Cada linha: [métodos, caminho (depois de /api), capacidade ou lista (basta ter UMA)].
// 'autenticado' = qualquer utilizador com conta ativa. Tudo o que NÃO está aqui é recusado (seguro por omissão).
// =====================================================================================================
const POLITICA = [
    ['GET',  /^\/dashboard\/(stats|receitas)$/,        'dashboard.ver'],
    ['GET',  /^\/dashboard\/treinador$/,               'dashboard.proprio'],
    ['GET',  /^\/membros\/opcoes$/,                    'membros.opcoes'],
    ['GET',  /^\/membros$/,                            'membros.ver'],
    ['POST', /^\/membros$/,                            ['membros.gerir', 'membros.registar']],
    [['PUT', 'DELETE'], /^\/membros\/[^/]+$/,           'membros.gerir'],
    ['GET',  /^\/planos$/,                             'planos.ver'],
    ['GET',  /^\/planos\/todos$/,                      'planos.gerir'],
    ['POST', /^\/planos$/,                             'planos.gerir'],
    [['PUT', 'PATCH'], /^\/planos\/[^/]+(\/estado)?$/, 'planos.gerir'],
    ['GET',  /^\/areas$/,                              ['configuracoes.ver', 'checkin.registar', 'planos.gerir']],
    ['POST', /^\/areas$/,                              'areas.gerir'],
    ['PUT',  /^\/areas\/[^/]+$/,                       'areas.gerir'],
    ['GET',  /^\/pagamentos(\/pendentes)?$/,           'pagamentos.ver'],
    ['POST', /^\/pagamentos(\/avulso|\/[^/]+\/pagar)?$/, 'pagamentos.registar'],
    ['GET',  /^\/relatorios\/financeiro$/,             'relatorios.ver'],
    ['GET',  /^\/assinaturas\/membro\/[^/]+$/,         'pagamentos.ver'],
    ['POST', /^\/assinaturas$/,                        'assinaturas.gerir'],
    ['POST', /^\/checkin$/,                            'checkin.registar'],
    ['GET',  /^\/aulas$/,                              'aulas.ver'],
    [['POST', 'PATCH'], /^\/aulas(\/[^/]+\/estado)?$/, 'aulas.gerir'],
    [['GET', 'POST'], /^\/aulas\/[^/]+\/participantes$/,       'aulas.inscricoes'],
    ['DELETE', /^\/aulas\/[^/]+\/participantes\/[^/]+$/,       'aulas.inscricoes'],
    ['PUT',  /^\/aulas\/[^/]+\/participantes\/[^/]+\/presenca$/, 'aulas.inscricoes'],
    ['GET',  /^\/sessoes(\/resumo)?$/,                 'sessoes.ver'],
    ['GET',  /^\/sessoes\/treinadores$/,               ['aulas.gerir', 'sessoes.ver']],
    [['POST', 'PATCH'], /^\/sessoes(\/[^/]+\/estado)?$/, 'sessoes.gerir'],
    ['GET',  /^\/equipa\/perfis$/,                     'equipa.gerir'],
    ['GET',  /^\/equipa$/,                            'equipa.ver'],
    [['POST', 'PATCH'], /^\/equipa(\/[^/]+(\/repor-senha)?)?$/, 'equipa.gerir'],
    ['POST', /^\/upload\/photo$/,                      'autenticado'],
];

function encontrarRegra(metodo, caminho) {
    const limpo = caminho.length > 1 ? caminho.replace(/\/+$/, '') : caminho; // "/aulas/" == "/aulas"
    return POLITICA.find(([metodos, padrao]) => [].concat(metodos).includes(metodo) && padrao.test(limpo));
}

// Um perfil é { id, nome, nivel_acesso, permissoes }
function podeFazer(perfil, capacidade) {
    if (capacidade === 'autenticado') return true;
    const regra = CAPACIDADES[capacidade];
    if (!regra || !perfil) return false;
    if (regra.excluirPerfis && regra.excluirPerfis.includes(perfil.id)) return false;
    if (regra.qualquerPerfil) return true;
    if (regra.perfis) return regra.perfis.includes(perfil.id);
    const valor = perfil.permissoes && perfil.permissoes[regra.recurso];
    return typeof valor === 'string' && regra.valores.includes(valor);
}

// true se ESTE pedido só pode ver/mexer no que é do próprio utilizador (ex.: o treinador só nas suas aulas).
// req.pode é posto pelo portão de acesso (controloAcesso); sem ele (testes de uma rota isolada) não há restrição.
function soDoProprio(req, capacidadeTodas) {
    return typeof req.pode === 'function' && !req.pode(capacidadeTodas);
}

function capacidadesDoPerfil(perfil) {
    return Object.keys(CAPACIDADES).filter((c) => podeFazer(perfil, c));
}

// ---- os perfis vêm da tabela "perfis" (guardados 60 s em memória: não se consulta a cada pedido) ----
const TTL_MS = 60 * 1000;
let cache = { quando: 0, perfis: new Map() };

async function carregarPerfis() {
    if (Date.now() - cache.quando < TTL_MS && cache.perfis.size > 0) return cache.perfis;
    const { rows } = await pool.query('SELECT id, nome, nivel_acesso, permissoes FROM perfis');
    const perfis = new Map();
    for (const r of rows) {
        const permissoes = typeof r.permissoes === 'string' ? JSON.parse(r.permissoes) : r.permissoes;
        perfis.set(r.id, { id: r.id, nome: r.nome, nivel_acesso: r.nivel_acesso, permissoes: permissoes || {} });
    }
    cache = { quando: Date.now(), perfis };
    return perfis;
}

function limparCache() {
    cache = { quando: 0, perfis: new Map() };
}

// O que o frontend precisa de saber sobre o perfil de um utilizador (para esconder o que ele não pode usar).
// "perfil" tem o formato que o AppContext espera (usa-o em can() e isAdmin()).
async function infoDoPerfil(perfilId) {
    const perfil = (await carregarPerfis()).get(perfilId);
    return perfil
        ? {
            perfil_nome: perfil.nome,
            capacidades: capacidadesDoPerfil(perfil),
            perfil: { id: perfil.id, nome: perfil.nome, nivel_acesso: perfil.nivel_acesso, permissoes: perfil.permissoes },
        }
        : { perfil_nome: null, capacidades: [], perfil: null };
}

module.exports = { CAPACIDADES, POLITICA, encontrarRegra, podeFazer, soDoProprio, capacidadesDoPerfil, carregarPerfis, limparCache, infoDoPerfil };