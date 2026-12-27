import { NavLink } from 'react-router-dom';
import { BookOpen, CheckCircle2, CirclePlay, Target } from 'lucide-react';
import { useMissionRuns } from '../hooks/useMissions';
import { ChatAvatar } from './ChatAvatar';
import { LoadMoreButton } from './LoadMoreButton';

export function MissionSidebar({ onNavigate }: { onNavigate: () => void }) {
  const runs = useMissionRuns({ pageSize: 15 });

  return (
    <nav aria-labelledby="mission-sidebar-title" className="space-y-3 px-3">
      <h2 id="mission-sidebar-title" className="flex items-center gap-2 px-2 text-sm font-semibold text-white">
        <BookOpen size={16} className="text-success" aria-hidden="true" /> Mis partidas
      </h2>
      {runs.isLoading && <p role="status" className="px-2 text-sm text-muted">Cargando partidas…</p>}
      {runs.isError && <p role="alert" className="px-2 text-sm text-danger">No se pudieron cargar todas las partidas.</p>}
      {!runs.isLoading && !runs.isError && !runs.items.length && (
        <p className="px-2 text-sm text-muted">Tus partidas guardadas aparecerán aquí.</p>
      )}
      {runs.items.length > 0 && (
        <ul className="space-y-1">
          {runs.items.map(run => {
            const completed = run.status === 'completed';
            const StatusIcon = completed ? CheckCircle2 : CirclePlay;
            return (
              <li key={run.chat_id}>
                <NavLink to={'/missions/runs/' + run.chat_id} onClick={onNavigate}
                  className="flex min-w-0 items-center gap-2.5 rounded-lg border border-transparent p-2 hover:bg-white/5 focus-visible:outline-2 focus-visible:outline-success aria-[current=page]:border-success/25 aria-[current=page]:bg-success/10">
                  <ChatAvatar name={run.character_name} url={run.character_avatar_url ?? undefined} />
                  <span className="grid min-w-0 gap-0.5">
                    <span className="truncate text-sm font-medium text-white">{run.scenario_name}</span>
                    <span className="truncate text-xs text-muted">{run.character_name}</span>
                    <span className={'flex items-center gap-1 text-[11px] ' + (completed ? 'text-success' : 'text-foreground')}>
                      <StatusIcon size={12} aria-hidden="true" /> {completed ? 'Completada' : 'En curso'}
                    </span>
                    {run.objective_completed && (
                      <span className="flex items-center gap-1 text-[11px] font-medium text-success">
                        <Target size={12} className="shrink-0" aria-hidden="true" /> Objetivo cumplido
                      </span>
                    )}
                  </span>
                </NavLink>
              </li>
            );
          })}
        </ul>
      )}
      <LoadMoreButton hasMore={runs.hasMore} isLoading={runs.isLoadingMore} onClick={runs.loadMore} />
    </nav>
  );
}
