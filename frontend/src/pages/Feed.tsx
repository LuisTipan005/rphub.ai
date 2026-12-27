import { useState } from "react";
import { Link } from "react-router-dom";
import { isAxiosError } from "axios";
import { useMutedWords } from "../hooks/useMutedWords";
import { usePersonas } from "../hooks/usePersonas";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { useFeed, useDeletePost, useToggleLike, useAddComment } from "../hooks/usePosts";
import { Heart, MessageCircle, Send, Loader, Hash, Camera, Rss, Trash2 } from "lucide-react";
import type { PostAuthor, PostRead } from "../types/post";
import { VISIBILITY_OPTIONS } from "../types/lorebook";
import type { PersonaRead } from "../types/persona";

type Network = "twitter" | "instagram";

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
  if (minutes < 1) return "Ahora";
  if (minutes < 60) return `${minutes} min`;
  if (hours < 24) return `${hours} h`;
  return `${days} d`;
}

function errorMessage(error: unknown): string {
  const message = isAxiosError<{ error?: { message?: string } }>(error) ? error.response?.data.error?.message : undefined;
  return message ?? "No se pudo publicar el comentario. Inténtalo de nuevo.";
}

// ── Comentario ─────────────────────────────────────────────────────────────

interface CommentBoxProps {
  character: PostAuthor;
  persona: PersonaRead | undefined;
  hasChat: boolean;
  text: string;
  setText: (text: string) => void;
  onSubmit: () => void;
  isPending: boolean;
  error: string | null;
  network: Network;
}

/** Comentar genera la respuesta del personaje a partir de vuestro chat: sin chat no se puede. */
function CommentBox({ character, persona, hasChat, text, setText, onSubmit, isPending, error, network }: CommentBoxProps) {
  // Sin persona tampoco hay chat (la primera persona se crea al empezar el primer chat)
  if (!persona || !hasChat) {
    return (
      <p className="mt-3 text-xs text-muted">
        Para comentar necesitas haber chateado con {character.name}. Empieza un chat desde su ficha en Explorar.
      </p>
    );
  }
  const inputId = `comment-${character.id}`;
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-full bg-tile overflow-hidden shrink-0">
          {persona.avatar_url ? <img src={getImageUrl(persona.avatar_url)!} className="w-full h-full object-cover" alt="" /> : null}
        </div>
        <div className={`flex-1 flex items-center px-3 py-1 ${network === "twitter" ? "bg-panel rounded-full" : "border-b border-edge"}`}>
          <label htmlFor={inputId} className="sr-only">Comentario como {persona.name}</label>
          <input
            id={inputId}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmit()}
            placeholder={`Comentar como ${persona.name}…`}
            className="flex-1 bg-transparent text-sm text-white placeholder-muted outline-none py-1"
          />
          <button
            type="button"
            onClick={onSubmit}
            disabled={!text.trim() || isPending}
            aria-label="Publicar comentario"
            className="text-primary-hover disabled:opacity-50"
          >
            {isPending ? <Loader size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
    </div>
  );
}

// ── Estilos ─────────────────────────────────────────────────────────────────

interface SkinProps {
  post: PostRead;
  character: PostAuthor;
  onLike?: () => void;
  showInput: boolean;
  setShowInput: (show: boolean) => void;
  comment: Omit<CommentBoxProps, "network" | "character">;
}

function TwitterSkin({ post, character, onLike, showInput, setShowInput, comment }: SkinProps) {
  const avatarUrl = getImageUrl(character.avatar_url);
  const handle = `@${character.name.toLowerCase().replace(/\s+/g, "_")}`;

  return (
    <article className="p-4 border-b border-white/10 bg-black text-white">
      <div className="flex gap-3">
        <div className="w-10 h-10 rounded-full overflow-hidden bg-tile shrink-0">
          {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-muted">{character.name.charAt(0)}</div>}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 truncate">
            <span className="font-bold text-sm truncate">{character.name}</span>
            <span className="text-muted text-sm truncate">{handle}</span>
            <span className="text-muted text-sm">·</span>
            <span className="text-muted text-sm whitespace-nowrap">{timeAgo(post.created_at)}</span>
          </div>

          <p className="mt-1 text-[15px] leading-snug whitespace-pre-wrap">{post.content}</p>

          <div className="flex items-center gap-8 mt-3 text-muted">
            {post.actions?.comment && <button
              type="button"
              onClick={() => setShowInput(!showInput)}
              aria-expanded={showInput}
              className="flex items-center gap-2 hover:text-primary transition-colors group"
            >
              <span className="p-1.5 rounded-full group-hover:bg-primary/10"><MessageCircle size={16} /></span>
              <span className="text-xs">{post.comment_count > 0 ? post.comment_count : ""}</span>
              <span className="sr-only">Comentar</span>
            </button>}
            {onLike && <button
              type="button"
              onClick={onLike}
              aria-pressed={post.user_has_liked}
              className={`flex items-center gap-2 transition-colors group ${post.user_has_liked ? "text-primary-hover" : "hover:text-primary-hover"}`}
            >
              <span className="p-1.5 rounded-full group-hover:bg-primary-hover/10">
                <Heart size={16} className={post.user_has_liked ? "fill-current" : ""} />
              </span>
              <span className="text-xs">{post.like_count > 0 ? post.like_count : ""}</span>
              <span className="sr-only">{post.actions?.unlike ? "Quitar Me gusta" : "Me gusta"}</span>
            </button>}
          </div>

          {showInput && post.actions?.comment && <CommentBox {...comment} character={character} network="twitter" />}
        </div>
      </div>
    </article>
  );
}

function InstagramSkin({ post, character, onLike, showInput, setShowInput, comment }: SkinProps) {
  const avatarUrl = getImageUrl(character.avatar_url);

  return (
    <article className="bg-black text-white pb-4 border-b border-edge">
      <div className="flex items-center gap-2 p-3">
        <div className="w-8 h-8 rounded-full p-[2px] bg-gradient-to-tr from-primary to-primary-hover">
          <div className="w-full h-full rounded-full border-2 border-black overflow-hidden bg-tile">
            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xs">{character.name.charAt(0)}</div>}
          </div>
        </div>
        <span className="font-semibold text-sm">{character.name}</span>
      </div>

      <div className="w-full aspect-square bg-panel">
        {avatarUrl ? (
          <img src={avatarUrl} alt={character.name} className="w-full h-full object-cover opacity-80" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-tile to-base flex items-center justify-center font-display text-4xl text-muted">
            {character.name}
          </div>
        )}
      </div>

      <div className="p-3">
        <div className="flex items-center gap-4 mb-2">
          {onLike && <button
            type="button"
            onClick={onLike}
            aria-pressed={post.user_has_liked}
            aria-label={post.actions?.unlike ? "Quitar Me gusta" : "Me gusta"}
            className={post.user_has_liked ? "text-primary" : "text-white"}
          >
            <Heart size={24} className={post.user_has_liked ? "fill-current" : ""} />
          </button>}
          {post.actions?.comment && <button type="button" onClick={() => setShowInput(!showInput)} aria-expanded={showInput} aria-label="Comentar">
            <MessageCircle size={24} className={showInput ? "fill-current" : ""} />
          </button>}
        </div>

        <div className="font-semibold text-sm mb-1">
          {post.like_count} me gusta
        </div>

        <div className="text-sm">
          <span className="font-semibold mr-2">{character.name}</span>
          <span className="whitespace-pre-wrap">{post.content}</span>
        </div>

        <div className="text-muted text-xs mt-1 uppercase tracking-wide">{timeAgo(post.created_at)}</div>

        {showInput && post.actions?.comment && <CommentBox {...comment} character={character} network="instagram" />}
      </div>
    </article>
  );
}

// ── Publicación ─────────────────────────────────────────────────────────────

function FeedEntry({ post, character, network, persona }: { post: PostRead; character: PostAuthor; network: Network; persona: PersonaRead | undefined }) {
  const [showInput, setShowInput] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const commentAction = post.actions?.comment;
  const likeAction = post.actions?.like ?? post.actions?.unlike;
  const toggleLike = useToggleLike(character.id);
  const addComment = useAddComment(post.id, character.id);

  const handleComment = () => {
    if (!text.trim() || !commentAction?.persona_id || !commentAction.chat_id) return;
    setError(null);
    addComment.mutate(
      { action: commentAction, data: { content: text.trim(), persona_id: commentAction.persona_id, chat_id: commentAction.chat_id } },
      {
        onSuccess: () => { setText(""); setShowInput(false); },
        onError: (e) => setError(errorMessage(e)),
      },
    );
  };

  const props: SkinProps = {
    post,
    character,
    onLike: likeAction ? () => { if (!toggleLike.isPending) toggleLike.mutate(likeAction); } : undefined,
    showInput,
    setShowInput,
    comment: { persona, hasChat: !!commentAction?.chat_id, text, setText, onSubmit: handleComment, isPending: addComment.isPending, error },
  };

  return network === "twitter" ? <TwitterSkin {...props} /> : <InstagramSkin {...props} />;
}

function ManagedPost({ post, character, network, persona }: Parameters<typeof FeedEntry>[0]) {
  const remove = useDeletePost(character.id);
  const deleteAction = post.actions?.delete;
  return (
    <div>
      <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-surface px-4 py-2 text-xs">
        <span className="text-muted">{VISIBILITY_OPTIONS.find(option => option.value === character.visibility)?.short}</span>
        {deleteAction && <button type="button" disabled={remove.isPending} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-muted hover:bg-danger/10 hover:text-danger"
          onClick={() => { if (confirm('¿Eliminar esta publicación?')) remove.mutate(deleteAction); }}>
          <Trash2 size={14} aria-hidden="true" /> Eliminar publicación
        </button>}
      </div>
      {remove.isError && <p role="alert" className="px-4 py-2 text-sm text-danger">No se pudo eliminar la publicación.</p>}
      <FeedEntry post={post} character={character} network={network} persona={persona} />
    </div>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────

const NETWORKS: { value: Network; label: string; icon: typeof Hash }[] = [
  { value: "twitter", label: "Hilo", icon: Hash },
  { value: "instagram", label: "Galería", icon: Camera },
];

export default function Feed({ mine = false }: { mine?: boolean }) {
  const [network, setNetwork] = useState<Network>("twitter");
  const feed = useFeed({ mine });
  const { isMuted } = useMutedWords();
  const posts = feed.items
    .filter((post) => mine || !isMuted(post.content, post.character.name))
    .map((post) => ({ post, character: post.character }));
  const { isLoading: loading, isError: hasError, hasMore, isLoadingMore, loadMore } = feed;
  const { data: personas = [] } = usePersonas();


  return (
    <div className={`animate-in fade-in duration-500 ${mine ? '' : 'p-6 md:p-10 pb-16'}`}>
      <div className="mx-auto w-full max-w-xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 font-display text-3xl text-foreground">
              <Rss className="text-primary" size={26} aria-hidden="true" />
              {mine ? 'Mis publicaciones' : 'Feed'}
            </h1>
            <p className="mt-2 font-body text-sm text-muted">
              {mine ? 'Publicaciones de los personajes que creaste.' : 'Lo que publican los personajes públicos. Comenta y te responderán sin salir de su papel.'}
            </p>
          </div>

          {!mine && <Link to="/settings?tab=feed" className="rounded-lg border border-white/10 px-4 py-2 text-sm hover:border-primary/60">Mis publicaciones</Link>}
          <div role="radiogroup" aria-label="Estilo del feed" className="flex gap-1 rounded-md border border-white/10 bg-surface p-1">
            {NETWORKS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={network === value}
                onClick={() => setNetwork(value)}
                className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  network === value ? "bg-primary text-ink" : "text-muted hover:text-foreground"
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </header>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-black">
          {posts.map(({ character, post }) => (mine || post.actions?.delete)
            ? <ManagedPost key={post.id} post={post} character={character} network={network} persona={personas.find(p => p.id === post.actions?.comment?.persona_id)} />
            : <FeedEntry key={post.id} post={post} character={character} network={network} persona={personas.find(p => p.id === post.actions?.comment?.persona_id)} />
          )}
          {loading && posts.length === 0 && (
            <div className="flex justify-center py-20" role="status" aria-label="Cargando publicaciones">
              <Loader size={24} className="animate-spin text-muted" aria-hidden="true" />
            </div>
          )}
          {hasError && <p role="alert" className="p-4 text-center text-sm text-danger">No se pudieron cargar todas las publicaciones.</p>}
          {!loading && !hasError && posts.length === 0 && (
            <p className="p-10 text-center text-sm text-muted">
              {hasMore ? 'No hay publicaciones en estos resultados. Puedes cargar más.' : mine ? 'Tus personajes todavía no tienen publicaciones.' : 'Todavía no hay publicaciones públicas.'}
            </p>
          )}
        </div>
        <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="pt-6" />
      </div>
    </div>
  );
}
