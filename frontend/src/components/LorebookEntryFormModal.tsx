import React, { useState, useEffect } from 'react';
import { X, Tag, Info } from 'lucide-react';
import type { LorebookEntryRead, LorebookEntryCreate } from '../types/lorebook';

interface LorebookEntryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: LorebookEntryCreate) => void;
  entry?: LorebookEntryRead | null;
  isPending: boolean;
}

export function LorebookEntryFormModal({ isOpen, onClose, onSubmit, entry, isPending }: LorebookEntryFormModalProps) {
  const [formData, setFormData] = useState({
    content: '',
    keywords: '',
    priority: 0,
  });

  useEffect(() => {
    if (isOpen) {
      if (entry) {
        setFormData({
          content: entry.content || '',
          keywords: entry.keywords || '',
          priority: entry.priority ?? 0,
        });
      } else {
        setFormData({ content: '', keywords: '', priority: 0 });
      }
    }
  }, [isOpen, entry]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ 
      ...prev, 
      [name]: name === 'priority' ? parseInt(value) || 0 : value 
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      content: formData.content,
      keywords: formData.keywords.trim() || undefined,
      priority: formData.priority,
    });
  };

  // Parse keywords into chips for preview
  const keywordChips = formData.keywords
    .split(',')
    .map(k => k.trim())
    .filter(Boolean);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface border border-white/10 rounded-xl shadow-2xl w-full max-w-lg flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-white/5">
          <h2 className="text-xl font-display text-foreground">
            {entry ? 'Editar Entrada' : 'Nueva Entrada'}
          </h2>
          <button onClick={onClose} className="text-muted hover:text-foreground transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          <form id="entry-form" onSubmit={handleSubmit} className="space-y-5">
            
            {/* Content */}
            <div className="space-y-2">
              <label htmlFor="content" className="block text-xs font-mono tracking-widest uppercase text-muted">
                Contenido <span className="text-danger">*</span>
              </label>
              <textarea
                id="content"
                name="content"
                required
                value={formData.content}
                onChange={handleChange}
                rows={5}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-y"
                placeholder="La ciudad de Neotokyo fue fundada en 2045..."
              />
              <p className="text-[10px] text-muted">Este texto será vectorizado e inyectado por IA cuando sea semánticamente relevante.</p>
            </div>

            {/* Keywords */}
            <div className="space-y-2">
              <label htmlFor="keywords" className="flex items-center gap-1.5 text-xs font-mono tracking-widest uppercase text-muted">
                <Tag size={11} />
                Keywords (Activación Garantizada)
              </label>
              <input
                type="text"
                id="keywords"
                name="keywords"
                value={formData.keywords}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                placeholder="rey, corona, trono"
              />
              
              {/* Live keyword chip preview */}
              {keywordChips.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {keywordChips.map((kw, i) => (
                    <span key={i} className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-mono bg-primary/15 text-primary border border-primary/20">
                      {kw}
                    </span>
                  ))}
                </div>
              )}

              <div className="flex items-start gap-1.5 bg-white/3 rounded p-2.5 border border-white/5">
                <Info size={11} className="text-muted mt-0.5 shrink-0" />
                <p className="text-[10px] text-muted leading-relaxed">
                  Si el mensaje del usuario contiene alguna de estas palabras, esta entrada <strong className="text-foreground/70">siempre</strong> se inyectará, sin importar la búsqueda semántica. Útil para reglas críticas. Separa con comas.
                </p>
              </div>
            </div>

            {/* Priority */}
            <div className="space-y-2">
              <label htmlFor="priority" className="block text-xs font-mono tracking-widest uppercase text-muted">Prioridad</label>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  id="priority"
                  name="priority"
                  value={formData.priority}
                  onChange={handleChange}
                  min="0"
                  max="100"
                  className="flex-1 accent-primary"
                />
                <span className="w-10 text-center font-mono text-sm text-primary font-bold">{formData.priority}</span>
              </div>
              <p className="text-[10px] text-muted">Mayor prioridad → se inyecta antes si hay poco espacio en el contexto (0–100).</p>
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
            form="entry-form"
            disabled={isPending || !formData.content.trim()}
            className="px-4 py-2 rounded font-body text-sm font-medium bg-primary text-ink transition-all hover:bg-primary-hover active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isPending ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}
