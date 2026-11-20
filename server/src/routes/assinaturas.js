const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');
const { criarAssinaturaComPagamento } = require('../utils/assinaturas');
const { metodoPagamentoValido } = require('../utils/metodosPagamento');
const { PERFIL_MEMBRO } = require('../utils/perfis');

// GET /api/assinaturas/membro/:membroId — histórico de assinaturas do membro
router.get('/membro/:membroId', auth, async (req, res) => {
    if (!/^\d+$/.test(req.params.membroId)) return res.status(400).json({ error: 'Membro inválido' });
    try {
        const { rows } = await pool.query(
            `SELECT a.*, p.nome AS plano_nome
             FROM assinaturas a
                      JOIN planos p ON p.id = a.plano_id
             WHERE a.membro_id = $1 AND a.gym_id = $2
             ORDER BY a.data_inicio DESC`,
            [req.params.membroId, req.user.gym_id]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar histórico de assinaturas' });
    }
});

// POST /api/assinaturas — troca ou renova o plano de um membro
router.post('/', auth, async (req, res) => {
    const { membro_id, plano_id, metodo_pagamento } = req.body;
    const gymId = req.user.gym_id;

    if (!membro_id || !plano_id) {
        return res.status(400).json({ error: 'membro_id e plano_id são obrigatórios' });
    }
    if (!Number.isInteger(Number(membro_id)) || !Number.isInteger(Number(plano_id))) {
        return res.status(400).json({ error: 'membro_id e plano_id inválidos' });
    }

    if (!metodoPagamentoValido(metodo_pagamento)) {
        return res.status(400).json({ error: 'Método de pagamento inválido' });
    }

    let client;
    try {
        client = await pool.connect();
        await client.query('BEGIN');

        // Só se pode atribuir plano a um MEMBRO (perfil 7) do próprio ginásio
        const membroResult = await client.query(
            'SELECT id FROM usuarios WHERE id = $1 AND gym_id = $2 AND perfil_id = $3',
            [membro_id, gymId, PERFIL_MEMBRO]
        );
        if (membroResult.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Membro não encontrado' });
        }

        const planoResult = await client.query('SELECT * FROM planos WHERE id = $1', [plano_id]);
        const plano = planoResult.rows[0];
        if (!plano) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Plano não encontrado' });
        }

        // Encerra a assinatura ativa anterior, se houver — ajusta data_fim para
        // hoje só se ela ainda não tivesse vencido (troca antecipada); se já
        // tinha vencido naturalmente (renovação), mantém a data_fim original.
        await client.query(
            `UPDATE assinaturas
             SET status = 'cancelada', data_fim = LEAST(data_fim, CURRENT_DATE), updated_at = NOW()
             WHERE membro_id = $1 AND status = 'ativa'`,
            [membro_id]
        );

        // Cria a assinatura e o pagamento (valor sempre vindo do plano) na mesma transação
        const { assinatura, pagamento } = await criarAssinaturaComPagamento(client, {
            membroId: membro_id,
            plano,
            gymId,
            metodoPagamento: metodo_pagamento,
            criadoPor: req.user.id,
        });

        await client.query('COMMIT');
        res.status(201).json({ assinatura, pagamento, plano_nome: plano.nome });
    } catch (err) {
        if (client) await client.query('ROLLBACK').catch(() => {});
        console.error(err);
        res.status(500).json({ error: 'Erro ao trocar/renovar plano' });
    } finally {
        if (client) client.release();
    }
});

module.exports = router;