const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const { PERFIS_TREINADOR, PERFIL_MEMBRO } = require('../utils/perfis');
const { soDoProprio } = require('../utils/permissoes');

// Têm de ser iguais aos da restrição aulas_tipo_check da base de dados (e a app/src/lib/aulas.ts)
const TIPOS_AULA = ['musculacao', 'cardio', 'yoga', 'pilates', 'crossfit', 'danca', 'spinning', 'funcional', 'outro'];
const HORA_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_NOME = 60;
const MAX_DESCRICAO = 500;
const MAX_VAGAS = 200;
const CHAVE_BLOQUEIO = 7002; // serializa a criação de aulas do mesmo ginásio

// Recusa "esperada" (erro de quem pede): leva o código HTTP e a mensagem
class Recusa extends Error {
    constructor(status, mensagem) {
        super(mensagem);
        this.status = status;
    }
}

// Número inteiro, ou null se vier vazio/inválido (Number(null) e Number('') dariam 0, que passaria como válido)
function inteiro(valor) {
    if (valor === undefined || valor === null || (typeof valor === 'string' && valor.trim() === '')) return null;
    const n = Number(valor);
    return Number.isInteger(n) ? n : null;
}

// GET /api/aulas — a grelha semanal: as aulas ativas do ginásio, com o treinador e as inscrições.
// Um treinador (que não tem "aulas.todas") só recebe as suas.
router.get('/', auth, async (req, res) => {
    try {
        const proprias = soDoProprio(req, 'aulas.todas');
        const { rows } = await pool.query(
            `SELECT a.id, a.nome, a.descricao, a.tipo, a.dia_semana,
              to_char(a.hora_inicio, 'HH24:MI') AS hora_inicio,
              to_char(a.hora_fim, 'HH24:MI') AS hora_fim,
              a.capacidade_max, a.status, a.instrutor_id, u.nome AS instrutor,
              (SELECT COUNT(*)::int FROM aula_participantes p WHERE p.aula_id = a.id) AS inscritos
       FROM aulas a
                JOIN usuarios u ON u.id = a.instrutor_id
       WHERE a.gym_id = $1 AND a.status = 'ativa'
         AND ($2::int IS NULL OR a.instrutor_id = $2)
       ORDER BY a.dia_semana, a.hora_inicio, a.id`,
            [req.user.gym_id || 1, proprias ? req.user.id : null]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar aulas' });
    }
});

// POST /api/aulas — cria uma aula semanal (repete-se todas as semanas nesse dia e hora)
router.post('/', auth, async (req, res) => {
    const { nome, descricao, tipo, dia_semana, hora_inicio, hora_fim, capacidade_max, instrutor_id } = req.body;
    const gymId = req.user.gym_id || 1;

    const titulo = typeof nome === 'string' ? nome.trim() : '';
    if (titulo.length < 3 || titulo.length > MAX_NOME) {
        return res.status(400).json({ error: `O nome deve ter entre 3 e ${MAX_NOME} caracteres` });
    }
    if (descricao !== undefined && descricao !== null && typeof descricao !== 'string') {
        return res.status(400).json({ error: 'Descrição inválida' });
    }
    const notas = (descricao ?? '').trim();
    if (notas.length > MAX_DESCRICAO) {
        return res.status(400).json({ error: `Descrição demasiado longa (máximo ${MAX_DESCRICAO} caracteres)` });
    }
    if (!TIPOS_AULA.includes(tipo)) return res.status(400).json({ error: 'Tipo de aula inválido' });

    const dia = inteiro(dia_semana);
    if (dia === null || dia < 0 || dia > 6) return res.status(400).json({ error: 'Dia da semana inválido' });
    if (typeof hora_inicio !== 'string' || !HORA_REGEX.test(hora_inicio)) return res.status(400).json({ error: 'Hora de início inválida' });
    if (typeof hora_fim !== 'string' || !HORA_REGEX.test(hora_fim)) return res.status(400).json({ error: 'Hora de fim inválida' });
    if (hora_fim <= hora_inicio) return res.status(400).json({ error: 'A hora de fim tem de ser depois da hora de início' });

    const vagas = inteiro(capacidade_max);
    if (vagas === null || vagas < 1 || vagas > MAX_VAGAS) {
        return res.status(400).json({ error: `As vagas devem ser entre 1 e ${MAX_VAGAS}` });
    }
    // Um treinador só cria aulas em seu nome: se vier outro treinador no pedido, recusa; se não vier, é ele
    const proprias = soDoProprio(req, 'aulas.todas');
    if (proprias && instrutor_id !== undefined && instrutor_id !== null && instrutor_id !== '' && inteiro(instrutor_id) !== req.user.id) {
        return res.status(403).json({ error: 'Só pode criar aulas em seu nome' });
    }
    const instrutorId = proprias ? req.user.id : inteiro(instrutor_id);
    if (instrutorId === null || instrutorId <= 0) return res.status(400).json({ error: 'Escolha o treinador' });

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock($1, $2)', [CHAVE_BLOQUEIO, gymId]);

        const instrutor = await client.query(
            `SELECT id FROM usuarios WHERE id = $1 AND gym_id = $2 AND perfil_id = ANY($3::int[]) AND status = 'ativo'`,
            [instrutorId, gymId, PERFIS_TREINADOR]
        );
        if (instrutor.rows.length === 0) throw new Recusa(404, 'Treinador não encontrado ou inativo');

        // O mesmo treinador não pode dar duas aulas ao mesmo tempo no mesmo dia da semana.
        // Aulas "encostadas" (uma acaba às 11:00 e a outra começa às 11:00) são permitidas.
        const choque = await client.query(
            `SELECT nome FROM aulas
       WHERE gym_id = $1 AND instrutor_id = $2 AND dia_semana = $3 AND status = 'ativa'
         AND hora_inicio < $5::time AND hora_fim > $4::time
       LIMIT 1`,
            [gymId, instrutorId, dia, hora_inicio, hora_fim]
        );
        if (choque.rows.length > 0) {
            throw new Recusa(409, `O treinador já dá a aula "${choque.rows[0].nome}" nesse horário`);
        }

        const { rows: [aula] } = await client.query(
            `INSERT INTO aulas
       (gym_id, instrutor_id, nome, descricao, tipo, dia_semana, hora_inicio, hora_fim, capacidade_max, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7::time, $8::time, $9, 'ativa', NOW(), NOW())
       RETURNING id, status`,
            [gymId, instrutorId, titulo, notas === '' ? null : notas, tipo, dia, hora_inicio, hora_fim, vagas]
        );
        await client.query('COMMIT');
        res.status(201).json({ aula });
    } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        if (err instanceof Recusa) return res.status(err.status).json({ error: err.message });
        console.error(err);
        res.status(500).json({ error: 'Erro ao criar a aula' });
    } finally {
        if (client) client.release();
    }
});

// PATCH /api/aulas/:id/estado — cancela uma aula (as inscrições ficam guardadas)
router.patch('/:id/estado', auth, async (req, res) => {
    const id = inteiro(req.params.id);
    const gymId = req.user.gym_id || 1;
    if (id === null || id <= 0) return res.status(400).json({ error: 'Aula inválida' });
    if (req.body.estado !== 'cancelada') return res.status(400).json({ error: 'Estado inválido' });

    try {
        // Um treinador só cancela as SUAS aulas; a de outro treinador responde "não encontrada" (não revela que existe)
        const dono = soDoProprio(req, 'aulas.todas') ? req.user.id : null;
        // Um único UPDATE condicionado: só cancela uma aula que ainda não esteja cancelada
        const { rows } = await pool.query(
            `UPDATE aulas SET status = 'cancelada', updated_at = NOW()
       WHERE id = $1 AND gym_id = $2 AND status <> 'cancelada' AND ($3::int IS NULL OR instrutor_id = $3)
       RETURNING id, status`,
            [id, gymId, dono]
        );
        if (rows.length > 0) return res.json({ aula: rows[0] });

        const existe = await pool.query('SELECT 1 FROM aulas WHERE id = $1 AND gym_id = $2 AND ($3::int IS NULL OR instrutor_id = $3)', [id, gymId, dono]);
        if (existe.rows.length === 0) return res.status(404).json({ error: 'Aula não encontrada' });
        return res.status(409).json({ error: 'Esta aula já foi cancelada' });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao cancelar a aula' });
    }
});

// ---------------------------------------------------------------------------------------------------
// PARTICIPANTES E PRESENÇAS. A inscrição repete-se todas as semanas; a presença é marcada POR SEMANA
// (tabela aula_presencas, com a segunda-feira da semana). Um treinador só mexe nas SUAS aulas; a aula de
// outro responde "não encontrada" (não revela que existe).
// ---------------------------------------------------------------------------------------------------
const SEMANA_ATUAL = `date_trunc('week', CURRENT_DATE)::date`; // segunda-feira desta semana

// A aula (do ginásio e, se for treinador, dele) com a semana atual e se já começou nesta semana
async function aulaDaSemana(db, id, req, bloquear = false) {
    const { rows: [aula] } = await db.query(
        `SELECT a.id, a.nome, a.dia_semana, a.capacidade_max, a.status, a.instrutor_id,
            to_char(a.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(a.hora_fim, 'HH24:MI') AS hora_fim,
            to_char(${SEMANA_ATUAL}, 'YYYY-MM-DD') AS semana,
            COALESCE((${SEMANA_ATUAL} + ((a.dia_semana + 6) % 7) + a.hora_inicio) <= LOCALTIMESTAMP, false) AS ja_comecou
     FROM aulas a
     WHERE a.id = $1 AND a.gym_id = $2 AND ($3::int IS NULL OR a.instrutor_id = $3)
     ${bloquear ? 'FOR UPDATE OF a' : ''}`,
        [id, req.user.gym_id || 1, soDoProprio(req, 'aulas.todas') ? req.user.id : null]
    );
    return aula;
}

// GET /api/aulas/:id/participantes — inscritos e quem esteve presente ESTA semana
router.get('/:id/participantes', auth, async (req, res) => {
    const id = inteiro(req.params.id);
    if (id === null || id <= 0) return res.status(400).json({ error: 'Aula inválida' });
    try {
        const aula = await aulaDaSemana(pool, id, req);
        if (!aula) return res.status(404).json({ error: 'Aula não encontrada' });
        const { rows } = await pool.query(
            `SELECT p.membro_id, u.nome, u.foto_url, to_char(p.data_inscricao, 'YYYY-MM-DD') AS inscrito_em,
              (pr.membro_id IS NOT NULL) AS presente
       FROM aula_participantes p
                JOIN usuarios u ON u.id = p.membro_id
                LEFT JOIN aula_presencas pr
                          ON pr.aula_id = p.aula_id AND pr.membro_id = p.membro_id AND pr.semana = ${SEMANA_ATUAL}
       WHERE p.aula_id = $1
       ORDER BY u.nome, p.membro_id`,
            [id]
        );
        res.json({ aula, participantes: rows });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar os participantes' });
    }
});

// POST /api/aulas/:id/participantes — inscreve um membro (fica inscrito em todas as semanas)
router.post('/:id/participantes', auth, async (req, res) => {
    const id = inteiro(req.params.id);
    const membroId = inteiro(req.body.membro_id);
    if (id === null || id <= 0) return res.status(400).json({ error: 'Aula inválida' });
    if (membroId === null || membroId <= 0) return res.status(400).json({ error: 'Escolha o membro' });

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');
        // A aula fica bloqueada até ao fim: duas inscrições ao mesmo tempo não passam das vagas
        const aula = await aulaDaSemana(client, id, req, true);
        if (!aula) throw new Recusa(404, 'Aula não encontrada');
        if (aula.status !== 'ativa') throw new Recusa(409, 'Esta aula está cancelada');

        const membro = await client.query(
            `SELECT id FROM usuarios WHERE id = $1 AND gym_id = $2 AND perfil_id = $3 AND status = 'ativo'`,
            [membroId, req.user.gym_id || 1, PERFIL_MEMBRO]
        );
        if (membro.rows.length === 0) throw new Recusa(404, 'Membro não encontrado ou inativo');

        const { rows: [{ n }] } = await client.query('SELECT COUNT(*)::int AS n FROM aula_participantes WHERE aula_id = $1', [id]);
        if (aula.capacidade_max !== null && n >= aula.capacidade_max) throw new Recusa(409, 'A aula está cheia');

        const { rows } = await client.query(
            `INSERT INTO aula_participantes (aula_id, membro_id, data_inscricao, presente)
       VALUES ($1, $2, NOW(), false)
       ON CONFLICT (aula_id, membro_id) DO NOTHING
       RETURNING membro_id`,
            [id, membroId]
        );
        if (rows.length === 0) throw new Recusa(409, 'Este membro já está inscrito nesta aula');
        await client.query('COMMIT');
        res.status(201).json({ membro_id: membroId, inscritos: n + 1 });
    } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        if (err instanceof Recusa) return res.status(err.status).json({ error: err.message });
        console.error(err);
        res.status(500).json({ error: 'Erro ao inscrever o membro' });
    } finally {
        if (client) client.release();
    }
});

// DELETE /api/aulas/:id/participantes/:membroId — tira a inscrição (o histórico de presenças fica guardado)
router.delete('/:id/participantes/:membroId', auth, async (req, res) => {
    const id = inteiro(req.params.id);
    const membroId = inteiro(req.params.membroId);
    if (id === null || id <= 0 || membroId === null || membroId <= 0) return res.status(400).json({ error: 'Pedido inválido' });
    try {
        const aula = await aulaDaSemana(pool, id, req);
        if (!aula) return res.status(404).json({ error: 'Aula não encontrada' });
        const { rowCount } = await pool.query('DELETE FROM aula_participantes WHERE aula_id = $1 AND membro_id = $2', [id, membroId]);
        if (rowCount === 0) return res.status(404).json({ error: 'Este membro não está inscrito nesta aula' });
        res.json({ ok: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao remover a inscrição' });
    }
});

// PUT /api/aulas/:id/participantes/:membroId/presenca  { presente: true|false } — presença DESTA semana.
// Só se marca presente depois de a aula ter começado nesta semana (desmarcar é sempre possível).
router.put('/:id/participantes/:membroId/presenca', auth, async (req, res) => {
    const id = inteiro(req.params.id);
    const membroId = inteiro(req.params.membroId);
    const { presente } = req.body;
    if (id === null || id <= 0 || membroId === null || membroId <= 0) return res.status(400).json({ error: 'Pedido inválido' });
    if (typeof presente !== 'boolean') return res.status(400).json({ error: 'Indique se esteve presente' });
    try {
        const aula = await aulaDaSemana(pool, id, req);
        if (!aula) return res.status(404).json({ error: 'Aula não encontrada' });
        if (aula.status !== 'ativa') return res.status(409).json({ error: 'Esta aula está cancelada' });

        const inscrito = await pool.query('SELECT 1 FROM aula_participantes WHERE aula_id = $1 AND membro_id = $2', [id, membroId]);
        if (inscrito.rows.length === 0) return res.status(404).json({ error: 'Este membro não está inscrito nesta aula' });

        if (presente) {
            if (!aula.ja_comecou) return res.status(409).json({ error: 'A aula ainda não começou esta semana' });
            await pool.query(
                `INSERT INTO aula_presencas (aula_id, membro_id, semana, marcada_por, marcada_em)
         VALUES ($1, $2, ${SEMANA_ATUAL}, $3, LOCALTIMESTAMP)
         ON CONFLICT (aula_id, membro_id, semana) DO NOTHING`,
                [id, membroId, req.user.id]
            );
        } else {
            await pool.query(`DELETE FROM aula_presencas WHERE aula_id = $1 AND membro_id = $2 AND semana = ${SEMANA_ATUAL}`, [id, membroId]);
        }
        res.json({ presente });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao registar a presença' });
    }
});

module.exports = router;