// Errores de las peticiones SSE (enviar mensaje, swipe).
// Si el backend responde con un error HTTP en vez de abrir el stream (por ejemplo,
// 429 por rate limiting), leemos su mensaje {"error": {"message": ...}} para mostrarlo.

export class StreamRequestError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'StreamRequestError';
    this.status = status;
  }
}

/** Para usar como `onopen` de fetchEventSource. */
export async function ensureStreamOpened(response: Response): Promise<void> {
  const contentType = response.headers.get('content-type') ?? '';
  if (response.ok && contentType.includes('text/event-stream')) return;

  let message = 'No se pudo enviar el mensaje. Inténtalo de nuevo.';
  try {
    const body = await response.json();
    if (typeof body?.error?.message === 'string') message = body.error.message;
  } catch {
    // respuesta sin JSON: mantenemos el mensaje genérico
  }
  throw new StreamRequestError(message, response.status);
}

const GENERIC_GENERATION_ERROR = 'No se pudo generar la respuesta. Inténtalo de nuevo.';

/**
 * Mensaje de un evento `{"type": "error", "content": ...}` que el backend envía
 * dentro del stream cuando el modelo falla a mitad de la respuesta.
 */
export function streamEventErrorMessage(data: { content?: unknown }): string {
  return typeof data.content === 'string' && data.content.trim() ? data.content : GENERIC_GENERATION_ERROR;
}

/** Texto para mostrar al usuario a partir de cualquier error del stream. */
export function streamErrorMessage(err: unknown): string {
  if (err instanceof StreamRequestError) return err.message;
  return 'Se perdió la conexión con el servidor. Inténtalo de nuevo.';
}
