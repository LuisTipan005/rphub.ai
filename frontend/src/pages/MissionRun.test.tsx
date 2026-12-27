import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from '../lib/api/client';
import { withQueryClient } from '../test/utils';
import ChatView from './ChatView';
import MissionRun from './MissionRun';

const chat = (scenarioId: string | null) => ({
  id: 'c1', user_id: 'u1', persona_id: 'p1', character_id: 'ch1', model: 'deepseek/deepseek-chat', temperature: 0.7,
  is_archived: false, scenario_id: scenarioId, current_objective: scenarioId ? 'Encender el faro.' : null,
  mission_status: scenarioId ? 'in_progress' : null, mission_completed_at: null,
});

/** Simula el backend: el chat pedido y listas vacías para lo demás. */
function serve(scenarioId: string | null, actions = {}) {
  return vi.spyOn(client, 'get').mockImplementation(async (url) => {
    if (url === '/missions/runs/c1') return { data: { actions } };
    if (url === '/chats/c1') return { data: chat(scenarioId) };
    return { data: [] };
  });
}

function Where() {
  const { pathname } = useLocation();
  return <p data-testid="where">{pathname}</p>;
}

function renderRoutes(initial: string) {
  const Wrapper = withQueryClient();
  render(
    <Wrapper>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route path="/chats/:chatId" element={<><ChatView /><Where /></>} />
          <Route path="/missions/runs/:chatId" element={<><MissionRun /><Where /></>} />
        </Routes>
      </MemoryRouter>
    </Wrapper>,
  );
}

// jsdom no trae ResizeObserver, que usa la lista de mensajes
vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });

afterEach(() => vi.restoreAllMocks());

describe('rutas del chat y de las partidas', () => {
  it('un chat normal abierto como partida pasa a su propia pantalla', async () => {
    serve(null);
    renderRoutes('/missions/runs/c1');
    await vi.waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/chats/c1'));
  });

  it('una partida abierta desde un enlace de chat va a la pantalla de partida', async () => {
    serve('s1');
    renderRoutes('/chats/c1');
    await vi.waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/missions/runs/c1'));
  });

  it('una partida se abre en su pantalla, con la misión y su objetivo, sin redirigir', async () => {
    serve('s1', { finish: { href: '/api/missions/runs/c1/complete', method: 'POST' } });
    renderRoutes('/missions/runs/c1');
    expect(await screen.findByRole('region', { name: 'Objetivo de la misión' })).toHaveTextContent('Encender el faro.');
    expect(screen.getByRole('link', { name: 'Volver a Mis partidas' })).toHaveAttribute('href', '/missions/runs');
    expect(await screen.findByRole('button', { name: 'Terminar misión' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Marcar objetivo como cumplido', hidden: true })).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('/missions/runs/c1');
  });
});
