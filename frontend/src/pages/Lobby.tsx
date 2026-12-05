import { useState } from 'react';
import { isAxiosError } from 'axios';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useScenario } from '../hooks/useScenarios';
import { useCharacter } from '../hooks/useCharacters';
import { useCreatePersona, usePersonas } from '../hooks/usePersonas';
import { useMissionRuns, useStartMission } from '../hooks/useMissions';
import { CharacterSelectModal } from '../components/CharacterSelectModal';
import { ArrowLeft, Target, Users, Play, Loader } from 'lucide-react';

export default function Lobby() {
  const { scenarioId } = useParams<{ scenarioId: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const backPath = searchParams.get('from') === 'settings' ? '/settings?tab=misiones' : '/scenarios';
  
  const { scenario, isLoading: isLoadingScenarios } = useScenario(scenarioId ?? '');
  const { data: personas = [] } = usePersonas();
  const startMission = useStartMission();
  const createPersona = useCreatePersona();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const { data: selectedCharacter } = useCharacter(selectedCharId);
  // ¿Ya hay una partida en curso de esta misión con este personaje? Entonces se retoma.
  const { items: runningRuns } = useMissionRuns({
    scenarioId, characterId: selectedCharId, status: 'in_progress', pageSize: 1, enabled: !!selectedCharId,
  });
  const hasRunInProgress = runningRuns.length > 0;
  const [startError, setStartError] = useState<string | null>(null);

  const getImageUrl = (url: string | null | undefined) => {
    if (!url) return null;
    if (url.startsWith('http')) return url;
    return `${import.meta.env.VITE_API_URL}${url}`;
  };

  const handleStartMission = async () => {
    if (!scenario || !selectedCharId) return;
    setIsStarting(true);
    setStartError(null);

    try {
      // Sin persona todavía (usuario nuevo): se crea una, como al empezar un chat normal
      let personaId = (personas.find(p => p.is_default) || personas[0])?.id;
      if (!personaId) {
        personaId = (await createPersona.mutateAsync({ name: 'Player', is_default: false })).id;
      }

      const { chat } = await startMission.mutateAsync({
        scenario_id: scenario.id,
        character_id: selectedCharId,
        persona_id: personaId,
      });
      navigate(`/chats/${chat.id}`);
    } catch (error) {
      const message = isAxiosError<{ error?: { message?: string } }>(error) ? error.response?.data?.error?.message : undefined;
      setStartError(message ?? 'No se pudo empezar la partida. Inténtalo de nuevo.');
      setIsStarting(false);
    }
  };

  if (isLoadingScenarios) {
    return (
      <div className="flex h-screen bg-base items-center justify-center">
        <Loader size={32} className="animate-spin text-primary" />
      </div>
    );
  }

  if (!scenario) {
    return (
      <div className="flex h-screen bg-base items-center justify-center flex-col text-muted">
        <p className="text-xl mb-4">Escenario no encontrado</p>
        <button onClick={() => navigate(backPath)} className="text-primary hover:underline">Volver a Misiones</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-base text-foreground font-body relative overflow-hidden">
      {/* Background Effect */}
      <div className="absolute left-0 right-0 top-0 -z-10 m-auto h-[400px] w-[400px] rounded-full bg-primary opacity-10 blur-[120px]"></div>

      {/* Header */}
      <header className="flex-none h-16 border-b border-tile bg-base/80 backdrop-blur flex items-center px-6 relative z-10">
        <button 
          onClick={() => navigate(backPath)}
          className="flex items-center gap-2 text-muted hover:text-foreground transition-colors text-sm font-medium"
        >
          <ArrowLeft size={16} /> Volver
        </button>
        <div className="mx-auto flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-primary animate-pulse"></span>
          <span className="font-mono text-xs text-primary/80 tracking-widest uppercase">Preparar misión</span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto relative z-10 flex flex-col items-center justify-center p-6">
        
        {/* Scenario Card */}
        <div className="w-full max-w-2xl bg-surface/90 border border-tile rounded-2xl p-8 backdrop-blur-md shadow-2xl">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-display text-foreground mb-3">{scenario.name}</h1>
            <div className="inline-flex items-center gap-2 bg-primary/10 border border-primary/30 rounded-full px-4 py-1.5">
              <Target size={14} className="text-primary" />
              <span className="text-sm text-primary-hover">Objetivo</span>
            </div>
          </div>

          <div className="bg-base rounded-xl p-5 border border-tile mb-8 text-center">
            <p className="text-muted font-body leading-relaxed">{scenario.objective}</p>
          </div>

          {/* Slots */}
          <div className="flex flex-col items-center gap-3">
            <h3 className="text-xs font-mono tracking-widest text-muted uppercase">Personaje</h3>
            
            {selectedCharacter ? (
              <div className="flex items-center gap-4 bg-base border border-primary/40 rounded-xl p-4 w-full max-w-md transition-all hover:border-primary relative group cursor-pointer" onClick={() => setIsModalOpen(true)}>
                <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-primary/50 shrink-0">
                  {selectedCharacter.avatar_url ? (
                    <img src={getImageUrl(selectedCharacter.avatar_url)!} alt={selectedCharacter.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-tile flex items-center justify-center text-xl font-display text-foreground">
                      {selectedCharacter.name.charAt(0)}
                    </div>
                  )}
                </div>
                <div>
                  <h4 className="text-foreground font-medium">{selectedCharacter.name}</h4>
                  <p className="text-muted text-xs truncate max-w-[200px]">{selectedCharacter.short_description}</p>
                </div>
                <div className="absolute right-4 text-xs text-primary opacity-0 group-hover:opacity-100 transition-opacity">Cambiar</div>
              </div>
            ) : (
              <div 
                onClick={() => setIsModalOpen(true)}
                className="w-full max-w-md h-24 border-2 border-dashed border-primary/40 rounded-xl flex flex-col items-center justify-center gap-2 text-muted cursor-pointer hover:border-primary hover:text-foreground hover:bg-primary/10 transition-all"
              >
                <Users size={24} />
                <span className="text-sm">Elige un personaje del catálogo</span>
              </div>
            )}
            <p className="text-xs text-muted text-center max-w-md">
              De este personaje solo se usan su nombre y su personalidad: el mundo y el objetivo los pone la misión.
            </p>
            {hasRunInProgress && (
              <p className="text-xs text-primary-hover text-center">
                Ya tienes una partida en curso con este personaje: la retomarás donde la dejaste.
              </p>
            )}
            {startError && <p role="alert" className="text-sm text-danger">{startError}</p>}
          </div>
        </div>

      </main>

      {/* Action Footer */}
      <footer className="flex-none p-6 bg-surface/90 border-t border-tile backdrop-blur z-20 flex justify-center">
        <div className="w-full max-w-2xl">
          {!selectedCharId ? (
            <button
              onClick={() => setIsModalOpen(true)}
              className="w-full py-4 rounded-xl font-body text-lg font-bold bg-primary text-ink hover:bg-primary-hover hover:shadow-[0_0_20px_rgba(227,255,80,0.2)] transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              Elegir personaje
            </button>
          ) : (
            <button
              onClick={handleStartMission}
              disabled={isStarting}
              className="w-full py-4 rounded-xl font-body text-lg font-bold bg-primary border border-primary/50 text-ink hover:bg-primary-hover hover:shadow-glow-primary transition-all active:scale-[0.98] flex items-center justify-center gap-3 disabled:opacity-50 disabled:pointer-events-none"
            >
              {isStarting ? (
                <>
                  <Loader size={20} className="animate-spin" />
                  Preparando...
                </>
              ) : (
                <>
                  <Play size={20} className="fill-current" />
                  {hasRunInProgress ? 'Continuar partida' : 'Empezar partida'}
                </>
              )}
            </button>
          )}
        </div>
      </footer>

      {/* Character Select Modal tailored for Lobby */}
      <CharacterSelectModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSelect={(charId) => {
          setSelectedCharId(charId);
          setIsModalOpen(false);
        }}
      />
    </div>
  );
}
