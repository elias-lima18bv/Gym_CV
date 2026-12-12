import { useEffect, useRef, useState } from "react";
import { Bell, KeyRound, Menu, Settings, LogOut } from "lucide-react";
import type { Page } from "@/App";
import AlterarSenhaModal from "@/components/AlterarSenhaModal";

const pageTitles: Record<Page, string> = {
    dashboard: "Dashboard",
    members: "Membros",
    areas: "Áreas do Ginásio",
    checkin: "Check-in",
    team: "Equipa",
    schedule: "Horário",
    plandesigner: "Planos de Membro",
    billing: "Faturação",
    onboarding: "Início Rápido",
};

interface ToolbarProps {
    currentPage: Page;
    onMenuClick: () => void;
    onLogout: () => void;
    userName?: string;
    userPhoto?: string;
}

export default function Toolbar({
                                    currentPage,
                                    onMenuClick,
                                    onLogout,
                                    userName,
                                    userPhoto,
                                }: ToolbarProps) {
    const [menuAberto, setMenuAberto] = useState(false);
    const [senhaAberta, setSenhaAberta] = useState(false);
    const menuRef = useRef<HTMLDivElement>(null);

    // O menu da engrenagem fecha ao clicar fora ou com Esc
    useEffect(() => {
        if (!menuAberto) return;
        const aoClicar = (e: MouseEvent) => {
            if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuAberto(false);
        };
        const aoPremirTecla = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMenuAberto(false);
        };
        document.addEventListener("mousedown", aoClicar);
        document.addEventListener("keydown", aoPremirTecla);
        return () => {
            document.removeEventListener("mousedown", aoClicar);
            document.removeEventListener("keydown", aoPremirTecla);
        };
    }, [menuAberto]);

    const iniciais = userName
        ? userName
            .split(" ")
            .map((n) => n[0])
            .join("")
            .toUpperCase()
            .slice(0, 2)
        : "RS";

    return (
        <header className="h-14 bg-[#2B2B2B] border-b border-[#4A4A4A] flex items-center justify-between px-4 lg:px-6 z-50 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
                <button
                    onClick={onMenuClick}
                    className="lg:hidden p-2 text-[#B0AEAA] hover:text-[#F2F2F2] transition-colors cursor-pointer"
                >
                    <Menu size={22} />
                </button>
                <h1 className="text-[#F2F2F2] font-semibold text-base lg:text-lg truncate">
                    {pageTitles[currentPage]}
                </h1>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                <button className="relative p-2 text-[#B0AEAA] hover:text-[#F2F2F2] transition-colors cursor-pointer">
                    <Bell size={20} />
                    <span className="absolute top-1 right-1 w-2 h-2 bg-[#FF6B00] rounded-full animate-pulse-badge" />
                </button>

                {/* Definições da conta */}
                <div className="relative" ref={menuRef}>
                    <button
                        onClick={() => setMenuAberto((aberto) => !aberto)}
                        aria-label="Definições da conta"
                        aria-haspopup="menu"
                        aria-expanded={menuAberto}
                        className="p-2 text-[#B0AEAA] hover:text-[#F2F2F2] transition-colors cursor-pointer"
                    >
                        <Settings size={20} />
                    </button>
                    {menuAberto && (
                        <div
                            role="menu"
                            className="absolute right-0 top-full mt-2 w-56 bg-[#353535] border border-[#4A4A4A] rounded-lg shadow-lg py-1 animate-scale-in"
                        >
                            <button
                                role="menuitem"
                                onClick={() => {
                                    setMenuAberto(false);
                                    setSenhaAberta(true);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2.5 text-sm text-[#F2F2F2] hover:bg-[#404040] transition-colors cursor-pointer"
                            >
                                <KeyRound size={16} className="text-[#B0AEAA]" />
                                Alterar palavra-passe
                            </button>
                        </div>
                    )}
                </div>

                {/* Avatar */}
                {userPhoto ? (
                    <img
                        src={userPhoto}
                        alt={userName}
                        className="w-8 h-8 rounded-[4px] object-cover ml-1"
                    />
                ) : (
                    <div
                        className="w-8 h-8 rounded-[4px] bg-[#FF6B00] flex items-center justify-center text-white font-semibold text-xs ml-1 cursor-default"
                        title={userName || "Usuário"}
                    >
                        {iniciais}
                    </div>
                )}

                {/* Logout */}
                <button
                    onClick={onLogout}
                    className="p-2 text-[#B0AEAA] hover:text-red-400 transition-colors cursor-pointer"
                    title="Sair"
                >
                    <LogOut size={20} />
                </button>
            </div>

            {senhaAberta && <AlterarSenhaModal onClose={() => setSenhaAberta(false)} />}
        </header>
    );
}