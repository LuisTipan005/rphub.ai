/**
 * La personalidad es lo único del personaje que el modelo lee para hablar como él:
 * si es muy corta, responde de forma genérica.
 */
export const MIN_PERSONALITY_LENGTH = 80;

export function personalityHint(personality: string): string | null {
  const length = personality.trim().length;
  if (length >= MIN_PERSONALITY_LENGTH) return null;
  const lead = length === 0 ? 'Sin personalidad' : 'Personalidad muy corta';
  return `${lead}, el personaje responderá de forma genérica. Cuenta cómo habla, qué quiere y cómo reacciona.`;
}
