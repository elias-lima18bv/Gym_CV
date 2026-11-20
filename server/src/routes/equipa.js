const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const { carregarPerfis } = require('../utils/permissoes');
const { PERFIL_MEMBRO } = require('../utils/perfis');

// A equipa = todos os utilizadores do ginásio que não são membros (inclui contas ainda sem perfil).
//
// REGRA DE OURO: só se gere quem tem nível de acesso INFERIOR ao teu (tabela perfis, coluna nivel_acesso),
// e nunca a própria conta. Assim ninguém se promove a si próprio nem mexe em quem tem igual ou mais poder.
// Um administrador (5) gere gestores (4), gerentes (3) e o pessoal de nível 2 (rececionista, treinador,
// nutricionista), mas não outros administradores: esses criam-se por SQL.

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NOME = 100;
const MAX_TELEFONE = 20;
// Sem caracteres que se confundem (0/O, 1/l/I) para ser fácil de ditar e de escrever
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

class Recusa extends Error {
    constructor(status, mensagem) {
        super(mensagem);
        this.status = status;
    }
}

function senhaTemporaria(tamanho = 10) {
    let s = '';
    for (let i = 0; i < tamanho; i++) s += ALFABETO[crypto.randomInt(ALFABETO.length)];
    return s;
}

function inteiro(valor) {
    if (valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '')) return null;
    const n = Number(valor);
    return Number.isInteger(n) ? n : null;
}

// Nível de acesso de um perfil (sem perfil = 0: pode ser gerido por qualquer pessoa da gestão)
function nivelDe(perfis, perfilId) {
    const p = perfis.get(perfilId);
    return p ? p.nivel_acesso : 0;
}

// Perfis que ESTA pessoa pode atribuir: nível inferior ao dela, e nunca o de membro
function perfisAtribuiveis(perfis, nivelCaller) {
    return [...perfis.values()]
        .filter((p) => p.id !== PERFIL_MEMBRO && p.nivel_acesso < nivelCaller)
        .sort((a, b) => b.nivel_acesso - a.nivel_acesso || a.id - b.id);
}

// Corre o handler e transforma erros inesperados em 500 (em vez de deixar o servidor cair)
const protegido = (mensagem, fn) => async (req, res) => {
    try {
        await fn(req, res);
    } catch (err) {
        if (err instanceof Recusa) return res.status(err.status).json({ error: err.message });
        if (err && err.code === '23505') return res.status(409).json({ error: 'Email já cadastrado' });
        if (err && err.code === '23502') {
            // A tabela usuarios tem uma coluna obrigatória que este formulário não preenche
            return res.status(500).json({ error: `A base de dados exige o campo "${err.column}", que este formulário não tem` });
        }
        console.error(err);
        if (!res.headersSent) res.status(500).json({ error: mensagem });
    }
};

// Carrega a pessoa a gerir e confere se o utilizador atual pode mexer nela
async function carregarGerivel(req, perfis) {
    const id = inteiro(req.params.id);
    if (id === null || id <= 0) throw new Recusa(400, 'Pessoa inválida');
    const { rows } = await pool.query(
        `SELECT id, nome, perfil_id, status FROM usuarios
     WHERE id = $1 AND gym_id = $2 AND (perfil_id IS NULL OR perfil_id <> $3)`,
        [id, req.user.gym_id, PERFIL_MEMBRO]
    );
    if (rows.length === 0) throw new Recusa(404, 'Pessoa não encontrada na equipa');
    const alvo = rows[0];
    if (alvo.id === req.user.id) throw new Recusa(403, 'Não pode alterar a sua própria conta aqui');
    if (nivelDe(perfis, alvo.perfil_id) >= nivelDe(perfis, req.user.perfil_id)) {
        throw new Recusa(403, 'Não tem permissão para alterar esta pessoa');
    }
    return alvo;
}

const COLUNAS = `u.id, u.nome, u.email, u.telefone, u.status, u.foto_url, u.perfil_id, p.nome AS perfil_nome, u.ultimo_acesso, u.created_at`;

// GET /api/equipa — a equipa do ginásio, com o que cada pessoa pode ou não gerir
router.get('/', auth, protegido('Erro ao buscar a equipa', async (req, res) => {
    const perfis = await carregarPerfis();
    const nivelCaller = nivelDe(perfis, req.user.perfil_id);
    const { rows } = await pool.query(
        `SELECT ${COLUNAS},
            (SELECT COUNT(*)::int FROM aulas a WHERE a.instrutor_id = u.id AND a.gym_id = $1 AND a.status = 'ativa') AS aulas_ativas,
            (SELECT COUNT(*)::int FROM sessoes_treino s WHERE s.treinador_id = u.id AND s.gym_id = $1
               AND s.estado = 'agendada' AND s.data_hora_inicio >= LOCALTIMESTAMP) AS sessoes_por_dar
     FROM usuarios u
              LEFT JOIN perfis p ON p.id = u.perfil_id
     WHERE u.gym_id = $1 AND (u.perfil_id IS NULL OR u.perfil_id <> $2)
     ORDER BY COALESCE(p.nivel_acesso, 0) DESC, u.nome`,
        [req.user.gym_id, PERFIL_MEMBRO]
    );
    res.json(rows.map((u) => ({
        ...u,
        e_voce: u.id === req.user.id,
        gerivel: u.id !== req.user.id && nivelDe(perfis, u.perfil_id) < nivelCaller,
    })));
}));

// GET /api/equipa/perfis — os perfis que o utilizador atual pode atribuir
router.get('/perfis', auth, protegido('Erro ao buscar perfis', async (req, res) => {
    const perfis = await carregarPerfis();
    res.json(perfisAtribuiveis(perfis, nivelDe(perfis, req.user.perfil_id))
        .map(({ id, nome, nivel_acesso }) => ({ id, nome, nivel_acesso })));
}));

// POST /api/equipa — cria uma pessoa da equipa com uma palavra-passe temporária (mostrada uma única vez)
router.post('/', auth, protegido('Erro ao criar a pessoa', async (req, res) => {
    const { nome, email, telefone, perfil_id } = req.body;

    const nomeLimpo = typeof nome === 'string' ? nome.trim() : '';
    if (nomeLimpo.length < 3 || nomeLimpo.length > MAX_NOME) throw new Recusa(400, `O nome deve ter entre 3 e ${MAX_NOME} caracteres`);
    const emailLimpo = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!EMAIL_REGEX.test(emailLimpo)) throw new Recusa(400, 'Email inválido');
    if (telefone !== undefined && telefone !== null && typeof telefone !== 'string') throw new Recusa(400, 'Telefone inválido');
    const telefoneLimpo = (telefone ?? '').trim();
    if (telefoneLimpo.length > MAX_TELEFONE) throw new Recusa(400, `O telefone pode ter no máximo ${MAX_TELEFONE} caracteres`);
    const perfilId = inteiro(perfil_id);
    if (perfilId === null) throw new Recusa(400, 'Escolha a função');

    const perfis = await carregarPerfis();
    if (!perfis.has(perfilId) || perfilId === PERFIL_MEMBRO) throw new Recusa(400, 'Função inválida');
    if (!perfisAtribuiveis(perfis, nivelDe(perfis, req.user.perfil_id)).some((p) => p.id === perfilId)) {
        throw new Recusa(403, 'Não tem permissão para atribuir esta função');
    }

    const existente = await pool.query('SELECT 1 FROM usuarios WHERE LOWER(email) = $1', [emailLimpo]);
    if (existente.rows.length > 0) throw new Recusa(409, 'Email já cadastrado');

    const senha = senhaTemporaria();
    const hash = await bcrypt.hash(senha, 10);
    // O ginásio é o de quem cria (nunca vem do pedido)
    const { rows } = await pool.query(
        `INSERT INTO usuarios (nome, email, telefone, senha_hash, perfil_id, gym_id, status, email_verificado, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'ativo', false, NOW(), NOW())
     RETURNING id`,
        [nomeLimpo, emailLimpo, telefoneLimpo === '' ? null : telefoneLimpo, hash, perfilId, req.user.gym_id]
    );
    res.status(201).json({ id: rows[0].id, nome: nomeLimpo, email: emailLimpo, perfil_id: perfilId, senha_temporaria: senha });
}));

// PATCH /api/equipa/:id — altera nome, telefone, função e/ou estado (ativo/inativo)
router.patch('/:id', auth, protegido('Erro ao atualizar a pessoa', async (req, res) => {
    const { nome, telefone, perfil_id, status } = req.body;
    if (nome === undefined && telefone === undefined && perfil_id === undefined && status === undefined) {
        throw new Recusa(400, 'Nada para alterar');
    }
    const perfis = await carregarPerfis();
    const alvo = await carregarGerivel(req, perfis);

    const sets = [];
    const valores = [];
    const juntar = (coluna, valor) => { valores.push(valor); sets.push(`${coluna} = $${valores.length}`); };

    if (nome !== undefined) {
        const n = typeof nome === 'string' ? nome.trim() : '';
        if (n.length < 3 || n.length > MAX_NOME) throw new Recusa(400, `O nome deve ter entre 3 e ${MAX_NOME} caracteres`);
        juntar('nome', n);
    }
    if (telefone !== undefined) {
        if (telefone !== null && typeof telefone !== 'string') throw new Recusa(400, 'Telefone inválido');
        const t = (telefone ?? '').trim();
        if (t.length > MAX_TELEFONE) throw new Recusa(400, `O telefone pode ter no máximo ${MAX_TELEFONE} caracteres`);
        juntar('telefone', t === '' ? null : t);
    }
    if (perfil_id !== undefined) {
        const p = inteiro(perfil_id);
        if (p === null || !perfis.has(p) || p === PERFIL_MEMBRO) throw new Recusa(400, 'Função inválida');
        if (!perfisAtribuiveis(perfis, nivelDe(perfis, req.user.perfil_id)).some((x) => x.id === p)) {
            throw new Recusa(403, 'Não tem permissão para atribuir esta função');
        }
        juntar('perfil_id', p);
    }
    if (status !== undefined) {
        if (!['ativo', 'inativo'].includes(status)) throw new Recusa(400, 'Estado inválido');
        juntar('status', status);
    }
    valores.push(alvo.id, req.user.gym_id);
    const { rows } = await pool.query(
        `UPDATE usuarios SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${valores.length - 1} AND gym_id = $${valores.length} RETURNING id`,
        valores
    );
    if (rows.length === 0) throw new Recusa(404, 'Pessoa não encontrada na equipa');
    res.json({ id: alvo.id });
}));

// POST /api/equipa/:id/repor-senha — gera uma nova palavra-passe temporária (a anterior deixa de funcionar)
router.post('/:id/repor-senha', auth, protegido('Erro ao repor a palavra-passe', async (req, res) => {
    const perfis = await carregarPerfis();
    const alvo = await carregarGerivel(req, perfis);
    const senha = senhaTemporaria();
    const hash = await bcrypt.hash(senha, 10);
    await pool.query('UPDATE usuarios SET senha_hash = $1, updated_at = NOW() WHERE id = $2 AND gym_id = $3', [hash, alvo.id, req.user.gym_id]);
    res.json({ id: alvo.id, nome: alvo.nome, senha_temporaria: senha });
}));

module.exports = router;