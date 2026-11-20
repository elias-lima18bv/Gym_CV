const pool = require('../config/db');
const auth = require('./auth');
const { encontrarRegra, podeFazer, carregarPerfis } = require('../utils/permissoes');

// Portão de acesso de TODA a API (menos o login). Em cada pedido:
//  1. confirma o token (middleware auth);
//  2. recusa rotas que não estejam na política (seguro por omissão);
//  3. vai à base de dados ver QUEM é agora: estado, perfil e ginásio (não confia no que está no token);
//  4. confere se o perfil tem a capacidade que a rota exige.
// Usa-se com:  app.use('/api', require('./middleware/controloAcesso'));
async function verificar(req, res, next) {
    const caminho = req.path;
    const regra = encontrarRegra(req.method, caminho);
    if (!regra) {
        console.warn(`[acesso] rota sem política: ${req.method} /api${caminho}`);
        return res.status(403).json({ error: 'Acesso não permitido a esta rota' });
    }

    const { rows: [u] } = await pool.query('SELECT id, perfil_id, gym_id, status FROM usuarios WHERE id = $1', [req.user.id]);
    if (!u) return res.status(401).json({ error: 'Utilizador não encontrado' });
    if (u.status !== 'ativo') return res.status(403).json({ error: 'Conta inativa' });
    if (!u.gym_id) return res.status(403).json({ error: 'Utilizador sem ginásio atribuído' });

    const perfil = (await carregarPerfis()).get(u.perfil_id);
    if (!perfil) return res.status(403).json({ error: 'Utilizador sem perfil atribuído' });

    const capacidades = [].concat(regra[2]);
    if (!capacidades.some((c) => podeFazer(perfil, c))) {
        return res.status(403).json({ error: 'Sem permissão para esta ação' });
    }

    // A partir daqui as rotas usam o ginásio e o perfil da BASE DE DADOS
    req.user = { ...req.user, id: u.id, gym_id: u.gym_id, perfil_id: u.perfil_id };
    req.acessoVerificado = true; // o middleware auth das rotas deixa de sobrescrever req.user com o token
    req.pode = (capacidade) => podeFazer(perfil, capacidade); // as rotas usam-no para saber se veem tudo ou só o que é do utilizador
    next();
}

module.exports = function controloAcesso(req, res, next) {
    auth(req, res, () => {
        verificar(req, res, next).catch((err) => {
            console.error(err);
            if (!res.headersSent) res.status(500).json({ error: 'Erro ao verificar permissões' });
        });
    });
};