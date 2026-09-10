import { useState, useEffect } from 'react';
import type { MemoryRead } from '../types/memory';
import { X } from 'lucide-react';

interface MemoryFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: { content: string; importance_level: number }) => void;
  memory?: MemoryRead | null;
  defaultContent?: string;
  isPending?: boolean;
}

export function MemoryFormModal({ isOpen, onClose, onSubmit, memory, defaultContent = '', isPending }: MemoryFormModalProps) {
  const [content, setContent] = useState('');
  const [importance, setImportance] = useState(3);

  useEffect(() => {
    if (isOpen) {
      if (memory) {
        setContent(memory.content);
        setImportance(memory.importance_level);
      } else {
        setContent(defaultContent);
        setImportance(3);
      }
    }
  }, [isOpen, memory, defaultContent]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({ content, importance_level: importance });
  };

  return (
    <div className="fixed inset-0 bg-[#12100E]/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div 
        className="bg-[#1C1815] border border-white/10 rounded-[4px] w-full max-w-lg shadow-2xl animate-in fade-in zoom-in-95 duration-200"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-6 border-b border-white/5">
          <h2 className="font-display text-2xl text-[#E8E1D3]">
            {memory ? 'Editar Memoria' : 'Guardar Memoria'}
          </h2>
          <button 
            onClick={onClose}
            className="text-[#A89F8C] hover:text-[#E8E1D3] transition-colors p-1 rounded hover:bg-white/5"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="space-y-2">
            <label className="block text-xs font-mono tracking-widest uppercase text-[#A89F8C]">Contenido</label>
            <textarea
              value={content}
              onChange={e => setContent(e.target.value)}
              className="w-full bg-[#252019] border border-white/10 rounded-[3px] px-4 py-3 font-body text-sm text-[#E8E1D3] focus:border-[#8B6F47] focus:ring-2 focus:ring-[#8B6F47]/25 outline-none resize-none h-32 transition-all"
              placeholder="El personaje debe recordar que..."
              required
            />
          </div>

          <div className="space-y-2">
            <label className="flex justify-between items-center text-xs font-mono tracking-widest uppercase text-[#A89F8C]">
              <span>Importancia</span>
              <span className="text-[#A6875C]">Nivel {importance}</span>
            </label>
            <input
              type="range"
              min="1"
              max="5"
              step="1"
              value={importance}
              onChange={e => setImportance(parseInt(e.target.value))}
              className="w-full accent-[#8B6F47]"
            />
            <div className="flex justify-between text-[10px] text-[#A89F8C]/60 font-mono">
              <span>Trivial (1)</span>
              <span>Crítico (5)</span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-white/5">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 text-sm font-body text-[#A89F8C] hover:text-[#E8E1D3] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending || !content.trim()}
              className="bg-[#8B6F47] text-[#12100E] px-6 py-2.5 rounded-[3px] text-sm font-medium hover:bg-[#A6875C] transition-colors disabled:opacity-50 disabled:pointer-events-none active:scale-[0.98]"
            >
              {isPending ? 'Guardando...' : (memory ? 'Actualizar' : 'Guardar')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
