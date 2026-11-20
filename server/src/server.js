require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

// Atrás do Nginx: confia no 1.º proxy para req.ip ser o IP real do cliente (é o que o check-in regista),
// e não o 127.0.0.1 do próprio Nginx
app.set('trust proxy', 1);

// CORS. Em produção o frontend e a API partilham o mesmo domínio (o Nginx serve os dois), por isso nem é preciso;
// se algum dia o frontend ficar noutro endereço, põe-no em CORS_ORIGINS no .env (separados por vírgula)
const origensExtra = (process.env.CORS_ORIGINS || '').split(',').map((o) => o.trim()).filter(Boolean);
app.use(cors({
    origin: ['http://localhost:5173', 'http://localhost:3001', ...origensExtra],
    credentials: true,
}));

app.use(express.json());

// Serve os arquivos de uploads/ como estáticos, ex: /uploads/photos/user-3-169...jpg
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// ===== ROTAS =====
// Públicas (sem login): estado do servidor e login/registo
app.get('/api/health', (req, res) => {
    res.json({ status: 'OK', timestamp: new Date().toISOString() });
});
app.use('/api/auth', require('./routes/auth'));

// A partir daqui TUDO exige login e permissão do perfil (ver utils/permissoes.js).
// Tem de ficar ANTES das rotas abaixo.
app.use('/api', require('./middleware/controloAcesso'));

app.use('/api/checkin', require('./routes/checkin'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/membros', require('./routes/membros'));
app.use('/api/planos', require('./routes/planos'));
app.use('/api/areas', require('./routes/areas'));
app.use('/api/pagamentos', require('./routes/pagamentos'));
app.use('/api/relatorios', require('./routes/relatorios'));
app.use('/api/assinaturas', require('./routes/assinaturas'));
app.use('/api/sessoes', require('./routes/sessoes'));
app.use('/api/aulas', require('./routes/aulas'));
app.use('/api/equipa', require('./routes/equipa'));
app.use('/api/upload', require('./routes/upload'));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
    console.log(`🚀 Servidor rodando em http://localhost:${PORT}`);
});