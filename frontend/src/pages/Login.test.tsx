import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { client } from '../lib/api/client';
import { useAuthStore } from '../store/authStore';
import { apiError, httpError } from '../test/utils';
import Login from './Login';

const user = { id: 'u1', email: 'ana@test.com', username: 'ana' };

function renderLogin() {
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/characters" element={<p>Catálogo de personajes</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function openForm(mode: 'login' | 'register') {
  const name = mode === 'login' ? 'Iniciar Sesión' : 'Registrarse';
  await userEvent.click(screen.getAllByRole('button', { name })[0]);
}

async function fillLogin(email = 'ana@test.com', password = 'secreto-123') {
  await userEvent.type(screen.getByLabelText('Email'), email);
  await userEvent.type(screen.getByLabelText('Contraseña'), password);
}

describe('formulario de inicio de sesión', () => {
  it('inicia sesión, guarda el token y el usuario, y va al catálogo', async () => {
    const post = vi.spyOn(client, 'post').mockResolvedValue({ data: { access_token: 'tok' } });
    const get = vi.spyOn(client, 'get').mockResolvedValue({ data: user });
    renderLogin();

    await openForm('login');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Catálogo de personajes')).toBeInTheDocument();
    expect(post).toHaveBeenCalledWith('/auth/login', { email: 'ana@test.com', password: 'secreto-123' });
    expect(get).toHaveBeenCalledWith('/users/me');
    expect(useAuthStore.getState()).toMatchObject({ accessToken: 'tok', user, status: 'authenticated' });
  });

  it('con credenciales incorrectas muestra un mensaje y se queda en el formulario', async () => {
    vi.spyOn(client, 'post').mockRejectedValue(apiError(401, 'INVALID_CREDENTIALS', 'Credenciales inválidas'));
    renderLogin();

    await openForm('login');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Credenciales inválidas o error en el servidor.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeEnabled();
    expect(useAuthStore.getState().accessToken).toBeNull();
  });

  it('con 429 (demasiados intentos) muestra el mensaje del servidor', async () => {
    vi.spyOn(client, 'post').mockRejectedValue(
      apiError(429, 'RATE_LIMITED', 'Demasiados intentos. Vuelve a intentarlo en 42 segundos.'),
    );
    renderLogin();

    await openForm('login');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Demasiados intentos. Vuelve a intentarlo en 42 segundos.')).toBeInTheDocument();
  });

  it('si el servidor no responde, no muestra detalles técnicos', async () => {
    vi.spyOn(client, 'post').mockRejectedValue(httpError(502, '<html>Bad Gateway</html>'));
    renderLogin();

    await openForm('login');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(await screen.findByText('Credenciales inválidas o error en el servidor.')).toBeInTheDocument();
    expect(screen.queryByText(/Bad Gateway/)).not.toBeInTheDocument();
  });

  it('mientras espera la respuesta desactiva el botón (evita envíos dobles)', async () => {
    let finish!: (value: unknown) => void;
    vi.spyOn(client, 'post').mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    vi.spyOn(client, 'get').mockResolvedValue({ data: user });
    renderLogin();

    await openForm('login');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Ingresar' }));

    expect(screen.getByRole('button', { name: 'Procesando...' })).toBeDisabled();
    finish({ data: { access_token: 'tok' } });
    expect(await screen.findByText('Catálogo de personajes')).toBeInTheDocument();
  });
});

describe('formulario de registro', () => {
  it('registra, inicia sesión automáticamente y va al catálogo', async () => {
    const post = vi.spyOn(client, 'post').mockResolvedValue({ data: { access_token: 'tok' } });
    vi.spyOn(client, 'get').mockResolvedValue({ data: user });
    renderLogin();

    await openForm('register');
    await userEvent.type(screen.getByLabelText('Username'), 'ana');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Crear Cuenta' }));

    expect(await screen.findByText('Catálogo de personajes')).toBeInTheDocument();
    expect(post.mock.calls.map(([url]) => url)).toEqual(['/auth/register', '/auth/login']);
    expect(post.mock.calls[0][1]).toEqual({ email: 'ana@test.com', username: 'ana', password: 'secreto-123' });
  });

  it('si el correo ya existe muestra el mensaje del servidor', async () => {
    vi.spyOn(client, 'post').mockRejectedValue(
      apiError(400, 'EMAIL_EXISTS', 'El correo electrónico ya está registrado.'),
    );
    renderLogin();

    await openForm('register');
    await userEvent.type(screen.getByLabelText('Username'), 'ana');
    await fillLogin();
    await userEvent.click(screen.getByRole('button', { name: 'Crear Cuenta' }));

    expect(await screen.findByText('El correo electrónico ya está registrado.')).toBeInTheDocument();
  });

  it('se puede cambiar entre registro e inicio de sesión', async () => {
    renderLogin();
    await openForm('register');
    expect(screen.getByLabelText('Username')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Inicia Sesión' }));

    expect(screen.queryByLabelText('Username')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ingresar' })).toBeInTheDocument();
  });
});

it('con la sesión ya iniciada redirige al catálogo', async () => {
  useAuthStore.setState({ status: 'authenticated', accessToken: 'tok' });
  renderLogin();
  await waitFor(() => expect(screen.getByText('Catálogo de personajes')).toBeInTheDocument());
});
