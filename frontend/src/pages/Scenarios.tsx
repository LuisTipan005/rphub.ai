import { useState } from 'react';
import { useScenarios } from '../hooks/useScenarios';
import { ScenarioFormModal } from '../components/ScenarioFormModal';
import { Plus, Edit2, Trash2, Map, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ScenarioRead, ScenarioCreate, ScenarioUpdate } from '../types/scenario';

export default function Scenarios() {
  const { scenarios, isLoading, createScenario, isCreating, updateScenario, isUpdating, deleteScenario } = useScenarios();
  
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

  return (
    <div className="animate-in fade-in duration-700 p-8">
      <div className="flex justify-between items-end mb-8">
        <div>
          <h2 className="text-3xl font-display text-foreground flex items-center gap-3">
            <Map className="text-primary" size={28} />
            Misiones (Escenarios)
          </h2>
          <p className="text-muted mt-1 font-body text-sm">Objetivos y contextos de partida para los chats.</p>
        </div>
        <button 
          onClick={() => handleOpenModal()}
          className="flex items-center gap-2 px-4 py-2 bg-primary/10 text-primary-hover border border-primary/30 hover:bg-primary hover:text-ink transition-colors rounded-md text-sm font-medium"
        >
          <Plus size={16} />
          <span>Crear Misión</span>
        </button>
      </div>

      {isLoading ? (
        <div className="flex space-x-2 justify-center items-center h-48">
          <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:0ms]"></div>
          <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:150ms]"></div>
          <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:300ms]"></div>
        </div>
      ) : scenarios.length === 0 ? (
        <div className="bg-surface/50 p-10 rounded-card border border-white/5 text-center max-w-lg mx-auto mt-12">
          <Map className="w-12 h-12 text-muted/30 mx-auto mb-4" />
          <h3 className="text-foreground font-display text-xl mb-2">No hay misiones</h3>
          <p className="text-muted mb-6 font-body">Crea misiones para dar a tus personajes objetivos dinámicos.</p>
          <button 
            onClick={() => handleOpenModal()}
            className="px-6 py-2 bg-primary/20 text-primary-hover hover:bg-primary hover:text-ink transition-colors rounded-md text-sm font-medium border border-primary/30"
          >
            Crear Primera Misión
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {scenarios.map(scenario => (
            <div 
              key={scenario.id} 
              className="group bg-surface rounded-xl border border-white/5 p-6 hover:border-primary/30 transition-all flex flex-col h-full"
            >
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-xl font-display text-foreground/90 truncate pr-4">{scenario.name}</h3>
                <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                  <Link 
                    to={`/scenarios/${scenario.id}/lobby`}
                    className="p-1.5 text-muted hover:text-success transition-colors rounded-full hover:bg-white/5 flex items-center justify-center"
                    title="Jugar Misión"
                  >
                    <Play size={16} />
                  </Link>
                  <button 
                    onClick={() => handleOpenModal(scenario)}
                    className="p-1.5 text-muted hover:text-primary-hover transition-colors rounded-full hover:bg-white/5"
                    title="Editar"
                  >
                    <Edit2 size={16} />
                  </button>
                  <button 
                    onClick={() => { if(confirm('¿Eliminar esta misión?')) deleteScenario(scenario.id); }}
                    className="p-1.5 text-muted hover:text-danger transition-colors rounded-full hover:bg-danger/10"
                    title="Eliminar"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>

              <div className="flex-1 space-y-4">
                <div>
                  <h4 className="text-xs font-mono tracking-widest text-danger uppercase mb-1">Objetivo:</h4>
                  <p className="text-sm font-body text-foreground/80 line-clamp-3">{scenario.objective}</p>
                </div>
                <div>
                  <h4 className="text-xs font-mono tracking-widest text-muted uppercase mb-1">Apertura:</h4>
                  <p className="text-sm font-body text-foreground/70 line-clamp-3 italic">{scenario.opening_scenario}</p>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-white/5 flex justify-between items-center text-xs">
                <span className="text-muted/60 uppercase tracking-widest">{scenario.visibility}</span>
              </div>
            </div>
          ))}
        </div>
      )}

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
