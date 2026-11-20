import { useEffect, useRef, useState } from "react";

// Botão oficial "Entrar com Google" (Google Identity Services). Não precisa de nenhuma biblioteca npm:
// carrega o script do Google uma vez e pede-lhe para desenhar o botão. Quando a pessoa escolhe a conta,
// o Google chama onCredential com o ID token, que o backend valida (POST /api/auth/google).
const SCRIPT_URL = "https://accounts.google.com/gsi/client";

interface GoogleIdApi {
    initialize: (cfg: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
    renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
}
declare global {
    interface Window {
        google?: { accounts: { id: GoogleIdApi } };
    }
}

let promessaScript: Promise<void> | null = null;
function carregarScript(): Promise<void> {
    if (window.google?.accounts?.id) return Promise.resolve();
    if (!promessaScript) {
        promessaScript = new Promise<void>((resolve, reject) => {
            const el = document.createElement("script");
            el.src = SCRIPT_URL;
            el.async = true;
            el.defer = true;
            el.onload = () => resolve();
            el.onerror = () => {
                promessaScript = null; // deixa tentar outra vez (ex.: estava sem internet)
                el.remove();
                reject(new Error("script"));
            };
            document.head.appendChild(el);
        });
    }
    return promessaScript;
}

export default function GoogleButton({
                                         clientId,
                                         onCredential,
                                         texto = "signin_with",
                                     }: {
    clientId: string;
    onCredential: (credential: string) => void;
    texto?: "signin_with" | "signup_with" | "continue_with";
}) {
    const caixa = useRef<HTMLDivElement>(null);
    // O Google guarda o callback do initialize: a ref garante que chama sempre a versão atual
    const callbackRef = useRef(onCredential);
    useEffect(() => {
        callbackRef.current = onCredential;
    }, [onCredential]);
    const [falhou, setFalhou] = useState(false);

    useEffect(() => {
        let cancelado = false;
        carregarScript()
            .then(() => {
                if (cancelado || !caixa.current || !window.google) return;
                window.google.accounts.id.initialize({
                    client_id: clientId,
                    callback: (r) => {
                        if (r.credential) callbackRef.current(r.credential);
                    },
                });
                window.google.accounts.id.renderButton(caixa.current, {
                    type: "standard",
                    theme: "filled_black",
                    size: "large",
                    text: texto,
                    shape: "pill",
                    locale: "pt-PT",
                    width: 320,
                });
            })
            .catch(() => {
                if (!cancelado) setFalhou(true);
            });
        return () => {
            cancelado = true;
        };
    }, [clientId, texto]);

    return (
        <div className="flex flex-col items-center">
            <div ref={caixa} data-testid="google-botao" />
            {falhou && <p className="text-[hsl(0,0%,60%)] text-xs mt-2">Não foi possível carregar o login com Google. Verifique a ligação à internet.</p>}
        </div>
    );
}