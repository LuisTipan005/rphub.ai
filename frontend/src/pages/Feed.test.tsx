import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from '../lib/api/client';
import { useAuthStore } from '../store/authStore';
import { withQueryClient } from '../test/utils';
import type { FeedPost } from '../types/post';
import Feed from './Feed';

const post = (n: number, characterName: string, content = `Publicación ${n}`): FeedPost => ({
  id: `p${n}`,
  character_id: `c${n}`,
  post_type: 'status_update',
  content,
  created_at: '2026-06-01T12:00:00Z',
  like_count: 0,
  user_has_liked: false,
  comment_count: 0,
  character: { id: `c${n}`, name: characterName, avatar_url: null, visibility: 'public' },
});

/** Simula el backend: devuelve `posts` en /posts/feed y nada en el resto. */
function serve(posts: FeedPost[]) {
  return vi.spyOn(client, 'get').mockImplementation(async (url) => ({ data: url === '/posts/feed' ? posts : [] }));
}

function renderFeed(props: { mine?: boolean } = {}) {
  const Wrapper = withQueryClient();
  render(
    <Wrapper>
      <MemoryRouter>
        <Feed {...props} />
      </MemoryRouter>
    </Wrapper>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  useAuthStore.setState({ user: null });
});

describe('Feed', () => {
  it('carga las publicaciones de varios personajes con una sola petición', async () => {
    const get = serve([post(1, 'Faro'), post(2, 'Mar'), post(3, 'Isla')]);

    renderFeed();

    expect(await screen.findByText('Publicación 1')).toBeInTheDocument();
    expect(screen.getByText('Publicación 2')).toBeInTheDocument();
    expect(screen.getByText('Publicación 3')).toBeInTheDocument();
    // Antes: una petición de listado de personajes y otra por cada personaje
    const urls = get.mock.calls.map(([url]) => url);
    expect(urls.filter((url) => url === '/posts/feed')).toHaveLength(1);
    expect(urls.filter((url) => String(url).includes('/characters'))).toHaveLength(0);
  });

  it('en «Mis publicaciones» pide solo las de tus personajes', async () => {
    const get = serve([post(1, 'Faro')]);

    renderFeed({ mine: true });

    await screen.findByText('Publicación 1');
    expect(get).toHaveBeenCalledWith('/posts/feed', { params: { mine: true, limit: 50, offset: 0 } });
  });

  it('oculta las publicaciones con palabras silenciadas', async () => {
    useAuthStore.setState({
      user: { id: 'u1', email: 'ana@test.com', username: 'ana', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
    });
    localStorage.setItem('rphub.muted-words.u1', 'spoiler');
    serve([post(1, 'Faro', 'Esto es un spoiler'), post(2, 'Mar', 'Buenos días')]);

    renderFeed();

    expect(await screen.findByText('Buenos días')).toBeInTheDocument();
    expect(screen.queryByText('Esto es un spoiler')).not.toBeInTheDocument();
  });

  it('sigue el enlace de paginación del feed', async () => {
    const next = client.getUri({ url: '/posts/feed?limit=50&offset=75' });
    const get = vi.spyOn(client, 'get').mockImplementation(async (url) => {
      if (url === next) return { data: [post(99, 'Última')] };
      if (url === '/posts/feed') {
        return { data: [post(1, 'Primera')], headers: { link: '<?limit=50&offset=75>; rel="next"' } };
      }
      return { data: [] };
    });

    renderFeed();
    await userEvent.click(await screen.findByRole('button', { name: /cargar más/i }));
    expect(await screen.findByText('Publicación 99')).toBeInTheDocument();
    await waitFor(() => expect(get).toHaveBeenCalledWith(next));
    expect(screen.queryByRole('button', { name: /cargar más/i })).not.toBeInTheDocument();
  });

  it('avisa si no se pudieron cargar las publicaciones', async () => {
    vi.spyOn(client, 'get').mockImplementation(async (url) => {
      if (url === '/posts/feed') throw new Error('boom');
      return { data: [] };
    });

    renderFeed();

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudieron cargar');
  });
});

it('muestra solo las acciones anunciadas y sigue su URL y método', async () => {
  serve([
    { ...post(1, 'Faro'), actions: { like: { href: '/api/posts/p1/likes?from=feed', method: 'POST' } } },
    post(2, 'Brisa'),
  ]);
  const request = vi.spyOn(client, 'request').mockResolvedValue({ data: undefined });
  renderFeed();
  await screen.findByText('Publicación 2');
  const button = screen.getByRole('button', { name: 'Me gusta' });
  expect(screen.queryByRole('button', { name: 'Comentar' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Eliminar publicación' })).toBeNull();
  await userEvent.click(button);
  expect(request).toHaveBeenCalledWith({
    url: new URL('/api/posts/p1/likes?from=feed', client.getUri()).href, method: 'POST', data: undefined,
  });
});
