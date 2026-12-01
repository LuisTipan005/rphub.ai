import { CharacterCatalogDescription } from './CharacterCatalogDescription';
import { useState } from "react";
import { X, Heart, MessageCircle, Send, Plus, BookOpen, Trash2, Loader, Hash, Camera, Battery, Wifi, Signal, MoreHorizontal, Bookmark } from "lucide-react";
import type { CharacterRead } from "../types/character";
import type { PersonaRead } from "../types/persona";
import type { PostRead, PostCommentRead } from "../types/post";
import {
  usePosts,
  useCreatePost,
  useDeletePost,
  usePostComments,
  useAddComment,
  useDeleteComment,
  useToggleLike,
} from "../hooks/usePosts";
import { useAuthStore } from "../store/authStore";
import { usePersonas } from "../hooks/usePersonas";
import { useChats } from "../hooks/useChats";
import { useScenarios } from "../hooks/useScenarios";

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
const getImageUrl = (url: string | null | undefined): string | null => {
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return `${import.meta.env.VITE_API_URL}${url}`;
};

function timeAgo(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return "Ahora mismo";
  if (minutes < 60) return `hace ${minutes}m`;
  if (hours < 24) return `hace ${hours}h`;
  if (days < 7) return `hace ${days}d`;
  return new Date(dateStr).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

// ─────────────────────────────────────────────
// CommentThread — renders a user comment + bot reply
// ─────────────────────────────────────────────
function CommentThread({
  userComment,
  botComment,
  character,
  onDelete,
  canDelete,
}: {
  userComment: PostCommentRead;
  botComment?: PostCommentRead;
  character: CharacterRead;
  onDelete: (id: string) => void;
  canDelete: boolean;
}) {
  const charAvatarUrl = getImageUrl(character.avatar_url);
  const userAvatarUrl = getImageUrl(userComment.persona_avatar_url);

  return (
    <div className="space-y-1.5">
      {/* User comment */}
      <div className="flex gap-2 items-start group">
        <div className="w-6 h-6 rounded-full bg-primary/20 border border-primary/30 shrink-0 overflow-hidden flex items-center justify-center">
          {userAvatarUrl ? (
            <img src={userAvatarUrl} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="text-[9px] text-primary-hover font-display">
              {(userComment.persona_name || "?").charAt(0)}
            </span>
          )}
        </div>
        <div className="flex-1 bg-surface/80 rounded-[3px] px-3 py-1.5 text-xs font-body">
          <span className="text-primary-hover font-medium mr-1">{userComment.persona_name || "Anon"}:</span>
          <span className="text-foreground/80">{userComment.content}</span>
        </div>
        {canDelete && (
          <button
            onClick={() => onDelete(userComment.id)}
            className="opacity-0 group-hover:opacity-100 p-1 text-muted hover:text-danger transition-all"
          >
            <Trash2 size={11} />
          </button>
        )}
      </div>

      {/* Bot reply (indented) */}
      {botComment && (
        <div className="flex gap-2 items-start ml-4">
          <div className="w-6 h-6 rounded-full overflow-hidden bg-surface border border-white/10 shrink-0">
            {charAvatarUrl ? (
              <img src={charAvatarUrl} alt={character.name} className="w-full h-full object-cover" />
            ) : (
              <span className="text-[9px] text-muted/40 flex items-center justify-center h-full font-display">
                {character.name.charAt(0)}
              </span>
            )}
          </div>
          <div className="flex-1 bg-tile/80 border border-white/5 rounded-[3px] px-3 py-1.5 text-xs font-body">
            <span className="text-primary font-medium mr-1">{character.name}:</span>
            <span className="text-foreground/90">{botComment.content}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────
// PostCard — single post with real data
// ─────────────────────────────────────────────
function PostCard({
  post,
  character,
  isOwner,
  onDeletePost,
  network
}: {
  post: PostRead;
  character: CharacterRead;
  isOwner: boolean;
  onDeletePost: (id: string) => void;
  network: 'twitter' | 'instagram';
}) {
  const [showComments, setShowComments] = useState(false);
  const [showInput, setShowInput] = useState(false);
  const [commentText, setCommentText] = useState("");

  const { data: personas = [] } = usePersonas();
  const activePersona = personas.find((p) => p.is_default) || personas[0];

  const { items: chats } = useChats({
    characterId: character.id, personaId: activePersona?.id, pageSize: 1, enabled: !!activePersona,
  });
  const currentChat = chats[0];


  const { data: comments = [], isLoading: commentsLoading } = usePostComments(
    showComments ? post.id : undefined
  );
  const addComment = useAddComment(post.id, character.id);
  const deleteComment = useDeleteComment(post.id, character.id);
  const toggleLike = useToggleLike(post.id, character.id);
  const charAvatarUrl = getImageUrl(character.avatar_url);

  const handleLike = () => {
    toggleLike.mutate(post.user_has_liked);
  };

  const handleComment = () => {
    if (!commentText.trim() || !activePersona) return;
    addComment.mutate(
      { 
        content: commentText.trim(), 
        persona_id: activePersona.id,
        chat_id: currentChat?.id || "00000000-0000-0000-0000-000000000000"
      },
      {
        onSuccess: () => {
          setCommentText("");
          setShowComments(true);
          setShowInput(false);
        },
      }
    );
  };

  // Group comments: user + matching bot reply
  const threads: { user: PostCommentRead; bot?: PostCommentRead }[] = [];
  const topLevel = comments.filter((c) => !c.is_bot_reply && !c.parent_comment_id);
  for (const uc of topLevel) {
    const bot = comments.find((c) => c.is_bot_reply && c.parent_comment_id === uc.id);
    threads.push({ user: uc, bot });
  }

  const handleStr = `@${character.name.toLowerCase().replace(/\s+/g, '_')}`;

  const renderComments = () => (
    <>
      {showComments && (
        <div className="pt-2 space-y-2 mt-1 px-1">
          {commentsLoading ? (
            <div className="flex justify-center py-2">
              <Loader size={12} className="animate-spin text-muted" />
            </div>
          ) : threads.length > 0 ? (
            threads.map((t) => (
              <CommentThread
                key={t.user.id}
                userComment={t.user}
                botComment={t.bot}
                character={character}
                canDelete={t.user.persona_id === activePersona?.id}
                onDelete={(id) => deleteComment.mutate(id)}
              />
            ))
          ) : (
             null
          )}
        </div>
      )}
      {/* Inline comment input */}
      {showInput && activePersona && (
        <div className="mt-2 flex items-center gap-2 px-1">
          <div className="w-5 h-5 rounded-full bg-tile overflow-hidden shrink-0">
             {activePersona.avatar_url ? <img src={getImageUrl(activePersona.avatar_url)!} className="w-full h-full object-cover" alt="" /> : <span className="text-[9px] text-muted flex justify-center items-center h-full font-display">{activePersona.name.charAt(0)}</span>}
          </div>
          <div className="flex-1 bg-panel border border-edge rounded-full flex items-center px-2 py-0.5">
             <input autoFocus value={commentText} onChange={e => setCommentText(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleComment()} placeholder="Escribe un comentario..." className="flex-1 bg-transparent text-[11px] text-white placeholder-muted outline-none py-1" />
             <button onClick={handleComment} disabled={!commentText.trim() || addComment.isPending} className="text-primary disabled:opacity-50 pl-1">
                {addComment.isPending ? <Loader size={11} className="animate-spin" /> : <Send size={11} />}
             </button>
          </div>
        </div>
      )}
    </>
  );

  if (network === 'twitter') {
    return (
      <div className="p-3 border-b border-white/10 bg-black text-white hover:bg-white/[0.02] transition-colors relative group">
        {isOwner && (
          <button onClick={() => onDeletePost(post.id)} className="absolute top-3 right-3 text-muted hover:text-danger opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 size={12} /></button>
        )}
        <div className="flex gap-2.5">
          <div className="w-9 h-9 rounded-full overflow-hidden bg-tile shrink-0 border border-raised/50">
            {charAvatarUrl ? <img src={charAvatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-muted text-xs font-display">{character.name.charAt(0)}</div>}
          </div>
          <div className="flex-1 min-w-0 pr-4">
            <div className="flex items-center gap-1.5 truncate">
              <span className="font-bold text-xs truncate">{character.name}</span>
              <span className="text-muted text-xs truncate">{handleStr}</span>
              <span className="text-muted text-xs">·</span>
              <span className="text-muted text-[10px] whitespace-nowrap">{timeAgo(post.created_at)}</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed whitespace-pre-wrap text-foreground">{post.content}</p>

            <div className="flex items-center justify-between mt-2.5 text-muted max-w-[200px] pr-2">
              <button onClick={() => { setShowComments(!showComments); setShowInput(true); }} className="flex items-center gap-1.5 hover:text-primary group/btn">
                <div className="p-1.5 rounded-full group-hover/btn:bg-primary/10 transition-colors"><MessageCircle size={14} /></div>
                <span className="text-[10px]">{post.comment_count > 0 ? post.comment_count : ''}</span>
              </button>
              <button className="flex items-center gap-1.5 hover:text-success group/btn">
                <div className="p-1.5 rounded-full group-hover/btn:bg-success/10 transition-colors"><Hash size={14} /></div>
              </button>
              <button onClick={handleLike} disabled={toggleLike.isPending} className={`flex items-center gap-1.5 group/btn transition-colors ${post.user_has_liked ? 'text-primary-hover' : 'hover:text-primary-hover'}`}>
                <div className="p-1.5 rounded-full group-hover/btn:bg-primary-hover/10 transition-colors">
                  <Heart size={14} className={post.user_has_liked ? 'fill-current' : ''} />
                </div>
                <span className="text-[10px]">{post.like_count > 0 ? post.like_count : ''}</span>
              </button>
            </div>
            {renderComments()}
          </div>
        </div>
      </div>
    );
  }

  // Instagram Skin
  return (
    <div className="bg-black text-white pb-3 border-b border-edge relative">
      <div className="flex items-center justify-between p-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full p-[2px] bg-gradient-to-tr from-primary to-primary-hover">
            <div className="w-full h-full rounded-full border-[1.5px] border-black overflow-hidden bg-tile">
              {charAvatarUrl ? <img src={charAvatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-[9px] font-display">{character.name.charAt(0)}</div>}
            </div>
          </div>
          <span className="font-semibold text-xs">{character.name}</span>
        </div>
        <div className="flex items-center gap-2">
          {isOwner && <button onClick={() => onDeletePost(post.id)} className="text-muted hover:text-danger transition-colors"><Trash2 size={12} /></button>}
          <MoreHorizontal size={16} className="text-muted" />
        </div>
      </div>

      <div className="w-full aspect-square bg-panel relative">
        {charAvatarUrl ? (
          <img src={charAvatarUrl} alt="" className="w-full h-full object-cover opacity-90" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-tile to-base flex items-center justify-center font-display text-2xl text-muted">
            {character.name}
          </div>
        )}
      </div>

      <div className="px-3 pt-2.5 pb-1">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-3">
            <button onClick={handleLike} disabled={toggleLike.isPending} className={`transition-transform active:scale-90 ${post.user_has_liked ? 'text-primary' : 'text-white'}`}>
              <Heart size={20} className={post.user_has_liked ? 'fill-current' : ''} />
            </button>
            <button onClick={() => { setShowComments(!showComments); setShowInput(true); }} className="transition-transform active:scale-90">
              <MessageCircle size={20} className={showComments ? 'fill-current' : ''} />
            </button>
            <Send size={20} className="transition-transform active:scale-90" />
          </div>
          <Bookmark size={20} />
        </div>
        
        <div className="font-semibold text-xs mb-1">{post.like_count} Me gusta</div>
        
        <div className="text-xs leading-snug">
          <span className="font-semibold mr-1.5">{character.name}</span>
          <span className="whitespace-pre-wrap text-foreground">{post.content}</span>
        </div>
        
        <div className="text-muted text-[9px] mt-1.5 uppercase tracking-wider">
          {timeAgo(post.created_at)}
        </div>
        {renderComments()}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────
// Main Modal
// ─────────────────────────────────────────────
interface CharacterDetailModalProps {
  character: CharacterRead;
  activePersona?: PersonaRead | null;
  onClose: () => void;
  onStartChat: (characterId: string) => void;
  onNewChat: (characterId: string, scenarioId?: string) => void;
}

export function CharacterDetailModal({
  character,
  activePersona,
  onClose,
  onStartChat,
  onNewChat,
}: CharacterDetailModalProps) {
  const user = useAuthStore((s) => s.user);
  const [network, setNetwork] = useState<'twitter' | 'instagram'>('twitter');
  const isOwner = user?.id === character.user_id;
  const avatarUrl = getImageUrl(character.avatar_url);

  const { data: posts = [], isLoading: postsLoading } = usePosts(character.id);
  const createPost = useCreatePost(character.id);
  const deletePost = useDeletePost(character.id);
  
  const { items: chats } = useChats({
    characterId: character.id, personaId: activePersona?.id, pageSize: 1, enabled: !!activePersona,
  });
  const currentChat = chats[0];
  
  const { scenarios } = useScenarios();
  const [selectedScenarioId, setSelectedScenarioId] = useState<string>("");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-base/70 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-5xl h-[85vh] bg-surface border border-white/10 rounded-card shadow-2xl overflow-hidden flex flex-col md:flex-row relative animate-in zoom-in-95 duration-200">

        {/* Close */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 z-10 p-1.5 bg-base/60 backdrop-blur-md border border-white/10 rounded-[3px] text-muted hover:text-foreground hover:bg-tile transition-colors"
        >
          <X size={16} />
        </button>

        {/* ── LEFT: Social Feed (Smartphone Mockup) ── */}
        <div className="flex flex-col flex-1 min-h-0 md:border-r border-white/5 items-center justify-center bg-base p-4 relative">
            <div className="relative w-full max-w-[320px] h-[95%] bg-black rounded-[2.5rem] border-[6px] border-edge overflow-hidden shadow-2xl shadow-black flex flex-col">
              
              {/* Notch Area */}
              <div className="absolute top-0 inset-x-0 h-5 bg-transparent z-50 flex justify-center pointer-events-none">
                <div className="w-24 h-5 bg-tile rounded-b-xl"></div>
              </div>

              {/* Status Bar */}
              <div className="absolute top-0 inset-x-0 h-8 px-5 flex justify-between items-center z-40 text-[10px] font-semibold pointer-events-none">
                <span className="text-white mt-0.5">9:41</span>
                <div className="flex items-center gap-1 mt-0.5 text-white">
                  <Signal size={12} />
                  <Wifi size={12} />
                  <Battery size={14} />
                </div>
              </div>

              {/* App Header */}
              <div className={`pt-9 pb-2 px-3 flex items-center justify-center border-b ${network === 'twitter' ? 'border-edge' : 'border-edge'} z-30 bg-black/90 backdrop-blur-md sticky top-0`}>
                {network === 'twitter' ? (
                  <Hash size={20} className="text-white fill-current" />
                ) : (
                  <div className="font-display text-lg tracking-wider text-white">Instagram</div>
                )}
              </div>

              {/* Scrollable Feed */}
              <div className="flex-1 overflow-y-auto scrollbar-hide pb-16 relative bg-black custom-scrollbar-hide">
                {postsLoading ? (
                  <div className="flex justify-center items-center h-32">
                    <Loader size={20} className="animate-spin text-muted" />
                  </div>
                ) : posts.length === 0 ? (
                  <div className="text-center py-20 text-muted space-y-2">
                    <p className="font-display text-xl">∅</p>
                    <p className="text-[10px] uppercase tracking-widest font-mono">
                      {isOwner ? "Genera un post" : "Sin posts"}
                    </p>
                  </div>
                ) : (
                  posts.map((post) => (
                    <PostCard
                      key={post.id}
                      post={post}
                      character={character}
                      isOwner={isOwner}
                      onDeletePost={(id) => deletePost.mutate(id)}
                      network={network}
                    />
                  ))
                )}
              </div>

              {/* FAB (Generar Post) */}
              {isOwner && (
                <button 
                  onClick={() => createPost.mutate({
                    model: "deepseek/deepseek-chat",
                    chat_id: currentChat?.id || "00000000-0000-0000-0000-000000000000"
                  })}
                  disabled={createPost.isPending}
                  className="absolute bottom-16 right-3 w-10 h-10 bg-primary hover:bg-primary-hover rounded-full shadow-lg flex items-center justify-center text-ink transition-transform active:scale-95 z-40 disabled:opacity-50"
                  title="Generar post nuevo"
                >
                  {createPost.isPending ? <Loader size={16} className="animate-spin" /> : <Plus size={20} />}
                </button>
              )}

              {/* Bottom Navigation Dock */}
              <div className="absolute bottom-0 inset-x-0 h-12 bg-black border-t border-edge flex justify-around items-center px-4 z-40">
                <button 
                  onClick={() => setNetwork('twitter')} 
                  className={`p-2 rounded-full transition-colors ${network === 'twitter' ? 'text-white' : 'text-muted hover:text-muted'}`}
                >
                  <Hash size={18} className={network === 'twitter' ? 'fill-current' : ''} />
                </button>
                <button 
                  onClick={() => setNetwork('instagram')} 
                  className={`p-2 rounded-full transition-colors ${network === 'instagram' ? 'text-white' : 'text-muted hover:text-muted'}`}
                >
                  <Camera size={18} className={network === 'instagram' ? 'stroke-[2px]' : ''} />
                </button>
              </div>

            </div>
        </div>

        {/* ── RIGHT: Dossier ── */}
        <div className="w-full md:w-[44%] shrink-0 bg-surface/90 flex flex-col overflow-y-auto custom-scrollbar">
          {/* Portrait */}
          <div className="relative shrink-0 h-64 w-full overflow-hidden">
            {avatarUrl ? (
              <img src={avatarUrl} alt={character.name} className="w-full h-full object-cover object-top" />
            ) : (
              <div className="w-full h-full bg-tile flex items-center justify-center">
                <span className="font-display text-6xl text-muted/20">{character.name.charAt(0)}</span>
              </div>
            )}
            <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-surface to-transparent" />
          </div>

          <div className="flex-1 p-6 flex flex-col gap-5">
            {/* Identity */}
            <div>
              <h1 className="font-display text-2xl text-foreground leading-tight">{character.name}</h1>
              <div className="flex flex-wrap gap-1.5 mt-2">
                {character.tags && character.tags.length > 0 ? (
                  character.tags.map((tag) => (
                    <span
                      key={tag.id}
                      className="font-mono text-[10px] uppercase tracking-wider text-primary bg-primary/10 border border-primary/25 px-2 py-0.5 rounded-[3px]"
                    >
                      #{tag.name}
                    </span>
                  ))
                ) : (
                  <span className="font-mono text-[10px] uppercase tracking-wider text-muted/50 border border-white/5 px-2 py-0.5 rounded-[3px]">
                    #Original
                  </span>
                )}
              </div>
              {character.short_description && (
                <p className="font-body text-sm text-muted leading-relaxed mt-3 italic">
                  {character.short_description}
                </p>
              )}
            </div>

            {/* Description & Personality */}
            {(character.description || character.personality) && (
              <div className="space-y-3">
                {character.description && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted/60 mb-1">Descripción</p>
                    <CharacterCatalogDescription>{character.description}</CharacterCatalogDescription>
                  </div>
                )}
                {character.personality && (
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted/60 mb-1">Personalidad</p>
                    <p className="font-body text-xs text-foreground/80 leading-relaxed line-clamp-3">
                      {character.personality}
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Creator Tip */}
            <div className="bg-base/40 border border-primary/20 rounded-[3px] p-3 space-y-1.5">
              <div className="flex items-center gap-1.5">
                <BookOpen size={11} className="text-primary" />
                <p className="font-mono text-[10px] uppercase tracking-wider text-primary">Consejo del Creador</p>
              </div>
              {character.scenario ? (
                <p className="font-body text-xs text-muted leading-relaxed">{character.scenario}</p>
              ) : (
                <p className="font-body text-xs text-muted/60 leading-relaxed italic">
                  Habla de forma natural. Este personaje responde mejor cuando la conversación fluye de manera orgánica. Temperatura recomendada: 1.0.
                </p>
              )}
            </div>

            <div className="flex-1" />

            {/* Actions */}
            <div className="space-y-3 pt-4 border-t border-white/5">
              <div className="flex flex-col gap-2">
                <label className="text-xs text-muted uppercase tracking-wider font-mono">Misión / Escenario (Opcional)</label>
                <select 
                  value={selectedScenarioId}
                  onChange={(e) => setSelectedScenarioId(e.target.value)}
                  className="bg-base border border-white/10 rounded-[3px] px-3 py-2 text-sm text-foreground focus:outline-none focus:border-primary"
                >
                  <option value="">Sin misión (Free Roam)</option>
                  {scenarios.map((s: any) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2 pt-2">
                <button
                  onClick={() => { onClose(); onStartChat(character.id); }}
                  className="w-full py-2.5 px-4 rounded-[3px] font-body text-sm font-semibold bg-primary text-ink hover:bg-primary-hover active:scale-[0.98] transition-all duration-200"
                >
                  Continuar Chat
                </button>
                <button
                  onClick={() => { onClose(); onNewChat(character.id, selectedScenarioId || undefined); }}
                  className="w-full py-2 px-4 rounded-[3px] font-body text-sm font-medium border border-white/10 text-foreground hover:bg-white/5 hover:border-white/20 active:scale-[0.98] transition-all duration-200 flex items-center justify-center gap-2"
                >
                  <Plus size={14} />
                  Nueva Historia
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
