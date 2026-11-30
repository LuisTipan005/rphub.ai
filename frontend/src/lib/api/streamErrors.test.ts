import { describe, expect, it } from 'vitest';
import {
  StreamRequestError,
  ensureStreamOpened,
  streamErrorMessage,
  streamEventErrorMessage,
} from './streamErrors';

const sse = () => new Response('', { status: 200, headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('ensureStreamOpened', () => {
  it('acepta una respuesta SSE correcta', async () => {
    await expect(ensureStreamOpened(sse())).resolves.toBeUndefined();
  });

  it('con 429 lanza el mensaje del backend y conserva el status', async () => {
    const response = json(429, { error: { code: 'RATE_LIMITED', message: 'Demasiadas peticiones. Espera 30 s.' } });

    const error = await ensureStreamOpened(response).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(StreamRequestError);
    expect(error).toMatchObject({ status: 429, message: 'Demasiadas peticiones. Espera 30 s.' });
  });

  it('si el error no trae JSON usa un mensaje genérico', async () => {
    const response = new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
    await expect(ensureStreamOpened(response)).rejects.toMatchObject({
      status: 502,
      message: 'No se pudo enviar el mensaje. Inténtalo de nuevo.',
    });
  });

  it('rechaza un 200 que no es un stream SSE', async () => {
    await expect(ensureStreamOpened(json(200, { ok: true }))).rejects.toBeInstanceOf(StreamRequestError);
  });
});

describe('streamErrorMessage', () => {
  it('muestra el mensaje del servidor si lo hay', () => {
    expect(streamErrorMessage(new StreamRequestError('Chat no encontrado', 404))).toBe('Chat no encontrado');
  });

  it('para errores de red no expone detalles técnicos', () => {
    expect(streamErrorMessage(new TypeError('Failed to fetch'))).toBe(
      'Se perdió la conexión con el servidor. Inténtalo de nuevo.',
    );
  });
});

describe('streamEventErrorMessage', () => {
  it('usa el texto del evento de error del backend', () => {
    expect(streamEventErrorMessage({ content: 'El modelo tardó demasiado.' })).toBe('El modelo tardó demasiado.');
  });

  it.each([{}, { content: '' }, { content: '   ' }, { content: 42 }])('cae al mensaje genérico con %j', (data) => {
    expect(streamEventErrorMessage(data)).toBe('No se pudo generar la respuesta. Inténtalo de nuevo.');
  });
});
