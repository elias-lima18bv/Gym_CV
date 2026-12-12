import { useState, useCallback, useEffect, useRef } from "react";
import { Html5QrcodeScanner } from "html5-qrcode";
import { QRCodeSVG } from "qrcode.react";
import { QrCode, Hash, CheckCircle, XCircle, Camera } from "lucide-react";
import { formatDateTime } from "@/lib/utils";
import { toast } from "sonner";
import { api } from "@/services/api";
import type { AreaGinasio } from "@/services/api";
import { useAcessos } from "@/hooks/useAcessos";
import { lerQrAcesso, montarQrAcesso } from "@/lib/qrAcesso";

interface MembroQr {
    id: number;
    nome: string;
    status: string;
    qr_code: string | null;
}

type CheckInMode = "qr" | "pin";
type CheckInResult = "idle" | "success" | "error";
type CheckInType = "entrada" | "saida";

function QrScanner({ onScan }: { onScan: (pin: string) => void }) {
    // O leitor é criado uma só vez; a ref garante que usa sempre a versão mais recente de onScan
    // (com a área escolhida), em vez de ficar preso à do primeiro render.
    const onScanRef = useRef(onScan);
    useEffect(() => {
        onScanRef.current = onScan;
    }, [onScan]);

    useEffect(() => {
        const scanner = new Html5QrcodeScanner(
            "qr-reader",
            { fps: 10, qrbox: 250 },
            false
        );

        let hasScanned = false;

        scanner.render(
            (decodedText) => {
                // Evita disparos duplicados enquanto a câmera continua ativa
                if (hasScanned) return;
                hasScanned = true;
                onScanRef.current(decodedText);
                scanner.clear().catch(() => {});
            },
            () => {
                // Ignora falhas de leitura frame a frame (nenhum QR no quadro ainda)
            }
        );

        return () => {
            scanner.clear().catch(() => {});
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    return <div id="qr-reader" className="rounded-xl overflow-hidden" />;
}

function CheckIn() {
    const { pode } = useAcessos();
    const verQrMembros = pode("membros.ver");
    const [membrosQr, setMembrosQr] = useState<MembroQr[]>([]);
    const [membroQrId, setMembroQrId] = useState<string>("");
    const [mode, setMode] = useState<CheckInMode>("qr");
    // Dentro do modo QR: ler com a câmara, ou mostrar o QR de um membro (uma só vista de cada vez)
    const [qrView, setQrView] = useState<"ler" | "mostrar">("ler");
    const [areas, setAreas] = useState<AreaGinasio[] | null>(null);
    const [erroAreas, setErroAreas] = useState(false);
    const [selectedAreaId, setSelectedAreaId] = useState<string>("");
    const [pin, setPin] = useState("");
    const [result, setResult] = useState<CheckInResult>("idle");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");
    const [lastCheckin, setLastCheckin] = useState<{
        name: string;
        area: string;
        time: string;
        type: CheckInType;
    } | null>(null);

    // Só as áreas abertas aparecem no check-in
    useEffect(() => {
        let cancelado = false;
        api
            .getAreas()
            .then((lista) => {
                if (cancelado) return;
                const abertas = lista.filter((a) => a.status === "ativo");
                setAreas(abertas);
                setSelectedAreaId((atual) => (abertas.some((a) => a.id === atual) ? atual : abertas[0]?.id ?? ""));
            })
            .catch((err: unknown) => {
                if (cancelado) return;
                setErroAreas(true);
                setAreas([]);
                toast.error(err instanceof Error ? err.message : "Erro ao carregar as áreas");
            });
        return () => {
            cancelado = true;
        };
    }, []);

    // Lista de membros para gerar o QR de cada um (só quem pode ver os membros)
    useEffect(() => {
        if (!verQrMembros) return;
        let cancelado = false;
        api
            .getMembros()
            .then((lista: MembroQr[]) => {
                if (cancelado) return;
                const comQr = lista.filter((m) => m.qr_code);
                setMembrosQr(comQr);
                setMembroQrId((atual) => (comQr.some((m) => String(m.id) === atual) ? atual : comQr[0] ? String(comQr[0].id) : ""));
            })
            .catch(() => {
                // Sem a lista, o cartão "QR do membro" simplesmente não aparece
            });
        return () => {
            cancelado = true;
        };
    }, [verQrMembros]);

    const selectedArea = areas?.find((a) => a.id === selectedAreaId);
    const membroQr = membrosQr.find((m) => String(m.id) === membroQrId);
    const podeMostrarQr = verQrMembros && membrosQr.length > 0;

    const processCheckIn = useCallback(
        async (credencial: string, method: CheckInMode, areaIdQr?: string | null) => {
            setIsSubmitting(true);
            // Um QR de área traz a sua própria área; senão vale a área escolhida no ecrã
            const areaUsada = areaIdQr || selectedAreaId || undefined;
            try {
                const data = await api.checkin(credencial, method, areaUsada);

                setResult("success");
                setLastCheckin({
                    name: data.member.name,
                    area: areas?.find((a) => a.id === areaUsada)?.nome ?? "",
                    time: formatDateTime(data.timestamp),
                    type: data.type,
                });
                toast.success(
                    `${data.type === "entrada" ? "Entrada" : "Saída"} confirmada: ${data.member.name}`
                );
                setTimeout(() => {
                    setPin("");
                    setResult("idle");
                }, 3000);
            } catch (err) {
                // A mensagem vem do backend: "Credencial não encontrada", "Membro inativo",
                // "Sem assinatura ativa", "Assinatura vencida", etc.
                const message = err instanceof Error ? err.message : "Erro ao processar check-in";
                setErrorMessage(message);
                setResult("error");
                toast.error(message);
                setTimeout(() => {
                    setPin("");
                    setResult("idle");
                }, 2500);
            } finally {
                setIsSubmitting(false);
            }
        },
        [areas, selectedAreaId]
    );

    const handlePinDigit = useCallback(
        (digit: string) => {
            if (pin.length >= 4 || isSubmitting) return;
            const newPin = pin + digit;
            setPin(newPin);

            if (newPin.length === 4) {
                setTimeout(() => processCheckIn(newPin, "pin"), 300);
            }
        },
        [pin, isSubmitting, processCheckIn]
    );

    const clearPin = () => setPin("");

    const handleQrScan = useCallback(
        (decodedText: string) => {
            if (isSubmitting) return;
            const { credencial, areaId } = lerQrAcesso(decodedText);
            // Mostra no ecrã a área que o QR indicou
            if (areaId && areas?.some((a) => a.id === areaId)) setSelectedAreaId(areaId);
            processCheckIn(credencial, "qr", areaId);
        },
        [isSubmitting, processCheckIn, areas]
    );

    return (
        <div className="p-4 lg:p-6 animate-fade-in">
            <div className="max-w-2xl mx-auto">
                {/* Mode Toggle */}
                <div className="flex bg-[#353535] border border-[#4A4A4A] rounded-xl p-1 mb-6">
                    <button
                        onClick={() => {
                            setMode("qr");
                            setPin("");
                            setResult("idle");
                        }}
                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                            mode === "qr" ? "bg-[#FF6B00] text-white" : "text-[#B0AEAA] hover:text-[#F2F2F2]"
                        }`}
                    >
                        <QrCode size={18} />
                        QR Code
                    </button>
                    <button
                        onClick={() => {
                            setMode("pin");
                            setResult("idle");
                        }}
                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all cursor-pointer ${
                            mode === "pin" ? "bg-[#FF6B00] text-white" : "text-[#B0AEAA] hover:text-[#F2F2F2]"
                        }`}
                    >
                        <Hash size={18} />
                        PIN
                    </button>
                </div>

                {/* Area Selector */}
                <div className="mb-6">
                    <label className="block text-xs font-semibold text-[#B0AEAA] uppercase mb-2">Área de Acesso</label>
                    {areas === null ? (
                        <p className="text-[#B0AEAA] text-xs">Carregando áreas...</p>
                    ) : areas.length === 0 ? (
                        <p className="text-[#B0AEAA] text-xs">
                            {erroAreas ? "Não foi possível carregar as áreas." : "Não há áreas abertas."} O check-in será registado sem área.
                        </p>
                    ) : null}
                    <div className="flex flex-wrap gap-2">
                        {(areas ?? []).map((area) => (
                            <button
                                key={area.id}
                                aria-pressed={selectedAreaId === area.id}
                                onClick={() => setSelectedAreaId(area.id)}
                                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-all cursor-pointer ${
                                    selectedAreaId === area.id
                                        ? "bg-[rgba(255,107,0,0.15)] text-[#FF6B00] border border-[#FF6B00]"
                                        : "bg-[#353535] border border-[#4A4A4A] text-[#B0AEAA] hover:text-[#F2F2F2]"
                                }`}
                            >
                                {area.nome}
                            </button>
                        ))}
                    </div>
                </div>

                {/* QR Mode */}
                {mode === "qr" && (
                    <div className="bg-[#353535] border border-[#4A4A4A] rounded-xl p-5 sm:p-6">
                        {result === "idle" && podeMostrarQr && (
                            <div className="flex bg-[#2B2B2B] border border-[#4A4A4A] rounded-lg p-0.5 mb-5">
                                {(
                                    [
                                        ["ler", "Ler QR"],
                                        ["mostrar", "QR do membro"],
                                    ] as const
                                ).map(([chave, rotulo]) => (
                                    <button
                                        key={chave}
                                        onClick={() => setQrView(chave)}
                                        aria-pressed={qrView === chave}
                                        className={`flex-1 py-2 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                                            qrView === chave ? "bg-[rgba(255,107,0,0.15)] text-[#FF6B00]" : "text-[#B0AEAA] hover:text-[#F2F2F2]"
                                        }`}
                                    >
                                        {rotulo}
                                    </button>
                                ))}
                            </div>
                        )}

                        {result === "idle" && (qrView === "ler" || !podeMostrarQr) && (
                            <>
                                <div className="flex justify-center mb-4">
                                    <div className="w-full max-w-xs">
                                        <QrScanner onScan={handleQrScan} />
                                    </div>
                                </div>
                                <p className="text-center text-[#B0AEAA] text-sm flex items-center justify-center gap-2">
                                    <Camera size={16} />
                                    Aponte a câmera para o QR Code do membro
                                </p>
                            </>
                        )}

                        {result === "idle" && qrView === "mostrar" && podeMostrarQr && selectedArea && (
                            <div>
                                <label htmlFor="qr-membro" className="block text-xs font-semibold text-[#B0AEAA] uppercase mb-2">
                                    Selecionar membro
                                </label>
                                <select
                                    id="qr-membro"
                                    value={membroQrId}
                                    onChange={(e) => setMembroQrId(e.target.value)}
                                    className="w-full bg-[#2B2B2B] border border-[#4A4A4A] rounded-md px-3 py-2.5 text-sm text-[#F2F2F2] focus:outline-none focus:border-[#FF6B00] cursor-pointer"
                                >
                                    {membrosQr.map((m) => (
                                        <option key={m.id} value={m.id}>
                                            {m.nome}
                                            {m.status !== "ativo" ? " (inativo)" : ""}
                                        </option>
                                    ))}
                                </select>

                                {membroQr?.qr_code && (
                                    <>
                                        <div className="flex justify-center my-4">
                                            <div className="bg-white rounded-2xl p-4">
                                                <QRCodeSVG
                                                    key={`${membroQr.id}-${selectedArea.id}`}
                                                    value={montarQrAcesso(membroQr.qr_code, selectedArea.id)}
                                                    size={208}
                                                    level="M"
                                                />
                                            </div>
                                        </div>
                                        <p className="text-center text-[#B0AEAA] text-sm">
                                            QR de <span className="text-[#FF6B00] font-semibold">{membroQr.nome}</span> para a área{" "}
                                            <span className="text-[#FF6B00] font-semibold">{selectedArea.nome}</span>
                                        </p>
                                        <button
                                            onClick={() => processCheckIn(membroQr.qr_code as string, "qr", selectedArea.id)}
                                            disabled={isSubmitting}
                                            className="w-full mt-4 py-3 gradient-orange rounded-lg text-white text-sm font-semibold uppercase tracking-wide hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                        >
                                            Simular check-in
                                        </button>
                                    </>
                                )}
                            </div>
                        )}

                        {result === "success" && lastCheckin && (
                            <div className="text-center py-8 animate-scale-in">
                                <div className="w-20 h-20 rounded-full bg-[rgba(34,197,94,0.15)] flex items-center justify-center mx-auto mb-4">
                                    <CheckCircle size={40} className="text-[#22C55E]" />
                                </div>
                                <h3 className="text-[#22C55E] font-semibold text-xl mb-1">
                                    {lastCheckin.type === "entrada" ? "Entrada Confirmada!" : "Saída Confirmada!"}
                                </h3>
                                <div className="space-y-1">
                                    <p className="text-[#F2F2F2] text-lg font-medium">{lastCheckin.name}</p>
                                    <p className="text-[#B0AEAA] text-sm">{lastCheckin.area}</p>
                                    <p className="text-[#B0AEAA] text-xs">{lastCheckin.time}</p>
                                </div>
                            </div>
                        )}

                        {result === "error" && (
                            <div className="text-center py-8 animate-scale-in">
                                <div className="w-20 h-20 rounded-full bg-[rgba(239,68,68,0.15)] flex items-center justify-center mx-auto mb-4">
                                    <XCircle size={40} className="text-[#EF4444]" />
                                </div>
                                <h3 className="text-[#EF4444] font-semibold text-xl mb-1">Check-in Inválido</h3>
                                <p className="text-[#B0AEAA] text-sm">{errorMessage}</p>
                            </div>
                        )}
                    </div>
                )}

                {/* PIN Mode */}
                {mode === "pin" && (
                    <div className="bg-[#353535] border border-[#4A4A4A] rounded-xl p-6">
                        {result === "idle" && (
                            <>
                                {/* PIN Display */}
                                <div className="flex justify-center gap-3 mb-8">
                                    {[0, 1, 2, 3].map((i) => (
                                        <div
                                            key={i}
                                            className={`w-14 h-14 rounded-xl border-2 flex items-center justify-center text-2xl font-bold transition-all ${
                                                i < pin.length
                                                    ? "border-[#FF6B00] bg-[rgba(255,107,0,0.1)] text-[#FF6B00]"
                                                    : "border-[#4A4A4A] bg-[#2B2B2B] text-[#B0AEAA]"
                                            }`}
                                        >
                                            {i < pin.length ? "*" : ""}
                                        </div>
                                    ))}
                                </div>

                                {/* Keypad */}
                                <div className="grid grid-cols-3 gap-3 max-w-xs mx-auto">
                                    {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "<"].map((key) => (
                                        <button
                                            key={key}
                                            disabled={isSubmitting}
                                            onClick={() => {
                                                if (key === "C") clearPin();
                                                else if (key === "<") setPin(pin.slice(0, -1));
                                                else handlePinDigit(key);
                                            }}
                                            className={`h-14 rounded-xl text-lg font-semibold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                                                key === "C"
                                                    ? "bg-[rgba(239,68,68,0.1)] text-[#EF4444] hover:bg-[rgba(239,68,68,0.2)]"
                                                    : key === "<"
                                                        ? "bg-[#404040] text-[#B0AEAA] hover:bg-[#4A4A4A]"
                                                        : "bg-[#2B2B2B] border border-[#4A4A4A] text-[#F2F2F2] hover:bg-[#404040] active:scale-95"
                                            }`}
                                        >
                                            {key === "<" ? "Del" : key}
                                        </button>
                                    ))}
                                </div>

                                <p className="text-center text-[#B0AEAA] text-xs mt-4">
                                    Introduza o PIN de 4 dígitos do membro
                                </p>
                            </>
                        )}

                        {result === "success" && lastCheckin && (
                            <div className="text-center py-8 animate-scale-in">
                                <div className="w-20 h-20 rounded-full bg-[rgba(34,197,94,0.15)] flex items-center justify-center mx-auto mb-4">
                                    <CheckCircle size={40} className="text-[#22C55E]" />
                                </div>
                                <h3 className="text-[#22C55E] font-semibold text-xl mb-1">
                                    {lastCheckin.type === "entrada" ? "Entrada Confirmada!" : "Saída Confirmada!"}
                                </h3>
                                <div className="space-y-1">
                                    <p className="text-[#F2F2F2] text-lg font-medium">{lastCheckin.name}</p>
                                    <p className="text-[#B0AEAA] text-sm">{lastCheckin.area}</p>
                                    <p className="text-[#B0AEAA] text-xs">{lastCheckin.time}</p>
                                </div>
                            </div>
                        )}

                        {result === "error" && (
                            <div className="text-center py-8 animate-scale-in">
                                <div className="w-20 h-20 rounded-full bg-[rgba(239,68,68,0.15)] flex items-center justify-center mx-auto mb-4">
                                    <XCircle size={40} className="text-[#EF4444]" />
                                </div>
                                <h3 className="text-[#EF4444] font-semibold text-xl mb-1">Check-in Inválido</h3>
                                <p className="text-[#B0AEAA] text-sm">{errorMessage}</p>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

export default CheckIn;