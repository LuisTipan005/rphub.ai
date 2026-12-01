import { Outlet, NavLink, Link } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import { Book, Settings, Users, Menu, X, Compass, Rss, Map } from 'lucide-react';
import { Suspense, useState } from 'react';
import { useChats } from '../hooks/useChats';
import { useCharacter } from '../hooks/useCharacters';
import type { ChatRead } from '../types/chat';

// helper to safely resolve image urls
const getImageUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${import.meta.env.VITE_API_URL}${url}`;
};

export default function Layout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const user = useAuthStore(state => state.user);

  // La primera página (los 50 chats más recientes) basta para los 10 de la barra lateral
  const { items: chats } = useChats();

  // Get unique recent chats per character (filter out archived)
  const recentChats = chats?.filter(c => !c.is_archived).reduce((acc: ChatRead[], current) => {
    const existing = acc.find(c => c.character_id === current.character_id);
    if (!existing) {
      acc.push(current);
    } else {
      if (new Date(current.created_at) > new Date(existing.created_at)) {
        acc = acc.map(c => c.character_id === current.character_id ? current : c);
      }
    }
    return acc;
  }, []).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 10) || [];

  const mainNavigation = [
    { name: 'Explorar', href: '/characters', icon: Compass },
    { name: 'Feed', href: '/feed', icon: Rss },
    { name: 'Misiones', href: '/scenarios', icon: Map },
    { name: 'Lorebooks', href: '/lorebooks', icon: Book },
  ];

  return (
    <div className="flex h-screen bg-[#12100E] text-[#E8E1D3] font-body overflow-hidden">
      {/* Mobile menu button */}
      <div className="lg:hidden fixed top-2.5 left-4 z-50">
        <button
          type="button"
          aria-label={mobileMenuOpen ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={mobileMenuOpen}
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="p-2 bg-[#252019] rounded text-[#8B6F47] hover:bg-[#8B6F47]/10 transition-colors duration-200"
        >
          {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          } lg:translate-x-0 fixed inset-y-0 left-0 z-40 w-64 bg-[#1C1815]/70 backdrop-blur-md border-r border-white/5 transition-transform duration-300 ease-in-out lg:static flex flex-col justify-between h-screen`}
      >
        {/* Top Section */}
        <div className="flex-none">
          <div className="flex items-center h-20 px-6">
            <h1 className="text-2xl font-display text-[#E8E1D3] tracking-tight">RPHub.ai</h1>
          </div>

          <nav className="px-3 py-2 space-y-1">
            {mainNavigation.map((item) => (
              <NavLink
                key={item.name}
                to={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  `group flex items-center px-3 py-2 rounded-[3px] font-body text-sm transition-colors duration-200 ${isActive
                    ? 'text-[#A6875C] bg-[#8B6F47]/15'
                    : 'text-[#A89F8C] hover:text-[#E8E1D3] hover:bg-[#8B6F47]/10'
                  }`
                }
              >
                <item.icon className="mr-3 h-4 w-4" />
                {item.name}
              </NavLink>
            ))}
          </nav>
        </div>

        {/* Middle Section — Recent Chats List */}
        <div className="flex-1 overflow-y-auto py-4 custom-scrollbar">
          {recentChats.length > 0 && (
            <div className="px-3">
              <h2 className="font-mono text-[10px] uppercase text-[#A89F8C] tracking-wider mb-2 px-2">Chats Recientes</h2>
              <div className="space-y-1">
                {recentChats.map((chat) => (
                  <RecentChatLink key={chat.id} chat={chat} onNavigate={() => setMobileMenuOpen(false)} />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Section (User Profile & Settings Footer) */}
        <div className="flex-none border-t border-white/5 p-3 flex items-center justify-between bg-[#252019]/30">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-[#8B6F47]/20 border border-[#8B6F47]/30 flex items-center justify-center text-[#A6875C] font-display text-sm shrink-0 overflow-hidden">
              {user?.avatar_url ? (
                <img src={getImageUrl(user.avatar_url)!} alt="Avatar" className="w-full h-full object-cover" />
              ) : (
                <>{user?.username?.charAt(0).toUpperCase() || 'U'}</>
              )}
            </div>
            <div className="font-body text-sm text-[#E8E1D3] truncate max-w-[120px]">
              {user?.username || 'Usuario'}
            </div>
          </div>
          
          <Link
            to="/settings"
            onClick={() => setMobileMenuOpen(false)}
            className="text-[#A89F8C] hover:text-[#A6875C] p-1.5 rounded hover:bg-white/5 transition-colors shrink-0"
            title="Ajustes"
          >
            <Settings size={18} />
          </Link>
        </div>
      </aside>

      {/* Main content pane */}
      <main className="flex-1 overflow-y-auto w-full relative z-0 bg-transparent">
        {/* Móvil: barra superior que deja sitio al botón del menú (antes tapaba los títulos) */}
        <div className="lg:hidden sticky top-0 z-30 flex h-16 items-center border-b border-white/5 bg-[#12100E]/90 pl-20 backdrop-blur-md">
          <span className="font-display text-xl text-[#E8E1D3]">RPHub.ai</span>
        </div>
        {/* Las páginas se cargan bajo demanda (React.lazy en App.tsx) */}
        <Suspense fallback={<div className="h-full flex items-center justify-center text-textWarm/60">Cargando...</div>}>
          <Outlet />
        </Suspense>
      </main>
      
      {/* Scrollbar styles to hide/make elegant standard scrollbars if needed */}
      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(139, 111, 71, 0.2);
          border-radius: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(139, 111, 71, 0.4);
        }
      `}</style>
    </div>
  );
}

/** Un chat reciente de la barra lateral. Pide su personaje por id (queda en caché). */
function RecentChatLink({ chat, onNavigate }: { chat: ChatRead; onNavigate: () => void }) {
  const { data: character } = useCharacter(chat.character_id);
  if (!character) return null;

  return (
    <Link
      to={`/chats/${chat.id}`}
      onClick={onNavigate}
      className="group flex items-center gap-3 px-2.5 py-1.5 rounded-[3px] transition-colors duration-200 hover:bg-[#8B6F47]/10"
    >
      <div className="w-7 h-7 shrink-0 rounded-full overflow-hidden bg-[#252019] border border-white/5">
        {character.avatar_url ? (
          <img src={getImageUrl(character.avatar_url)!} alt={character.name} className="w-full h-full object-cover" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[#A89F8C]/40">
            <Users size={14} />
          </div>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-body text-sm text-[#E8E1D3] group-hover:text-[#A6875C] transition-colors truncate">
          {character.name}
        </p>
        <p className="font-body text-xs text-[#A89F8C] truncate">
          Sesión activa
        </p>
      </div>
    </Link>
  );
}
