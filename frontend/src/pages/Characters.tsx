import { isAxiosError } from 'axios';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCharacters, useCreateCharacter, useUpdateCharacter, useDeleteCharacter, useUploadCharacterAvatar } from '../hooks/useCharacters';
import { confirmCharacterDeletion } from '../lib/deletionConfirm';
import { useCreateChat } from '../hooks/useChats';
import { usePersonas } from '../hooks/usePersonas';
import { client } from '../lib/api/client';
import { useAuthStore } from '../store/authStore';
import { CharacterFormModal } from '../components/CharacterFormModal';
import { CharacterDetailModal } from '../components/CharacterDetailModal';
import { Plus, Edit2, Trash2, User, Search, Book } from 'lucide-react';
import { useTags } from '../hooks/useTags';
import { useLorebooks } from '../hooks/useLorebooks';
import type { CharacterRead, CharacterCreate, CharacterUpdate } from '../types/character';

const getImageUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${import.meta.env.VITE_API_URL}${url}`;
};

export default function Characters() {
  const user = useAuthStore(state => state.user);
  const createChat = useCreateChat();
  const createCharacter = useCreateCharacter();
  const updateCharacter = useUpdateCharacter();
  const deleteCharacter = useDeleteCharacter();
  const uploadAvatar = useUploadCharacterAvatar();

  const navigate = useNavigate();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [editingCharacter, setEditingCharacter] = useState<CharacterRead | null>(null);
  const [detailCharacter, setDetailCharacter] = useState<CharacterRead | null>(null);

  const { data: personas } = usePersonas();
  const activePersona = personas?.find(p => p.is_default) || personas?.[0] || null;

  const [searchQuery, setSearchQuery] = useState('');
  // La búsqueda la hace el servidor: así encuentra también personajes que no están en la primera página
  const debouncedQuery = useDebouncedValue(searchQuery);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const {
    items: filteredCharacters, isLoading, hasMore, isLoadingMore, loadMore,
  } = useCharacters({ q: debouncedQuery, tagId: selectedTagId });
  const isFiltering = !!debouncedQuery.trim() || !!selectedTagId;
  const { data: tags = [] } = useTags();
  // Lorebooks públicos de la comunidad para la sección final (se oculta si no hay)
  const { items: publicLorebooks } = useLorebooks({ scope: 'public', pageSize: 3 });

  const scrollToCatalog = () => document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth' });
  const handleOpenModal = (char?: CharacterRead) => {
    setEditingCharacter(char || null);
    setSaveError(undefined);
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingCharacter(null);
  };

  const handleSubmit = (data: CharacterCreate | CharacterUpdate, avatarFile?: File) => {
    setSaveError(undefined);
    const showSaveError = (error: unknown) => {
      const message = isAxiosError<{ error?: { message?: string } }>(error)
        ? error.response?.data.error?.message
        : undefined;
      setSaveError(message ?? 'No se pudo guardar el personaje.');
    };
    if (editingCharacter) {
      updateCharacter.mutate({ id: editingCharacter.id, data }, {
        onError: showSaveError,
        onSuccess: (updatedChar) => {
          if (avatarFile) {
            uploadAvatar.mutate({ id: updatedChar.id, file: avatarFile }, {
              onSuccess: () => handleCloseModal()
            });
          } else {
            handleCloseModal();
          }
        }
      });
    } else {
      createCharacter.mutate(data as CharacterCreate, {
        onError: showSaveError,
        onSuccess: (newChar) => {
          if (avatarFile) {
            uploadAvatar.mutate({ id: newChar.id, file: avatarFile }, {
              onSuccess: () => handleCloseModal()
            });
          } else {
            handleCloseModal();
          }
        }
      });
    }
  };

  const handleStartChat = async (characterId: string) => {
    try {
      const personasRes = await client.get('/personas/');
      const personasList = personasRes.data;
      const defaultPersona = personasList?.find((p: any) => p.is_default);
      let personaId = defaultPersona?.id;

      if (!personaId && personasList && personasList.length > 0) {
        personaId = personasList[0].id;
      }

      if (!personaId) {
        const newPersonaRes = await client.post('/personas/', { name: 'Player' });
        personaId = newPersonaRes.data.id;
      }

      // El chat más reciente con este personaje (el backend los devuelve ordenados)
      const chatsRes = await client.get('/chats/', { params: { character_id: characterId, limit: 1 } });
      const existingChat = chatsRes.data?.[0];

      if (existingChat) {
        navigate(`/chats/${existingChat.id}`);
        return;
      }

      const newChat = await createChat.mutateAsync({
        character_id: characterId,
        persona_id: personaId,
        model: 'deepseek/deepseek-chat',
        temperature: 1.0
      });
      navigate(`/chats/${newChat.id}`);
    } catch (error) {
      console.error('Error al iniciar chat:', error);
    }
  };

  const handleNewChat = async (characterId: string, scenarioId?: string) => {
    try {
      const personasRes = await client.get('/personas/');
      const personasList = personasRes.data;
      const defaultPersona = personasList?.find((p: any) => p.is_default);
      let personaId = defaultPersona?.id || personasList?.[0]?.id;

      if (!personaId) {
        const newPersonaRes = await client.post('/personas/', { name: 'Player' });
        personaId = newPersonaRes.data.id;
      }

      const newChat = await createChat.mutateAsync({
        character_id: characterId,
        persona_id: personaId,
        model: 'deepseek/deepseek-chat',
        temperature: 1.0,
        scenario_id: scenarioId
      });
      navigate(`/chats/${newChat.id}`);
    } catch (error) {
      console.error('Error al crear nueva historia:', error);
    }
  };


  return (
    <div className="animate-in fade-in duration-700 bg-[#12100E] min-h-screen text-[#E8E1D3] font-body">

      {/* 1. Top Hero Banner (Cinematic Showcase) */}
      <div className="relative w-full overflow-hidden h-[340px] sm:h-[380px] mb-12">
        {/* Background Image & Edge-to-Edge Overlay Masks */}
        <div className="absolute inset-0 z-0">
          <img src="/mock-chars/hero_banner_1786822149808.jpg" alt="Hero" className="absolute inset-0 w-full h-full object-cover object-center" />
          <div className="absolute inset-0 bg-[#12100E]/40" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-[#12100E] via-[#12100E]/70 to-transparent" />
          <div className="absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-[#12100E] to-transparent" />
          <div className="absolute inset-y-0 right-0 w-32 bg-gradient-to-l from-[#12100E] to-transparent" />
        </div>

        {/* Centered Content Over Wide Banner */}
        <div className="relative z-10 flex flex-col items-center justify-center h-full px-6 text-center animate-in zoom-in-95 duration-700 pt-8">
          <h1 className="font-display text-4xl md:text-5xl lg:text-6xl text-[#E8E1D3] font-medium tracking-wide drop-shadow-xl mb-8">
            DESCUBRE Y CREA PERSONAJES
          </h1>

          {/* Floating Pill Search Bar */}
          <div className="relative w-full max-w-2xl mx-auto flex items-center bg-[#1C1815]/80 backdrop-blur-md border border-white/10 rounded-[3px] p-1.5 shadow-2xl transition-all duration-300 hover:border-white/20 focus-within:border-[#8B6F47] focus-within:ring-2 focus-within:ring-[#8B6F47]/25">
            <div className="pl-4 flex items-center pointer-events-none text-[#A89F8C]">
              <Search className="h-5 w-5" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar personajes, arquetipos, etiquetas..."
              className="flex-1 bg-transparent border-none py-3 px-4 font-body text-[#E8E1D3] placeholder:text-[#A89F8C]/60 outline-none text-sm md:text-base"
            />
            <button
              onClick={() => handleOpenModal()}
              className="flex items-center gap-2 px-5 py-3 bg-[#8B6F47] text-[#12100E] hover:bg-[#A6875C] transition-colors rounded-[3px] font-body text-sm font-semibold whitespace-nowrap"
            >
              <Plus size={16} />
              <span className="hidden sm:inline">Crear Personaje</span>
            </button>
          </div>

        </div>
      </div>

      <div className="w-full px-8 xl:px-12 py-8 space-y-16 pb-20">

        {/* 2. Middle Section — Horizontal Featured Row */}
        {/* Los más recientes; con un filtro activo sobraría: repetiría el inicio del catálogo */}
        {!isLoading && !isFiltering && filteredCharacters.length > 0 && (
          <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
            <div className="flex justify-between items-end border-b border-white/5 pb-3">
              <h2 className="text-2xl md:text-3xl font-display text-[#E8E1D3] tracking-tight">Novedades</h2>
              <button type="button" onClick={scrollToCatalog} className="text-sm font-body font-medium text-[#A6875C] hover:text-[#E8E1D3] transition-colors">
                Ver todos &rarr;
              </button>
            </div>
            <div className="flex overflow-x-auto pb-6 gap-6 snap-x no-scrollbar">
              {filteredCharacters.slice(0, 8).map(char => (
                <div key={`featured-${char.id}`} onClick={() => setDetailCharacter(char)} className="relative w-56 md:w-64 aspect-[3/4] snap-start shrink-0 rounded-card overflow-hidden cursor-pointer group bg-[#1C1815] border border-white/5 transition-all duration-500 hover:shadow-glow-bronze hover:border-[#8B6F47]/40 hover:-translate-y-2">
                  {char.avatar_url ? (
                    <img src={getImageUrl(char.avatar_url)!} alt={char.name} className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105" />
                  ) : (
                    <div className="absolute inset-0 bg-[#252019] flex items-center justify-center">
                      <User size={40} className="opacity-20 text-[#E8E1D3]" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#12100E]/95 via-[#12100E]/40 to-transparent opacity-95" />

                  <div className="absolute inset-x-0 bottom-0 p-5 flex flex-col justify-end">
                    {char.tags?.[0] && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-[#A6875C] bg-[#8B6F47]/10 px-2 py-1 rounded-[3px] backdrop-blur-sm border border-[#8B6F47]/20">
                          #{char.tags[0].name}
                        </span>
                      </div>
                    )}
                    <h3 className="font-display text-2xl text-[#E8E1D3] drop-shadow-lg leading-tight mb-1">{char.name}</h3>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. Filtro por etiqueta (las etiquetas reales de la base de datos) */}
        {tags.length > 0 && (
          <div className="sticky top-16 lg:top-0 z-20 bg-[#12100E]/90 backdrop-blur-lg py-4 border-b border-white/5">
            <div role="group" aria-label="Filtrar por etiqueta" className="flex overflow-x-auto gap-2 no-scrollbar">
              {[{ id: null, name: 'Todas' }, ...tags].map(tag => {
                const active = selectedTagId === tag.id;
                return (
                  <button
                    key={tag.id ?? 'todas'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedTagId(tag.id)}
                    className={`px-4 py-2 rounded-[3px] font-mono text-xs uppercase tracking-wider transition-all duration-200 whitespace-nowrap ${active
                        ? 'bg-[#8B6F47] text-[#12100E] font-semibold shadow-glow-bronze-sm'
                        : 'bg-[#1C1815] border border-white/10 text-[#A89F8C] hover:text-[#E8E1D3] hover:border-white/20 hover:bg-[#252019]'
                      }`}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}

                {/* 4. Main Character Grid ("Explorar Todos los Personajes") */}
        <div id="catalogo" className="scroll-mt-24">
          <h2 className="text-xl font-display text-[#E8E1D3] tracking-tight mb-6 hidden md:block">Explorar Catálogo</h2>

          {isLoading ? (
            <div className="flex space-x-2 justify-center items-center h-64">
              <div className="w-2 h-2 bg-[#8B6F47] rounded-full animate-pulse [animation-delay:0ms]"></div>
              <div className="w-2 h-2 bg-[#8B6F47] rounded-full animate-pulse [animation-delay:150ms]"></div>
              <div className="w-2 h-2 bg-[#8B6F47] rounded-full animate-pulse [animation-delay:300ms]"></div>
            </div>
          ) : filteredCharacters?.length === 0 ? (
            <div className="bg-[#1C1815]/30 p-16 rounded-card border border-white/5 text-center max-w-lg mx-auto">
              <p className="text-[#A89F8C] font-body">
                {isFiltering ? 'Ningún personaje coincide con la búsqueda o la etiqueta.' : 'Todavía no hay personajes. Crea el primero.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
              {filteredCharacters?.map(char => (
                <div
                  key={char.id}
                  className="group relative bg-[#1C1815] rounded-[4px] border border-white/5 overflow-hidden cursor-pointer transition-all duration-500 ease-out hover:-translate-y-1 hover:shadow-glow-bronze hover:border-[#8B6F47]/40 flex flex-col justify-between h-full"
                  onClick={() => setDetailCharacter(char)}
                >

                  <div className="flex-1 flex flex-col relative aspect-[3/4]">
                    <div className="absolute inset-0 overflow-hidden bg-[#252019]">
                      {char.avatar_url ? (
                        <img src={getImageUrl(char.avatar_url)!} alt={char.name} className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#A89F8C]/20">
                          <User size={48} className="opacity-20" />
                        </div>
                      )}
                    </div>

                    {/* Content Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#12100E] via-[#12100E]/50 to-transparent flex flex-col justify-end p-4">
                      {char.tags?.[0] && (
                        <div className="flex flex-wrap gap-2 mb-2">
                          <span className="font-mono text-[9px] uppercase tracking-wider text-[#A89F8C] bg-[#12100E]/80 px-1.5 py-0.5 rounded-[3px] border border-white/10">
                            #{char.tags[0].name}
                          </span>
                        </div>
                      )}
                      <h3 className="font-display text-lg text-[#E8E1D3] leading-tight mb-1 drop-shadow-md">{char.name}</h3>
                      <p className="font-body text-[13px] text-[#A89F8C] line-clamp-2 drop-shadow-sm">
                        {char.short_description || 'Perfil clasificado.'}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 relative z-10 bg-[#1C1815] border-t border-white/5">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleStartChat(char.id); }}
                      disabled={createChat.isPending}
                      className="w-full py-2 rounded-[3px] font-body text-sm font-medium border border-white/10 text-[#E8E1D3] bg-[#252019] transition-all duration-300 group-hover:bg-[#8B6F47] group-hover:border-[#8B6F47] group-hover:text-[#12100E] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {createChat.isPending ? 'Conectando...' : 'Iniciar chat'}
                    </button>
                  </div>

                  {/* Acciones de Edición en Hover (Esquina superior derecha) - SOLO PARA DUEÑOS */}
                  {user?.id === char.user_id && (
                    <div className="absolute top-2 right-2 flex flex-col gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300 z-20">
                      <button
                        onClick={(e) => { e.stopPropagation(); handleOpenModal(char); }}
                        className="p-1.5 bg-[#12100E]/80 backdrop-blur-md text-[#A89F8C] hover:text-[#E8E1D3] border border-white/10 rounded-[3px] transition-colors hover:bg-[#8B6F47]/20"
                        title="Editar"
                      >
                        <Edit2 size={13} />
                      </button>
                      <button
                        onClick={async (e) => { e.stopPropagation(); if (await confirmCharacterDeletion(char.id, char.name)) deleteCharacter.mutate(char.id); }}
                        className="p-1.5 bg-[#12100E]/80 backdrop-blur-md text-[#A89F8C] hover:text-red-400 border border-white/10 rounded-[3px] transition-colors hover:bg-red-500/20"
                        title="Eliminar"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="mt-8" />
        </div>

        {/* 5. Lorebooks públicos de la comunidad (sección oculta si no hay ninguno) */}
        {publicLorebooks.length > 0 && (
          <div className="pt-8">
            <div className="flex justify-between items-end border-b border-white/5 pb-3 mb-6">
              <h2 className="text-xl font-display text-[#E8E1D3] tracking-tight">Mundos & Lorebooks de la comunidad</h2>
              <button type="button" onClick={() => navigate('/lorebooks?tab=public')} className="text-sm font-body font-medium text-[#A6875C] hover:text-[#E8E1D3] transition-colors">
                Explorar Lorebooks &rarr;
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {publicLorebooks.map(lore => (
                <button
                  key={lore.id}
                  type="button"
                  onClick={() => navigate(`/lorebooks?tab=public&open=${lore.id}`)}
                  className="group relative text-left bg-[#1C1815]/80 backdrop-blur-md border border-white/5 rounded-[4px] p-5 transition-all duration-300 hover:border-[#8B6F47]/40 hover:-translate-y-1 hover:shadow-glow-bronze flex items-start gap-4"
                >
                  <div className="w-12 h-12 rounded-[3px] bg-[#252019] flex items-center justify-center shrink-0 border border-white/5 text-[#A6875C] group-hover:bg-[#8B6F47]/10 transition-colors">
                    <Book size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg text-[#E8E1D3] mb-1 truncate group-hover:text-[#A6875C] transition-colors">{lore.name}</h3>
                    <p className="font-body text-sm text-[#A89F8C] line-clamp-2">{lore.description || 'Sin descripción.'}</p>
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-[#A89F8C]/70">
                      {lore.entries_count} {lore.entries_count === 1 ? 'entrada' : 'entradas'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <CharacterFormModal
        isOpen={isModalOpen}
        onClose={handleCloseModal}
        onSubmit={handleSubmit}
        character={editingCharacter}
        isPending={createCharacter.isPending || updateCharacter.isPending}
        saveError={saveError}
      />

      {detailCharacter && (
        <CharacterDetailModal
          character={detailCharacter}
          activePersona={activePersona}
          onClose={() => setDetailCharacter(null)}
          onStartChat={handleStartChat}
          onNewChat={handleNewChat}
        />
      )}
    </div>
  );
}
