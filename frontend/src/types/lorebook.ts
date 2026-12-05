import type { components } from "./api";

export type LorebookEditorEntry = components["schemas"]["LorebookEditorEntry"];
export type LorebookEditorSave = LorebookCreate & {
  entries: LorebookEditorEntry[];
  character_links?: Record<string, boolean>;
};
export type LorebookPreviewRequest = components["schemas"]["LorebookPreviewRequest"];
export type LorebookTrace = components["schemas"]["LorebookTrace"];

export type LorebookRead = components["schemas"]["LorebookRead"];
export type LorebookCreate = components["schemas"]["LorebookCreate"];
export type LorebookEntryRead = components["schemas"]["LorebookEntryRead"];
export type LorebookEntryCreate = components["schemas"]["LorebookEntryCreate"];
export type LorebookEntryUpdate = components["schemas"]["LorebookEntryUpdate"];
export type LorebookUpdate = components["schemas"]["LorebookUpdate"];
export type Visibility = components["schemas"]["VisibilityEnum"];

export const VISIBILITY_OPTIONS: { value: Visibility; label: string; short: string }[] = [
  { value: 'private', label: 'Privado (Solo tú)', short: 'Privado' },
  { value: 'unlisted', label: 'Oculto (Usable con su enlace, no aparece en listados)', short: 'Oculto' },
  { value: 'public', label: 'Público (Otros pueden encontrarlo y usarlo)', short: 'Público' },
];

