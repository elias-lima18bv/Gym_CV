import { useState, useEffect } from "react";
import { AppProvider, useApp } from "./context/AppContext";
import Sidebar from "./components/Sidebar";
import MobileNav from "./components/MobileNav";
import Toolbar from "./components/Toolbar";
import Dashboard from "./pages/Dashboard";
import Members from "./pages/Members";
import GymAreas from "./pages/GymAreas";
import CheckIn from "./pages/CheckIn";
import Team from "./pages/Team";
import Schedule from "./pages/Schedule";
import PlanDesigner from "./pages/PlanDesigner";
import Billing from "./pages/Billing";
import Onboarding from "./pages/Onboarding";
import Auth from "./pages/Auth";
import { useAcessos } from "./hooks/useAcessos";
import { Toaster } from "@/components/ui/sonner";

export type Page =
    | "dashboard"
    | "members"
    | "areas"
    | "checkin"
    | "team"
    | "schedule"
    | "plandesigner"
    | "billing"
    | "onboarding";

// Conta sem perfil atribuído (ex.: criada pelo registo público): não pode usar nada
function SemAcesso({ onLogout }: { onLogout: () => void }) {
    return (
        <div className="min-h-dvh w-full flex items-center justify-center bg-[hsl(0,0%,17%)] text-[hsl(0,0%,95%)] p-6">
            <div className="max-w-md text-center space-y-4">
                <h1 className="text-xl font-semibold">Conta sem permissões</h1>
                <p className="text-[#B0AEAA] text-sm">
                    A sua conta ainda não tem um perfil atribuído. Fale com a administração do ginásio.
                </p>
                <button
                    onClick={onLogout}
                    className="px-5 py-2.5 gradient-orange rounded-md text-white text-sm font-semibold cursor-pointer hover:brightness-110"
                >
                    Sair
                </button>
            </div>
        </div>
    );
}

function AppContent() {
    const { isAuthenticated, isAuthLoading, logout, user, refreshDashboard } = useApp();
    const { pode, podeVerPagina, primeiraPagina, semAcesso } = useAcessos();
    // Os números do painel GERAL só se carregam a quem os pode ver (o treinador tem o seu painel, com os seus próprios pedidos)
    const verDashboard = pode("dashboard.ver");
    const [currentPage, setCurrentPage] = useState<Page>("dashboard");
    const [sidebarOpen, setSidebarOpen] = useState(false);
    // true quando se chega a Membros pelo cartão "Registar Membro" do Dashboard
    const [abrirNovoMembro, setAbrirNovoMembro] = useState(false);

    // Só carrega os números do Dashboard a quem os pode ver (senão o servidor responde 403)
    useEffect(() => {
        if (isAuthenticated && verDashboard) {
            refreshDashboard();
        }
    }, [isAuthenticated, verDashboard, refreshDashboard]);

    if (isAuthLoading) {
        return (
            <div className="h-dvh w-full flex items-center justify-center bg-[hsl(0,0%,17%)]">
                <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (!isAuthenticated) {
        return <Auth />;
    }

    if (semAcesso) {
        return <SemAcesso onLogout={logout} />;
    }

    // A página mostrada: a escolhida, se o perfil a puder usar; senão a primeira que puder
    // (ex.: quem não tem painel entra na primeira página que puder usar)
    const paginaAtual: Page = podeVerPagina(currentPage) ? currentPage : (primeiraPagina ?? currentPage);

    // Navegação normal (menu): limpa o pedido de "abrir novo membro", para que ir a Membros
    // pelo menu não abra o formulário sozinho. Páginas que o perfil não pode usar são ignoradas.
    const navegar = (page: Page) => {
        if (!podeVerPagina(page)) return;
        setAbrirNovoMembro(false);
        setCurrentPage(page);
    };

    // Ação rápida do Dashboard: vai para Membros com o formulário "Novo Membro" já aberto
    const registarMembro = () => {
        setAbrirNovoMembro(true);
        setCurrentPage("members");
    };

    const renderPage = () => {
        switch (paginaAtual) {
            case "dashboard":
                return <Dashboard onRegistarMembro={registarMembro} />;
            case "members":
                return <Members abrirNovo={abrirNovoMembro} />;
            case "areas":
                return <GymAreas />;
            case "checkin":
                return <CheckIn />;
            case "team":
                return <Team />;
            case "schedule":
                return <Schedule />;
            case "plandesigner":
                return <PlanDesigner />;
            case "billing":
                return <Billing />;
            case "onboarding":
                return <Onboarding />;
            default:
                return <Dashboard onRegistarMembro={registarMembro} />;
        }
    };

    return (
        <div className="flex h-dvh w-full overflow-hidden bg-[hsl(0,0%,17%)] text-[hsl(0,0%,95%)]">
            <div className="hidden lg:block">
                <Sidebar currentPage={paginaAtual} onNavigate={navegar} />
            </div>

            {sidebarOpen && (
                <div className="fixed inset-0 z-[60] lg:hidden">
                    <div
                        className="absolute inset-0 bg-black/60 backdrop-blur-sm animate-fade-in"
                        onClick={() => setSidebarOpen(false)}
                    />
                    <div className="absolute left-0 top-0 h-full animate-slide-in-left">
                        <Sidebar
                            currentPage={paginaAtual}
                            onNavigate={(page) => {
                                navegar(page);
                                setSidebarOpen(false);
                            }}
                        />
                    </div>
                </div>
            )}

            <div className="flex-1 flex flex-col min-w-0">
                <Toolbar
                    currentPage={paginaAtual}
                    onMenuClick={() => setSidebarOpen(true)}
                    onLogout={logout}
                    userName={user?.nome}
                    userPhoto={user?.foto_url}
                />
                <main className="flex-1 min-h-0 overflow-y-auto overscroll-contain scrollbar-thin pb-20 lg:pb-6">
                    {renderPage()}
                </main>
            </div>

            <MobileNav currentPage={paginaAtual} onNavigate={navegar} />

            <Toaster
                position="top-right"
                toastOptions={{
                    style: {
                        background: "hsl(0, 0%, 21%)",
                        border: "1px solid hsl(0, 0%, 29%)",
                        color: "hsl(0, 0%, 95%)",
                    },
                }}
            />
        </div>
    );
}

export default function App() {
    return (
        <AppProvider>
            <AppContent />
        </AppProvider>
    );
}