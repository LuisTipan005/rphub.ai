import { Loader2 } from "lucide-react";

interface LoadMoreButtonProps {
  hasMore: boolean;
  isLoading: boolean;
  onClick: () => void;
  className?: string;
}

/** Botón para pedir la página siguiente de un listado. No se muestra si no hay más. */
export function LoadMoreButton({ hasMore, isLoading, onClick, className = "" }: LoadMoreButtonProps) {
  if (!hasMore) return null;
  return (
    <div className={`flex justify-center ${className}`}>
      <button
        type="button"
        onClick={onClick}
        disabled={isLoading}
        className="inline-flex items-center gap-2 px-5 py-2 rounded-[4px] border border-white/10 font-body text-sm text-[#A6875C] transition-colors hover:border-[#8B6F47]/40 hover:text-[#E8E1D3] disabled:opacity-60"
      >
        {isLoading && <Loader2 size={14} className="animate-spin" />}
        {isLoading ? "Cargando…" : "Cargar más"}
      </button>
    </div>
  );
}
