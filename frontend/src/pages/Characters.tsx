import { isAxiosError } from 'axios';
import { LoadMoreButton } from '../components/LoadMoreButton';
import { useMutedWords } from '../hooks/useMutedWords';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCharacters, useCreateCharacter, useUpdateCharacter, useDeleteCharacter, useUploadCharacterAvatar } from '../hooks/useCharacters';
import { confirmCharacterDeletion } from '../lib/deletionConfirm';
import { useCreateChat } from '../hooks/useChats';
import { useCreatePersona, usePersonas } from '../hooks/usePersonas';
import { client } from '../lib/api/client';
import { CharacterFormModal } from '../components/CharacterFormModal';
import { CharacterDetailModal } from '../components/CharacterDetailModal';
import { Plus, Edit2, Trash2, User, Search, Book, LayoutGrid, List } from 'lucide-react';
import { useTags } from '../hooks/useTags';
import { useLorebooks } from '../hooks/useLorebooks';
import { VISIBILITY_OPTIONS } from '../types/lorebook';
import type { CharacterRead, CharacterCreate, CharacterUpdate } from '../types/character';

const getImageUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${import.meta.env.VITE_API_URL}${url}`;
};

export default function Characters({ mine = false }: { mine?: boolean }) {
  const { isMuted } = useMutedWords();
  const [listView, setListView] = useState(false);
  const createChat = useCreateChat();
  const createPersona = useCreatePersona();
  const createCharacter = useCreateCharacter();
  const updateCharacter = useUpdateCharacter();
  const deleteCharacter = useDeleteCharacter();
  const uploadAvatar = useUploadCharacterAvatar();

  const navigate = useNavigate();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [chatError, setChatError] = useState<string>();
  const showChatError = (error: unknown) => {
    const message = isAxiosError<{ error?: { message?: string } }>(error) ? error.response?.data?.error?.message : undefined;
    setChatError(message ?? 'No se pudo iniciar el chat. Inténtalo de nuevo.');
  };
  const [editingCharacter, setEditingCharacter] = useState<CharacterRead | null>(null);
  const [detailCharacter, setDetailCharacter] = useState<CharacterRead | null>(null);

  const { data: personas } = usePersonas();
  const activePersona = personas?.find(p => p.is_default) || personas?.[0] || null;

  const [searchQuery, setSearchQuery] = useState('');
  // La búsqueda la hace el servidor: así encuentra también personajes que no están en la primera página
  const debouncedQuery = useDebouncedValue(searchQuery);
  const [selectedTagId, setSelectedTagId] = useState<string | null>(null);
  const {
    items: matchedCharacters, isLoading, isError, hasMore, isLoadingMore, loadMore,
  } = useCharacters({ q: debouncedQuery, tagId: selectedTagId, mine, publicOnly: !mine });
  const filteredCharacters = mine ? matchedCharacters : matchedCharacters.filter(character => !isMuted(character.name, character.short_description, character.description));
  const isFiltering = !!debouncedQuery.trim() || !!selectedTagId;
  const { data: tags = [] } = useTags();
  // Lorebooks públicos de la comunidad para la sección final (se oculta si no hay)
  const { items: communityLorebooks } = useLorebooks({ scope: 'public', pageSize: 3, enabled: !mine });

  const publicLorebooks = communityLorebooks.filter(book => !isMuted(book.name, book.description));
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
      const action = editingCharacter.actions?.edit;
      if (!action) return;
      updateCharacter.mutate({ action, data }, {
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

  const handleStartChat = async (character: CharacterRead) => {
    const action = character.actions?.start_chat;
    if (!action) return;
    const characterId = character.id;
    setChatError(undefined);
    try {
      const personasRes = await client.get('/personas/');
      const personasList = personasRes.data;
      const defaultPersona = personasList?.find((p: any) => p.is_default);
      let personaId = defaultPersona?.id;

      if (!personaId && personasList && personasList.length > 0) {
        personaId = personasList[0].id;
      }

      if (!personaId) {
        personaId = (await createPersona.mutateAsync({ name: 'Player', is_default: false })).id;
      }

      // El chat más reciente con este personaje (el backend los devuelve ordenados)
      const chatsRes = await client.get('/chats/', { params: { character_id: characterId, limit: 1 } });
      const existingChat = chatsRes.data?.[0];

      if (existingChat) {
        navigate(`/chats/${existingChat.id}`);
        return;
      }

      const newChat = await createChat.mutateAsync({
        action,
        character_id: characterId,
        persona_id: personaId,
      });
      navigate(`/chats/${newChat.id}`);
    } catch (error) {
      setDetailCharacter(null);
      showChatError(error);
    }
  };

  const handleNewChat = async (character: CharacterRead) => {
    const action = character.actions?.start_chat;
    if (!action) return;
    const characterId = character.id;
    setChatError(undefined);
    try {
      const personasRes = await client.get('/personas/');
      const personasList = personasRes.data;
      const defaultPersona = personasList?.find((p: any) => p.is_default);
      let personaId = defaultPersona?.id || personasList?.[0]?.id;

      if (!personaId) {
        personaId = (await createPersona.mutateAsync({ name: 'Player', is_default: false })).id;
      }

      const newChat = await createChat.mutateAsync({
        action,
        character_id: characterId,
        persona_id: personaId,
      });
      navigate(`/chats/${newChat.id}`);
    } catch (error) {
      setDetailCharacter(null);
      showChatError(error);
    }
  };


  return (
    <div className={`animate-in fade-in duration-700 text-foreground font-body ${mine ? 'mx-auto max-w-6xl' : 'min-h-screen bg-base'}`}>

      {mine && (
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl text-white sm:text-2xl">Personajes</h2>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-label="Vista de lista" aria-pressed={listView} onClick={() => setListView(value => !value)}
              className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/10 text-muted hover:text-white aria-pressed:border-primary/40 aria-pressed:text-primary">
              {listView ? <List size={16} aria-hidden="true" /> : <LayoutGrid size={16} aria-hidden="true" />}
            </button>
            <button type="button" onClick={() => handleOpenModal()} className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-ink hover:bg-primary-hover">
              <Plus size={16} aria-hidden="true" /> Crear Personaje
            </button>
          </div>
          <label className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-base px-3 focus-within:border-primary/60">
            <Search size={16} className="shrink-0 text-muted" aria-hidden="true" />
            <span className="sr-only">Buscar mis personajes</span>
            <input type="search" value={searchQuery} onChange={event => setSearchQuery(event.target.value)} placeholder="Buscar mis personajes"
              className="w-full min-w-0 py-2 text-sm text-foreground outline-none placeholder:text-muted" />
          </label>
        </header>
      )}
      {!mine && <div className="relative mb-12 h-[340px] w-full overflow-hidden sm:h-[380px]">
        {/* Background Image & Edge-to-Edge Overlay Masks */}
        <div className="absolute inset-0 z-0">
          <img src="/mock-chars/hero_banner_1786822149808.jpg" alt="Hero" className="absolute inset-0 w-full h-full object-cover object-center" />
          <div className="absolute inset-0 bg-base/40" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-base via-base/70 to-transparent" />
          <div className="absolute inset-y-0 left-0 w-32 bg-gradient-to-r from-base to-transparent" />
          <div className="absolute inset-y-0 right-0 w-32 bg-gradient-to-l from-base to-transparent" />
        </div>

        {/* Centered Content Over Wide Banner */}
        <div className="relative z-10 flex h-full flex-col items-center justify-center px-4 pt-8 text-center sm:px-6">
          <h1 className="font-display text-4xl md:text-5xl lg:text-6xl text-foreground font-medium tracking-wide drop-shadow-xl mb-8">
            Descubre personajes
          </h1>

          {/* Floating Pill Search Bar */}
          <div className="relative w-full max-w-2xl mx-auto flex items-center bg-surface/80 backdrop-blur-md border border-white/10 rounded-[3px] p-1.5 shadow-2xl transition-all duration-300 hover:border-white/20 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
            <div className="pl-4 flex items-center pointer-events-none text-muted">
              <Search className="h-5 w-5" />
            </div>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar personajes, arquetipos, etiquetas..."
              className="min-w-0 flex-1 bg-transparent border-none py-3 px-3 font-body text-foreground placeholder:text-muted/60 outline-none text-sm"
            />

          </div>
          <Link to="/settings?tab=personajes" className="mt-4 rounded-lg border border-white/15 bg-base/80 px-4 py-2 text-sm hover:border-primary/60">Mis personajes</Link>
        </div>
      </div>}

      <div className={`w-full ${mine ? 'space-y-5 py-5' : 'space-y-16 px-4 py-8 pb-20 sm:px-8 xl:px-12'}`}>

        {/* 2. Middle Section — Horizontal Featured Row */}
        {/* Los más recientes; con un filtro activo sobraría: repetiría el inicio del catálogo */}
        {!mine && !isLoading && !isFiltering && filteredCharacters.length > 0 && (
          <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
            <div className="flex justify-between items-end border-b border-white/5 pb-3">
              <h2 className="text-2xl md:text-3xl font-display text-foreground tracking-tight">Novedades</h2>
              <button type="button" onClick={scrollToCatalog} className="text-sm font-body font-medium text-primary-hover hover:text-foreground transition-colors">
                Ver todos &rarr;
              </button>
            </div>
            <div className="flex overflow-x-auto pb-6 gap-6 snap-x no-scrollbar">
              {filteredCharacters.slice(0, 8).map(char => (
                <div key={`featured-${char.id}`} onClick={() => setDetailCharacter(char)} className="relative w-56 md:w-64 aspect-[3/4] snap-start shrink-0 rounded-card overflow-hidden cursor-pointer group bg-petrol border border-white/5 transition-all duration-500 hover:shadow-glow-primary hover:border-primary/40 hover:-translate-y-2">
                  {char.avatar_url ? (
                    <img src={getImageUrl(char.avatar_url)!} alt={char.name} className="absolute inset-0 w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-105" />
                  ) : (
                    <div className="absolute inset-0 bg-tile flex items-center justify-center">
                      <User size={40} className="opacity-20 text-foreground" />
                    </div>
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-base/95 via-base/40 to-transparent opacity-95" />

                  <div className="absolute inset-x-0 bottom-0 p-5 flex flex-col justify-end">
                    {char.tags?.[0] && (
                      <div className="flex flex-wrap gap-2 mb-2">
                        <span className="font-mono text-[10px] uppercase tracking-wider text-primary-hover bg-primary/10 px-2 py-1 rounded-[3px] backdrop-blur-sm border border-primary/20">
                          #{char.tags[0].name}
                        </span>
                      </div>
                    )}
                    <h3 className="font-display text-2xl text-foreground drop-shadow-lg leading-tight mb-1">{char.name}</h3>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 3. Filtro por etiqueta (las etiquetas reales de la base de datos) */}
        {tags.length > 0 && (
          <div className="sticky top-16 lg:top-0 z-20 bg-base/90 backdrop-blur-lg py-4 border-b border-white/5">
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
                        ? 'bg-primary text-ink font-semibold shadow-glow-primary-sm'
                        : 'bg-surface border border-white/10 text-muted hover:text-foreground hover:border-white/20 hover:bg-tile'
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
          {chatError && <p role="alert" className="mb-4 rounded-lg border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{chatError}</p>}
          {!mine && <h2 className="text-xl font-display text-foreground tracking-tight mb-6 hidden md:block">Explorar Catálogo</h2>}

          {isLoading ? (
            <div className="flex space-x-2 justify-center items-center h-64">
              <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:0ms]"></div>
              <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:150ms]"></div>
              <div className="w-2 h-2 bg-primary rounded-full animate-pulse [animation-delay:300ms]"></div>
            </div>
          ) : isError && filteredCharacters.length === 0 ? (
            <p role="alert" className="rounded-lg border border-danger/30 p-4 text-sm text-danger">No se pudieron cargar los personajes.</p>
          ) : filteredCharacters.length === 0 ? (
            <div className="bg-surface/30 p-16 rounded-card border border-white/5 text-center max-w-lg mx-auto">
              <p className="text-muted font-body">
                {isFiltering ? 'Ningún personaje coincide con la búsqueda o la etiqueta.' : mine ? 'Todavía no has creado personajes.' : 'Todavía no hay personajes públicos.'}
              </p>
            </div>
          ) : (
            <div className={`grid gap-3 sm:gap-4 ${mine ? (listView ? 'grid-cols-1' : 'grid-cols-2 md:grid-cols-3') : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6'}`}>
              {filteredCharacters?.map(char => (
                <div
                  key={char.id}
                  className={`group relative flex h-full cursor-pointer flex-col justify-between overflow-hidden rounded-lg border border-white/10 bg-panel transition-colors hover:border-primary/40 ${mine && listView ? 'sm:flex-row sm:items-end' : ''}`}
                  onClick={() => setDetailCharacter(char)}
                >

                  <div className={`relative flex flex-1 flex-col ${mine ? (listView ? 'min-h-32 sm:flex-auto sm:self-stretch' : 'aspect-[4/3]') : 'aspect-[3/4]'}`}>
                    <div className="absolute inset-0 overflow-hidden bg-tile">
                      {char.avatar_url ? (
                        <img src={getImageUrl(char.avatar_url)!} alt={char.name} className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-110" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted/20">
                          <User size={48} className="opacity-20" />
                        </div>
                      )}
                    </div>

                    {/* Content Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-base via-base/50 to-transparent flex flex-col justify-end p-4">
                      {char.tags?.[0] && (
                        <div className="flex flex-wrap gap-2 mb-2">
                          <span className="font-mono text-[9px] uppercase tracking-wider text-muted bg-base/80 px-1.5 py-0.5 rounded-[3px] border border-white/10">
                            #{char.tags[0].name}
                          </span>
                        </div>
                      )}
                      <h3 className="font-display text-lg text-foreground leading-tight mb-1 drop-shadow-md">{char.name}</h3>
                      <p className="font-body text-[13px] text-muted line-clamp-2 drop-shadow-sm">
                        {char.short_description || 'Perfil clasificado.'}
                      </p>
                    </div>
                  </div>

                  {mine && <span className="absolute top-2 left-2 rounded-md bg-base/90 px-2 py-1 text-xs text-white">{VISIBILITY_OPTIONS.find(option => option.value === char.visibility)?.short}</span>}
                  {char.actions?.start_chat && <div className="p-3 relative z-10 bg-surface border-t border-white/5">
                    <button
                      onClick={(e) => { e.stopPropagation(); handleStartChat(char); }}
                      disabled={createChat.isPending}
                      className="w-full py-2 rounded-[3px] font-body text-sm font-medium border border-white/10 text-foreground bg-tile transition-all duration-300 group-hover:bg-primary group-hover:border-primary group-hover:text-base active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
                    >
                      {createChat.isPending ? 'Conectando...' : 'Iniciar chat'}
                    </button>
                  </div>}

                  {(char.actions?.edit || char.actions?.delete) && (
                    <div className="absolute top-2 right-2 flex flex-col gap-1.5 z-20">
                      {char.actions?.edit && <button
                        onClick={(e) => { e.stopPropagation(); handleOpenModal(char); }}
                        className="p-1.5 bg-base/80 backdrop-blur-md text-muted hover:text-foreground border border-white/10 rounded-[3px] transition-colors hover:bg-primary/20"
                        title="Editar" aria-label={`Editar ${char.name}`}
                      >
                        <Edit2 size={13} />
                      </button>}
                      {char.actions?.delete && <button
                        onClick={async (e) => { e.stopPropagation(); const action = char.actions?.delete; if (action && await confirmCharacterDeletion(char.id, char.name)) deleteCharacter.mutate(action); }}
                        className="p-1.5 bg-base/80 backdrop-blur-md text-muted hover:text-danger border border-white/10 rounded-[3px] transition-colors hover:bg-danger/20"
                        title="Eliminar" aria-label={`Eliminar ${char.name}`}
                      >
                        <Trash2 size={13} />
                      </button>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="mt-8" />
        </div>

        {/* 5. Lorebooks públicos de la comunidad (sección oculta si no hay ninguno) */}
        {!mine && publicLorebooks.length > 0 && (
          <div className="pt-8">
            <div className="flex justify-between items-end border-b border-white/5 pb-3 mb-6">
              <h2 className="text-xl font-display text-foreground tracking-tight">Mundos & Lorebooks de la comunidad</h2>
              <button type="button" onClick={() => navigate('/lorebooks')} className="text-sm font-body font-medium text-primary-hover hover:text-foreground transition-colors">
                Explorar Lorebooks &rarr;
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {publicLorebooks.map(lore => (
                <button
                  key={lore.id}
                  type="button"
                  onClick={() => navigate(`/lorebooks?open=${lore.id}`)}
                  className="group relative text-left bg-surface/80 backdrop-blur-md border border-white/5 rounded-[4px] p-5 transition-all duration-300 hover:border-primary/40 hover:-translate-y-1 hover:shadow-glow-primary flex items-start gap-4"
                >
                  <div className="w-12 h-12 rounded-[3px] bg-tile flex items-center justify-center shrink-0 border border-white/5 text-primary-hover group-hover:bg-primary/10 transition-colors">
                    <Book size={20} aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-display text-lg text-foreground mb-1 truncate group-hover:text-primary-hover transition-colors">{lore.name}</h3>
                    <p className="font-body text-sm text-muted line-clamp-2">{lore.description || 'Sin descripción.'}</p>
                    <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-muted/70">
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
