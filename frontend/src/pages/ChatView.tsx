import { useState, useRef, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  useChatMessages, useChat, useUpdateChat, useDeleteMessage,
  useActivateVariant, useUpdateMessage, useChats, useArchiveChat, usePinMessage,
} from '../hooks/useChats';
import { useCharacter } from '../hooks/useCharacters';
import { useScenario } from '../hooks/useScenarios';
import { useCompleteMission } from '../hooks/useMissions';
import { usePersonas, useCreatePersona, useUpdatePersona, useDeletePersona, useUploadPersonaAvatar } from '../hooks/usePersonas';
import { confirmPersonaDeletion } from '../lib/deletionConfirm';
import { useMemories, useCreateMemory, useUpdateMemory, useDeleteMemory } from '../hooks/useMemories';
import { useModels } from '../hooks/useModels';
import { client } from '../lib/api/client';
import type { MessageRead } from '../types/message';
import type { PersonaRead } from '../types/persona';
import { PersonaFormModal } from '../components/PersonaFormModal';
import { MemoryFormModal } from '../components/MemoryFormModal';
import { ChatInput } from '../components/ChatInput';
import { MessageBubble } from '../components/MessageBubble';
import { StreamingMessageBubble } from '../components/StreamingMessageBubble';
import type { MemoryRead } from '../types/memory';
import { Settings, X, Plus, History, Archive, AlertCircle, CheckCircle2 } from 'lucide-react';
import { Edit2, Trash2 } from 'lucide-react';

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return 'Ahora mismo';
  if (minutes < 60) return `hace ${minutes}m`;
  if (hours < 24) return `hace ${hours}h`;
  if (days < 7) return `hace ${days}d`;
  return new Date(dateStr).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

export default function ChatView() {
  const { chatId } = useParams<{ chatId: string }>();
  return chatId ? <ChatSession key={chatId} chatId={chatId} /> : null;
}

function ChatSession({ chatId }: { chatId: string }) {
  const navigate = useNavigate();
  const { data: chatData } = useChat(chatId!);
  // Otras sesiones con el mismo personaje, para el historial del panel lateral
  const { items: siblingChats } = useChats({ characterId: chatData?.character_id, enabled: !!chatData });
  const { data: initialMessages, isLoading, refetch } = useChatMessages(chatId!);
  const { data: character } = useCharacter(chatData?.character_id);
  const { data: personas } = usePersonas();

  const { mutate: updateChat } = useUpdateChat();
  const { mutate: deleteMessage } = useDeleteMessage();
  const { mutate: activateVariant } = useActivateVariant();
  const { mutate: updateMessage } = useUpdateMessage();
  const { mutate: pinMessage } = usePinMessage();
  const archiveChat = useArchiveChat();
  const { data: models } = useModels();

  // Persona mutations
  const createPersona = useCreatePersona();
  const updatePersona = useUpdatePersona();
  const deletePersona = useDeletePersona();

  const handleDeletePersona = async (personaId: string, personaName: string) => {
    if (!(await confirmPersonaDeletion(personaId, personaName))) return;
    deletePersona.mutate(personaId, {
      onSuccess: () => {
        // Este chat usaba esa persona, así que el backend lo acaba de borrar
        if (chatData?.persona_id === personaId) navigate('/characters', { replace: true });
      },
    });
  };
  const uploadPersonaAvatar = useUploadPersonaAvatar();

  // Memory mutations
  const { data: memories } = useMemories(chatId!);
  const createMemory = useCreateMemory(chatId!);
  const updateMemory = useUpdateMemory(chatId!);
  const deleteMemory = useDeleteMemory(chatId!);

  // Memory Modal State
  const [isMemoryModalOpen, setIsMemoryModalOpen] = useState(false);
  const [editingMemory, setEditingMemory] = useState<MemoryRead | null>(null);
  const [memoryDefaultContent, setMemoryDefaultContent] = useState('');

  // Message list — only changed when a complete message arrives or is deleted
  const [messages, setMessages] = useState<MessageRead[]>([]);

  // Streaming state — just a flag + the pending text to trigger the streamer
  const [isStreaming, setIsStreaming] = useState(false);
  const [pendingUserText, setPendingUserText] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const isGenerating = isStreaming || messages.some(message =>
    message.variants?.some(variant => variant.status === 'pending'),
  );
  // Aviso visible cuando un envío o swipe falla (p. ej. 429 por rate limiting)
  const [chatError, setChatError] = useState<string | null>(null);
  useEffect(() => {
    if (!chatError) return;
    const timer = setTimeout(() => setChatError(null), 8000);
    return () => clearTimeout(timer);
  }, [chatError]);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  // Persona Modal State
  const [isPersonaModalOpen, setIsPersonaModalOpen] = useState(false);
  const [editingPersona, setEditingPersona] = useState<PersonaRead | null>(null);

  // Objective state
  // Misiones: una partida tiene scenario_id; completada, es de solo lectura
  const isMission = !!chatData?.scenario_id;
  const isMissionCompleted = chatData?.mission_status === 'completed';
  const { scenario: missionScenario } = useScenario(chatData?.scenario_id ?? '');
  const completeMission = useCompleteMission(chatId!);
  const handleCompleteMission = () => {
    if (window.confirm('¿Terminar la misión?\n\nLa partida quedará guardada como completada y ya no se podrá seguir jugando.')) {
      completeMission.mutate(undefined, { onError: () => setChatError('No se pudo terminar la misión. Inténtalo de nuevo.') });
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [isUserScrolledUp, setIsUserScrolledUp] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  useEffect(() => {
    if (initialMessages) {
      setMessages(initialMessages);
      if (initialMessages.length < 50) setHasMore(false);
    }
  }, [initialMessages]);

  useEffect(() => {
    if (!isUserScrolledUp) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isStreaming, isUserScrolledUp]);

  const handleScroll = () => {
    if (scrollContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = scrollContainerRef.current;
      setIsUserScrolledUp(scrollHeight - scrollTop - clientHeight >= 50);
    }
  };

  const handleLoadMore = async () => {
    if (messages.length === 0) return;
    setIsLoadingMore(true);
    try {
      const oldestPosition = messages[0].position;
      const res = await client.get(`/chats/${chatId}/messages?limit=50&before_position=${oldestPosition}`);
      const olderMessages = res.data;
      if (olderMessages.length < 50) setHasMore(false);
      setMessages(prev => [...olderMessages, ...prev]);
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handlePersonaSubmit = async (data: any, file?: File | null) => {
    try {
      if (editingPersona) {
        await updatePersona.mutateAsync({ id: editingPersona.id, data });
        if (file) await uploadPersonaAvatar.mutateAsync({ id: editingPersona.id, file });
      } else {
        const newPersona = await createPersona.mutateAsync(data);
        if (file) await uploadPersonaAvatar.mutateAsync({ id: newPersona.id, file });
        updateChat({ chatId: chatId!, data: { persona_id: newPersona.id } });
      }
      setIsPersonaModalOpen(false);
      setEditingPersona(null);
    } catch (e) {
      console.error(e);
    }
  };

  const handleMemorySubmit = async (data: { content: string; importance_level: number }) => {
    try {
      if (editingMemory) {
        await updateMemory.mutateAsync({ memoryId: editingMemory.id, data });
      } else {
        await createMemory.mutateAsync(data);
      }
      setIsMemoryModalOpen(false);
      setEditingMemory(null);
      setMemoryDefaultContent('');
    } catch (e) {
      console.error(e);
    }
  };

  // ── Streaming callbacks (called by StreamingMessageBubble) ──────────────

  const handleSendText = (userText: string) => {
    if (!userText.trim() || isGenerating) return;
    setChatError(null);
    setIsStreaming(true);
    setIsUserScrolledUp(false);
    setPendingUserText(userText);
  };

  const handleUserMessageCreated = (msg: MessageRead) => {
    setDraft('');
    setMessages(prev => prev.some(message => message.id === msg.id) ? prev : [...prev, msg]);
  };

  const handleAssistantMessageCreated = (msg: MessageRead) => {
    setMessages(prev => prev.some(message => message.id === msg.id)
      ? prev.map(message => message.id === msg.id ? msg : message)
      : [...prev, msg]);
  };

  const handleStreamDone = () => {
    setIsStreaming(false);
    setPendingUserText(null);
  };

  // ── Swipe callbacks (called by MessageBubble) ───────────────────────────

  const handleSwipeComplete = (msgId: string, updatedMsg: MessageRead) => {
    setMessages(prev => prev.map(m => m.id === msgId ? updatedMsg : m));
  };

  // ── Per-message action callbacks ────────────────────────────────────────

  const handleSaveEdit = (msgId: string, newContent: string) => {
    updateMessage({ chatId: chatId!, messageId: msgId, data: { content: newContent } });
  };

  if (isLoading) return <div className="text-foreground/50 p-8">Cargando historial...</div>;

  const persona = personas?.find(p => p.id === chatData?.persona_id);

  return (
    <div className="flex flex-col h-full relative">
      {/* Fixed Header */}
      <div className="bg-base/95 backdrop-blur-sm border-b border-white/5 p-4 z-20">
        <div className="max-w-7xl mx-auto flex justify-between items-center px-4">
          <div className="flex-1"></div>
          <div className="text-center flex-1">
            <p className="font-mono text-sm text-muted uppercase tracking-widest">
              {character ? `Hablando con ${character.name}` : `TRANSMISSION // ${chatId?.substring(0, 8)}`}
            </p>
          </div>
          <div className="flex-1 flex justify-end">
            <button
              onClick={() => setIsSettingsOpen(true)}
              className="text-muted hover:text-primary-hover transition-colors p-2 rounded-md hover:bg-white/5"
              title="Configuración del Chat"
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </div>

      {/* Panel de misión (solo en partidas) */}
      {isMission && (
        <div className="bg-danger/5 border-b border-danger/10 p-3 z-10 w-full shrink-0">
          <div className="max-w-7xl mx-auto px-4 flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex min-w-0 flex-1 items-center gap-2 text-danger">
              <span className="font-bold tracking-wider uppercase whitespace-nowrap">
                {missionScenario?.name ? `Misión · ${missionScenario.name}` : 'Misión'}
              </span>
              <span className="text-foreground/80 font-body truncate">{chatData?.current_objective}</span>
            </div>
            {isMissionCompleted ? (
              <span className="inline-flex items-center gap-1.5 text-success text-xs font-medium shrink-0">
                <CheckCircle2 size={14} aria-hidden="true" />
                Completada{chatData?.mission_completed_at ? ` el ${new Date(chatData.mission_completed_at).toLocaleDateString('es')}` : ''}
              </span>
            ) : (
              <button
                type="button"
                onClick={handleCompleteMission}
                disabled={completeMission.isPending || isGenerating}
                className="shrink-0 rounded border border-success/40 px-3 py-1 text-xs font-medium text-success transition-colors hover:bg-success/10 disabled:opacity-50"
              >
                {completeMission.isPending ? 'Terminando…' : 'Terminar misión'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Messages scroll area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="flex-1 overflow-y-auto pb-10 pt-6 scroll-smooth"
      >
        <div className="space-y-6">
          {hasMore && messages.length > 0 && (
            <div className="text-center pb-4">
              <button
                onClick={handleLoadMore}
                disabled={isLoadingMore}
                className="px-4 py-2 bg-white/5 hover:bg-white/10 text-muted rounded text-sm transition-colors disabled:opacity-50"
              >
                {isLoadingMore ? 'Cargando...' : 'Cargar mensajes anteriores'}
              </button>
            </div>
          )}

          {messages.map((msg, index) => (
            <MessageBubble
              key={msg.id || index}
              msg={msg}
              chatId={chatId!}
              characterName={character?.name}
              characterAvatarUrl={character?.avatar_url ?? undefined}
              personaName={persona?.name}
              personaAvatarUrl={persona?.avatar_url ?? undefined}
              isAnyStreaming={isGenerating}
              onDelete={msgId => deleteMessage({ chatId: chatId!, messageId: msgId })}
              onPin={(msgId, isPinned) => pinMessage({ chatId: chatId!, messageId: msgId, isPinned })}
              onRemember={content => { setMemoryDefaultContent(content); setEditingMemory(null); setIsMemoryModalOpen(true); }}
              onEdit={() => {}}
              onSaveEdit={handleSaveEdit}
              onActivateVariant={(msgId, variantId) => activateVariant({ chatId: chatId!, messageId: msgId, variantId })}
              onSwipeComplete={handleSwipeComplete}
              onSwipeStart={() => setIsStreaming(true)}
              onSwipeEnd={() => setIsStreaming(false)}
              onRefetch={refetch}
              onError={setChatError}
              readOnly={isMissionCompleted}
            />
          ))}

          {/* Streaming indicator — mounted only while streaming a NEW message */}
          {isStreaming && pendingUserText && (
            <StreamingMessageBubble
              key={pendingUserText}
              chatId={chatId!}
              userText={pendingUserText}
              characterName={character?.name}
              characterAvatarUrl={character?.avatar_url ?? undefined}
              onUserMessageCreated={handleUserMessageCreated}
              onAssistantMessageCreated={handleAssistantMessageCreated}
              onDone={handleStreamDone}
              onRefetch={refetch}
              onError={setChatError}
            />
          )}
        </div>
        <div ref={messagesEndRef} className="h-4" />
      </div>

      {chatError && (
        <div role="alert" className="max-w-7xl w-full mx-auto px-6">
          <div className="flex items-start gap-3 rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-foreground animate-in fade-in duration-200">
            <AlertCircle size={16} className="text-danger shrink-0 mt-0.5" />
            <p className="flex-1">{chatError}</p>
            <button onClick={() => setChatError(null)} className="text-muted hover:text-foreground" aria-label="Cerrar aviso">
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* Input Area */}
      {isMissionCompleted ? (
        <div className="shrink-0 border-t border-white/5 bg-surface/60 px-6 py-4 text-center text-sm text-muted">
          Misión terminada. La partida queda guardada para leerla cuando quieras.{' '}
          <button type="button" onClick={() => navigate('/scenarios')} className="text-primary-hover underline underline-offset-4 hover:text-foreground">
            Volver a Misiones
          </button>
        </div>
      ) : (
        <ChatInput onSend={handleSendText} isStreaming={isGenerating} value={draft} onChange={setDraft} />
      )}

      {/* Settings Drawer Backdrop */}
      <div
        className={`fixed inset-0 bg-base/60 backdrop-blur-sm z-40 transition-opacity duration-300 ${isSettingsOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        onClick={() => setIsSettingsOpen(false)}
      />

      {/* Settings Drawer Panel */}
      <div
        className={`fixed top-0 right-0 h-screen w-80 sm:w-96 z-50 bg-surface/95 backdrop-blur-md border-l border-white/10 flex flex-col p-6 shadow-2xl transition-transform duration-300 ease-in-out ${isSettingsOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        {chatData && (
          <>
            {/* Drawer Header */}
            <div className="flex justify-between items-center mb-2 shrink-0">
              <h3 className="font-display text-xl text-foreground">Configuración de la Sesión</h3>
              <button onClick={() => setIsSettingsOpen(false)} className="text-muted hover:text-foreground hover:bg-white/5 p-1.5 rounded-[3px] transition-colors">
                <X size={20} />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto space-y-6 py-4 pr-1 custom-scrollbar">
              <div className="space-y-2">
                <label className="block text-xs font-mono tracking-widest uppercase text-muted">Modelo</label>
                <select
                  value={chatData.model}
                  onChange={e => updateChat({ chatId: chatId!, data: { model: e.target.value } })}
                  className="w-full bg-surface border border-white/10 rounded-[3px] px-3 py-2 font-body text-sm text-foreground focus:border-primary focus:ring-2 focus:ring-primary/25 outline-none appearance-none transition-all duration-200"
                >
                  {models ? (
                    <>
                      <optgroup label="Free Tier">
                        {models.filter(m => m.tier === 'free').map(m => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Standard Tier">
                        {models.filter(m => m.tier === 'standard').map(m => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </optgroup>
                      <optgroup label="Premium Tier">
                        {models.filter(m => m.tier === 'premium').map(m => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    <option value={chatData.model}>{chatData.model}</option>
                  )}
                </select>
              </div>

              <div className="space-y-2">
                <label className="flex justify-between text-xs font-mono tracking-widest uppercase text-muted">
                  <span>Temperatura</span>
                  <span className="text-primary-hover">{chatData.temperature.toFixed(1)}</span>
                </label>
                <input
                  type="range"
                  min="0" max="2" step="0.1"
                  value={chatData.temperature}
                  onChange={e => updateChat({ chatId: chatId!, data: { temperature: parseFloat(e.target.value) } })}
                  className="w-full accent-primary"
                />
                <p className="text-[11px] text-muted font-body leading-tight">Valores más altos hacen las respuestas más creativas pero menos predecibles.</p>
              </div>

              <hr className="border-white/5 my-6" />

              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono tracking-widest uppercase text-muted">Tu Persona</label>
                  <button
                    onClick={() => { setEditingPersona(null); setIsPersonaModalOpen(true); }}
                    className="p-1 bg-primary/10 text-primary hover:bg-primary hover:text-ink rounded-[3px] transition-colors"
                    title="Crear Nueva Persona"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <div className="space-y-2">
                  {personas?.map(p => (
                    <div
                      key={p.id}
                      className={`cursor-pointer border transition-colors ${chatData.persona_id === p.id ? 'bg-primary/10 border-primary/40 text-foreground rounded-[3px] p-2.5 flex items-center justify-between' : 'bg-tile/50 border-white/5 text-muted hover:text-foreground rounded-[3px] p-2.5 flex items-center justify-between hover:border-white/20'}`}
                      onClick={() => updateChat({ chatId: chatId!, data: { persona_id: p.id } })}
                    >
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full overflow-hidden bg-tile border border-white/10 shrink-0">
                          {p.avatar_url ? (
                            <img src={p.avatar_url.startsWith('http') ? p.avatar_url : `${import.meta.env.VITE_API_URL}${p.avatar_url}`} alt={p.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-muted/30 font-display text-xs">
                              {p.name.charAt(0)}
                            </div>
                          )}
                        </div>
                        <span className="font-body font-medium text-sm">{p.name}</span>
                      </div>

                      <div className="flex space-x-1 shrink-0">
                        <button
                          onClick={e => { e.stopPropagation(); setEditingPersona(p); setIsPersonaModalOpen(true); }}
                          className="p-1 text-muted hover:text-primary-hover transition-colors rounded"
                          title="Editar"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); void handleDeletePersona(p.id, p.name); }}
                          className="p-1 text-muted hover:text-danger transition-colors rounded"
                          title="Eliminar"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {personas?.length === 0 && (
                    <p className="text-xs text-muted font-body">No has creado ninguna Persona.</p>
                  )}
                </div>
              </div>

              <hr className="border-white/5 my-2" />

              {/* Memories Section */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-mono tracking-widest uppercase text-muted">Memorias de la Sesión</label>
                  <button
                    onClick={() => { setEditingMemory(null); setMemoryDefaultContent(''); setIsMemoryModalOpen(true); }}
                    className="p-1 bg-primary/10 text-primary hover:bg-primary hover:text-ink rounded-[3px] transition-colors"
                    title="Crear Nueva Memoria"
                  >
                    <Plus size={14} />
                  </button>
                </div>

                <div className="space-y-2">
                  {memories?.map(m => (
                    <div
                      key={m.id}
                      className="group bg-tile/50 border border-white/5 text-foreground rounded-[3px] p-2.5 flex items-start justify-between hover:border-white/20 transition-colors"
                    >
                      <div className="min-w-0 pr-2">
                        <div className="flex items-center gap-2 mb-1">
                          <span className="font-mono text-[9px] uppercase tracking-widest text-primary-hover">Lvl {m.importance_level}</span>
                          <span className="font-mono text-[9px] text-muted/60">{timeAgo(m.created_at)}</span>
                        </div>
                        <p className="font-body text-xs line-clamp-3 leading-relaxed text-muted group-hover:text-foreground transition-colors whitespace-pre-wrap">{m.content}</p>
                      </div>

                      <div className="flex flex-col space-y-1 shrink-0">
                        <button
                          onClick={e => { e.stopPropagation(); setEditingMemory(m); setIsMemoryModalOpen(true); }}
                          className="p-1 text-muted hover:text-primary-hover transition-colors rounded"
                          title="Editar"
                        >
                          <Edit2 size={12} />
                        </button>
                        <button
                          onClick={e => { e.stopPropagation(); if (confirm('¿Eliminar esta memoria?')) deleteMemory.mutate(m.id); }}
                          className="p-1 text-muted hover:text-danger transition-colors rounded"
                          title="Eliminar"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                  {memories?.length === 0 && (
                    <p className="text-xs text-muted font-body">No hay memorias en esta sesión.</p>
                  )}
                </div>
              </div>

              <hr className="border-white/5 my-2" />

              {/* Chat History Section (solo chats normales: una partida de misión va aparte) */}
              {!isMission && (() => {
                // El backend ya los filtra por personaje, sin archivados y más recientes primero
                const siblings = siblingChats;

                if (!siblings || siblings.length === 0) return null;

                return (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <History size={12} className="text-muted" />
                      <label className="text-xs font-mono tracking-widest uppercase text-muted">Otras Sesiones</label>
                    </div>
                    <div className="space-y-1.5">
                      {siblings.map((session, idx) => {
                        const isCurrent = session.id === chatId;
                        return (
                          <div
                            key={session.id}
                            className={`group flex items-center justify-between rounded-[3px] px-3 py-2 border transition-colors ${isCurrent
                              ? 'bg-primary/10 border-primary/30'
                              : 'bg-tile/50 border-white/5 hover:border-white/15 hover:bg-tile cursor-pointer'
                            }`}
                            onClick={() => !isCurrent && (setIsSettingsOpen(false), navigate(`/chats/${session.id}`))}
                          >
                            <div className="min-w-0">
                              <p className={`font-body text-sm truncate ${isCurrent ? 'text-primary-hover' : 'text-foreground'}`}>
                                Sesión {siblings.length - idx}
                                {isCurrent && (
                                  <span className="ml-2 font-mono text-[9px] text-primary uppercase tracking-widest">actual</span>
                                )}
                              </p>
                              <p className="font-mono text-[10px] text-muted/60 mt-0.5">{timeAgo(session.created_at)}</p>
                            </div>
                            <div className="flex items-center">
                              {!isCurrent && (
                                <button
                                  onClick={e => { e.stopPropagation(); archiveChat.mutate(session.id); }}
                                  className="p-1.5 mr-1 text-muted/0 group-hover:text-muted/50 hover:!text-primary-hover transition-all"
                                  title="Archivar Sesión"
                                >
                                  <Archive size={12} />
                                </button>
                              )}
                              {!isCurrent && (
                                <span className="font-mono text-[10px] text-muted/50 shrink-0">&rarr;</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}
            </div>
          </>
        )}
      </div>

      <PersonaFormModal
        isOpen={isPersonaModalOpen}
        onClose={() => setIsPersonaModalOpen(false)}
        onSubmit={handlePersonaSubmit}
        persona={editingPersona}
        isPending={createPersona.isPending || updatePersona.isPending || uploadPersonaAvatar.isPending}
      />

      <MemoryFormModal
        isOpen={isMemoryModalOpen}
        onClose={() => setIsMemoryModalOpen(false)}
        onSubmit={handleMemorySubmit}
        memory={editingMemory}
        defaultContent={memoryDefaultContent}
        isPending={createMemory.isPending || updateMemory.isPending}
      />
    </div>
  );
}
