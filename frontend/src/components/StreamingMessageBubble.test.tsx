import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../store/authStore';
import { StreamingMessageBubble } from './StreamingMessageBubble';

// --- Simulación de fetchEventSource -------------------------------------------------
// Reproduce lo esencial de la librería: onopen con la respuesta HTTP, un onmessage por
// evento y onclose al terminar. Si algo lanza, llama a onerror; si onerror relanza,
// la promesa se rechaza (igual que la librería real).
type Script = { response: Response; events?: object[]; failWith?: Error };
let script: Script;
const fetchEventSource = vi.fn();

vi.mock('@microsoft/fetch-event-source', () => ({
  fetchEventSource: (...args: unknown[]) => fetchEventSource(...args),
}));

beforeEach(() => {
  fetchEventSource.mockImplementation(async (_url: string, options: {
    onopen: (r: Response) => Promise<void>;
    onmessage: (ev: { data: string }) => void;
    onclose: () => void;
    onerror: (err: unknown) => void;
  }) => {
    try {
      await options.onopen(script.response);
      if (script.failWith) throw script.failWith;
      for (const event of script.events ?? []) options.onmessage({ data: JSON.stringify(event) });
      options.onclose();
    } catch (err) {
      options.onerror(err);
    }
  });
  // Token con caducidad lejana: el componente no intenta renovarlo
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));
  useAuthStore.setState({ accessToken: `x.${payload}.y` });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

const sseOk = () => new Response('', { status: 200, headers: { 'content-type': 'text/event-stream' } });

function renderBubble() {
  const props = {
    chatId: 'chat-1',
    userText: 'Hola, faro',
    characterName: 'Guía',
    onUserMessageCreated: vi.fn(),
    onAssistantMessageCreated: vi.fn(),
    onDone: vi.fn(),
    onRefetch: vi.fn(),
    onError: vi.fn(),
  };
  const view = render(<StreamingMessageBubble {...props} />);
  return { ...props, ...view };
}

describe('StreamingMessageBubble', () => {
  it('envía el mensaje y va mostrando los fragmentos', async () => {
    script = {
      response: sseOk(),
      events: [
        { type: 'user_msg', message: { id: 'm1' } },
        { type: 'chunk', content: 'La luz ' },
        { type: 'chunk', content: 'del faro gira.\n\n> *El viento arrecia.*\n\n- **Suelta el ancla**' },
      ],
    };
    const props = renderBubble();

    expect(await screen.findByText('La luz del faro gira.')).toBeInTheDocument();
    expect(screen.getByText('El viento arrecia.').closest('blockquote')).not.toBeNull();
    expect(screen.getByText('El viento arrecia.').tagName).toBe('EM');
    expect(screen.getByRole('listitem')).toContainElement(screen.getByText('Suelta el ancla', { selector: 'strong' }));

    expect(props.onUserMessageCreated).toHaveBeenCalledWith({ id: 'm1' });
    const [url, options] = fetchEventSource.mock.calls[0];
    expect(url).toBe('http://api.test/api/chats/chat-1/messages');
    expect(JSON.parse(options.body)).toEqual({ content: 'Hola, faro' });
    expect(options.headers.Authorization).toMatch(/^Bearer x\./);
    expect(props.onDone).toHaveBeenCalled();
    expect(props.onRefetch).toHaveBeenCalled();
    expect(props.onError).not.toHaveBeenCalled();
  });

  it('entrega el mensaje final del asistente', async () => {
    script = { response: sseOk(), events: [{ type: 'chunk', content: 'Hola' }, { type: 'assistant_msg', message: { id: 'a1' } }] };
    const props = renderBubble();

    await waitFor(() => expect(props.onAssistantMessageCreated).toHaveBeenCalledWith({ id: 'a1' }));
  });

  it('con 429 muestra el mensaje del límite de peticiones', async () => {
    script = {
      response: new Response(
        JSON.stringify({ error: { code: 'RATE_LIMITED', message: 'Has enviado demasiados mensajes. Espera un minuto.' } }),
        { status: 429, headers: { 'content-type': 'application/json' } },
      ),
    };
    const props = renderBubble();

    await waitFor(() =>
      expect(props.onError).toHaveBeenCalledWith('Has enviado demasiados mensajes. Espera un minuto.'),
    );
    expect(props.onDone).toHaveBeenCalled();
  });

  it('si el modelo falla a mitad de respuesta, avisa con el mensaje del backend', async () => {
    script = {
      response: sseOk(),
      events: [
        { type: 'chunk', content: 'La luz' },
        { type: 'error', content: 'No se pudo generar la respuesta. Inténtalo de nuevo.' },
      ],
    };
    const props = renderBubble();

    await waitFor(() =>
      expect(props.onError).toHaveBeenCalledWith('No se pudo generar la respuesta. Inténtalo de nuevo.'),
    );
    expect(props.onRefetch).toHaveBeenCalled(); // recarga el mensaje guardado como fallido
  });

  it('si se corta la conexión, muestra un mensaje sin detalles técnicos', async () => {
    script = { response: sseOk(), failWith: new TypeError('Failed to fetch') };
    const props = renderBubble();

    await waitFor(() =>
      expect(props.onError).toHaveBeenCalledWith('Se perdió la conexión con el servidor. Inténtalo de nuevo.'),
    );
  });

  it('al desmontarse cancela el stream y no avisa de ningún error', async () => {
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => { started = resolve; });
    fetchEventSource.mockImplementation((_url: string, options: { signal: AbortSignal; onerror: (e: unknown) => void }) =>
      new Promise((_resolve, reject) => {
        started();
        options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      }),
    );
    script = { response: sseOk() };
    const props = renderBubble();
    await startedPromise;

    props.unmount();
    await new Promise((r) => setTimeout(r, 10));

    expect(fetchEventSource.mock.calls[0][1].signal.aborted).toBe(true);
    expect(props.onError).not.toHaveBeenCalled();
  });
});
