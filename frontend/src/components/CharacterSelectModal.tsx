import { useState } from 'react';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { LoadMoreButton } from './LoadMoreButton';
import { X, Users, Loader, Play } from 'lucide-react';
import { useCharacters } from '../hooks/useCharacters';

interface CharacterSelectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (characterId: string) => void;
}

const getImageUrl = (url: string | null | undefined) => {
  if (!url) return null;
  if (url.startsWith('http')) return url;
  return `${import.meta.env.VITE_API_URL}${url}`;
};

export function CharacterSelectModal({ isOpen, onClose, onSelect }: CharacterSelectModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  // La búsqueda la hace el servidor: así encuentra también personajes que no están en la primera página
  const debouncedQuery = useDebouncedValue(searchQuery);
  const { items: filteredCharacters, isLoading, hasMore, isLoadingMore, loadMore } = useCharacters({
    q: debouncedQuery, enabled: isOpen,
  });

  if (!isOpen) return null;

  const handleSelectCharacter = (characterId: string) => {
    onSelect(characterId);
  };


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#12100E]/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-[#1C1815] border border-white/10 rounded-card shadow-2xl w-full max-w-2xl flex flex-col animate-in zoom-in-95 duration-200 max-h-[80vh]">
        <div className="flex items-center justify-between p-6 border-b border-white/5 shrink-0">
          <div>
            <h2 className="text-xl font-display text-[#E8E1D3]">Selecciona un Personaje</h2>
            <p className="text-[#A89F8C] font-body text-sm mt-1">¿Con quién quieres jugar esta misión?</p>
          </div>
          <button onClick={onClose} className="text-muted hover:text-warm transition-colors disabled:opacity-50">
            <X size={20} />
          </button>
        </div>

        <div className="p-4 border-b border-white/5 shrink-0">
           <input
            type="text"
            placeholder="Buscar personajes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-[#12100E] border border-white/10 rounded px-4 py-3 font-body text-sm text-[#E8E1D3] placeholder:text-[#A89F8C]/50 focus:border-[#8B6F47] outline-none"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
          {isLoading ? (
            <div className="flex justify-center items-center h-32">
              <Loader size={24} className="animate-spin text-[#8B6F47]" />
            </div>
          ) : filteredCharacters.length === 0 ? (
            <div className="text-center py-12 text-[#A89F8C]">
              <Users size={32} className="mx-auto mb-3 opacity-50" />
              <p>No se encontraron personajes.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {filteredCharacters.map(char => (
                <button
                  key={char.id}
                  onClick={() => handleSelectCharacter(char.id)}
                  className="flex items-center gap-3 p-3 bg-[#252019] rounded-lg border border-white/5 hover:border-[#8B6F47]/50 hover:bg-[#8B6F47]/10 transition-all text-left group disabled:opacity-50 disabled:pointer-events-none"
                >
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-[#12100E] shrink-0 border border-white/10">
                    {char.avatar_url ? (
                      <img src={getImageUrl(char.avatar_url)!} alt={char.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[#A89F8C] font-display text-lg">
                        {char.name.charAt(0)}
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-[#E8E1D3] font-body text-sm font-semibold truncate group-hover:text-[#A6875C] transition-colors">{char.name}</h3>
                    <p className="text-[#A89F8C] text-xs truncate mt-0.5">{char.short_description || 'Sin descripción'}</p>
                  </div>
                  <Play size={16} className="text-[#8B6F47] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                </button>
              ))}
            </div>
          )}
          <LoadMoreButton hasMore={hasMore} isLoading={isLoadingMore} onClick={loadMore} className="pt-4" />
        </div>
      </div>
    </div>
  );
}
