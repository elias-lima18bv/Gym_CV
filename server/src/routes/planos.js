const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const { calcularCobranca } = require('../utils/planos');

// GET /api/planos — planos disponíveis para o ginásio do usuário logado
router.get('/', auth, async (req, res) => {
    const gymId = req.user.gym_id;
    try {
        const { rows } = await pool.query(
            `SELECT id, nome, descricao, tipo_acesso, preco_mensal, preco_anual, moeda,
              duracao_dias, limite_checkins_dia, inclui_aulas, inclui_nutricao, inclui_pt, status
       FROM planos
       WHERE (gyms_permitidos IS NULL OR $1 = ANY(gyms_permitidos)) AND status = 'ativo'
       ORDER BY preco_mensal ASC`,
            [gymId]
        );
        const planos = rows.map((p) => {
            const { valor, periodo } = calcularCobranca(p);
            return { ...p, preco_cobranca: valor, periodo_cobranca: periodo };
        });
        res.json(planos);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar planos' });
    }
});

// ---------------------------------------------------------------------------------------------------
// GESTÃO DE PLANOS (ecrã "Planos"). O ciclo decide a duração: mensal 30, trimestral 90, anual 365 dias.
// "preco" é o valor cobrado em cada ciclo. Mensal e trimestral guardam-no em preco_mensal; o anual em
// preco_anual (preco_mensal fica a 1/12, que a tabela exige). As assinaturas já feitas não mudam.
// ---------------------------------------------------------------------------------------------------
const CICLOS = { mensal: 30, trimestral: 90, anual: 365 };
const MAX_NOME = 60;
const MAX_DESCRICAO = 300;
const PRECO_MAXIMO = 10000000;
const COR_REGEX = /^#[0-9A-Fa-f]{6}$/;

function cicloDe(dias) {
    if (dias >= 365) return 'anual';
    if (dias === 90) return 'trimestral';
    if (dias === 30) return 'mensal';
    return null; // duração fora do normal (ex.: 60 dias): mostra-se em dias e mantém-se se não for alterada
}

function formatar(p) {
    const { valor } = calcularCobranca(p);
    return {
        id: p.id, nome: p.nome, descricao: p.descricao, status: p.status, duracao_dias: p.duracao_dias,
        ciclo: cicloDe(Number(p.duracao_dias)), preco: valor, moeda: p.moeda, cor: p.cor,
        areas: p.areas, membros: p.membros,
    };
}

const PLANO_VISIVEL = '(p.gyms_permitidos IS NULL OR $1 = ANY(p.gyms_permitidos))';

async function listarPlanos(db, gymId, id = null) {
    const { rows } = await db.query(
        `SELECT p.id, p.nome, p.descricao, p.status, p.duracao_dias, p.preco_mensal, p.preco_anual, p.moeda, p.cor,
            COALESCE((SELECT array_agg(pa.area_id ORDER BY pa.area_id) FROM plano_areas pa WHERE pa.plano_id = p.id), '{}') AS areas,
            (SELECT COUNT(*)::int FROM assinaturas a
             WHERE a.plano_id = p.id AND a.gym_id = $1 AND a.status = 'ativa' AND (a.data_fim IS NULL OR a.data_fim >= CURRENT_DATE)) AS membros
     FROM planos p
     WHERE ${PLANO_VISIVEL} AND ($2::int IS NULL OR p.id = $2)
     ORDER BY p.preco_mensal ASC, p.id ASC`,
        [gymId, id]
    );
    return rows.map(formatar);
}

// Valida o corpo (criar ou editar). Devolve { erro } ou { dados }.
function validarPlano(corpo) {
    const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
    if (nome.length < 3 || nome.length > MAX_NOME) return { erro: `O nome deve ter entre 3 e ${MAX_NOME} caracteres` };
    if (corpo.descricao !== undefined && corpo.descricao !== null && typeof corpo.descricao !== 'string') return { erro: 'Descrição inválida' };
    const descricao = (corpo.descricao ?? '').trim();
    if (descricao.length > MAX_DESCRICAO) return { erro: `Descrição demasiado longa (máximo ${MAX_DESCRICAO} caracteres)` };
    const preco = Number(corpo.preco);
    if (corpo.preco === '' || corpo.preco === null || corpo.preco === undefined || !Number.isFinite(preco) || preco <= 0) return { erro: 'Indique um preço maior que zero' };
    if (preco > PRECO_MAXIMO) return { erro: 'Preço demasiado alto' };
    if (corpo.ciclo !== undefined && !Object.prototype.hasOwnProperty.call(CICLOS, corpo.ciclo)) return { erro: 'Ciclo inválido' };
    if (typeof corpo.cor !== 'string' || !COR_REGEX.test(corpo.cor)) return { erro: 'Cor inválida' };
    const areas = corpo.areas;
    if (!Array.isArray(areas) || areas.some((a) => typeof a !== 'string' || a === '')) return { erro: 'Áreas inválidas' };
    const unicas = [...new Set(areas)];
    if (unicas.length === 0) return { erro: 'Escolha pelo menos uma área de acesso' };
    if (unicas.length > 50) return { erro: 'Áreas a mais' };
    return { dados: { nome, descricao: descricao === '' ? null : descricao, preco: Math.round(preco * 100) / 100, ciclo: corpo.ciclo, cor: corpo.cor.toUpperCase(), areas: unicas } };
}

// As áreas têm de existir e ser deste ginásio
async function areasDoGinasio(db, gymId, ids) {
    const { rows } = await db.query('SELECT id FROM gym_areas WHERE gym_id = $1 AND id = ANY($2::text[])', [gymId, ids]);
    return rows.length === ids.length;
}

async function gravarAreas(db, planoId, ids) {
    await db.query('DELETE FROM plano_areas WHERE plano_id = $1', [planoId]);
    await db.query('INSERT INTO plano_areas (plano_id, area_id) SELECT $1, UNNEST($2::text[])', [planoId, ids]);
}

// GET /api/planos/todos — todos os planos do ginásio (também os inativos), com áreas e nº de membros
router.get('/todos', auth, async (req, res) => {
    try {
        res.json(await listarPlanos(pool, req.user.gym_id || 1));
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar os planos' });
    }
});

// POST /api/planos — cria um plano
router.post('/', auth, async (req, res) => {
    const { erro, dados } = validarPlano(req.body);
    if (erro) return res.status(400).json({ error: erro });
    const gymId = req.user.gym_id || 1;
    const duracao = CICLOS[dados.ciclo ?? 'mensal'];
    const anual = duracao >= 365;

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        const repetido = await client.query(
            `SELECT 1 FROM planos p WHERE ${PLANO_VISIVEL} AND LOWER(p.nome) = LOWER($2)`, [gymId, dados.nome]
        );
        if (repetido.rows.length > 0) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Já existe um plano com esse nome' }); }
        if (!(await areasDoGinasio(client, gymId, dados.areas))) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Alguma das áreas escolhidas não existe' }); }

        const { rows: [novo] } = await client.query(
            `INSERT INTO planos (nome, descricao, preco_mensal, preco_anual, duracao_dias, cor, gyms_permitidos, criado_por, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, ARRAY[$7::int], $8, 'ativo', NOW(), NOW())
       RETURNING id`,
            [dados.nome, dados.descricao, anual ? Math.round((dados.preco / 12) * 100) / 100 : dados.preco, anual ? dados.preco : null, duracao, dados.cor, gymId, req.user.id]
        );
        await gravarAreas(client, novo.id, dados.areas);
        await client.query('COMMIT');
        res.status(201).json({ plano: (await listarPlanos(pool, gymId, novo.id))[0] });
    } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        console.error(err);
        res.status(500).json({ error: 'Erro ao criar o plano' });
    } finally {
        if (client) client.release();
    }
});

// PUT /api/planos/:id — edita um plano (as assinaturas que já existem mantêm o valor que pagaram)
router.put('/:id', auth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Plano inválido' });
    const { erro, dados } = validarPlano(req.body);
    if (erro) return res.status(400).json({ error: erro });
    const gymId = req.user.gym_id || 1;

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        const { rows: [atual] } = await client.query(
            `SELECT p.id, p.duracao_dias, p.preco_anual FROM planos p WHERE p.id = $2 AND ${PLANO_VISIVEL} FOR UPDATE`, [gymId, id]
        );
        if (!atual) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Plano não encontrado' }); }

        const repetido = await client.query(
            `SELECT 1 FROM planos p WHERE ${PLANO_VISIVEL} AND LOWER(p.nome) = LOWER($2) AND p.id <> $3`, [gymId, dados.nome, id]
        );
        if (repetido.rows.length > 0) { await client.query('ROLLBACK'); return res.status(409).json({ error: 'Já existe um plano com esse nome' }); }
        if (!(await areasDoGinasio(client, gymId, dados.areas))) { await client.query('ROLLBACK'); return res.status(400).json({ error: 'Alguma das áreas escolhidas não existe' }); }

        // Sem ciclo no pedido, mantém a duração atual (planos com duração fora do normal)
        const duracao = dados.ciclo ? CICLOS[dados.ciclo] : Number(atual.duracao_dias);
        const anual = duracao >= 365;
        await client.query(
            `UPDATE planos SET nome = $1, descricao = $2, preco_mensal = $3, preco_anual = $4, duracao_dias = $5, cor = $6, updated_at = NOW()
       WHERE id = $7`,
            [dados.nome, dados.descricao,
                anual ? Math.round((dados.preco / 12) * 100) / 100 : dados.preco,
                anual ? dados.preco : atual.preco_anual,
                duracao, dados.cor, id]
        );
        await gravarAreas(client, id, dados.areas);
        await client.query('COMMIT');
        res.json({ plano: (await listarPlanos(pool, gymId, id))[0] });
    } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        console.error(err);
        res.status(500).json({ error: 'Erro ao atualizar o plano' });
    } finally {
        if (client) client.release();
    }
});

// PATCH /api/planos/:id/estado  { ativo: true|false } — um plano inativo deixa de poder ser escolhido
// para novos membros; quem já o tem continua com ele.
router.patch('/:id/estado', auth, async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Plano inválido' });
    if (typeof req.body.ativo !== 'boolean') return res.status(400).json({ error: 'Indique se o plano fica ativo' });
    try {
        const { rows } = await pool.query(
            `UPDATE planos p SET status = $3, updated_at = NOW() WHERE p.id = $2 AND ${PLANO_VISIVEL} RETURNING p.id, p.status`,
            [req.user.gym_id || 1, id, req.body.ativo ? 'ativo' : 'inativo']
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Plano não encontrado' });
        res.json({ plano: rows[0] });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao alterar o estado do plano' });
    }
});

module.exports = router;