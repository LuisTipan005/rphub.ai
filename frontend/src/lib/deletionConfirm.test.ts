import { afterEach, describe, expect, it, vi } from 'vitest';
import { client } from './api/client';
import {
  characterDeletionMessage,
  confirmCharacterDeletion,
  confirmPersonaDeletion,
  personaDeletionMessage,
} from './deletionConfirm';

describe('characterDeletionMessage', () => {
  it('enumera lo que se borra, en singular y plural', () => {
    const message = characterDeletionMessage('Faro', { own_chats: 1, other_users_chats: 3, posts: 2 });

    expect(message).toContain('¿Eliminar a «Faro» permanentemente?');
    expect(message).toContain('• 1 chat tuyo');
    expect(message).toContain('• 3 chats de otros usuarios con este personaje');
    expect(message).toContain('• 2 posts del feed');
    expect(message).toContain('no se puede deshacer');
  });

  it('omite lo que no existe', () => {
    const message = characterDeletionMessage('Faro', { own_chats: 2, other_users_chats: 0, posts: 0 });

    expect(message).toContain('• 2 chats tuyos');
    expect(message).not.toContain('otros usuarios');
    expect(message).not.toContain('posts');
  });

  it('sin nada en cascada no muestra la lista', () => {
    const message = characterDeletionMessage('Faro', { own_chats: 0, other_users_chats: 0, posts: 0 });
    expect(message).not.toContain('También se borrarán');
  });
});

describe('personaDeletionMessage', () => {
  it('avisa de sus chats', () => {
    expect(personaDeletionMessage('Viajero', { chats: 1 })).toContain('• 1 chat con esta persona');
    expect(personaDeletionMessage('Viajero', { chats: 0 })).not.toContain('También se borrarán');
  });
});

describe('confirmCharacterDeletion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('consulta el impacto y pregunta con los números reales', async () => {
    const get = vi.spyOn(client, 'get').mockResolvedValue({ data: { own_chats: 2, other_users_chats: 5, posts: 0 } });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    await expect(confirmCharacterDeletion('c1', 'Faro')).resolves.toBe(true);

    expect(get).toHaveBeenCalledWith('/characters/c1/deletion-impact');
    expect(confirm.mock.calls[0][0]).toContain('5 chats de otros usuarios');
  });

  it('devuelve false si el usuario cancela', async () => {
    vi.spyOn(client, 'get').mockResolvedValue({ data: { own_chats: 0, other_users_chats: 0, posts: 0 } });
    vi.spyOn(window, 'confirm').mockReturnValue(false);

    await expect(confirmCharacterDeletion('c1', 'Faro')).resolves.toBe(false);
  });

  it('si no puede consultar el impacto, avisa igualmente de que se borran los chats', async () => {
    vi.spyOn(client, 'get').mockRejectedValue(new Error('Network Error'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    await expect(confirmCharacterDeletion('c1', 'Faro')).resolves.toBe(true);
    expect(confirm.mock.calls[0][0]).toContain('incluidos los de otros usuarios');
  });
});

describe('confirmPersonaDeletion', () => {
  afterEach(() => vi.restoreAllMocks());

  it('consulta el impacto de la persona', async () => {
    const get = vi.spyOn(client, 'get').mockResolvedValue({ data: { chats: 4 } });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);

    await confirmPersonaDeletion('p1', 'Viajero');

    expect(get).toHaveBeenCalledWith('/personas/p1/deletion-impact');
    expect(confirm.mock.calls[0][0]).toContain('4 chats con esta persona');
  });
});
