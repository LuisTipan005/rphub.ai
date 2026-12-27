import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Edit2, Trash2, Map, Play, CheckCircle2, Target, Users } from 'lucide-react';
import { useMutedWords } from '../hooks/useMutedWords';
import { useScenarios } from '../hooks/useScenarios';
import { useMissionRuns, type MissionRun, type MissionStatus } from '../hooks/useMissions';
import { ScenarioFormModal } from '../components/ScenarioFormModal';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { confirmScenarioDeletion } from '../lib/deletionConfirm';
import { useAuthStore } from '../store/authStore';
import { VISIBILITY_OPTIONS } from '../types/lorebook';
import type { ScenarioRead, ScenarioCreate, ScenarioUpdate } from '../types/scenario';

const getImageUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${import.meta.env.VITE_API_URL}${url}`;
};

const formatDate = (value: string) =>
  new Date(value).toLocaleDateString('es', { day: 'numeric', month: 'short', year: 'numeric' });

/** Las macros se sustituyen al jugar; en la tarjeta se muestran de forma legible. */
const previewText = (text: string) => text.replaceAll('{{char}}', 'el personaje').replaceAll('{{user}}', 'tú');

const RUN_TABS: { value: MissionStatus; label: string; empty: string }[] = [
  { value: 'in_progress', label: 'En curso', empty: 'No tienes partidas en curso. Elige una misión y un personaje para empezar.' },
  { value: 'completed', label: 'Completadas', empty: 'Todavía no has terminado ninguna misión.' },
];

function RunCard({ run }: { run: MissionRun }) {
  const avatar = getImageUrl(run.character_avatar_url);
  const completed = run.status === 'completed';
  return (
    <Link
      to={`/missions/runs/${run.chat_id}`}
      className="group flex items-start gap-4 rounded-xl border border-white/5 bg-surface p-4 transition-colors hover:border-primary/30"
    >
      <div className="h-12 w-12 shrink-0 overflow-hidden rounded-full border border-white/10 bg-tile">
        {avatar ? (
          <img src={avatar} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-display text-lg text-muted">{run.character_name.charAt(0)}</div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-lg text-foreground group-hover:text-primary-hover">{run.scenario_name}</p>
        <p className="text-xs text-muted">con {run.character_name}</p>
        {run.objective && <p className="mt-2 line-clamp-2 text-sm text-foreground/70">{run.objective}</p>}
        {run.objective_completed && (
          <span className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-success/20 bg-success/10 px-2 py-1 text-xs font-medium text-success">
            <Target size={13} className="shrink-0" aria-hidden="true" /> Objetivo cumplido
          </span>
        )}
      </div>
      <div className="shrink-0 text-right text-xs text-muted">
        {completed ? (
          <span className="inline-flex items-center gap-1 text-success">
            <CheckCircle2 size={14} aria-hidden="true" /> {run.completed_at ? formatDate(run.completed_at) : 'Completada'}
          </span>
        ) : (
          <span>Desde {formatDate(run.created_at)}</span>
        )}
      </div>
    </Link>
  );
}

export default function Scenarios({ mine = false }: { mine?: boolean }) {
  const currentUserId = useAuthStore(state => state.user?.id);
  const {
    scenarios: matchingScenarios, isLoading, hasMore, isLoadingMore, loadMore,
    createScenario, isCreating, updateScenario, isUpdating, deleteScenario,
  } = useScenarios(mine ? 'mine' : 'public');
  const { isMuted } = useMutedWords();
  const scenarios = mine ? matchingScenarios : matchingScenarios.filter(mission => !isMuted(mission.name, mission.objective, mission.opening_scenario));

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingScenario, setEditingScenario] = useState<ScenarioRead | null>(null);

  const handleOpenModal = (scenario?: ScenarioRead) => {
    setEditingScenario(scenario || null);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingScenario(null);
  };

  const handleSubmit = (data: ScenarioCreate | ScenarioUpdate) => {
    if (editingScenario) {
      updateScenario({ id: editingScenario.id, data }).then(handleCloseModal);
    } else {
      createScenario(data as ScenarioCreate).then(handleCloseModal);
    }
  };

  const handleDelete = async (scenario: ScenarioRead) => {
    if (await confirmScenarioDeletion(scenario.id, scenario.name)) deleteScenario(scenario.id);
  };

  return (
    <div className={`animate-in fade-in duration-700 space-y-8 ${mine ? '' : 'p-6 md:p-8'}`}>
      <header className="flex flex-wrap justify-between items-end gap-4">
        <div>
          <h1 className="text-3xl font-display text-foreground flex items-center gap-3">
            <Map className="text-primary" size={28} aria-hidden="true" />
            {mine ? 'Mis misiones' : 'Misiones'}
          </h1>
          <p className="text-muted mt-1 font-body text-sm max-w-2xl">
            {mine ? 'Gestiona las misiones que creaste.' : 'Explora las misiones públicas y elige un personaje para jugarlas.'}
          </p>
        </div>
        {mine ? <button
          type="button"
          onClick={() => handleOpenModal()}
          className="flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary-hover border border-primary/30 hover:bg-primary hover:text-ink transition-colors rounded-md text-sm font-medium"
        >
          <Plus size={16} aria-hidden="true" />
          <span>Crear Misión</span>
        </button> : <div className="flex flex-wrap gap-2">
          <Link to="/missions/runs" className="rounded-lg border border-white/10 px-4 py-2 text-sm hover:border-primary/60">Mis partidas</Link>
          <Link to="/settings?tab=misiones" className="rounded-lg border border-white/10 px-4 py-2 text-sm hover:border-primary/60">Mis misiones</Link>
        </div>}
      </header>

      {/* Misiones disponibles */}
      <section aria-labelledby="missions-title" className="space-y-4">
        <h2 id="missions-title" className="font-display text-xl text-foreground">{mine ? 'Misiones creadas' : 'Misiones disponibles'}</h2>

        {isLoading ? (
          <div className="flex space-x-2 justify-center items-center h-48">
            <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:0ms]"></div>
            <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:150ms]"></div>
            <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:300ms]"></div>
          </div>
        ) : scenarios.length === 0 ? (
          <div className="bg-surface/50 p-10 rounded-card border border-white/5 text-center max-w-lg mx-auto">
            <Map className="w-12 h-12 text-muted/30 mx-auto mb-4" aria-hidden="true" />
            <p className="text-muted font-body">{mine ? 'Todavía no has creado misiones.' : 'Todavía no hay misiones públicas.'}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {scenarios.map(scenario => {
              const isOwner = scenario.user_id === currentUserId;
              return (
                <article
                  key={scenario.id}
                  className="group bg-surface rounded-xl border border-white/5 p-6 hover:border-primary/30 transition-all flex flex-col h-full"
                >
                  <div className="flex justify-between items-start gap-3 mb-4">
                    <h3 className="text-xl font-display text-foreground/90 truncate">{scenario.name}</h3>
                    {mine && isOwner && (
                      <div className="flex gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenModal(scenario)}
                          className="p-1.5 text-muted hover:text-primary-hover transition-colors rounded-full hover:bg-white/5"
                          title="Editar"
                          aria-label={`Editar ${scenario.name}`}
                        >
                          <Edit2 size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(scenario)}
                          className="p-1.5 text-muted hover:text-danger transition-colors rounded-full hover:bg-danger/10"
                          title="Eliminar"
                          aria-label={`Eliminar ${scenario.name}`}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex-1 space-y-4">
                    <div>
                      <h4 className="text-xs font-mono tracking-widest text-danger uppercase mb-1">Objetivo</h4>
                      <p className="text-sm font-body text-foreground/80 line-clamp-3">{scenario.objective}</p>
                    </div>
                    <div>
                      <h4 className="text-xs font-mono tracking-widest text-muted uppercase mb-1">Apertura</h4>
                      <p className="text-sm font-body text-foreground/70 line-clamp-3 italic">{previewText(scenario.opening_scenario)}</p>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-white/5 flex justify-between items-center gap-3 text-xs">
                    <span className="text-muted/70 uppercase tracking-widest flex items-center gap-2">
                      {VISIBILITY_OPTIONS.find(o => o.value === scenario.visibility)?.short ?? scenario.visibility}
                      {!isOwner && <span className="inline-flex items-center gap-1 normal-case tracking-normal"><Users size={12} aria-hidden="true" /> otro autor</span>}
                    </span>
                    <Link
                      to={`/missions/${scenario.id}/lobby${mine ? '?from=settings' : ''}`}
                      className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-primary-hover"
                    >
                      <Play size={14} className="fill-current" aria-hidden="true" />
                      Jugar
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="mt-2" />
      </section>

      <ScenarioFormModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSubmit={handleSubmit}
        scenario={editingScenario}
        isPending={isCreating || isUpdating}
      />
    </div>
  );
}

export function MissionRuns() {
  const [searchParams, setSearchParams] = useSearchParams();
  const runsTab: MissionStatus = searchParams.get('estado') === 'completadas' ? 'completed' : 'in_progress';
  const setRunsTab = (status: MissionStatus) => {
    const next = new URLSearchParams(searchParams);
    if (status === 'completed') next.set('estado', 'completadas');
    else next.delete('estado');
    setSearchParams(next, { replace: true });
  };
  const objectiveParam = searchParams.get('objetivo');
  const objectiveFilter = objectiveParam === 'cumplido' || objectiveParam === 'pendiente' ? objectiveParam : '';
  const setObjectiveFilter = (value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set('objetivo', value);
    else next.delete('objetivo');
    setSearchParams(next, { replace: true });
  };
  const runs = useMissionRuns({
    status: runsTab,
    objectiveCompleted: objectiveFilter ? objectiveFilter === 'cumplido' : undefined,
  });

  return (
    <section aria-labelledby="runs-title" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="runs-title" className="font-display text-xl text-foreground">Mis partidas</h2>
        <div role="tablist" aria-label="Estado de las partidas" className="flex gap-1 rounded-md border border-white/10 bg-surface p-1">
          {RUN_TABS.map(tab => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={runsTab === tab.value}
              onClick={() => setRunsTab(tab.value)}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                runsTab === tab.value ? 'bg-tile text-foreground' : 'text-muted hover:text-foreground'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <label className="flex flex-wrap items-center gap-2 text-sm text-foreground">
        <span>Estado del objetivo</span>
        <select value={objectiveFilter} onChange={event => setObjectiveFilter(event.target.value)}
          className="rounded-lg border border-white/15 bg-surface px-3 py-2 text-white focus-visible:outline-2 focus-visible:outline-success">
          <option value="">Todos</option>
          <option value="cumplido">Cumplido</option>
          <option value="pendiente">Pendiente</option>
        </select>
      </label>

      {runs.isLoading ? (
        <p className="text-sm text-muted">Cargando partidas…</p>
      ) : runs.isError ? (
        <p role="alert" className="text-sm text-danger">No se pudieron cargar las partidas.</p>
      ) : runs.items.length === 0 ? (
        <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-muted">
          {objectiveFilter ? 'No hay partidas con ese estado del objetivo en esta pestaña.' : RUN_TABS.find(t => t.value === runsTab)?.empty}
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {runs.items.map(run => <RunCard key={run.chat_id} run={run} />)}
        </div>
      )}
      <LoadMoreButton hasMore={runs.hasMore} isLoading={runs.isLoadingMore} onClick={runs.loadMore} />
    </section>
  );
}

export function MissionLibrary() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6 md:p-8">
      <Link to="/missions" className="inline-flex rounded-lg border border-success/20 px-3 py-2 text-sm text-foreground hover:bg-success/10">
        Volver al catálogo de misiones
      </Link>
      <MissionRuns />
    </div>
  );
}
