import { useState } from 'react';
import { Edit2, Plus, Star, Trash2, UserRound } from 'lucide-react';
import { useCreatePersona, useDeletePersona, usePersonas, useUpdatePersona, useUploadPersonaAvatar } from '../hooks/usePersonas';
import { confirmPersonaDeletion } from '../lib/deletionConfirm';
import { lorebookImageUrl } from '../lib/lorebookImageUrl';
import type { PersonaRead } from '../types/persona';
import type { components } from '../types/api';
import { PersonaFormModal } from './PersonaFormModal';

export function OwnedPersonas() {
  const { data: personas = [], isLoading, isError } = usePersonas();
  const create = useCreatePersona();
  const update = useUpdatePersona();
  const upload = useUploadPersonaAvatar();
  const remove = useDeletePersona();
  const [editing, setEditing] = useState<PersonaRead | null>();
  const [error, setError] = useState('');
  const saving = create.isPending || update.isPending || upload.isPending;

  async function save(data: components['schemas']['PersonaCreate'], file: File | null) {
    setError('');
    let saved: PersonaRead;
    try {
      if (editing) {
        const action = editing.actions?.edit;
        if (!action) return;
        saved = await update.mutateAsync({ action, data: { name: data.name, description: data.description } });
      } else {
        saved = await create.mutateAsync(data);
      }
    } catch {
      setError('No se pudo guardar la persona.');
      return;
    }
    try {
      if (file) await upload.mutateAsync({ id: saved.id, file });
      setEditing(undefined);
    } catch {
      setEditing(saved);
      setError('La persona se guardó. Vuelve a seleccionar la foto para intentar subirla de nuevo.');
    }
  }

  return (
    <section aria-labelledby="owned-personas-title" className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-surface p-5">
        <h2 id="owned-personas-title" className="flex items-center gap-2 font-display text-3xl text-white">
          <UserRound size={23} className="text-primary" aria-hidden="true" /> Mis personas
        </h2>
        <button type="button" onClick={() => { setError(''); setEditing(null); }} className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-ink hover:bg-primary-hover">
          <Plus size={16} aria-hidden="true" /> Crear persona
        </button>
      </header>
      {error && editing === undefined && <p role="alert" className="text-sm text-danger">{error}</p>}
      {isLoading && <p role="status" className="text-sm text-muted">Cargando personas…</p>}
      {isError && <p role="alert" className="text-sm text-danger">No se pudieron cargar tus personas.</p>}
      {!isLoading && !isError && personas.length === 0 && (
        <p className="rounded-xl border border-dashed border-white/10 p-6 text-center text-sm text-muted">Todavía no tienes personas.</p>
      )}
      <ul className="grid gap-3 sm:grid-cols-2">
        {personas.map(persona => {
          const avatar = lorebookImageUrl(persona.avatar_url);
          return (
            <li key={persona.id} className="flex items-start gap-3 rounded-xl border border-white/10 bg-surface p-4">
              <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-tile text-muted">
                {avatar ? <img src={avatar} alt="" loading="lazy" className="size-full object-cover" /> : <UserRound size={20} aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="font-semibold text-foreground [overflow-wrap:anywhere]">{persona.name}</h3>
                {persona.is_default && <p className="text-xs text-primary">Predeterminada</p>}
                {persona.description && <p className="mt-1 line-clamp-2 text-sm text-muted [overflow-wrap:anywhere]">{persona.description}</p>}
              </div>
              <div className="flex shrink-0">
                {persona.actions?.set_default && <button type="button" title="Marcar como predeterminada"
                  aria-label={`Marcar ${persona.name} como predeterminada`} disabled={saving}
                  className="rounded-lg p-2 text-muted hover:bg-white/5 hover:text-primary disabled:opacity-50"
                  onClick={() => {
                    const action = persona.actions?.set_default;
                    if (action) {
                      setError('');
                      update.mutate({ action }, { onError: () => setError('No se pudo marcar la persona como predeterminada.') });
                    }
                  }}>
                  <Star size={16} aria-hidden="true" />
                </button>}
                {persona.actions?.edit && <button type="button" aria-label={`Editar ${persona.name}`} onClick={() => { setError(''); setEditing(persona); }} className="rounded-lg p-2 text-muted hover:bg-white/5 hover:text-foreground">
                  <Edit2 size={16} aria-hidden="true" />
                </button>}
                {persona.actions?.delete && <button type="button" aria-label={`Eliminar ${persona.name}`} disabled={remove.isPending} className="rounded-lg p-2 text-muted hover:bg-danger/10 hover:text-danger"
                  onClick={async () => {
                    const action = persona.actions?.delete;
                    if (action && await confirmPersonaDeletion(persona.id, persona.name)) {
                      setError('');
                      remove.mutate(action, { onError: () => setError('No se pudo eliminar la persona.') });
                    }
                  }}>
                  <Trash2 size={16} aria-hidden="true" />
                </button>}
              </div>
            </li>
          );
        })}
      </ul>
      <PersonaFormModal isOpen={editing !== undefined} onClose={() => { if (!saving) { setError(''); setEditing(undefined); } }}
        onSubmit={save} persona={editing} isPending={saving} error={error} />
    </section>
  );
}
