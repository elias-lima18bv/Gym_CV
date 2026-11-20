// Perfis da tabela "perfis" que o backend usa.
const PERFIL_MEMBRO = 7;

// Quem pode dar aulas e sessões de treino: 5 = personal_trainer.
// O 1 (super_admin) também está na lista porque ainda não há ninguém com perfil 5 (sem ele não haveria
// nenhum treinador a escolher). Quando houver treinadores com perfil 5, podes tirar o 1 daqui.
// Os perfis 2, 3 (gestão) e 4 (recepcionista) ficam de fora de propósito.
const PERFIS_TREINADOR = [1, 5];

module.exports = { PERFIL_MEMBRO, PERFIS_TREINADOR };