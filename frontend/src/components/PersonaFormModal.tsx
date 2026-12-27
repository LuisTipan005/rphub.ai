import React, { useState, useEffect, useRef } from 'react';
import { X, Camera } from 'lucide-react';
import type { PersonaRead } from '../types/persona';
import type { components } from '../types/api';

type PersonaCreate = components["schemas"]["PersonaCreate"];

interface PersonaFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: PersonaCreate, file: File | null) => void;
  persona?: PersonaRead | null;
  isPending: boolean;
  error?: string;
}

export function PersonaFormModal({ isOpen, onClose, onSubmit, persona, isPending, error }: PersonaFormModalProps) {
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    is_default: false,
  });
  
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      if (persona) {
        setFormData({
          name: persona.name || '',
          description: persona.description || '',
          is_default: persona.is_default || false,
        });
        setAvatarPreview(persona.avatar_url 
          ? (persona.avatar_url.startsWith('http') ? persona.avatar_url : `${import.meta.env.VITE_API_URL}${persona.avatar_url}`) 
          : null
        );
      } else {
        setFormData({ name: '', description: '', is_default: false });
        setAvatarPreview(null);
      }
      setSelectedFile(null);
    }
  }, [isOpen, persona]);

  if (!isOpen) return null;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };
  
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      setAvatarPreview(URL.createObjectURL(file));
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-surface border border-white/10 rounded-xl shadow-2xl w-full max-w-lg flex flex-col animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-6 border-b border-white/5">
          <h2 className="text-xl font-display text-foreground">
            {persona ? 'Editar Persona' : 'Nueva Persona'}
          </h2>
          <button onClick={onClose} className="text-muted hover:text-foreground transition-colors">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 overflow-y-auto">
          {error && <p role="alert" className="mb-3 text-sm text-danger">{error}</p>}
          <form id="persona-form" onSubmit={(e) => {
              e.preventDefault();
              // Pass the file along with the form data to a custom event on the form, or via context.
              // Let's just dispatch a custom event on the form element so parent can catch it, OR
              // simply modify the props (we'll just use a trick: attach file to form data if needed, but since it's strongly typed, let's just expose a different callback or we handle it in the parent).
          }} className="space-y-6">
            
            <div className="flex flex-col items-center justify-center space-y-3">
              <div 
                className="w-24 h-24 rounded-full bg-tile border-2 border-dashed border-white/10 flex items-center justify-center cursor-pointer hover:border-primary/50 transition-colors relative overflow-hidden group"
                onClick={() => fileInputRef.current?.click()}
              >
                {avatarPreview ? (
                  <img src={avatarPreview} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <Camera className="text-muted/50 group-hover:text-primary/70 transition-colors" size={28} />
                )}
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                  <Camera className="text-white" size={24} />
                </div>
              </div>
              <input 
                type="file" 
                ref={fileInputRef} 
                className="hidden" 
                accept="image/*"
                onChange={handleFileChange}
              />
              <p className="text-xs text-muted font-mono tracking-widest uppercase">Foto de Perfil</p>
            </div>

            <div className="space-y-2">
              <label htmlFor="name" className="block text-xs font-mono tracking-widest uppercase text-muted">Nombre de tu Persona <span className="text-danger">*</span></label>
              <input
                type="text"
                id="name"
                name="name"
                required
                value={formData.name}
                onChange={handleChange}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all"
                placeholder="Ej. Comandante Shepard"
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="description" className="block text-xs font-mono tracking-widest uppercase text-muted">Trasfondo (Opcional)</label>
              <textarea
                id="description"
                name="description"
                value={formData.description}
                onChange={handleChange}
                rows={3}
                className="w-full bg-base border border-white/10 rounded px-4 py-3 font-body text-sm text-foreground placeholder:text-muted/50 focus:border-primary focus:ring-1 focus:ring-primary outline-none transition-all resize-none"
                placeholder="Eres un veterano de la Guerra del Primer Contacto..."
              />
            </div>

            {!persona && <div className="flex items-center space-x-3 pt-2">
              <input
                type="checkbox"
                id="is_default"
                name="is_default"
                checked={formData.is_default}
                onChange={(e) => setFormData(prev => ({ ...prev, is_default: e.target.checked }))}
                className="w-4 h-4 rounded border-white/10 bg-base text-primary focus:ring-primary accent-primary"
              />
              <label htmlFor="is_default" className="text-sm font-body text-foreground cursor-pointer select-none">
                Usar como Persona por defecto
              </label>
            </div>}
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
            type="button"
            onClick={() => onSubmit(formData, selectedFile)}
            disabled={isPending || !formData.name.trim()}
            className="px-4 py-2 rounded font-body text-sm font-medium bg-primary text-ink transition-all hover:bg-primary-hover active:scale-95 disabled:opacity-50 disabled:pointer-events-none"
          >
            {isPending ? 'Guardando...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}
