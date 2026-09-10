import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useScenarios } from '../hooks/useScenarios';
import { useCharacters } from '../hooks/useCharacters';
import { usePersonas } from '../hooks/usePersonas';
import { useCreateChat } from '../hooks/useChats';
import { CharacterSelectModal } from '../components/CharacterSelectModal';
import { ArrowLeft, Target, Users, Play, Loader } from 'lucide-react';
import type { CharacterRead } from '../types/character';

export default function Lobby() {
  const { scenarioId } = useParams<{ scenarioId: string }>();
  const navigate = useNavigate();
  
  const { scenarios, isLoading: isLoadingScenarios } = useScenarios();
  const { data: characters = [] } = useCharacters();
  const { data: personas = [] } = usePersonas();
  const createChat = useCreateChat();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCharId, setSelectedCharId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const scenario = scenarios.find(s => s.id === scenarioId);
  const selectedCharacter = characters.find(c => c.id === selectedCharId);

  const getImageUrl = (url: string | null | undefined) => {
    if (!url) return null;
    if (url.startsWith('http')) return url;
    return `${import.meta.env.VITE_API_URL}${url}`;
  };

  const handleStartMission = async () => {
    if (!scenario || !selectedCharId) return;
    
    setIsStarting(true);
    console.log(`[Lobby] Starting mission: scenario_id=${scenario.id}, character_id=${selectedCharId}`);

    try {
      const defaultPersona = personas.find(p => p.is_default) || personas[0];
      const personaId = defaultPersona?.id;

      const newChat = await createChat.mutateAsync({
        character_id: selectedCharId,
        persona_id: personaId,
        model: 'deepseek/deepseek-chat',
        temperature: 1.0,
        scenario_id: scenario.id
      });
      navigate(`/chats/${newChat.id}`);
    } catch (error) {
      console.error('Error al iniciar la misión:', error);
      setIsStarting(false);
    }
  };

  if (isLoadingScenarios) {
    return (
      <div className="flex h-screen bg-[#12100E] items-center justify-center">
        <Loader size={32} className="animate-spin text-[#8B6F47]" />
      </div>
    );
  }

  if (!scenario) {
    return (
      <div className="flex h-screen bg-[#12100E] items-center justify-center flex-col text-[#A89F8C]">
        <p className="text-xl mb-4">Escenario no encontrado</p>
        <button onClick={() => navigate('/scenarios')} className="text-[#8B6F47] hover:underline">Volver a Misiones</button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#12100E] text-[#E8E1D3] font-body relative overflow-hidden">
      {/* Background Effect */}
      <div className="absolute left-0 right-0 top-0 -z-10 m-auto h-[400px] w-[400px] rounded-full bg-[#8B6F47] opacity-10 blur-[120px]"></div>

      {/* Header */}
      <header className="flex-none h-16 border-b border-[#252019] bg-[#12100E]/80 backdrop-blur flex items-center px-6 relative z-10">
        <button 
          onClick={() => navigate('/scenarios')}
          className="flex items-center gap-2 text-[#A89F8C] hover:text-[#E8E1D3] transition-colors text-sm font-medium"
        >
          <ArrowLeft size={16} /> Volver
        </button>
        <div className="mx-auto flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#8B6F47] animate-pulse"></span>
          <span className="font-mono text-xs text-[#8B6F47]/80 tracking-widest uppercase">Lobby Setup</span>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 overflow-y-auto relative z-10 flex flex-col items-center justify-center p-6">
        
        {/* Scenario Card */}
        <div className="w-full max-w-2xl bg-[#1C1815]/90 border border-[#252019] rounded-2xl p-8 backdrop-blur-md shadow-2xl">
          <div className="text-center mb-8">
            <h1 className="text-3xl font-display text-[#E8E1D3] mb-3">{scenario.name}</h1>
            <div className="inline-flex items-center gap-2 bg-[#8B6F47]/10 border border-[#8B6F47]/30 rounded-full px-4 py-1.5">
              <Target size={14} className="text-[#8B6F47]" />
              <span className="text-sm text-[#A6875C]">Misión Activa</span>
            </div>
          </div>

          <div className="bg-[#12100E] rounded-xl p-5 border border-[#252019] mb-8 text-center">
            <p className="text-[#A89F8C] font-body leading-relaxed">{scenario.objective}</p>
          </div>

          {/* Slots */}
          <div className="flex flex-col items-center gap-3">
            <h3 className="text-xs font-mono tracking-widest text-[#A89F8C] uppercase">Protagonista de la Misión</h3>
            
            {selectedCharacter ? (
              <div className="flex items-center gap-4 bg-[#12100E] border border-[#8B6F47]/40 rounded-xl p-4 w-full max-w-md transition-all hover:border-[#8B6F47] relative group cursor-pointer" onClick={() => setIsModalOpen(true)}>
                <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#8B6F47]/50 shrink-0">
                  {selectedCharacter.avatar_url ? (
                    <img src={getImageUrl(selectedCharacter.avatar_url)!} alt={selectedCharacter.name} className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full bg-[#252019] flex items-center justify-center text-xl font-display text-[#E8E1D3]">
                      {selectedCharacter.name.charAt(0)}
                    </div>
                  )}
                </div>
                <div>
                  <h4 className="text-[#E8E1D3] font-medium">{selectedCharacter.name}</h4>
                  <p className="text-[#A89F8C] text-xs truncate max-w-[200px]">{selectedCharacter.short_description}</p>
                </div>
                <div className="absolute right-4 text-xs text-[#8B6F47] opacity-0 group-hover:opacity-100 transition-opacity">Cambiar</div>
              </div>
            ) : (
              <div 
                onClick={() => setIsModalOpen(true)}
                className="w-full max-w-md h-24 border-2 border-dashed border-[#8B6F47]/40 rounded-xl flex flex-col items-center justify-center gap-2 text-[#A89F8C] cursor-pointer hover:border-[#8B6F47] hover:text-[#E8E1D3] hover:bg-[#8B6F47]/10 transition-all"
              >
                <Users size={24} />
                <span className="text-sm">Slot de Personaje (Requerido)</span>
              </div>
            )}
          </div>
        </div>

      </main>

      {/* Action Footer */}
      <footer className="flex-none p-6 bg-[#1C1815]/90 border-t border-[#252019] backdrop-blur z-20 flex justify-center">
        <div className="w-full max-w-2xl">
          {!selectedCharId ? (
            <button
              onClick={() => setIsModalOpen(true)}
              className="w-full py-4 rounded-xl font-body text-lg font-bold bg-[#8B6F47] text-[#12100E] hover:bg-[#A6875C] hover:shadow-[0_0_20px_rgba(139,111,71,0.2)] transition-all active:scale-[0.98] flex items-center justify-center gap-2"
            >
              ➕ Seleccionar Personaje para la Misión
            </button>
          ) : (
            <button
              onClick={handleStartMission}
              disabled={isStarting}
              className="w-full py-4 rounded-xl font-body text-lg font-bold bg-green-600/90 border border-green-500/50 text-[#E8E1D3] hover:bg-green-500 hover:shadow-[0_0_20px_rgba(22,163,74,0.3)] transition-all active:scale-[0.98] flex items-center justify-center gap-3 disabled:opacity-50 disabled:pointer-events-none"
            >
              {isStarting ? (
                <>
                  <Loader size={20} className="animate-spin" />
                  Conectando...
                </>
              ) : (
                <>
                  <Play size={20} className="fill-current" />
                  🚀 Iniciar Misión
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
