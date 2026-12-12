// Formato do QR de acesso: "GYMCV|<qr_code do membro>|<id da área>"
// Cada área dá um QR diferente para o mesmo membro. O id da área é só uma indicação:
// o servidor continua a validar se a área existe, está aberta e se o plano do membro dá acesso.
const PREFIXO = "GYMCV";

export function montarQrAcesso(qrCode: string, areaId?: string | null): string {
    return areaId ? `${PREFIXO}|${qrCode}|${areaId}` : qrCode;
}

// Lê o texto de um QR. Aceita o formato novo (com área) e o antigo (só o código do membro).
export function lerQrAcesso(texto: string): { credencial: string; areaId: string | null } {
    const partes = texto.trim().split("|");
    if (partes.length === 3 && partes[0] === PREFIXO && partes[1] !== "") {
        return { credencial: partes[1], areaId: partes[2] !== "" ? partes[2] : null };
    }
    return { credencial: texto.trim(), areaId: null };
}