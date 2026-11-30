import { LoadMoreButton } from '../components/LoadMoreButton';
import { useState } from 'react';
import { 
  useLorebooks, 
  useCreateLorebook, 
  useUpdateLorebook, 
  useDeleteLorebook,
  useLorebookEntries,
  useCreateLorebookEntry,
  useUpdateLorebookEntry,
  useDeleteLorebookEntry
} from '../hooks/useLorebooks';
import { LorebookFormModal } from '../components/LorebookFormModal';
import { LorebookEntryFormModal } from '../components/LorebookEntryFormModal';
import { Plus, Edit2, Trash2, Book, ArrowLeft, AlignLeft } from 'lucide-react';
import type { LorebookRead, LorebookCreate, LorebookUpdate, LorebookEntryRead, LorebookEntryCreate } from '../types/lorebook';
import { VISIBILITY_OPTIONS } from '../types/lorebook';

export default function Lorebooks() {
  const { items: lorebooks, isLoading: isLoadingLorebooks, hasMore, isLoadingMore, loadMore } = useLorebooks();
  
  const createLorebook = useCreateLorebook();
  const updateLorebook = useUpdateLorebook();
  const deleteLorebook = useDeleteLorebook();

  const [selectedLorebook, setSelectedLorebook] = useState<LorebookRead | null>(null);
  
  const [isLbModalOpen, setIsLbModalOpen] = useState(false);
  const [editingLb, setEditingLb] = useState<LorebookRead | null>(null);

  const handleOpenLbModal = (lb?: LorebookRead) => {
    setEditingLb(lb || null);
    setIsLbModalOpen(true);
  };

  const handleCloseLbModal = () => {
    setIsLbModalOpen(false);
    setEditingLb(null);
  };

  const handleSubmitLb = (data: LorebookCreate | LorebookUpdate) => {
    if (editingLb) {
      updateLorebook.mutate({ id: editingLb.id, data }, {
        onSuccess: () => {
          if (selectedLorebook?.id === editingLb.id) {
            setSelectedLorebook({ ...selectedLorebook, ...data } as LorebookRead);
          }
          handleCloseLbModal();
        }
      });
    } else {
      createLorebook.mutate(data as LorebookCreate, { onSuccess: handleCloseLbModal });
    }
  };

  // --- ENTRIES CRUD ---
  const { data: entries, isLoading: isLoadingEntries } = useLorebookEntries(selectedLorebook?.id || '');
  const createEntry = useCreateLorebookEntry();
  const updateEntry = useUpdateLorebookEntry();
  const deleteEntry = useDeleteLorebookEntry();

  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<LorebookEntryRead | null>(null);

  const handleOpenEntryModal = (entry?: LorebookEntryRead) => {
    setEditingEntry(entry || null);
    setIsEntryModalOpen(true);
  };

  const handleCloseEntryModal = () => {
    setIsEntryModalOpen(false);
    setEditingEntry(null);
  };

  const handleSubmitEntry = (data: LorebookEntryCreate) => {
    if (!selectedLorebook) return;
    
    if (editingEntry) {
      updateEntry.mutate({ 
        lorebookId: selectedLorebook.id, 
        entryId: editingEntry.id, 
        data 
      }, { onSuccess: handleCloseEntryModal });
    } else {
      createEntry.mutate({ 
        lorebookId: selectedLorebook.id, 
        data 
      }, { onSuccess: handleCloseEntryModal });
    }
  };

  if (selectedLorebook) {
    return (
      <div className="animate-in fade-in duration-500">
        <button 
          onClick={() => setSelectedLorebook(null)}
          className="flex items-center gap-2 text-muted hover:text-warm transition-colors mb-6 text-sm font-medium"
        >
          <ArrowLeft size={16} /> Volver a Lorebooks
        </button>

        <div className="flex justify-between items-end mb-8">
          <div>
            <h2 className="text-3xl font-display text-warm flex items-center gap-3">
              <Book className="text-bronze" size={28} />
              {selectedLorebook.name}
            </h2>
            <p className="text-muted mt-2 font-body text-sm max-w-2xl">{selectedLorebook.description || 'Sin descripción'}</p>
          </div>
          <button 
            onClick={() => handleOpenEntryModal()}
            className="flex items-center gap-2 px-4 py-2 bg-bronze/10 text-bronze-light border border-bronze/30 hover:bg-bronze hover:text-base transition-colors rounded-md text-sm font-medium"
          >
            <Plus size={16} />
            <span>Añadir Entrada</span>
          </button>
        </div>

        {isLoadingEntries ? (
          <div className="flex space-x-2 justify-center items-center h-48">
            <div className="w-2 h-2 bg-bronze rounded-full animate-pulse [animation-delay:0ms]"></div>
            <div className="w-2 h-2 bg-bronze rounded-full animate-pulse [animation-delay:150ms]"></div>
            <div className="w-2 h-2 bg-bronze rounded-full animate-pulse [animation-delay:300ms]"></div>
          </div>
        ) : entries?.length === 0 ? (
          <div className="bg-surface/50 p-10 rounded-card border border-white/5 text-center max-w-lg mx-auto mt-12">
            <p className="text-muted mb-4 font-body">Este Lorebook está vacío.</p>
          </div>
        ) : (
          <div className="space-y-4">
            {entries?.map(entry => (
              <div key={entry.id} className="group relative bg-surface rounded-xl border border-white/5 p-5 transition-all hover:border-bronze/30">
                <div className="flex justify-between items-start">
                  <div className="flex gap-4 items-start">
                    <AlignLeft className="text-muted/50 mt-1" size={20} />
                    <div>
                      <p className="text-sm font-body text-warm/90 whitespace-pre-wrap">{entry.content}</p>
                      <span className="inline-block mt-3 text-[10px] font-mono tracking-wider text-bronze uppercase bg-bronze/10 px-2 py-0.5 rounded border border-bronze/20">
                        Prioridad: {entry.priority}
                      </span>
                    </div>
                  </div>
                  
                  {/* Acciones de Hover */}
                  <div className="flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity duration-200">
                    <button 
                      onClick={() => handleOpenEntryModal(entry)}
                      className="p-1.5 text-muted hover:text-bronze-light transition-colors"
                      title="Editar"
                    >
                      <Edit2 size={16} />
                    </button>
                    <button 
                      onClick={() => { if(confirm('¿Eliminar entrada?')) deleteEntry.mutate({lorebookId: selectedLorebook.id, entryId: entry.id}); }}
                      className="p-1.5 text-muted hover:text-rust transition-colors"
                      title="Eliminar"
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <LorebookEntryFormModal
          isOpen={isEntryModalOpen}
          onClose={handleCloseEntryModal}
          onSubmit={handleSubmitEntry}
          entry={editingEntry}
          isPending={createEntry.isPending || updateEntry.isPending}
        />
      </div>
    );
  }

  // LISTADO DE LOREBOOKS
  return (
    <div className="animate-in fade-in duration-700 p-6 md:p-10 pb-12">
      {/* HEADER & TOOLBAR */}
      <div className="mb-10">
        <h2 className="text-4xl font-display text-warm tracking-tight">Lorebooks</h2>
        <p className="text-muted mt-2 font-body text-base max-w-2xl">
          La enciclopedia de tu universo. Define las reglas, facciones y secretos que dan vida a tus historias.
        </p>

        <div className="mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3 w-full sm:w-auto">
            <div className="relative w-full sm:w-64">
              <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <svg className="h-4 w-4 text-stone-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
              <input
                type="text"
                placeholder="Buscar tomo..."
                className="w-full bg-stone-900 border border-stone-800 rounded-md py-2 pl-9 pr-4 text-sm text-stone-200 placeholder-stone-500 focus:outline-none focus:border-amber-700/50 focus:ring-1 focus:ring-amber-700/50 transition-colors"
              />
            </div>
            <div className="hidden md:flex bg-stone-900/80 border border-stone-800 rounded-md p-1 gap-1">
              <button className="px-3 py-1 rounded bg-stone-800 text-stone-200 text-xs font-medium transition-colors">Todos</button>
              <button className="px-3 py-1 rounded text-stone-400 hover:text-stone-300 text-xs font-medium transition-colors">Vinculados</button>
              <button className="px-3 py-1 rounded text-stone-400 hover:text-stone-300 text-xs font-medium transition-colors">Globales</button>
            </div>
          </div>
          
          <button 
            onClick={() => handleOpenLbModal()}
            className="flex items-center gap-2 px-5 py-2.5 bg-amber-700/10 text-amber-500 hover:bg-amber-600 hover:text-white border border-amber-700/30 transition-all rounded-md text-sm font-medium shadow-[0_0_15px_rgba(180,83,9,0.15)] shrink-0"
          >
            <Plus size={16} />
            <span>Crear Lorebook</span>
          </button>
        </div>
      </div>

      {isLoadingLorebooks ? (
        <div className="flex space-x-2 justify-center items-center h-48">
          <div className="w-2 h-2 bg-amber-700 rounded-full animate-pulse [animation-delay:0ms]"></div>
          <div className="w-2 h-2 bg-amber-700 rounded-full animate-pulse [animation-delay:150ms]"></div>
          <div className="w-2 h-2 bg-amber-700 rounded-full animate-pulse [animation-delay:300ms]"></div>
        </div>
      ) : lorebooks?.length === 0 ? (
        <div className="bg-stone-900/30 border border-stone-800/50 rounded-xl p-12 text-center max-w-2xl mx-auto mt-12 flex flex-col items-center">
          <div className="w-16 h-16 rounded-full bg-stone-800/50 flex items-center justify-center mb-6 border border-stone-700/50">
            <Book className="text-stone-500" size={32} strokeWidth={1.5} />
          </div>
          <h3 className="text-xl font-display text-stone-200 mb-2">Tu biblioteca está vacía</h3>
          <p className="text-stone-400 font-body text-sm max-w-md mb-8 leading-relaxed">
            Los Lorebooks son enciclopedias dinámicas. Crea tu primer tomo para enseñar a la IA las reglas, lugares y secretos de tu mundo.
          </p>
          <button 
            onClick={() => handleOpenLbModal()}
            className="flex items-center gap-2 px-6 py-3 bg-stone-800 text-stone-200 hover:bg-stone-700 hover:text-white border border-stone-700 transition-all rounded-md text-sm font-medium"
          >
            <Plus size={18} />
            <span>Redactar el primer Tomo</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {lorebooks?.map(lb => (
            <div 
              key={lb.id} 
              onClick={() => setSelectedLorebook(lb)}
              className="group flex flex-col bg-stone-900/60 border border-stone-800 rounded-xl p-5 cursor-pointer transition-all duration-300 hover:border-amber-700/50 hover:bg-stone-900 hover:shadow-[0_4px_20px_-4px_rgba(180,83,9,0.1)] h-48"
            >
              {/* Header de tarjeta */}
              <div className="flex items-start justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-stone-800/50 rounded-lg text-amber-700/70 group-hover:text-amber-500 transition-colors border border-stone-700/30">
                    <Book size={18} strokeWidth={2} />
                  </div>
                  <h3 className="font-display font-bold text-lg text-stone-100 truncate max-w-[160px] sm:max-w-[180px]">{lb.name}</h3>
                </div>
                
                {/* Menu de 3 puntos (mock) o botones */}
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleOpenLbModal(lb); }}
                    className="p-1.5 text-stone-500 hover:text-stone-300 hover:bg-stone-800 rounded transition-all"
                    title="Editar"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button 
                    onClick={(e) => { 
                      e.stopPropagation(); 
                      if(confirm(`¿Eliminar ${lb.name} permanentemente?`)) deleteLorebook.mutate(lb.id); 
                    }}
                    className="p-1.5 text-stone-500 hover:text-red-400 hover:bg-stone-800 rounded transition-all"
                    title="Eliminar"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
              
              {/* Cuerpo */}
              <div className="flex-1">
                <p className="font-body text-sm text-stone-400 line-clamp-2 leading-relaxed">
                  {lb.description || 'Sin descripción...'}
                </p>
              </div>

              {/* Footer */}
              <div className="mt-4 pt-4 border-t border-stone-800/60 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium bg-stone-800 text-stone-400 border border-stone-700">
                    {(lb as any).entries_count || 0} entradas
                  </span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium border ${
                    lb.visibility === 'public'
                      ? 'bg-bronze/10 text-bronze border-bronze/30'
                      : 'bg-stone-800 text-stone-400 border-stone-700'
                  }`}>
                    {VISIBILITY_OPTIONS.find(o => o.value === lb.visibility)?.short ?? 'Privado'}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500/80"></span>
                    <span className="text-[10px] text-stone-500 uppercase tracking-wider font-mono">Activo</span>
                  </div>
                </div>
                
                <span className="text-xs font-medium text-amber-700/70 group-hover:text-amber-500 transition-colors flex items-center gap-1">
                  Abrir Tomo <span className="text-base leading-none">↗</span>
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
      <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="mt-8" />

      <LorebookFormModal 
        isOpen={isLbModalOpen} 
        onClose={handleCloseLbModal} 
        onSubmit={handleSubmitLb}
        lorebook={editingLb}
        isPending={createLorebook.isPending || updateLorebook.isPending}
      />
    </div>
  );
}
