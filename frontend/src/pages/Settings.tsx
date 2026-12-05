import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen, Clapperboard, Map, Rss, Settings as SettingsIcon, UserRound, Users } from 'lucide-react';
import { OwnedPersonas } from '../components/OwnedPersonas';
import { SettingsDrawer } from '../components/SettingsDrawer';
import { useAuthStore } from '../store/authStore';
import { lorebookImageUrl } from '../lib/lorebookImageUrl';
import Characters from './Characters';
import Lorebooks from './Lorebooks';
import Feed from './Feed';
import Scenarios, { MissionRuns } from './Scenarios';

const contentTabs = [
  { id: 'personajes', label: 'Personajes', Icon: Users },
  { id: 'personas', label: 'Personas', Icon: UserRound },
  { id: 'lorebooks', label: 'Lorebooks', Icon: BookOpen },
  { id: 'misiones', label: 'Misiones', Icon: Map },
  { id: 'feed', label: 'Feed', Icon: Rss },
  { id: 'partidas', label: 'Partidas', Icon: Clapperboard },
];

export default function Settings() {
  const user = useAuthStore(state => state.user);
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab');
  const currentTab = contentTabs.find(item => item.id === tab)?.id ?? 'personajes';
  const rawPanel = params.get('panel');
  const legacyPanel = tab === 'cuenta' || tab === 'interfaz' || tab === 'avanzado' ? tab : null;
  const panel = rawPanel ?? legacyPanel;
  const reportId = panel === 'reporte' ? params.get('report') : null;
  const avatar = lorebookImageUrl(user?.avatar_url);

  const showPanel = (nextPanel: typeof panel) => {
    setParams(previous => {
      const next = new URLSearchParams(previous);
      if (legacyPanel) next.delete('tab');
      if (nextPanel !== 'reporte') {
        next.delete('report');
        next.delete('inbox');
      }
      if (nextPanel) next.set('panel', nextPanel);
      else next.delete('panel');
      return next;
    }, { replace: Boolean(panel) });
  };

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-5 sm:px-6 sm:py-8">
      <section aria-labelledby="personal-info" className="rounded-2xl border border-white/10 bg-surface p-4 sm:p-6">
        <header className="relative space-y-4 pb-5">
          <div className="flex items-center justify-between gap-3">
            <h1 id="personal-info" className="font-display text-2xl text-white sm:text-3xl">Información personal</h1>
            <button type="button" aria-label="Abrir configuración" aria-haspopup="dialog" onClick={() => showPanel('menu')}
              className="grid size-10 shrink-0 place-items-center rounded-lg border border-white/10 bg-tile text-foreground transition-colors hover:border-primary/50 hover:text-primary focus-visible:outline-2 focus-visible:outline-primary">
              <SettingsIcon size={19} aria-hidden="true" />
            </button>
          </div>
          <div className="flex items-center gap-3 sm:gap-5">
            <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full border border-white/10 bg-tile text-muted sm:size-22">
              {avatar ? <img src={avatar} alt="" className="size-full object-cover" /> : <UserRound size={30} aria-hidden="true" />}
            </div>
            <div className="min-w-0 flex-1 space-y-2">
              <p className="font-display text-2xl leading-tight text-white [overflow-wrap:anywhere] sm:text-3xl">{user?.username || 'Usuario'}</p>
              {user?.email && <p className="truncate text-xs text-muted sm:text-sm">{user.email}</p>}
              <button type="button" onClick={() => showPanel('cuenta')}
                className="w-full rounded-lg border border-white/10 bg-white/[0.02] px-4 py-2 text-sm font-medium text-foreground hover:border-primary/50 focus-visible:outline-2 focus-visible:outline-primary">
                Editar perfil
              </button>
            </div>
          </div>
        </header>

        <nav aria-label="Secciones de configuración" className="flex flex-wrap gap-x-2 border-y border-white/10 sm:gap-x-4">
          {contentTabs.map(({ id, label, Icon }) => (
            <Link key={id} to={id === 'personajes' ? '/settings' : `/settings?tab=${id}`} aria-current={currentTab === id ? 'page' : undefined}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-sm border-b-2 border-transparent px-1 text-sm font-medium text-muted hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
              <Icon size={15} aria-hidden="true" /> {label}
            </Link>
          ))}
        </nav>

        <div className="min-w-0 pt-5">
          {currentTab === 'personajes' && <Characters mine />}
          {currentTab === 'personas' && <OwnedPersonas />}
          {currentTab === 'lorebooks' && <Lorebooks mine />}
          {currentTab === 'misiones' && <Scenarios mine />}
          {currentTab === 'feed' && <Feed mine />}
          {currentTab === 'partidas' && <MissionRuns />}
        </div>
      </section>
      <SettingsDrawer panel={panel} reportId={reportId} onChange={showPanel} />
    </div>
  );
}
