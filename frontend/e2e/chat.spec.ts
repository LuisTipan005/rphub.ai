import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const firstFragment = 'La luz del faro gira.';
const fullReply = firstFragment + ' Las olas golpean las rocas.';
const prompt = 'Describe el faro **de noche**.';
const character = 'Guía del faro';

test('inicia sesión, recibe el chat por SSE y recupera la respuesta guardada', async ({ page, request, context }) => {
  const suffix = randomUUID().slice(0, 8);
  const email = `browser-${suffix}@example.test`;
  const password = 'Browser-QA-passphrase-93!';
  const responseFor = (method: string, pathname: string) => page.waitForResponse(
    response => response.request().method() === method && new URL(response.url()).pathname === pathname,
  );

  await page.goto('/register');
  await page.locator('input[type=email]').fill(email);
  await page.getByPlaceholder('Tu nombre de usuario').fill(`BrowserQA${suffix}`);
  await page.locator('input[type=password]').fill(password);
  const registration = responseFor('POST', '/api/auth/register');
  await page.getByRole('button', { name: 'Registrarse', exact: true }).click();
  expect((await registration).ok()).toBeTruthy();

  await page.waitForURL('**/login');
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click();
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  const login = responseFor('POST', '/api/auth/login');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  const loggedIn = await login;
  expect(loggedIn.ok()).toBeTruthy();
  const { access_token: accessToken } = await loggedIn.json();
  const headers = { Authorization: `Bearer ${accessToken}` };

  const bookName = `Reino de la Costa ${suffix}`;
  await page.goto('/settings?tab=lorebooks');
  await page.getByRole('button', { name: 'Crear Lorebook', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Nuevo lorebook', exact: true });
  await editor.getByLabel('Nombre del lorebook').fill(bookName);
  await editor.locator('input[type=file]').setInputFiles({
    name: 'cover.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
  });
  await expect(editor.getByAltText('Foto del lorebook')).toBeVisible();
  await editor.getByRole('button', { name: 'Añadir entrada', exact: true }).click();
  await editor.getByLabel('Nombre de la entrada').fill('Reglas de la magia');
  await editor.getByRole('combobox', { name: 'Activación', exact: true }).selectOption('always');
  await editor.getByLabel('Contenido', { exact: true }).fill('La magia tiene un costo físico.');
  await editor.getByRole('button', { name: 'Añadir entrada', exact: true }).click();
  await editor.getByLabel('Nombre de la entrada').fill('Torre del Faro');
  await editor.getByRole('textbox', { name: /^Palabras clave/ }).fill('faro');
  await editor.getByLabel('Contenido', { exact: true }).fill('La torre está abandonada.');
  await editor.getByRole('button', { name: 'Probar activación' }).click();
  await editor.getByLabel('Mensajes anteriores').fill('Llegamos al faro.');
  await editor.getByLabel('Mensaje actual').fill('¿Quién vive allí?');
  await editor.getByRole('button', { name: 'Ver qué se activa' }).click();
  await expect(editor.getByText('Coincidió con «faro» · mensaje anterior', { exact: false })).toBeVisible();
  await editor.getByRole('button', { name: 'Guardar lorebook', exact: true }).click();
  const cover = page.getByAltText(`Foto de ${bookName}`);
  await expect(cover).toBeVisible();
  await expect.poll(() => cover.evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  const permanent = page.getByRole('region', { name: 'Permanentes', exact: true });
  const keyword = page.getByRole('region', { name: 'Por palabras clave', exact: true });
  await expect(permanent.getByText('Reglas de la magia', { exact: true })).toBeVisible();
  const tower = keyword.locator('details').filter({ hasText: 'Torre del Faro' });
  const towerContent = tower.getByText('La torre está abandonada.', { exact: true });
  await expect(tower.getByText('faro', { exact: true })).toBeVisible();
  await expect(towerContent).toBeHidden();
  await tower.locator('summary').click();
  await expect(towerContent).toBeVisible();
  await tower.locator('summary').press('Enter');
  await expect(towerContent).toBeHidden();
  await page.getByRole('navigation', { name: 'Secciones de configuración' }).getByRole('link', { name: 'Personajes', exact: true }).click();

  await page.getByRole('button', { name: 'Crear Personaje' }).click();
  await page.locator('#character-form input[name=name]').fill(character);
  await page.locator('#character-form input[type=file]').setInputFiles({
    name: 'avatar.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
  });
  await page.getByRole('button', { name: 'Seleccionar lorebooks' }).click();
  await page.getByRole('searchbox', { name: 'Buscar lorebooks' }).fill(bookName);
  await page.getByRole('button', { name: bookName, exact: true }).click();
  await page.getByRole('button', { name: 'Guardar Personaje' }).click();
  await expect(page.locator('#character-form')).toBeHidden();
  await page.goto('/settings?tab=lorebooks');
  await page.getByRole('button', { name: `Editar ${bookName}`, exact: true }).click();
  const editLorebook = page.getByRole('dialog', { name: 'Editar lorebook' });
  await editLorebook.getByRole('button', { name: /Personajes vinculados/ }).click();
  await editLorebook.getByRole('searchbox', { name: 'Buscar personajes para vincular' }).fill(character);
  const linkedCharacter = editLorebook.getByRole('button', { name: /Guía del faro.*Vinculado/, pressed: true });
  await expect(linkedCharacter).toBeVisible();
  await expect.poll(() => linkedCharacter.locator('img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
  await linkedCharacter.click();
  const unlinkedCharacter = editLorebook.getByRole('button', { name: /Guía del faro.*Vincular/, pressed: false });
  await expect(unlinkedCharacter).toBeEnabled();
  await unlinkedCharacter.click();
  await expect(linkedCharacter).toBeEnabled();
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: 390, height: 844 });
  await linkedCharacter.scrollIntoViewIfNeeded();
  await expect(linkedCharacter).toBeVisible();
  expect(await editLorebook.evaluate(dialog => dialog.scrollWidth)).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  if (viewport) await page.setViewportSize(viewport);
  await linkedCharacter.click();
  await expect(unlinkedCharacter).toBeVisible();
  await editLorebook.getByRole('button', { name: 'Cancelar', exact: true }).click();
  const openCharacterLinks = async () => {
    await page.getByRole('button', { name: `Editar ${bookName}`, exact: true }).click();
    await editLorebook.getByRole('button', { name: /Personajes vinculados/ }).click();
  };
  await openCharacterLinks();
  await expect(linkedCharacter).toBeVisible();
  await linkedCharacter.click();
  await editLorebook.getByRole('button', { name: 'Guardar lorebook', exact: true }).click();
  await expect(editLorebook).toBeHidden();
  await page.getByRole('button', { name: 'Volver a lorebooks' }).click();
  await openCharacterLinks();
  await expect(unlinkedCharacter).toBeVisible();
  await unlinkedCharacter.click();
  await editLorebook.getByRole('button', { name: 'Guardar lorebook', exact: true }).click();
  await expect(editLorebook).toBeHidden();
  await page.goto('/settings?tab=personajes');
  const card = page.locator('div.group').filter({
    has: page.getByRole('heading', { name: character, exact: true }),
  });
  const creation = responseFor('POST', '/api/chats/');
  await card.getByRole('button', { name: 'Iniciar chat', exact: true }).click();
  const created = await creation;
  expect(created.status()).toBe(201);
  const chat = await created.json();
  const chatPath = `/chats/${chat.id}`;
  const messagesPath = `/api${chatPath}/messages`;
  await expect(page).toHaveURL(new RegExp(`${chatPath}$`));

  let sendCount = 0;
  page.on('request', xhr => {
    if (xhr.method() === 'POST' && new URL(xhr.url()).pathname === messagesPath) sendCount++;
  });

  const composer = page.getByRole('textbox', { name: 'Mensaje', exact: true });
  const send = page.getByRole('button', { name: 'Enviar', exact: true });
  await expect(send).toBeDisabled();
  const initialHeight = (await composer.boundingBox())!.height;
  await composer.fill('Una línea');
  await composer.press('Shift+Enter');
  await expect(composer).toHaveValue('Una línea\n');
  expect((await composer.boundingBox())!.height).toBeGreaterThan(initialHeight);
  await composer.fill(prompt);
  await expect(composer).toHaveCSS('color', 'rgb(255, 255, 255)');
  const stream = responseFor('POST', messagesPath);
  await composer.press('Enter');
  const streamed = await stream;
  expect(streamed.status()).toBe(200);
  expect(streamed.headers()['content-type']).toContain('text/event-stream');
  try {
    const fragment = page.getByText(firstFragment, { exact: true });
    await expect(fragment).toBeVisible();
    await expect(fragment).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(fragment.locator('xpath=ancestor::article').locator('img')).toBeVisible();
    await expect(page.getByText(fullReply, { exact: true })).toHaveCount(0);
    // Headless Chromium does not reliably background pages when opening another tab.
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
  } finally {
    const released = await request.post('http://localhost:58000/__e2e__/release-stream');
    expect(released.status()).toBe(204);
  }
  await expect(page.getByText(fullReply, { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('Escribe tu mensaje...')).toBeEnabled();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  expect(sendCount).toBe(1);

  await page.getByRole('link', { name: 'Explorar' }).click();
  await expect(page).toHaveURL(/\/characters$/);
  await page.locator(`a[href="${chatPath}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${chatPath}$`));

  const stored = responseFor('GET', messagesPath);
  await page.reload();
  const response = await stored;
  expect(response.status()).toBe(200);
  const messages = await response.json();
  expect(messages).toHaveLength(2);
  expect(messages).toEqual(expect.arrayContaining([
    expect.objectContaining({
      role: 'user',
      variants: expect.arrayContaining([expect.objectContaining({ content: prompt })]),
    }),
    expect.objectContaining({
      role: 'assistant',
      variants: expect.arrayContaining([
        expect.objectContaining({ content: fullReply, status: 'completed', is_active: true }),
      ]),
    }),
  ]));
  const bold = page.locator('strong').filter({ hasText: /^de noche$/ });
  await expect(bold).toBeVisible();
  await expect(bold).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(bold).toHaveCSS('font-weight', '700');
  await page.getByText('Contexto del lorebook', { exact: true }).click();
  await expect(page.getByText('Coincidió con «faro» · mensaje actual', { exact: false })).toBeVisible();
  await expect(page.getByText('Siempre activa', { exact: false })).toBeVisible();
  await expect(page.getByText(fullReply, { exact: true })).toBeVisible();
  const assistantMessage = page.getByRole('article').filter({ hasText: fullReply });
  const assistantActions = assistantMessage.getByRole('button', { name: 'Acciones del mensaje de ' + character });
  await assistantActions.click();
  const messageMenu = assistantMessage.getByRole('menu');
  await expect(messageMenu.getByRole('menuitem', { name: 'Generar otra respuesta' })).toBeVisible();
  await messageMenu.getByRole('menuitem', { name: 'Fijar en memoria' }).click();
  await expect(assistantMessage.getByText('Fijado en memoria', { exact: true })).toBeAttached();
  await assistantActions.click();
  await messageMenu.getByRole('menuitem', { name: 'Desfijar de la memoria' }).click();
  await expect(assistantMessage.getByText('Fijado en memoria', { exact: true })).toHaveCount(0);

  const gear = page.getByRole('button', { name: 'Configuración del chat', exact: true });
  await gear.click();
  const panel = page.getByRole('complementary', { name: 'Ajustes del chat' });
  const conversation = page.getByRole('region', { name: 'Historial del chat' });
  await expect(panel.getByRole('combobox', { name: 'Modelo' })).toBeVisible();
  await expect(conversation.getByText(fullReply, { exact: true })).toBeInViewport();
  const aside = (await panel.boundingBox())!;
  const timeline = (await conversation.boundingBox())!;
  expect(timeline.x + timeline.width).toBeLessThanOrEqual(aside.x + 1);

  await panel.getByRole('button', { name: 'Contexto', exact: true }).click();
  await expect(panel.getByRole('heading', { name: 'Memorias de la sesión' })).toBeVisible();
  await panel.getByRole('button', { name: 'Lorebooks', exact: true }).click();
  const activeLorebook = panel.getByRole('checkbox', { name: bookName, exact: true });
  await expect(activeLorebook).toBeChecked();
  await activeLorebook.click();
  await expect(activeLorebook).not.toBeChecked();
  await activeLorebook.click();
  await expect(activeLorebook).toBeChecked();

  await page.setViewportSize({ width: 390, height: 844 });
  const mobileAside = (await panel.boundingBox())!;
  const mobileTimeline = (await conversation.boundingBox())!;
  expect(mobileTimeline.height).toBeGreaterThan(80);
  expect(mobileTimeline.y + mobileTimeline.height).toBeLessThan(mobileAside.y);
  await panel.getByRole('button', { name: 'Historial', exact: true }).click();
  await expect(panel.getByRole('heading', { name: 'Sesiones con este personaje' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(gear).toBeFocused();
  if (viewport) await page.setViewportSize(viewport);

  const nextPrompt = 'Sigue contando la historia.';
  await page.getByPlaceholder('Escribe tu mensaje...').fill(nextPrompt);
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText(firstFragment, { exact: true })).toBeVisible();
  try {
    await page.getByRole('link', { name: 'Explorar' }).click();
    await expect(page).toHaveURL(/\/characters$/);
    await page.locator(`a[href="${chatPath}"]`).click();
    await expect(page.getByText('Generando respuesta…', { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder('Escribe tu mensaje...')).toBeDisabled();
    await page.close();
  } finally {
    const released = await request.post('http://localhost:58000/__e2e__/release-stream');
    expect(released.status()).toBe(204);
  }

  const reopened = await context.newPage();
  await reopened.goto(chatPath);
  await expect(reopened.getByText(nextPrompt, { exact: true })).toHaveCount(1);
  await expect(reopened.getByText(fullReply, { exact: true })).toHaveCount(2);
  await expect(reopened.getByPlaceholder('Escribe tu mensaje...')).toBeEnabled();

  const post = await request.post(`http://localhost:58000/api/characters/${chat.character_id}/posts`, {
    headers, data: { chat_id: chat.id },
  });
  expect(post.status()).toBe(201);
  const { content } = await post.json();
  const characterRequests: string[] = [];
  reopened.on('request', xhr => {
    const path = new URL(xhr.url()).pathname;
    if (xhr.method() === 'GET' && path === '/api/characters/' + chat.character_id) characterRequests.push(path);
  });
  await reopened.goto('/settings?tab=feed');
  const recentChat = reopened.locator('aside').getByRole('link', { name: /Guía del faro/ });
  await expect(recentChat).toHaveAttribute('href', chatPath);
  await expect(recentChat.getByAltText(character)).toBeVisible();
  await expect(reopened.getByText(content, { exact: true })).toBeVisible();
  expect(characterRequests).toEqual([]);
  await reopened.goto('/feed');
  await expect(reopened.getByText('Todavía no hay publicaciones públicas.', { exact: true })).toBeVisible();
  await expect(reopened.getByText(content, { exact: true })).toHaveCount(0);

  const changeVisibility = await request.patch(`http://localhost:58000/api/characters/${chat.character_id}`, {
    headers, data: { visibility: 'public' },
  });
  expect(changeVisibility.ok()).toBeTruthy();
  await reopened.reload();
  await expect(reopened.getByText(content, { exact: true })).toBeVisible();

  await reopened.goto(chatPath);
  const reopenedGear = reopened.getByRole('button', { name: 'Configuración del chat', exact: true });
  const reopenedPanel = reopened.getByRole('complementary', { name: 'Ajustes del chat' });
  await reopenedGear.click();
  const unsentDraft = reopened.getByRole('textbox', { name: 'Mensaje', exact: true });
  await unsentDraft.fill('Un borrador que quiero conservar');
  let draftConfirmation = '';
  reopened.once('dialog', async dialog => {
    draftConfirmation = dialog.message();
    await dialog.dismiss();
  });
  await reopenedPanel.getByRole('button', { name: 'Nuevo chat', exact: true }).click();
  expect(draftConfirmation).toContain('mensaje sin enviar');
  await expect(unsentDraft).toHaveValue('Un borrador que quiero conservar');
  await expect(reopened).toHaveURL(new RegExp(chatPath + '$'));
  await unsentDraft.clear();
  const anotherChatResponse = reopened.waitForResponse(response =>
    response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/chats/');
  await reopenedPanel.getByRole('button', { name: 'Nuevo chat', exact: true }).click();
  const anotherChat = await anotherChatResponse;
  expect(anotherChat.status()).toBe(201);
  const separate = await anotherChat.json();
  expect(separate.id).not.toBe(chat.id);
  expect(separate.persona_id).toBe(chat.persona_id);
  expect(separate.character_id).toBe(chat.character_id);
  await expect(reopened).toHaveURL(new RegExp('/chats/' + separate.id + '$'));
  await expect(reopened.getByText(nextPrompt, { exact: true })).toHaveCount(0);

  await reopenedGear.click();
  await reopenedPanel.getByRole('button', { name: 'Historial', exact: true }).click();
  const sessions = reopenedPanel.getByRole('region', { name: 'Sesiones con este personaje' });
  await expect(sessions.getByRole('listitem')).toHaveCount(2);
  await sessions.locator('a[href="' + chatPath + '"]').click();
  await expect(reopened.getByText(nextPrompt, { exact: true })).toBeVisible();
});

test('separa las creaciones propias de los catálogos públicos', async ({ page, request }) => {
  const api = 'http://localhost:58000/api';
  const prefix = randomUUID().slice(0, 8);
  const password = 'Browser-QA-passphrase-93!';

  async function register(owner: string) {
    const email = `${prefix}-${owner}@example.test`;
    const signup = await request.post(`${api}/auth/register`, {
      data: { email, username: `${prefix}-${owner}`, password },
    });
    expect(signup.ok()).toBeTruthy();
    const login = await request.post(`${api}/auth/login`, { data: { email, password } });
    expect(login.ok()).toBeTruthy();
    const { access_token } = await login.json();
    return { Authorization: `Bearer ${access_token}` };
  }

  const mine = await register('propio');
  const other = await register('ajeno');
  const otherCookies = (await request.storageState()).cookies.filter(cookie => cookie.name === 'refresh_token');
  await Promise.all(['characters', 'lorebooks', 'scenarios', 'personas'].flatMap(resource =>
    (resource === 'personas' ? ['private'] : ['private', 'unlisted', 'public']).flatMap(visibility =>
      ([[mine, 'propio'], [other, 'ajeno']] as const).map(async ([headers, owner]) => {
        const name = `${prefix}-${resource}-${owner}-${visibility}`;
        const create = await request.post(`${api}/${resource}/`, {
          headers,
          data: { name, visibility, opening_scenario: 'Comienza la aventura.' },
        });
        expect(create.ok(), name).toBeTruthy();
      }),
    ),
  ));
  // La última sesión de la API pertenece al segundo usuario. Volvemos a iniciar la del dueño.
  const login = await request.post(`${api}/auth/login`, { data: { email: `${prefix}-propio@example.test`, password } });
  expect(login.ok()).toBeTruthy();
  const ownerCookies = (await request.storageState()).cookies.filter(cookie => cookie.domain === 'localhost');
  await page.context().addCookies(ownerCookies);

  const catalogs = [
    { resource: 'characters', publicPath: '/characters', section: 'personajes' },
    { resource: 'lorebooks', publicPath: '/lorebooks', section: 'lorebooks' },
    { resource: 'scenarios', publicPath: '/scenarios', section: 'misiones' },
    { resource: 'personas', publicPath: null, section: 'personas' },
  ];
  for (const { resource, publicPath, section } of catalogs) {
    const title = (owner: string, visibility: string) => page.getByRole('heading', { name: `${prefix}-${resource}-${owner}-${visibility}`, exact: true });
    if (publicPath) {
      await page.goto(publicPath);
      await expect(title('ajeno', 'public').first()).toBeVisible();
      await expect(title('propio', 'public').first()).toBeVisible();
      await expect(title('propio', 'private')).toHaveCount(0);
      await expect(title('propio', 'unlisted')).toHaveCount(0);
      await expect(title('ajeno', 'private')).toHaveCount(0);
    }
    await page.goto(`/settings?tab=${section}`);
    await expect(title('propio', 'private')).toBeVisible();
    await expect(title('ajeno', 'private')).toHaveCount(0);
    if (publicPath) {
      await expect(title('propio', 'unlisted')).toBeVisible();
      await expect(title('propio', 'public')).toBeVisible();
      await expect(title('ajeno', 'public')).toHaveCount(0);
    }
  }

  const drawer = page.getByRole('dialog');
  await page.getByRole('button', { name: 'Editar perfil', exact: true }).click();
  await expect(drawer.getByLabel('Nombre de usuario')).toHaveValue(`${prefix}-propio`);
  await drawer.getByRole('button', { name: 'Volver al menú de configuración', exact: true }).click();
  for (const option of ['Interfaz', 'Avanzado / API', 'Centro de seguridad', 'Bloqueo', 'Control parental', 'Reportar problemas', 'Acerca de RPHub.ai']) {
    await expect(drawer.getByRole('button', { name: option, exact: true })).toBeVisible();
  }
  await drawer.getByRole('button', { name: 'Legal y privacidad', exact: true }).click();
  await expect(drawer.getByRole('heading', { name: 'Términos y condiciones de uso' })).toBeVisible();
  await drawer.getByRole('button', { name: 'Volver al menú de configuración', exact: true }).click();
  await drawer.getByRole('button', { name: 'Notificaciones', exact: true }).click();
  await drawer.getByRole('checkbox', { name: /Activar notificaciones/ }).uncheck();
  await drawer.getByRole('button', { name: 'Guardar preferencias' }).click();
  await expect(drawer.getByText('Preferencias guardadas.')).toBeVisible();
  await page.reload();
  await expect(drawer.getByRole('checkbox', { name: /Activar notificaciones/ })).not.toBeChecked();
  await drawer.getByRole('button', { name: 'Volver al menú de configuración', exact: true }).click();
  await drawer.getByRole('button', { name: 'Palabras silenciadas', exact: true }).click();
  await drawer.getByLabel('Palabras o frases').fill(`${prefix}-characters-ajeno-public`);
  await drawer.getByRole('button', { name: 'Guardar palabras' }).click();
  await expect(drawer.getByText('Palabras silenciadas guardadas.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(/tab=personas$/);

  await page.goto('/characters');
  await expect(page.getByRole('heading', { name: `${prefix}-characters-propio-public`, exact: true }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: `${prefix}-characters-ajeno-public`, exact: true })).toHaveCount(0);

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Información personal' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crear Personaje' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Abrir configuración', exact: true }).click();
  await expect(drawer.getByRole('heading', { name: 'Configuración', exact: true })).toBeVisible();
  expect(await drawer.evaluate(element => element.scrollWidth)).toBeLessThanOrEqual(390);

  await drawer.getByRole('button', { name: 'Bloqueo', exact: true }).click();
  await drawer.getByLabel('Nombre de usuario exacto').fill(`${prefix}-ajeno`);
  await drawer.getByRole('button', { name: 'Bloquear usuario', exact: true }).click();
  await expect(drawer.getByRole('button', { name: `Desbloquear ${prefix}-ajeno` })).toBeVisible();
  await page.goto('/lorebooks');
  await expect(page.getByRole('heading', { name: `${prefix}-lorebooks-propio-public`, exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: `${prefix}-lorebooks-ajeno-public`, exact: true })).toHaveCount(0);
  await page.goto('/settings?panel=bloqueo');
  await drawer.getByRole('button', { name: `Desbloquear ${prefix}-ajeno` }).click();
  await expect(drawer.getByText('No tienes usuarios bloqueados.')).toBeVisible();

  await drawer.getByRole('button', { name: 'Volver al menú de configuración' }).click();
  await drawer.getByRole('button', { name: 'Control parental', exact: true }).click();
  await drawer.getByLabel('Contraseña de la cuenta').fill(password);
  await drawer.getByLabel('Nuevo PIN', { exact: false }).fill('537148');
  await drawer.getByRole('button', { name: 'Activar control parental', exact: true }).click();
  await expect(drawer.getByText('Activo', { exact: true })).toBeVisible();
  await page.reload();
  await expect(drawer.getByText('Activo', { exact: true })).toBeVisible();
  await drawer.getByLabel('PIN actual').fill('123456');
  await drawer.getByRole('button', { name: 'Desactivar control parental', exact: true }).click();
  await expect(drawer.getByRole('alert')).toHaveText('El PIN de control parental es incorrecto.');
  await drawer.getByLabel('PIN actual').fill('537148');
  await drawer.getByRole('button', { name: 'Desactivar control parental', exact: true }).click();
  await expect(drawer.getByText('Desactivado', { exact: true })).toBeVisible();

  await drawer.getByRole('button', { name: 'Volver al menú de configuración' }).click();
  await drawer.getByRole('button', { name: 'Reportar problemas', exact: true }).click();
  await drawer.getByLabel('Asunto').fill('Problema de prueba');
  await drawer.getByLabel('Descripción del problema').fill('El panel no carga con una conexión lenta.');
  await drawer.getByRole('button', { name: 'Enviar reporte', exact: true }).click();
  await expect(drawer.getByText('Reporte enviado. Puedes consultar su estado abajo.')).toBeVisible();
  await page.reload();
  await expect(drawer.getByRole('heading', { name: 'Problema de prueba' })).toBeVisible();
  await expect(drawer.getByText('Pendiente', { exact: true })).toBeVisible();
  await expect(drawer.getByRole('button', { name: 'Bandeja de soporte' })).toHaveCount(0);
  await drawer.getByRole('button', { name: 'Volver al menú de configuración' }).click();

  const logout = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/logout');
  await drawer.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  expect((await logout).ok()).toBeTruthy();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/settings');
  await expect(page).toHaveURL(/\/login$/);

  // Simula otra pestaña del mismo navegador, que reemplaza la cookie compartida.
  await page.context().addCookies(otherCookies);
  await page.goto('/settings?tab=personas');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('alert')).toHaveText(/Esta pestaña tenía otra cuenta/);
  await expect(page.getByRole('heading', { name: 'Mis personas' })).toHaveCount(0);
});
