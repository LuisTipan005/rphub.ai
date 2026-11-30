import { useState } from "react";
import { Link } from "react-router-dom";
import { useCharacters } from "../hooks/useCharacters";
import { usePersonas } from "../hooks/usePersonas";
import { useChats } from "../hooks/useChats";
import { LoadMoreButton } from "../components/LoadMoreButton";
import { usePosts, useToggleLike, useAddComment } from "../hooks/usePosts";
import { Heart, MessageCircle, Send, Loader, Hash, Camera, Plus, Battery, Wifi, Signal, MoreHorizontal, Bookmark } from "lucide-react";
import type { PostRead } from "../types/post";
import type { CharacterRead } from "../types/character";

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
  if (minutes < 60) return `${minutes}m`;
  if (hours < 24) return `${hours}h`;
  return `${days}d`;
}

// ── Skins ────────────────────────────────────────────────────────
function TwitterSkin({ post, character, onLike, showInput, setShowInput, text, setText, isPending, handleComment, activePersona }: any) {
  const avatarUrl = getImageUrl(character.avatar_url);
  const handleStr = `@${character.name.toLowerCase().replace(/\s+/g, '_')}`;

  return (
    <div className="p-4 border-b border-white/10 bg-black text-white hover:bg-white/[0.02] transition-colors">
      <div className="flex gap-3">
        <Link to="/characters" className="w-10 h-10 rounded-full overflow-hidden bg-zinc-800 shrink-0">
          {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-zinc-500">{character.name.charAt(0)}</div>}
        </Link>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 truncate">
              <span className="font-bold text-sm truncate">{character.name}</span>
              <span className="text-zinc-500 text-sm truncate">{handleStr}</span>
              <span className="text-zinc-500 text-sm">·</span>
              <span className="text-zinc-500 text-sm whitespace-nowrap">{timeAgo(post.created_at)}</span>
            </div>
            <button className="text-zinc-500 hover:text-blue-400"><MoreHorizontal size={16} /></button>
          </div>
          
          <p className="mt-1 text-[15px] leading-snug whitespace-pre-wrap">{post.content}</p>

          <div className="flex items-center justify-between mt-3 text-zinc-500 max-w-md pr-4">
            <button onClick={() => setShowInput(!showInput)} className="flex items-center gap-2 hover:text-blue-400 transition-colors group">
              <div className="p-1.5 rounded-full group-hover:bg-blue-400/10"><MessageCircle size={16} /></div>
              <span className="text-xs">{post.comment_count > 0 ? post.comment_count : ''}</span>
            </button>
            <button className="flex items-center gap-2 hover:text-green-400 transition-colors group">
              <div className="p-1.5 rounded-full group-hover:bg-green-400/10"><Hash size={16} /></div>
            </button>
            <button onClick={() => onLike(post.user_has_liked)} className={`flex items-center gap-2 transition-colors group ${post.user_has_liked ? 'text-pink-500' : 'hover:text-pink-500'}`}>
              <div className="p-1.5 rounded-full group-hover:bg-pink-500/10">
                <Heart size={16} className={post.user_has_liked ? 'fill-current' : ''} />
              </div>
              <span className="text-xs">{post.like_count > 0 ? post.like_count : ''}</span>
            </button>
            <button className="flex items-center gap-2 hover:text-blue-400 transition-colors group">
              <div className="p-1.5 rounded-full group-hover:bg-blue-400/10"><Signal size={16} /></div>
            </button>
          </div>

          {/* Comment Input */}
          {showInput && activePersona && (
            <div className="mt-3 flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-zinc-800 overflow-hidden shrink-0">
                {activePersona.avatar_url ? <img src={getImageUrl(activePersona.avatar_url)!} className="w-full h-full object-cover" alt="" /> : null}
              </div>
              <div className="flex-1 bg-zinc-900 rounded-full flex items-center px-3 py-1">
                <input value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleComment()} placeholder="Post your reply" className="flex-1 bg-transparent text-sm text-white placeholder-zinc-500 outline-none py-1" />
                <button onClick={handleComment} disabled={!text.trim() || isPending} className="text-blue-400 disabled:opacity-50">
                  {isPending ? <Loader size={14} className="animate-spin" /> : <Send size={14} />}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function InstagramSkin({ post, character, onLike, showInput, setShowInput, text, setText, isPending, handleComment, activePersona }: any) {
  const avatarUrl = getImageUrl(character.avatar_url);

  return (
    <div className="bg-black text-white pb-4 border-b border-zinc-900">
      {/* Header */}
      <div className="flex items-center justify-between p-3">
        <Link to="/characters" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-full p-[2px] bg-gradient-to-tr from-yellow-400 to-fuchsia-600">
            <div className="w-full h-full rounded-full border-2 border-black overflow-hidden bg-zinc-800">
              {avatarUrl ? <img src={avatarUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-xs">{character.name.charAt(0)}</div>}
            </div>
          </div>
          <span className="font-semibold text-sm">{character.name}</span>
        </Link>
        <button><MoreHorizontal size={20} /></button>
      </div>

      {/* "Image" Area */}
      <div className="w-full aspect-square bg-zinc-900 relative">
        {avatarUrl ? (
          <img src={avatarUrl} alt="" className="w-full h-full object-cover opacity-80" />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-950 flex items-center justify-center font-display text-4xl text-zinc-700">
            {character.name}
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="p-3">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-4">
            <button onClick={() => onLike(post.user_has_liked)} className={post.user_has_liked ? 'text-red-500' : 'text-white'}>
              <Heart size={24} className={post.user_has_liked ? 'fill-current' : ''} />
            </button>
            <button onClick={() => setShowInput(!showInput)}>
              <MessageCircle size={24} className={showInput ? 'fill-current' : ''} />
            </button>
            <Send size={24} />
          </div>
          <Bookmark size={24} />
        </div>
        
        <div className="font-semibold text-sm mb-1">{post.like_count} likes</div>
        
        {/* Caption */}
        <div className="text-sm">
          <span className="font-semibold mr-2">{character.name}</span>
          <span className="whitespace-pre-wrap">{post.content}</span>
        </div>
        
        <div className="text-zinc-500 text-xs mt-1 uppercase tracking-wide">
          {timeAgo(post.created_at)}
        </div>

        {/* Comment Input */}
        {showInput && activePersona && (
          <div className="mt-3 flex items-center gap-3">
            <div className="w-7 h-7 rounded-full bg-zinc-800 overflow-hidden shrink-0">
              {activePersona.avatar_url ? <img src={getImageUrl(activePersona.avatar_url)!} className="w-full h-full object-cover" alt="" /> : null}
            </div>
            <div className="flex-1 flex items-center border-b border-zinc-800 pb-1">
              <input autoFocus value={text} onChange={e => setText(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleComment()} placeholder="Add a comment..." className="flex-1 bg-transparent text-sm outline-none" />
              <button onClick={handleComment} disabled={!text.trim() || isPending} className="text-blue-500 font-semibold text-sm disabled:opacity-50">
                {isPending ? '...' : 'Post'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── FeedEntry Component ───────────────────────────────────────────────────
function FeedEntry({ post, character, network }: { post: PostRead; character: CharacterRead; network: 'twitter' | 'instagram' }) {
  const [showInput, setShowInput] = useState(false);
  const [text, setText] = useState("");
  const { data: personas = [] } = usePersonas();
  const activePersona = personas.find(p => p.is_default) || personas[0];
  const { items: chats } = useChats({
    characterId: character.id, personaId: activePersona?.id, pageSize: 1, enabled: !!activePersona,
  });
  const currentChat = chats[0];
  
  const toggleLike = useToggleLike(post.id, character.id);
  const addComment = useAddComment(post.id, character.id);

  const handleComment = () => {
    if (!text.trim() || !activePersona) return;
    addComment.mutate({ 
      content: text.trim(), 
      persona_id: activePersona.id,
      chat_id: currentChat?.id || "00000000-0000-0000-0000-000000000000",
    }, {
      onSuccess: () => { setText(""); setShowInput(false); },
    });
  };

  const props = { post, character, onLike: toggleLike.mutate, showInput, setShowInput, text, setText, isPending: addComment.isPending, handleComment, activePersona };

  return network === 'twitter' ? <TwitterSkin {...props} /> : <InstagramSkin {...props} />;
}

// ── CharacterFeedSection ──────────────────────────────────────────────────
function CharacterFeedSection({ character, network }: { character: CharacterRead, network: 'twitter' | 'instagram' }) {
  const { data: posts = [], isLoading } = usePosts(character.id);
  if (isLoading || posts.length === 0) return null;
  return (
    <>
      {posts.map((post) => (
        <FeedEntry key={post.id} post={post} character={character} network={network} />
      ))}
    </>
  );
}

// ── Main Feed page (Mockup) ────────────────────────────────────────────────
export default function Feed() {
  const [network, setNetwork] = useState<'twitter' | 'instagram'>('twitter');
  const { items: characters, isLoading: charsLoading, hasMore, isLoadingMore, loadMore } = useCharacters();
  const publicChars = characters.filter(c => c.visibility === "public" || c.visibility === "unlisted");

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center py-10">
      
      {/* Phone Mockup Container */}
      <div className="relative w-full max-w-sm h-[800px] bg-black rounded-[3rem] border-8 border-slate-800 overflow-hidden shadow-2xl shadow-black/50 ring-1 ring-white/10 flex flex-col">
        
        {/* Notch Area */}
        <div className="absolute top-0 inset-x-0 h-6 bg-transparent z-50 flex justify-center pointer-events-none">
          <div className="w-32 h-6 bg-slate-800 rounded-b-2xl"></div>
        </div>

        {/* Status Bar */}
        <div className="absolute top-0 inset-x-0 h-10 px-6 flex justify-between items-center z-40 text-xs font-semibold pointer-events-none">
          <span className="text-white mt-1">9:41</span>
          <div className="flex items-center gap-1.5 mt-1 text-white">
            <Signal size={14} />
            <Wifi size={14} />
            <Battery size={16} />
          </div>
        </div>

        {/* App Header */}
        <div className={`pt-12 pb-3 px-4 flex items-center justify-center border-b ${network === 'twitter' ? 'border-white/10' : 'border-zinc-900'} z-30 bg-black/90 backdrop-blur-md sticky top-0`}>
          {network === 'twitter' ? (
            <Hash size={24} className="text-white fill-current" />
          ) : (
            <div className="font-display text-xl tracking-wider text-white">Instagram</div>
          )}
        </div>

        {/* Scrollable Feed */}
        <div className="flex-1 overflow-y-auto scrollbar-hide pb-20 relative bg-black">
          {charsLoading ? (
            <div className="flex justify-center py-20">
              <Loader size={24} className="animate-spin text-zinc-500" />
            </div>
          ) : publicChars.length === 0 && !hasMore ? (
            <div className="text-center py-24 text-zinc-600">No posts yet</div>
          ) : (
            <>
              {publicChars.map((char) => (
                <CharacterFeedSection key={char.id} character={char} network={network} />
              ))}
              <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="py-6" />
            </>
          )}
        </div>

        {/* FAB (Generar Post) */}
        <button className="absolute bottom-20 right-4 w-12 h-12 bg-blue-500 hover:bg-blue-600 rounded-full shadow-lg flex items-center justify-center text-white transition-transform active:scale-95 z-40">
          <Plus size={24} />
        </button>

        {/* Bottom Navigation Dock */}
        <div className="absolute bottom-0 inset-x-0 h-16 bg-black border-t border-zinc-900 flex justify-around items-center px-4 z-40">
          <button 
            onClick={() => setNetwork('twitter')} 
            className={`p-3 rounded-full transition-colors ${network === 'twitter' ? 'text-white' : 'text-zinc-600 hover:text-zinc-400'}`}
          >
            <Hash size={24} className={network === 'twitter' ? 'fill-current' : ''} />
          </button>
          <button 
            onClick={() => setNetwork('instagram')} 
            className={`p-3 rounded-full transition-colors ${network === 'instagram' ? 'text-white' : 'text-zinc-600 hover:text-zinc-400'}`}
          >
            <Camera size={24} className={network === 'instagram' ? 'stroke-[2px]' : ''} />
          </button>
        </div>

      </div>
    </div>
  );
}
