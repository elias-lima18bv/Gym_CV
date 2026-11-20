import { useState } from "react";
import AulasSemana from "@/components/AulasSemana";
import SessoesCalendario from "@/components/SessoesCalendario";
import { useAcessos } from "@/hooks/useAcessos";

type Vista = "aulas" | "sessoes";

// Página "Horário": dois separadores.
//  - Aulas da semana: a grelha semanal de aulas em grupo (tabela "aulas")
//  - Sessões de treino: calendário mensal das sessões individuais (tabela "sessoes_treino")
export default function Schedule() {
    const [vista, setVista] = useState<Vista>("aulas");
    const { pode } = useAcessos();
    const verSessoes = pode("sessoes.ver"); // quem não pode (ex.: membros) só vê as aulas, sem separadores

    const separador = (chave: Vista, texto: string) => (
        <button
            onClick={() => setVista(chave)}
            className={`flex-1 py-2 rounded-lg text-sm font-medium transition-all cursor-pointer whitespace-nowrap ${
                vista === chave ? "bg-[#FF6B00] text-white" : "text-[#B0AEAA] hover:text-[#F2F2F2]"
            }`}
        >
            {texto}
        </button>
    );

    return (
        <div>
            {verSessoes && (
                <div className="px-4 lg:px-6 pt-4 lg:pt-6">
                    <div className="flex gap-1 max-w-md bg-[#353535] border border-[#4A4A4A] rounded-xl p-1">
                        {separador("aulas", "Aulas da semana")}
                        {separador("sessoes", "Sessões de treino")}
                    </div>
                </div>
            )}
            {vista === "sessoes" && verSessoes ? <SessoesCalendario /> : <AulasSemana />}
        </div>
    );
}