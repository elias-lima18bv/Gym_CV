const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');

const { PERFIL_MEMBRO } = require('../utils/perfis');

// Períodos do gráfico de receitas. Os valores são fixos (lista fechada abaixo) e
// só entram no SQL depois de validar a chave recebida, por isso não há risco de injeção.
//  - granularidade: cada barra do gráfico representa 1 dia, 1 semana ou 1 mês
//  - inicio: primeiro dia do período (entre parênteses por causa do "::date")
const PERIODOS = {
    '7d': { granularidade: 'day', inicio: '(CURRENT_DATE - 6)' },
    '30d': { granularidade: 'day', inicio: '(CURRENT_DATE - 29)' },
    '90d': { granularidade: 'week', inicio: '(CURRENT_DATE - 89)' },
    '1y': { granularidade: 'month', inicio: "((date_trunc('month', CURRENT_DATE) - interval '11 months')::date)" },
};

// GET /api/dashboard/stats — números dos cartões, atividade recente e faturas pendentes
router.get('/stats', auth, async (req, res) => {
    try {
        const gymId = req.user.gym_id || 1;

        const [
            totalMembros,
            novosMembros,
            membrosAtivos,
            receitaMes,
            receitaMesAnterior,
            pendentes,
            atividade,
            faturas,
        ] = await Promise.all([
            pool.query(
                `SELECT COUNT(*) FROM usuarios WHERE gym_id = $1 AND perfil_id = $2`,
                [gymId, PERFIL_MEMBRO]
            ),
            pool.query(
                `SELECT COUNT(*) FROM usuarios
                 WHERE gym_id = $1 AND perfil_id = $2
                   AND created_at >= date_trunc('month', CURRENT_DATE)`,
                [gymId, PERFIL_MEMBRO]
            ),
            pool.query(
                `SELECT COUNT(*) FROM usuarios
                 WHERE gym_id = $1 AND perfil_id = $2 AND status = 'ativo'`,
                [gymId, PERFIL_MEMBRO]
            ),
            pool.query(
                `SELECT COALESCE(SUM(valor), 0) AS total FROM pagamentos
                 WHERE gym_id = $1 AND status = 'pago'
                   AND data_pagamento >= date_trunc('month', CURRENT_DATE)
                   AND data_pagamento <  date_trunc('month', CURRENT_DATE) + interval '1 month'`,
                [gymId]
            ),
            pool.query(
                `SELECT COALESCE(SUM(valor), 0) AS total FROM pagamentos
                 WHERE gym_id = $1 AND status = 'pago'
                   AND data_pagamento >= date_trunc('month', CURRENT_DATE) - interval '1 month'
                   AND data_pagamento <  date_trunc('month', CURRENT_DATE)`,
                [gymId]
            ),
            pool.query(
                `SELECT COALESCE(SUM(valor), 0) AS total, COUNT(*) AS quantidade
                 FROM pagamentos WHERE gym_id = $1 AND status = 'pendente'`,
                [gymId]
            ),
            // Só check-ins válidos: as tentativas recusadas não são "atividade"
            pool.query(
                `SELECT c.id, u.nome, u.foto_url, c.data_hora, c.metodo, c.tipo
                 FROM checkins c
                          JOIN usuarios u ON c.membro_id = u.id
                 WHERE c.gym_id = $1 AND c.valido = true AND DATE(c.data_hora) = CURRENT_DATE
                 ORDER BY c.data_hora DESC
                     LIMIT 8`,
                [gymId]
            ),
            pool.query(
                `SELECT p.id, u.nome, p.descricao, p.valor,
                        to_char(p.data_vencimento, 'YYYY-MM-DD') AS data_vencimento,
                        (p.data_vencimento < CURRENT_DATE) AS vencida
                 FROM pagamentos p
                          JOIN usuarios u ON p.membro_id = u.id
                 WHERE p.gym_id = $1 AND p.status = 'pendente'
                 ORDER BY p.data_vencimento ASC
                     LIMIT 6`,
                [gymId]
            ),
        ]);

        res.json({
            totalMembros: parseInt(totalMembros.rows[0].count),
            novosMembrosMes: parseInt(novosMembros.rows[0].count),
            membrosAtivos: parseInt(membrosAtivos.rows[0].count),
            receitaMensal: parseFloat(receitaMes.rows[0].total),
            receitaMesAnterior: parseFloat(receitaMesAnterior.rows[0].total),
            pagamentosPendentes: {
                total: parseFloat(pendentes.rows[0].total),
                quantidade: parseInt(pendentes.rows[0].quantidade),
            },
            atividadeRecente: atividade.rows,
            faturasPendentes: faturas.rows.map((f) => ({ ...f, valor: parseFloat(f.valor) })),
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao carregar dashboard' });
    }
});

// GET /api/dashboard/treinador — o painel do personal trainer: SÓ os seus atletas, sessões e aulas (sem finanças).
// "Atleta" = membro ativo que tem uma sessão sua (não cancelada) nos últimos 90 dias ou já agendada,
// ou que está inscrito numa aula sua. O treinador é sempre quem faz o pedido (nunca vem do pedido).
const JANELA_ATLETAS = `
    WITH atletas AS (
        SELECT s.membro_id FROM sessoes_treino s
        WHERE s.gym_id = $1 AND s.treinador_id = $2 AND s.estado <> 'cancelada'
          AND s.data_hora_inicio >= CURRENT_DATE - 90
        UNION
        SELECT p.membro_id FROM aula_participantes p
                                    JOIN aulas a ON a.id = p.aula_id
        WHERE a.gym_id = $1 AND a.instrutor_id = $2 AND a.status = 'ativa'
    ), atletas_ativos AS (
        SELECT u.id, u.nome, u.foto_url FROM usuarios u
        WHERE u.id IN (SELECT membro_id FROM atletas) AND u.status = 'ativo' AND u.gym_id = $1
    )`;

router.get('/treinador', auth, async (req, res) => {
    try {
        const gymId = req.user.gym_id || 1;
        const eu = req.user.id;

        const [atletas, resumo, proximas, aulasHoje, atividade] = await Promise.all([
            pool.query(`${JANELA_ATLETAS} SELECT COUNT(*)::int AS total FROM atletas_ativos`, [gymId, eu]),
            pool.query(
                `SELECT
                     COUNT(*) FILTER (WHERE estado <> 'cancelada' AND data_hora_inicio::date = CURRENT_DATE)::int AS sessoes_hoje,
                     COUNT(*) FILTER (WHERE estado = 'agendada' AND data_hora_inicio >= NOW()
                              AND data_hora_inicio < date_trunc('week', CURRENT_DATE) + interval '7 days')::int AS agendadas_semana,
                     COUNT(*) FILTER (WHERE estado = 'concluida' AND data_hora_inicio >= date_trunc('month', CURRENT_DATE)
                              AND data_hora_inicio < date_trunc('month', CURRENT_DATE) + interval '1 month')::int AS concluidas_mes,
                     COUNT(*) FILTER (WHERE estado = 'faltou' AND data_hora_inicio >= date_trunc('month', CURRENT_DATE)
                              AND data_hora_inicio < date_trunc('month', CURRENT_DATE) + interval '1 month')::int AS faltas_mes
                 FROM sessoes_treino WHERE gym_id = $1 AND treinador_id = $2`,
                [gymId, eu]
            ),
            pool.query(
                `SELECT s.id, u.nome AS atleta, u.foto_url, s.tipo_treino, s.duracao_min,
                        to_char(s.data_hora_inicio, 'YYYY-MM-DD') AS data, to_char(s.data_hora_inicio, 'HH24:MI') AS hora
                 FROM sessoes_treino s JOIN usuarios u ON u.id = s.membro_id
                 WHERE s.gym_id = $1 AND s.treinador_id = $2 AND s.estado = 'agendada' AND s.data_hora_inicio >= NOW()
                 ORDER BY s.data_hora_inicio LIMIT 6`,
                [gymId, eu]
            ),
            pool.query(
                `SELECT a.id, a.nome, a.tipo, to_char(a.hora_inicio, 'HH24:MI') AS hora_inicio, to_char(a.hora_fim, 'HH24:MI') AS hora_fim,
                        a.capacidade_max, (SELECT COUNT(*)::int FROM aula_participantes p WHERE p.aula_id = a.id) AS inscritos
                 FROM aulas a
                 WHERE a.gym_id = $1 AND a.instrutor_id = $2 AND a.status = 'ativa' AND a.dia_semana = EXTRACT(DOW FROM CURRENT_DATE)::int
                 ORDER BY a.hora_inicio`,
                [gymId, eu]
            ),
            // Só os check-ins válidos de hoje dos SEUS atletas
            pool.query(
                `${JANELA_ATLETAS}
                SELECT c.id, t.nome, t.foto_url, c.data_hora, c.metodo, c.tipo
                FROM checkins c JOIN atletas_ativos t ON t.id = c.membro_id
                WHERE c.gym_id = $1 AND c.valido = true AND DATE(c.data_hora) = CURRENT_DATE
                ORDER BY c.data_hora DESC LIMIT 8`,
                [gymId, eu]
            ),
        ]);

        const r = resumo.rows[0];
        const feitas = r.concluidas_mes + r.faltas_mes;
        res.json({
            totalAtletas: atletas.rows[0].total,
            sessoesHoje: r.sessoes_hoje,
            agendadasSemana: r.agendadas_semana,
            concluidasMes: r.concluidas_mes,
            faltasMes: r.faltas_mes,
            // % de sessões do mês a que o atleta compareceu (null enquanto não houver sessões terminadas)
            assiduidadeMes: feitas > 0 ? Math.round((r.concluidas_mes / feitas) * 100) : null,
            proximasSessoes: proximas.rows,
            aulasHoje: aulasHoje.rows,
            atividadeRecente: atividade.rows,
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao carregar o painel do treinador' });
    }
});

// GET /api/dashboard/receitas?periodo=7d|30d|90d|1y — dados do gráfico
// "Planos" = pagamentos ligados a uma assinatura; "Extras" = pagamentos avulsos.
// Os períodos sem pagamentos aparecem com zero (em vez de ficarem de fora do gráfico).
router.get('/receitas', auth, async (req, res) => {
    const periodo = req.query.periodo ?? '7d';
    const cfg = PERIODOS[periodo];
    if (!cfg) {
        return res.status(400).json({ error: 'Período inválido' });
    }

    try {
        const gymId = req.user.gym_id || 1;
        const { granularidade: g, inicio } = cfg;

        const { rows } = await pool.query(
            `WITH serie AS (
                SELECT generate_series(
                               date_trunc('${g}', ${inicio}::date),
                               date_trunc('${g}', CURRENT_DATE),
                               interval '1 ${g}'
                       )::date AS bucket
            )
             SELECT to_char(s.bucket, 'YYYY-MM-DD') AS data,
                    COALESCE(SUM(p.valor) FILTER (WHERE p.assinatura_id IS NOT NULL), 0) AS planos,
                    COALESCE(SUM(p.valor) FILTER (WHERE p.assinatura_id IS NULL), 0) AS extras
             FROM serie s
                      LEFT JOIN pagamentos p
                                ON p.gym_id = $1
                                    AND p.status = 'pago'
                                    AND p.data_pagamento >= ${inicio}::date
                              AND date_trunc('${g}', p.data_pagamento)::date = s.bucket
             GROUP BY s.bucket
             ORDER BY s.bucket`,
            [gymId]
        );

        res.json(
            rows.map((r) => ({ data: r.data, planos: parseFloat(r.planos), extras: parseFloat(r.extras) }))
        );
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao carregar receitas' });
    }
});

module.exports = router;