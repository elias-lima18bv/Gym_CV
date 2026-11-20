const express = require('express');
const router = express.Router();
const { infoDoPerfil } = require('../utils/permissoes');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { gerarPin, gerarQrCode } = require('../utils/credentials');
const { googleConfigurado, verificarCredencialGoogle } = require('../utils/google');
const crypto = require('crypto');

const { PERFIL_MEMBRO } = require('../utils/perfis');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Valida os campos obrigatórios do cadastro. Retorna null se tudo ok,
// ou uma string com a primeira mensagem de erro encontrada.
function validarCadastro({ nome, email, telefone, senha, data_nascimento, genero, bi }) {
    if (!nome || nome.trim().length < 3) {
        return 'Nome deve ter pelo menos 3 caracteres';
    }
    if (!email || !EMAIL_REGEX.test(email)) {
        return 'Email inválido';
    }
    if (!telefone || telefone.trim().length < 7) {
        return 'Telefone inválido';
    }
    if (!senha || senha.length < 6) {
        return 'Senha deve ter pelo menos 6 caracteres';
    }
    if (!bi || bi.trim().length < 5) {
        return 'BI inválido';
    }
    if (!data_nascimento) {
        return 'Data de nascimento é obrigatória';
    }
    if (new Date(data_nascimento) > new Date()) {
        return 'Data de nascimento não pode ser no futuro';
    }
    if (!genero) {
        return 'Género é obrigatório';
    }
    return null;
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
    const { nome, email, telefone, senha, data_nascimento, genero, bi, gym_id } = req.body;

    const erroValidacao = validarCadastro({ nome, email, telefone, senha, data_nascimento, genero, bi });
    if (erroValidacao) {
        return res.status(400).json({ error: erroValidacao });
    }

    try {
        // Verifica duplicidade por email OU nome (case-insensitive) numa única query
        const conflito = await pool.query(
            'SELECT id, email, nome FROM usuarios WHERE email = $1 OR LOWER(nome) = LOWER($2)',
            [email, nome.trim()]
        );
        if (conflito.rows.length > 0) {
            const jaExiste = conflito.rows[0];
            if (jaExiste.email === email) {
                return res.status(409).json({ error: 'Email já cadastrado' });
            }
            return res.status(409).json({ error: 'Já existe um membro cadastrado com esse nome' });
        }

        const salt = await bcrypt.genSalt(10);
        const senha_hash = await bcrypt.hash(senha, salt);

        // qr_code: identificador único para o QR físico/digital do membro
        // pin_checkin: PIN de 4 dígitos para check-in manual
        const qrCode = gerarQrCode();
        const pinCheckin = gerarPin();

        const result = await pool.query(
            `INSERT INTO usuarios
       (nome, email, telefone, senha_hash, data_nascimento, genero, bi, gym_id, status, email_verificado, qr_code, pin_checkin, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ativo', false, $9, $10, NOW(), NOW())
       RETURNING id, nome, email, telefone, status, foto_url, qr_code, pin_checkin, gym_id, perfil_id, created_at`,
            [nome.trim(), email, telefone, senha_hash, data_nascimento, genero, bi, gym_id, qrCode, pinCheckin]
        );

        const user = result.rows[0];
        const token = jwt.sign(
            { id: user.id, email: user.email, gym_id: user.gym_id, perfil_id: user.perfil_id },
            process.env.JWT_SECRET,
            { expiresIn: '7d' }
        );

        res.status(201).json({ token, user });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao cadastrar usuário' });
    }
});

// Token + dados do utilizador, igual para o login normal e para o login com Google.
// perfil_nome e capacidades dizem ao frontend o que esta pessoa pode usar (para esconder o resto do menu)
async function respostaDeSessao(user) {
    const token = jwt.sign(
        { id: user.id, email: user.email, gym_id: user.gym_id, perfil_id: user.perfil_id },
        process.env.JWT_SECRET,
        { expiresIn: '7d' }
    );
    const { perfil_nome, capacidades, perfil } = await infoDoPerfil(user.perfil_id);
    return {
        token,
        user: {
            id: user.id,
            nome: user.nome,
            email: user.email,
            telefone: user.telefone,
            foto_url: user.foto_url,
            status: user.status,
            perfil_id: user.perfil_id,
            gym_id: user.gym_id,
            perfil_nome,
            capacidades,
            perfil,
        },
    };
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
    const { email, senha } = req.body;

    try {
        const result = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
        const user = result.rows[0];

        if (!user) return res.status(401).json({ error: 'Credenciais inválidas' });

        const validPassword = await bcrypt.compare(senha, user.senha_hash);
        if (!validPassword) return res.status(401).json({ error: 'Credenciais inválidas' });
        if (user.status !== 'ativo') return res.status(403).json({ error: 'Conta inativa. Fale com a administração.' });

        await pool.query('UPDATE usuarios SET ultimo_acesso = NOW(), updated_at = NOW() WHERE id = $1', [user.id]);
        res.json(await respostaDeSessao(user));
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro no servidor' });
    }
});

// POST /api/auth/google — entrar (ou criar conta de Membro) com o ID token do Google.
// Regras: só emails verificados pelo Google; conta nova é SEMPRE Membro (staff é criado por dentro);
// se o email já existir, entra nessa conta (o Google garante que a pessoa controla esse email).
router.post('/google', async (req, res) => {
    if (!googleConfigurado()) return res.status(503).json({ error: 'O login com Google não está configurado' });
    const { credential } = req.body || {};
    if (typeof credential !== 'string' || credential === '') return res.status(400).json({ error: 'Credencial do Google em falta' });

    let dados;
    try {
        dados = await verificarCredencialGoogle(credential);
    } catch (err) {
        return res.status(401).json({ error: 'Não foi possível validar a conta Google. Tente novamente.' });
    }
    const email = typeof dados?.email === 'string' ? dados.email.trim().toLowerCase() : '';
    if (!email || !EMAIL_REGEX.test(email)) return res.status(400).json({ error: 'A conta Google não tem email' });
    if (dados.email_verified !== true) return res.status(400).json({ error: 'O email da conta Google não está verificado' });

    try {
        const procurar = async () => (await pool.query('SELECT * FROM usuarios WHERE LOWER(email) = $1', [email])).rows[0];
        let user = await procurar();
        let novo = false;

        if (user) {
            if (user.status !== 'ativo') return res.status(403).json({ error: 'Conta inativa. Fale com a administração.' });
            // Aproveita o Google para marcar o email como verificado e preencher a foto se ainda não houver
            await pool.query(
                `UPDATE usuarios SET email_verificado = true, foto_url = COALESCE(foto_url, $2), ultimo_acesso = NOW(), updated_at = NOW() WHERE id = $1`,
                [user.id, typeof dados.picture === 'string' ? dados.picture : null]
            );
            user = await procurar();
        } else {
            const nomeBase = typeof dados.name === 'string' ? dados.name.trim() : '';
            const nome = (nomeBase.length >= 3 ? nomeBase : email.split('@')[0].padEnd(3, '_')).slice(0, 100);
            // A palavra-passe é aleatória e ninguém a conhece: esta conta só entra pelo Google (até pedir reposição)
            const senhaHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
            const gym = (await pool.query('SELECT id FROM gyms ORDER BY id LIMIT 1')).rows[0];
            try {
                await pool.query(
                    `INSERT INTO usuarios (nome, email, senha_hash, perfil_id, gym_id, status, email_verificado, foto_url, qr_code, pin_checkin, ultimo_acesso, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, 'ativo', true, $6, $7, $8, NOW(), NOW(), NOW())`,
                    [nome, email, senhaHash, PERFIL_MEMBRO, gym ? gym.id : null, typeof dados.picture === 'string' ? dados.picture : null, gerarQrCode(), gerarPin()]
                );
                novo = true;
            } catch (err) {
                if (err.code !== '23505') throw err; // dois cliques ao mesmo tempo: a outra conta ganhou, usamos essa
            }
            user = await procurar();
        }

        const sessao = await respostaDeSessao(user);
        res.status(novo ? 201 : 200).json({ ...sessao, novo });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro no servidor' });
    }
});

// GET /api/auth/me
router.get('/me', require('../middleware/auth'), async (req, res) => {
    try {
        const result = await pool.query(
            'SELECT id, nome, email, telefone, foto_url, status, perfil_id, gym_id, ultimo_acesso FROM usuarios WHERE id = $1',
            [req.user.id]
        );
        const utilizador = result.rows[0];
        if (!utilizador) return res.status(401).json({ error: 'Utilizador não encontrado' });
        // Conta desativada: o frontend termina a sessão
        if (utilizador.status !== 'ativo') return res.status(403).json({ error: 'Conta inativa' });
        const { perfil_nome, capacidades, perfil } = await infoDoPerfil(utilizador.perfil_id);
        res.json({ ...utilizador, perfil_nome, capacidades, perfil });
    } catch (err) {
        res.status(500).json({ error: 'Erro ao buscar usuário' });
    }
});

// POST /api/auth/alterar-senha — a própria pessoa muda a sua palavra-passe (precisa de dar a atual).
// Erros de "atual incorreta" respondem 400 (e não 401: o frontend trata 401 como sessão expirada).
// Trava de força bruta: 5 tentativas erradas por utilizador em 15 minutos (guardado em memória: reinicia com o servidor).
const TENTATIVAS_MAX = 5;
const JANELA_MS = 15 * 60 * 1000;
const tentativasErradas = new Map(); // id -> { n, ate }

function senhaNovaInvalida(atual, nova) {
    if (typeof nova !== 'string' || nova.length < 8) return 'A nova palavra-passe deve ter pelo menos 8 caracteres';
    if (nova.length > 72) return 'A nova palavra-passe é demasiado longa (máximo 72 caracteres)'; // limite do bcrypt
    if (!/[A-Za-z]/.test(nova) || !/\d/.test(nova)) return 'A nova palavra-passe deve ter pelo menos uma letra e um número';
    if (nova === atual) return 'A nova palavra-passe tem de ser diferente da atual';
    return null;
}

router.post('/alterar-senha', require('../middleware/auth'), async (req, res) => {
    const { senha_atual, senha_nova } = req.body;
    const id = req.user.id;

    if (typeof senha_atual !== 'string' || senha_atual === '') {
        return res.status(400).json({ error: 'Indique a palavra-passe atual' });
    }
    const invalida = senhaNovaInvalida(senha_atual, senha_nova);
    if (invalida) return res.status(400).json({ error: invalida });

    const agora = Date.now();
    const reg = tentativasErradas.get(id);
    if (reg && reg.ate > agora && reg.n >= TENTATIVAS_MAX) {
        return res.status(429).json({ error: 'Demasiadas tentativas falhadas. Tente novamente dentro de alguns minutos.' });
    }

    try {
        const { rows: [u] } = await pool.query('SELECT senha_hash, status FROM usuarios WHERE id = $1', [id]);
        if (!u) return res.status(401).json({ error: 'Utilizador não encontrado' });
        if (u.status !== 'ativo') return res.status(403).json({ error: 'Conta inativa' });

        const certa = await bcrypt.compare(senha_atual, u.senha_hash);
        if (!certa) {
            const atual = reg && reg.ate > agora ? reg : { n: 0, ate: agora + JANELA_MS };
            atual.n += 1;
            tentativasErradas.set(id, atual);
            return res.status(400).json({ error: 'A palavra-passe atual está incorreta' });
        }

        const hash = await bcrypt.hash(senha_nova, 10);
        await pool.query('UPDATE usuarios SET senha_hash = $1, updated_at = NOW() WHERE id = $2', [hash, id]);
        tentativasErradas.delete(id);
        res.json({ ok: true });
    } catch (err) {
        console.error(err);
        res.status(500).json({ error: 'Erro ao alterar a palavra-passe' });
    }
});

module.exports = router;