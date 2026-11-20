const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const auth = require('../middleware/auth');

// Têm de ser iguais às da restrição gym_areas_status_check e a app/src/lib/areas.ts
const ESTADOS = ['ativo', 'inativo', 'manutencao'];
const ICONES = ['Dumbbell', 'Heart', 'Flame', 'Sparkles', 'Activity', 'Swords'];
const MAX_NOME = 60;
const MAX_DESCRICAO = 200;
const MAX_CAPACIDADE = 1000;

// Texto sem acentos, minúsculas e hífens: "Yoga e Pilates" -> "yoga-e-pilates" (serve de id da área)
function slug(texto) {
    return texto
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'area';
}

// Valida o corpo de um pedido (criar ou editar). Devolve { erro } ou { dados }.
function validar(corpo) {
    const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : '';
    if (nome.length < 2 || nome.length > MAX_NOME) return { erro: `O nome deve ter entre 2 e ${MAX_NOME} caracteres` };
    if (corpo.descricao !== undefined && corpo.descricao !== null && typeof corpo.descricao !== 'string') return { erro: 'Descrição inválida' };
    const descricao = (corpo.descricao ?? '').trim();
    if (descricao.length > MAX_DESCRICAO) return { erro: `Descrição demasiado longa (máximo ${MAX_DESCRICAO} caracteres)` };
    const icon = corpo.icon ?? 'Dumbbell';
    if (!ICONES.includes(icon)) return { erro: 'Ícone inválido' };
    const capacidade = Number(corpo.capacidade);
    if (corpo.capacidade === '' || corpo.capacidade === null || !Number.isInteger(capacidade) || capacidade < 1 || capacidade > MAX_CAPACIDADE) {
        return { erro: `A capacidade deve ser entre 1 e ${MAX_CAPACIDADE}` };
    }
    const status = corpo.status ?? 'ativo';
    if (!ESTADOS.includes(status)) return { erro: 'Estado inválido' };
    return { dados: { nome, descricao: descricao === '' ? null : descricao, icon, capacidade, status } };
}

// GET /api/areas — as áreas do ginásio e quantas pessoas estão lá dentro AGORA.
// "Dentro" = a última passagem válida de hoje do membro foi uma ENTRADA nessa área (a saída tira-o).
router.get('/', auth, async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT g.id, g.nome, g.descricao, g.icon, g.capacidade, g.status, COALESCE(o.n, 0)::int AS ocupacao
       FROM gym_areas g
                LEFT JOIN (
           SELECT area_id, COUNT(*) AS n
           FROM (SELECT DISTINCT ON (membro_id) membro_id, tipo, area_id
                 FROM checkins
                 WHERE gym_id = $1 AND valido = true AND membro_id IS NOT NULL AND DATE(data_hora) = CURRENT_DATE
                 ORDER BY membro_id, data_hora DESC, id DESC) ultimas
           WHERE tipo = 'entrada' AND area_id IS NOT NULL
           GROUP BY area_id
       ) o ON o.area_id = g.id
       WHERE g.gym_id = $1
       ORDER BY g.nome, g.id`,
            [req.user.gym_id || 1]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar as áreas' });
    }
});

// POST /api/areas — cria uma área (o id é gerado a partir do nome, ex.: "yoga-e-pilates")
router.post('/', auth, async (req, res) => {
    const { erro, dados } = validar(req.body);
    if (erro) return res.status(400).json({ error: erro });
    const gymId = req.user.gym_id || 1;
    try {
        const repetida = await pool.query('SELECT 1 FROM gym_areas WHERE gym_id = $1 AND LOWER(nome) = LOWER($2)', [gymId, dados.nome]);
        if (repetida.rows.length > 0) return res.status(409).json({ error: 'Já existe uma área com esse nome' });

        // O id é a chave da tabela (texto, sem valor automático): procura um livre
        const base = slug(dados.nome);
        const { rows: usados } = await pool.query('SELECT id FROM gym_areas WHERE id = $1 OR id LIKE $2', [base, `${base}-%`]);
        const ocupados = new Set(usados.map((u) => u.id));
        let id = base;
        for (let n = 2; ocupados.has(id); n += 1) id = `${base}-${n}`;

        const { rows: [area] } = await pool.query(
            `INSERT INTO gym_areas (id, gym_id, nome, descricao, icon, capacidade, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
       RETURNING id, nome, descricao, icon, capacidade, status`,
            [id, gymId, dados.nome, dados.descricao, dados.icon, dados.capacidade, dados.status]
        );
        res.status(201).json({ area: { ...area, ocupacao: 0 } });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao criar a área' });
    }
});

// PUT /api/areas/:id — edita uma área. Para a fechar usa-se o estado "inativo" ou "manutencao" (não se apaga).
router.put('/:id', auth, async (req, res) => {
    const { erro, dados } = validar(req.body);
    if (erro) return res.status(400).json({ error: erro });
    const gymId = req.user.gym_id || 1;
    try {
        const repetida = await pool.query(
            'SELECT 1 FROM gym_areas WHERE gym_id = $1 AND LOWER(nome) = LOWER($2) AND id <> $3',
            [gymId, dados.nome, req.params.id]
        );
        if (repetida.rows.length > 0) return res.status(409).json({ error: 'Já existe uma área com esse nome' });

        const { rows } = await pool.query(
            `UPDATE gym_areas SET nome = $1, descricao = $2, icon = $3, capacidade = $4, status = $5, updated_at = NOW()
       WHERE id = $6 AND gym_id = $7
       RETURNING id, nome, descricao, icon, capacidade, status`,
            [dados.nome, dados.descricao, dados.icon, dados.capacidade, dados.status, req.params.id, gymId]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'Área não encontrada' });
        res.json({ area: rows[0] });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao atualizar a área' });
    }
});

module.exports = router;