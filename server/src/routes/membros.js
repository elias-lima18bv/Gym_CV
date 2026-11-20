const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const auth = require('../middleware/auth');
const { gerarPin, gerarQrCode, gerarSenhaTemporaria } = require('../utils/credentials');
const { criarAssinaturaComPagamento } = require('../utils/assinaturas');
const { metodoPagamentoValido } = require('../utils/metodosPagamento');

const { PERFIL_MEMBRO } = require('../utils/perfis');

const UPLOAD_DIR = path.join(__dirname, '..', '..', 'uploads', 'photos');
if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
}

const storage = multer.diskStorage({
    destination: (req, file, cb) => cb(null, UPLOAD_DIR),
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `membro-${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
    },
});
const TIPOS_PERMITIDOS = ['image/jpeg', 'image/png', 'image/webp'];
const upload = multer({
    storage,
    fileFilter: (req, file, cb) => {
        if (!TIPOS_PERMITIDOS.includes(file.mimetype)) {
            return cb(new Error('Formato inválido. Envie JPEG, PNG ou WEBP.'));
        }
        cb(null, true);
    },
    limits: { fileSize: 5 * 1024 * 1024 },
});

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validarMembro({ nome, email, telefone, bi, data_nascimento, genero }) {
    if (!nome || nome.trim().length < 3) return 'Nome deve ter pelo menos 3 caracteres';
    if (!email || !EMAIL_REGEX.test(email)) return 'Email inválido';
    if (!telefone || telefone.trim().length < 7) return 'Telefone inválido';
    if (!bi || bi.trim().length < 5) return 'BI inválido';
    if (!data_nascimento) return 'Data de nascimento é obrigatória';
    if (new Date(data_nascimento) > new Date()) return 'Data de nascimento não pode ser no futuro';
    if (!genero) return 'Género é obrigatório';
    return null;
}

// Dentro do callback do multer o Express NÃO apanha erros: uma exceção ali (ou uma falha
// de base de dados antes do try) matava o servidor inteiro. Este invólucro transforma
// qualquer erro inesperado numa resposta 500 e apaga a foto que tenha ficado no disco.
function protegido(req, res, mensagem, fn) {
    return (uploadErr) => {
        Promise.resolve()
            .then(() => fn(uploadErr))
            .catch((err) => {
                console.error(err);
                if (req.file) fs.unlink(req.file.path, () => {});
                if (!res.headersSent) res.status(500).json({ error: mensagem });
            });
    };
}

// GET /api/membros — lista membros do ginásio, com o plano ativo (se houver)
router.get('/', auth, async (req, res) => {
    const gymId = req.user.gym_id;
    try {
        const { rows } = await pool.query(
            `SELECT
                 u.id, u.nome, u.email, u.telefone, u.foto_url, u.status,
                 u.bi, u.data_nascimento, u.genero, u.qr_code, u.pin_checkin, u.created_at,
                 a.id AS assinatura_id, a.data_inicio, a.data_fim, a.status AS assinatura_status,
                 p.id AS plano_id, p.nome AS plano_nome
             FROM usuarios u
                      LEFT JOIN LATERAL (
                 SELECT * FROM assinaturas
                 WHERE membro_id = u.id
                 ORDER BY (status = 'ativa') DESC, created_at DESC
                     LIMIT 1
           ) a ON true
                 LEFT JOIN planos p ON p.id = a.plano_id
             WHERE u.gym_id = $1 AND u.perfil_id = $2
             ORDER BY u.created_at DESC`,
            [gymId, PERFIL_MEMBRO]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar membros' });
    }
});

// GET /api/membros/opcoes — lista leve (id, nome, estado) para os seletores de atleta/membro.
// Não traz dados pessoais (BI, telefone, PIN, QR code), por isso pode ser vista por quem não vê a ficha completa.
router.get('/opcoes', auth, async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT id, nome, status FROM usuarios WHERE gym_id = $1 AND perfil_id = $2 ORDER BY nome`,
            [req.user.gym_id, PERFIL_MEMBRO]
        );
        res.json(rows);
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao buscar membros' });
    }
});

// POST /api/membros — cria membro + assinatura numa única transação
router.post('/', auth, (req, res) => {
    upload.single('foto')(req, res, protegido(req, res, 'Erro ao cadastrar membro', async (uploadErr) => {
        if (uploadErr) {
            return res.status(400).json({ error: uploadErr.message });
        }

        const {
            nome, email, telefone, bi, data_nascimento, genero,
            status = 'ativo', plano_id, metodo_pagamento,
        } = req.body;
        const gymId = req.user.gym_id;

        const erroValidacao = validarMembro({ nome, email, telefone, bi, data_nascimento, genero });
        if (erroValidacao) {
            if (req.file) fs.unlink(req.file.path, () => {});
            return res.status(400).json({ error: erroValidacao });
        }

        if (!metodoPagamentoValido(metodo_pagamento)) {
            if (req.file) fs.unlink(req.file.path, () => {});
            return res.status(400).json({ error: 'Método de pagamento inválido' });
        }

        // Atribuir plano cria assinatura e pagamento: só quem pode gerir assinaturas (req.pode vem do portão de acesso)
        if (plano_id && typeof req.pode === 'function' && !req.pode('assinaturas.gerir')) {
            if (req.file) fs.unlink(req.file.path, () => {});
            return res.status(403).json({ error: 'Sem permissão para atribuir planos' });
        }

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            const conflito = await client.query(
                'SELECT id, email, nome FROM usuarios WHERE email = $1 OR LOWER(nome) = LOWER($2)',
                [email, nome.trim()]
            );
            if (conflito.rows.length > 0) {
                await client.query('ROLLBACK');
                if (req.file) fs.unlink(req.file.path, () => {});
                const jaExiste = conflito.rows[0];
                const msg = jaExiste.email === email ? 'Email já cadastrado' : 'Já existe um membro cadastrado com esse nome';
                return res.status(409).json({ error: msg });
            }

            const senhaTemporaria = gerarSenhaTemporaria();
            const senha_hash = await bcrypt.hash(senhaTemporaria, 10);
            const qrCode = gerarQrCode();
            const pinCheckin = gerarPin();
            const fotoUrl = req.file ? `/uploads/photos/${req.file.filename}` : null;

            const novoUsuario = await client.query(
                `INSERT INTO usuarios
                 (nome, email, telefone, senha_hash, data_nascimento, genero, bi, gym_id, perfil_id,
                  status, email_verificado, foto_url, qr_code, pin_checkin, created_at, updated_at)
                 VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,false,$11,$12,$13,NOW(),NOW())
                     RETURNING id, nome, email, telefone, status, foto_url, qr_code, pin_checkin, created_at`,
                [nome.trim(), email, telefone, senha_hash, data_nascimento, genero, bi, gymId, PERFIL_MEMBRO,
                    status, fotoUrl, qrCode, pinCheckin]
            );
            const membro = novoUsuario.rows[0];

            let assinatura = null;
            let pagamento = null;
            if (plano_id) {
                const planoResult = await client.query('SELECT * FROM planos WHERE id = $1', [plano_id]);
                const plano = planoResult.rows[0];
                if (!plano) {
                    await client.query('ROLLBACK');
                    if (req.file) fs.unlink(req.file.path, () => {});
                    return res.status(400).json({ error: 'Plano não encontrado' });
                }

                // Cria a assinatura e o pagamento (valor sempre vindo do plano) na mesma transação
                const resultado = await criarAssinaturaComPagamento(client, {
                    membroId: membro.id,
                    plano,
                    gymId,
                    metodoPagamento: metodo_pagamento,
                    criadoPor: req.user.id,
                });
                assinatura = resultado.assinatura;
                pagamento = resultado.pagamento;
            }

            await client.query('COMMIT');

            res.status(201).json({ membro, assinatura, pagamento, senha_temporaria: senhaTemporaria });
        } catch (err) {
            await client.query('ROLLBACK');
            if (req.file) fs.unlink(req.file.path, () => {});
            console.error(err);
            res.status(500).json({ error: 'Erro ao cadastrar membro' });
        } finally {
            client.release();
        }
    }));
});

// PUT /api/membros/:id — atualiza dados pessoais (não mexe em senha, qr_code ou pin)
router.put('/:id', auth, (req, res) => {
    upload.single('foto')(req, res, protegido(req, res, 'Erro ao atualizar membro', async (uploadErr) => {
        if (uploadErr) {
            return res.status(400).json({ error: uploadErr.message });
        }

        const { id } = req.params;
        const gymId = req.user.gym_id;
        const { nome, email, telefone, bi, data_nascimento, genero, status } = req.body;
        // Se o pedido for recusado, a foto que acabou de ser enviada não fica esquecida no disco
        const descartarFotoNova = () => { if (req.file) fs.unlink(req.file.path, () => {}); };

        if (!/^\d+$/.test(id)) {
            descartarFotoNova();
            return res.status(400).json({ error: 'Membro inválido' });
        }
        const erroValidacao = validarMembro({ nome, email, telefone, bi, data_nascimento, genero });
        if (erroValidacao) {
            descartarFotoNova();
            return res.status(400).json({ error: erroValidacao });
        }

        try {
            // Só se pode editar um MEMBRO (perfil 7) do próprio ginásio
            const { rows: atual } = await pool.query(
                'SELECT foto_url FROM usuarios WHERE id = $1 AND gym_id = $2 AND perfil_id = $3',
                [id, gymId, PERFIL_MEMBRO]
            );
            if (atual.length === 0) {
                descartarFotoNova();
                return res.status(404).json({ error: 'Membro não encontrado' });
            }

            const conflito = await pool.query(
                `SELECT id, email, nome FROM usuarios
                 WHERE (email = $1 OR LOWER(nome) = LOWER($2)) AND id != $3`,
                [email, nome.trim(), id]
            );
            if (conflito.rows.length > 0) {
                descartarFotoNova();
                const jaExiste = conflito.rows[0];
                const msg = jaExiste.email === email ? 'Email já cadastrado' : 'Já existe um membro cadastrado com esse nome';
                return res.status(409).json({ error: msg });
            }

            const fotoUrl = req.file ? `/uploads/photos/${req.file.filename}` : null;
            const { rows } = await pool.query(
                `UPDATE usuarios SET
                                     nome = $1, email = $2, telefone = $3, bi = $4, data_nascimento = $5,
                                     genero = $6, status = $7, foto_url = COALESCE($8, foto_url), updated_at = NOW()
                 WHERE id = $9 AND gym_id = $10 AND perfil_id = $11
                     RETURNING id, nome, email, telefone, status, foto_url, bi, data_nascimento, genero`,
                [nome.trim(), email, telefone, bi, data_nascimento, genero, status, fotoUrl, id, gymId, PERFIL_MEMBRO]
            );

            if (rows.length === 0) {
                descartarFotoNova();
                return res.status(404).json({ error: 'Membro não encontrado' });
            }
            // Só agora, com a atualização feita, se apaga a foto antiga
            const fotoAntiga = atual[0].foto_url;
            if (req.file && fotoAntiga && fotoAntiga.startsWith('/uploads/photos/')) {
                fs.unlink(path.join(__dirname, '..', '..', fotoAntiga), () => {});
            }
            res.json(rows[0]);
        } catch (err) {
            descartarFotoNova();
            console.error(err);
            res.status(500).json({ error: 'Erro ao atualizar membro' });
        }
    }));
});

// DELETE /api/membros/:id — soft delete (mantém histórico de checkins/pagamentos)
router.delete('/:id', auth, async (req, res) => {
    const { id } = req.params;
    if (!/^\d+$/.test(id)) return res.status(400).json({ error: 'Membro inválido' });
    try {
        // Só desativa um MEMBRO (perfil 7) do próprio ginásio: nunca alguém da equipa nem de outro ginásio
        const { rows } = await pool.query(
            `UPDATE usuarios SET status = 'inativo', updated_at = NOW()
             WHERE id = $1 AND gym_id = $2 AND perfil_id = $3 RETURNING id`,
            [id, req.user.gym_id, PERFIL_MEMBRO]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Membro não encontrado' });
        }
        res.json({ success: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao remover membro' });
    }
});

module.exports = router;