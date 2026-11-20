// Verificação do "Entrar com Google". O frontend envia o ID token (JWT assinado pelo Google);
// aqui confirmamos com o Google que é válido E que foi emitido para a NOSSA aplicação (audience = Client ID).
let cliente = null;

function googleConfigurado() {
    return Boolean(process.env.GOOGLE_CLIENT_ID);
}

// Devolve { email, email_verified, name, picture, sub } ou lança erro se o token for inválido/expirado/de outra app
async function verificarCredencialGoogle(credential) {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!cliente) {
        // Carregada só aqui: sem a biblioteca instalada o servidor arranca e só o login com Google falha
        const { OAuth2Client } = require('google-auth-library');
        cliente = new OAuth2Client(clientId);
    }
    const ticket = await cliente.verifyIdToken({ idToken: credential, audience: clientId });
    return ticket.getPayload();
}

module.exports = { googleConfigurado, verificarCredencialGoogle };