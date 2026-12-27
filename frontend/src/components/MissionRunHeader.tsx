import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ChevronDown, Target } from 'lucide-react';
import { ChatAvatar } from './ChatAvatar';

/** Cabecera de la pantalla de partida: la misión, con quién se juega, el objetivo y terminarla. */
export function MissionRunHeader({
  missionName, characterName, characterAvatarUrl, objective, completed, completedAt,
  finishing, canFinish, onFinish, objectiveCompleted, unmarkObjective, updatingObjective, onToggleObjective, settingsButton,
}: {
  missionName?: string;
  characterName?: string;
  characterAvatarUrl?: string;
  objective?: string | null;
  completed: boolean;
  completedAt?: string | null;
  finishing: boolean;
  canFinish: boolean;
  onFinish?: () => void;
  objectiveCompleted: boolean;
  updatingObjective: boolean;
  unmarkObjective: boolean;
  onToggleObjective?: () => void;
  settingsButton: ReactNode;
}) {
  return (
    <>
      <header className="z-20 shrink-0 border-b border-success/15 bg-[#101815] px-3 py-3 sm:px-6 sm:py-5">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <Link
              to={completed ? "/missions/runs?estado=completadas" : "/missions/runs"}
              aria-label="Volver a Mis partidas"
              title="Mis partidas"
              className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 text-foreground transition-colors hover:bg-white/5 hover:text-white focus-visible:outline-2 focus-visible:outline-primary"
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </Link>
            <div className="hidden sm:block"><ChatAvatar name={characterName || 'Misión'} url={characterAvatarUrl} /></div>
            <div className="min-w-0">
              <p className="font-mono text-[10px] uppercase tracking-widest text-success">Misión</p>
              <h1 className="truncate font-display text-lg font-semibold leading-tight text-white sm:text-3xl">{missionName || 'Partida'}</h1>
              {characterName && <p className="truncate text-xs text-muted">con {characterName}</p>}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {completed ? (
              <span className="hidden items-center gap-1.5 text-xs font-medium text-success sm:inline-flex">
                <CheckCircle2 size={14} aria-hidden="true" />
                Completada{completedAt ? ` el ${new Date(completedAt).toLocaleDateString('es')}` : ''}
              </span>
            ) : onFinish && (
              <button
                type="button"
                onClick={onFinish}
                disabled={finishing || !canFinish}
                className="rounded-lg border border-success/40 px-3 py-2 text-xs font-medium text-success transition-colors hover:bg-success/10 disabled:opacity-50"
              >
                {finishing ? 'Terminando…' : 'Terminar misión'}
              </button>
            )}
            {settingsButton}
          </div>
        </div>
      </header>

      <section aria-label="Objetivo de la misión" className="z-10 shrink-0 border-b border-success/15 bg-[#0d1511] px-3 py-2 sm:px-6">
        <details className="group mx-auto max-w-3xl rounded-xl border border-success/15 bg-success/5">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-3 text-xs font-semibold text-success hover:bg-success/10 focus-visible:outline-2 focus-visible:outline-success [&::-webkit-details-marker]:hidden">
            <Target size={16} aria-hidden="true" />
            <span>{objectiveCompleted ? 'Objetivo cumplido' : 'Objetivo'}</span>
            {completed && (
              <span className="ml-auto inline-flex items-center gap-1.5 text-xs font-medium sm:hidden">
                <CheckCircle2 size={14} aria-hidden="true" /> Completada
              </span>
            )}
            <ChevronDown size={17} aria-hidden="true" className="ml-auto shrink-0 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
          </summary>
          <p className="max-h-24 overflow-y-auto overscroll-contain whitespace-pre-wrap break-words px-3 pb-3 text-sm text-foreground">
            {objective || 'Sin objetivo definido.'}
          </p>
          {onToggleObjective && (
            <div className="px-3 pb-3">
              <button type="button" onClick={onToggleObjective} disabled={updatingObjective || finishing}
                className="min-h-11 rounded-lg border border-success/30 px-3 text-sm font-medium text-success hover:bg-success/10 focus-visible:outline-2 focus-visible:outline-success disabled:opacity-50">
                {updatingObjective ? 'Guardando…' : unmarkObjective ? 'Desmarcar objetivo' : 'Marcar objetivo como cumplido'}
              </button>
            </div>
          )}
        </details>
      </section>
    </>
  );
}
