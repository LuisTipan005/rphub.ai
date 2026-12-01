import { useState } from "react";
import { isAxiosError } from "axios";
import { useCharacters } from "../hooks/useCharacters";
import { usePersonas } from "../hooks/usePersonas";
import { useChats } from "../hooks/useChats";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { usePosts, useToggleLike, useAddComment } from "../hooks/usePosts";
import { Heart, MessageCircle, Send, Loader, Hash, Camera, Rss } from "lucide-react";
import type { PostRead } from "../types/post";
import type { CharacterRead } from "../types/character";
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
  character: CharacterRead;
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
      <p className="mt-3 text-xs text-zinc-500">
        Para comentar necesitas haber chateado con {character.name}. Empieza un chat desde su ficha en Explorar.
      </p>
    );
  }
  const inputId = `comment-${character.id}`;
  return (
    <div className="mt-3">
      <div className="flex items-center gap-2">
        <div className="w-7 h-7 rounded-full bg-zinc-800 overflow-hidden shrink-0">
          {persona.avatar_url ? <img src={getImageUrl(persona.avatar_url)!} className="w-full h-full object-cover" alt="" /> : null}
        </div>
        <div className={`flex-1 flex items-center px-3 py-1 ${network === "twitter" ? "bg-zinc-900 rounded-full" : "border-b border-zinc-800"}`}>
          <label htmlFor={inputId} className="sr-only">Comentario como {persona.name}</label>
          <input
            id={inputId}
            autoFocus
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && onSubmit()}
            placeholder={`Comentar como ${persona.name}…`}
            className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 outline-none py-1"
          />
          <button
            type="button"
            onClick={onSubmit}
            disabled={!text.trim() || isPending}
            aria-label="Publicar comentario"
            className="text-bronze-light disabled:opacity-50"
          >
            {isPending ? <Loader size={14} className="animate-spin" /> : <Send size={14} />}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}

// ── Estilos ─────────────────────────────────────────────────────────────────

interface SkinProps {
  post: PostRead;
  character: CharacterRead;
  onLike: (liked: boolean) => void;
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
        <div className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 shrink-0">
          {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-zinc-500">{character.name.charAt(0)}</div>}
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 truncate">
            <span className="font-bold text-sm truncate">{character.name}</span>
            <span className="text-zinc-500 text-sm truncate">{handle}</span>
            <span className="text-zinc-500 text-sm">·</span>
            <span className="text-zinc-500 text-sm whitespace-nowrap">{timeAgo(post.created_at)}</span>
          </div>

          <p className="mt-1 text-[15px] leading-snug whitespace-pre-wrap">{post.content}</p>

          <div className="flex items-center gap-8 mt-3 text-zinc-500">
            <button
              type="button"
              onClick={() => setShowInput(!showInput)}
              aria-expanded={showInput}
              className="flex items-center gap-2 hover:text-blue-400 transition-colors group"
            >
              <span className="p-1.5 rounded-full group-hover:bg-blue-400/10"><MessageCircle size={16} /></span>
              <span className="text-xs">{post.comment_count > 0 ? post.comment_count : ""}</span>
              <span className="sr-only">Comentar</span>
            </button>
            <button
              type="button"
              onClick={() => onLike(post.user_has_liked)}
              aria-pressed={post.user_has_liked}
              className={`flex items-center gap-2 transition-colors group ${post.user_has_liked ? "text-pink-500" : "hover:text-pink-500"}`}
            >
              <span className="p-1.5 rounded-full group-hover:bg-pink-500/10">
                <Heart size={16} className={post.user_has_liked ? "fill-current" : ""} />
              </span>
              <span className="text-xs">{post.like_count > 0 ? post.like_count : ""}</span>
              <span className="sr-only">Me gusta</span>
            </button>
          </div>

          {showInput && <CommentBox {...comment} character={character} network="twitter" />}
        </div>
      </div>
    </article>
  );
}

function InstagramSkin({ post, character, onLike, showInput, setShowInput, comment }: SkinProps) {
  const avatarUrl = getImageUrl(character.avatar_url);

  return (
    <article className="bg-black text-white pb-4 border-b border-zinc-900">
      <div className="flex items-center gap-2 p-3">
        <div className="w-8 h-8 rounded-full p-[2px] bg-gradient-to-tr from-yellow-400 to-fuchsia-600">
          <div className="w-full h-full rounded-full border-2 border-black overflow-hidden bg-zinc-800">
            {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xs">{character.name.charAt(0)}</div>}
          </div>
        </div>
        <span className="font-semibold text-sm">{character.name}</span>
      </div>

      <div className="w-full aspect-square bg-zinc-900">
        {avatarUrl ? (
          <img src={avatarUrl} alt={character.name} className="w-full h-full object-cover opacity-80" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-950 flex items-center justify-center font-display text-4xl text-zinc-700">
            {character.name}
          </div>
        )}
      </div>

      <div className="p-3">
        <div className="flex items-center gap-4 mb-2">
          <button
            type="button"
            onClick={() => onLike(post.user_has_liked)}
            aria-pressed={post.user_has_liked}
            aria-label="Me gusta"
            className={post.user_has_liked ? "text-red-500" : "text-white"}
          >
            <Heart size={24} className={post.user_has_liked ? "fill-current" : ""} />
          </button>
          <button type="button" onClick={() => setShowInput(!showInput)} aria-expanded={showInput} aria-label="Comentar">
            <MessageCircle size={24} className={showInput ? "fill-current" : ""} />
          </button>
        </div>

        <div className="font-semibold text-sm mb-1">
          {post.like_count} me gusta
        </div>

        <div className="text-sm">
          <span className="font-semibold mr-2">{character.name}</span>
          <span className="whitespace-pre-wrap">{post.content}</span>
        </div>

        <div className="text-zinc-500 text-xs mt-1 uppercase tracking-wide">{timeAgo(post.created_at)}</div>

        {showInput && <CommentBox {...comment} character={character} network="instagram" />}
      </div>
    </article>
  );
}

// ── Publicación ─────────────────────────────────────────────────────────────

function FeedEntry({ post, character, network, persona }: { post: PostRead; character: CharacterRead; network: Network; persona: PersonaRead | undefined }) {
  const [showInput, setShowInput] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const { items: chats } = useChats({
    characterId: character.id, personaId: persona?.id, pageSize: 1, enabled: showInput && !!persona,
  });
  const currentChat = chats[0];

  const toggleLike = useToggleLike(post.id, character.id);
  const addComment = useAddComment(post.id, character.id);

  const handleComment = () => {
    if (!text.trim() || !persona || !currentChat) return;
    setError(null);
    addComment.mutate(
      { content: text.trim(), persona_id: persona.id, chat_id: currentChat.id },
      {
        onSuccess: () => { setText(""); setShowInput(false); },
        onError: (e) => setError(errorMessage(e)),
      },
    );
  };

  const props: SkinProps = {
    post,
    character,
    onLike: toggleLike.mutate,
    showInput,
    setShowInput,
    comment: { persona, hasChat: !!currentChat, text, setText, onSubmit: handleComment, isPending: addComment.isPending, error },
  };

  return network === "twitter" ? <TwitterSkin {...props} /> : <InstagramSkin {...props} />;
}

function CharacterFeedSection({ character, network, persona }: { character: CharacterRead; network: Network; persona: PersonaRead | undefined }) {
  const { data: posts = [], isLoading } = usePosts(character.id);
  if (isLoading || posts.length === 0) return null;
  return (
    <>
      {posts.map((post) => (
        <FeedEntry key={post.id} post={post} character={character} network={network} persona={persona} />
      ))}
    </>
  );
}

// ── Página ──────────────────────────────────────────────────────────────────

const NETWORKS: { value: Network; label: string; icon: typeof Hash }[] = [
  { value: "twitter", label: "Hilo", icon: Hash },
  { value: "instagram", label: "Galería", icon: Camera },
];

export default function Feed() {
  const [network, setNetwork] = useState<Network>("twitter");
  const { items: characters, isLoading: charsLoading, hasMore, isLoadingMore, loadMore } = useCharacters();
  const publicChars = characters.filter((c) => c.visibility === "public" || c.visibility === "unlisted");
  const { data: personas = [] } = usePersonas();
  const persona = personas.find((p) => p.is_default) || personas[0];

  return (
    <div className="animate-in fade-in duration-500 p-6 md:p-10 pb-16">
      <div className="mx-auto w-full max-w-xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="flex items-center gap-3 font-display text-3xl text-warm">
              <Rss className="text-bronze" size={26} aria-hidden="true" />
              Feed
            </h1>
            <p className="mt-2 font-body text-sm text-muted">
              Lo que publican los personajes. Comenta y te responderán sin salir de su papel.
            </p>
          </div>

          <div role="radiogroup" aria-label="Estilo del feed" className="flex gap-1 rounded-md border border-white/10 bg-surface p-1">
            {NETWORKS.map(({ value, label, icon: Icon }) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={network === value}
                onClick={() => setNetwork(value)}
                className={`flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                  network === value ? "bg-bronze text-base" : "text-muted hover:text-warm"
                }`}
              >
                <Icon size={14} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </header>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-black">
          {charsLoading ? (
            <div className="flex justify-center py-20">
              <Loader size={24} className="animate-spin text-zinc-500" aria-label="Cargando" />
            </div>
          ) : publicChars.length === 0 && !hasMore ? (
            <p className="py-24 text-center text-sm text-zinc-500">Todavía no hay publicaciones.</p>
          ) : (
            publicChars.map((char) => (
              <CharacterFeedSection key={char.id} character={char} network={network} persona={persona} />
            ))
          )}
        </div>
        <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="pt-6" />
      </div>
    </div>
  );
}
