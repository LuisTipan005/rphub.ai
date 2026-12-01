import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import type { ScenarioRead, ScenarioCreate } from '../types/scenario';
import type { LorebookRead } from '../types/lorebook';
import { useScenario } from '../hooks/useScenarios';
import { useAuthStore } from '../store/authStore';
import { CharacterLorebookPicker } from './CharacterLorebookPicker';

interface ScenarioFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: ScenarioCreate) => void;
  scenario?: ScenarioRead | null;
  isPending: boolean;
}

export function ScenarioFormModal({ isOpen, onClose, onSubmit, scenario, isPending }: ScenarioFormModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    objective: '',
    opening_scenario: '',
    visibility: 'private' as 'private' | 'unlisted' | 'public',
  });

  // Lorebooks de la misión: se vinculan a cada partida nueva (solo al editar: hace falta el id)
  const currentUserId = useAuthStore(state => state.user?.id);
  const { lorebooks: linkedLorebooks, linkLorebook, unlinkLorebook } = useScenario(isOpen && scenario ? scenario.id : '');
  const [isLinking, setIsLinking] = useState(false);
  const toggleLorebook = async (lorebook: LorebookRead) => {
    setIsLinking(true);
    try {
      if (linkedLorebooks.some(lb => lb.id === lorebook.id)) await unlinkLorebook(lorebook.id);
      else await linkLorebook(lorebook.id);
    } finally {
      setIsLinking(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (scenario) {
        setFormData({
          name: scenario.name || '',
          objective: scenario.objective || '',
          opening_scenario: scenario.opening_scenario || '',
          visibility: (scenario.visibility as 'private' | 'unlisted' | 'public') || 'private',
        });
      } else {
        setFormData({ name: '', objective: '', opening_scenario: '', visibility: 'private' });
      }
    }
  }, [isOpen, scenario]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData as ScenarioCreate);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface border border-white/10 rounded-xl shadow-2xl w-full max-w-lg flex flex-col animate-in zoom-in-95 duration-200 max-h-[90vh]">
        <div className="flex items-center justify-between p-6 border-b border-white/5">
          <h2 className="text-xl font-display text-foreground">
            {scenario ? 'Editar Misión/Escenario' : 'Nueva Misión/Escenario'}
          </h2>
          <button onClick={onClose} className="text-muted hover:text-foreground transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto custom-scrollbar">
          <form id="scenario-form" onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="name" className="block text-xs font-mono tracking-widest uppercase text-muted">Nombre de la Misión <span className="text-danger">*</span></label>
              <input
                type="text"
                id="name"
                name="name"
                required
                value={formData.name}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                placeholder="Ej. Robo al banco central"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="objective" className="block text-xs font-mono tracking-widest uppercase text-muted">Objetivo Principal <span className="text-danger">*</span></label>
              <textarea
                id="objective"
                name="objective"
                required
                value={formData.objective}
                onChange={handleChange}
                rows={2}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-none"
                placeholder="Lo que debe lograr el jugador..."
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="opening_scenario" className="block text-xs font-mono tracking-widest uppercase text-muted">Escenario de Apertura <span className="text-danger">*</span></label>
              <textarea
                id="opening_scenario"
                name="opening_scenario"
                required
                value={formData.opening_scenario}
                onChange={handleChange}
                rows={4}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-none"
                placeholder="El entorno y contexto inicial con el que empieza el chat..."
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="visibility" className="block text-xs font-mono tracking-widest uppercase text-muted">Privacidad</label>
              <select
                id="visibility"
                name="visibility"
                value={formData.visibility}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
              >
                <option value="private">Privado (Solo tú)</option>
                <option value="unlisted">Oculto (Con enlace)</option>
                <option value="public">Público</option>
              </select>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-mono tracking-widest uppercase text-muted">Lorebooks de la misión</span>
              {scenario ? (
                <>
                  <CharacterLorebookPicker
                    selected={linkedLorebooks}
                    onToggle={toggleLorebook}
                    userId={currentUserId}
                    disabled={isLinking}
                  />
                  <p className="text-[11px] text-muted">
                    Información del mundo para las partidas nuevas de esta misión. Los lorebooks del personaje no se usan en las misiones.
                  </p>
                </>
              ) : (
                <p className="text-xs text-muted">Guarda la misión para poder vincularle lorebooks.</p>
              )}
            </div>
          </form>
        </div>

        <div className="p-6 border-t border-white/5 bg-surface/50 flex justify-end space-x-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="px-4 py-2 rounded font-body text-sm font-medium text-muted hover:text-foreground transition-colors disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="submit"
            form="scenario-form"
            disabled={isPending || !formData.name.trim() || !formData.objective.trim() || !formData.opening_scenario.trim()}
            className="px-4 py-2 rounded font-body text-sm font-medium bg-primary text-ink transition-all hover:bg-primary-hover active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isPending ? 'Guardando...' : (scenario ? 'Guardar Cambios' : 'Crear Misión')}
          </button>
        </div>
      </div>
    </div>
  );
}
