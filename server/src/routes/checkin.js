const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const authMiddleware = require('../middleware/auth');

router.post('/', authMiddleware, async (req, res) => {
    const { credencial, method, terminalId } = req.body;
    // Área onde se entra (opcional: o ecrã de Check-in envia a área escolhida)
    const areaId = typeof req.body.area_id === 'string' && req.body.area_id !== '' ? req.body.area_id : null;
    // credencial = valor lido do QR (coluna qr_code) ou PIN digitado (coluna pin_checkin)
    // method = 'qr' | 'pin'
    const metodo = method === 'qr' ? 'qr_code' : 'pin';
    const ipAddress = req.ip;
    const registradoPor = req.user.id; // staff autenticado que operou o terminal

    try {
        const campoBusca = method === 'qr' ? 'qr_code' : 'pin_checkin';
        const { rows: usuarios } = await pool.query(
            `SELECT * FROM usuarios WHERE ${campoBusca} = $1`,
            [credencial]
        );
        const membro = usuarios[0];

        // A área tem de existir, ser deste ginásio e estar aberta; senão o pedido está errado (não se regista)
        if (areaId) {
            const { rows: [area] } = await pool.query(
                'SELECT status FROM gym_areas WHERE id = $1 AND gym_id = $2',
                [areaId, membro?.gym_id ?? req.user.gym_id ?? null]
            );
            if (!area || area.status !== 'ativo') {
                return res.status(400).json({ error: 'Área inválida ou fechada' });
            }
        }

        let valido = true;
        let motivoInvalido = null;
        const membroId = membro?.id ?? null;
        // Credencial desconhecida: não há membro, então usa o ginásio de quem opera o terminal
        const gymId = membro?.gym_id ?? req.user.gym_id ?? null;

        if (!membro) {
            valido = false;
            motivoInvalido = 'Credencial não encontrada';
        } else if (membro.status !== 'ativo') {
            valido = false;
            motivoInvalido = 'Membro inativo';
        }

        let tipo = 'entrada';
        if (valido) {
            const { rows: ultimos } = await pool.query(
                `SELECT tipo FROM checkins
                 WHERE membro_id = $1 AND valido = true AND DATE(data_hora) = CURRENT_DATE
                 ORDER BY data_hora DESC LIMIT 1`,
                [membroId]
            );
            tipo = (!ultimos[0] || ultimos[0].tipo === 'saida') ? 'entrada' : 'saida';

            // A assinatura só é exigida na ENTRADA. Quem já está dentro do ginásio pode
            // sempre registar a saída, mesmo que a assinatura tenha vencido entretanto.
            if (tipo === 'entrada') {
                const { rows: assinaturas } = await pool.query(
                    `SELECT plano_id, (data_fim IS NULL OR data_fim >= CURRENT_DATE) AS vigente
                     FROM assinaturas
                     WHERE membro_id = $1 AND status = 'ativa'
                     ORDER BY created_at DESC LIMIT 1`,
                    [membroId]
                );

                if (!assinaturas[0]) {
                    valido = false;
                    motivoInvalido = 'Sem assinatura ativa';
                } else if (!assinaturas[0].vigente) {
                    valido = false;
                    motivoInvalido = 'Assinatura vencida';
                } else if (areaId) {
                    // Um plano com áreas definidas só dá acesso a essas; um plano sem nenhuma dá acesso a todas
                    const { rows: [acesso] } = await pool.query(
                        `SELECT (NOT EXISTS (SELECT 1 FROM plano_areas WHERE plano_id = $1)
                     OR EXISTS (SELECT 1 FROM plano_areas WHERE plano_id = $1 AND area_id = $2)) AS permitido`,
                        [assinaturas[0].plano_id, areaId]
                    );
                    if (!acesso.permitido) {
                        valido = false;
                        motivoInvalido = 'O plano do membro não dá acesso a esta área';
                    }
                }
            }
        }

        // Sempre grava — tentativas inválidas também viram registro de auditoria
        try {
            await pool.query(
                `INSERT INTO checkins
                 (membro_id, gym_id, data_hora, metodo, valido, motivo_invalido, terminal_id, ip_address, registrado_por, tipo, area_id)
                 VALUES ($1, $2, NOW(), $3, $4, $5, $6, $7, $8, $9, $10)`,
                [membroId, gymId, metodo, valido, motivoInvalido, terminalId ?? 'web-app', ipAddress, registradoPor, tipo, areaId]
            );
        } catch (auditErr) {
            // Um check-in válido TEM de ficar registado, senão a entrada não existe: falha com erro.
            if (valido) throw auditErr;
            // Numa recusa, a falha de auditoria não deve esconder o motivo real ao operador.
            console.error('Falha ao gravar a tentativa recusada em checkins:', auditErr.message);
        }

        if (!valido) {
            return res.status(membro ? 403 : 404).json({ error: motivoInvalido });
        }

        res.json({
            success: true,
            type: tipo,
            member: { name: membro.nome },
            timestamp: new Date().toISOString(),
        });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro no servidor ao processar check-in.' });
    }
});

module.exports = router;