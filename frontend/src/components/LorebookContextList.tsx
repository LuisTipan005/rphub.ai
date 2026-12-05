import type { LorebookTrace } from '../types/lorebook';

function entryReason(entry: LorebookTrace): string {
  if (entry.mode === 'always') return 'Siempre activa';
  const offset = entry.message_offset ?? 0;
  const source = offset === 0 ? 'mensaje actual' : offset === 1 ? 'mensaje anterior' : `hace ${offset} mensajes`;
  return `Coincidió con «${entry.keyword}» · ${source}`;
}

export function LorebookContextList({ entries }: { entries: LorebookTrace[] }) {
  if (entries.length === 0) {
    return <p className="py-2 text-sm text-muted">Ninguna entrada se activó.</p>;
  }

  return (
    <ul className="space-y-2">
      {entries.map(entry => (
        <li key={entry.entry_id} className="flex flex-wrap justify-between gap-2 rounded-lg border border-white/10 bg-base px-3 py-2">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-foreground">{entry.title}</p>
            <p className="break-words text-xs text-muted">{entry.lorebook_name} · {entryReason(entry)}</p>
          </div>
          <span className={`text-xs ${entry.outcome === 'included' ? 'text-success' : 'text-primary'}`}>
            {entry.outcome === 'included' ? 'Incluida' : 'Omitida por espacio'}
          </span>
        </li>
      ))}
    </ul>
  );
}
