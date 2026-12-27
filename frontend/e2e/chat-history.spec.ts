import { expect, test } from '@playwright/test';

test.use({ hasTouch: true });

test('abre el chat al final y conserva la posición al cargar automáticamente el historial', async ({ page, baseURL }) => {
  const chatId = '406cb132-65fe-4d69-a424-ae0b2eb7cdc0';
  let releaseHistory!: () => void;
  const waitForHistory = new Promise<void>(resolve => { releaseHistory = resolve; });
  let releaseOlder!: () => void;
  const waitForOlder = new Promise<void>(resolve => { releaseOlder = resolve; });
  let olderAttempts = 0;
  const pageRequests: Array<{ limit: string | null; before: string | null }> = [];
  const messages = Array.from({ length: 65 }, (_, position) => ({
    id: `message-${position}`, chat_id: chatId, position, role: position === 63 ? 'assistant' : 'user', is_initial: false, is_pinned: false,
    created_at: '2026-12-01T12:00:00Z',
    variants: [{ id: `variant-${position}`, is_active: true, status: 'completed', content: `Mensaje de prueba ${position}` }],
  }));
  messages[63].variants.push({
    id: 'variant-63-alt', is_active: false, status: 'completed', content: 'Mensaje de prueba 63 alternativo',
  });
  await page.route('**/api/**', async route => {
    const headers = {
      'access-control-allow-origin': baseURL!,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS',
    };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const url = new URL(route.request().url());
    let json: unknown = [];
    if (url.pathname === '/api/auth/refresh') {
      const claims = Buffer.from(JSON.stringify({ sub: 'viewer' })).toString('base64url');
      json = { access_token: ['fixture', claims, 'fixture'].join('.') };
    }
    if (url.pathname === '/api/users/me') json = { id: 'viewer', username: 'Lectura' };
    if (url.pathname === `/api/chats/${chatId}`) json = { id: chatId, model: 'deepseek/deepseek-chat', temperature: 1 };
    const variant = /\/messages\/message-63\/variant\/(variant-63(?:-alt)?)\/activate$/.exec(url.pathname);
    if (variant && route.request().method() === 'PATCH') {
      for (const item of messages[63].variants) item.is_active = item.id === variant[1];
      json = messages[63];
    }
    if (url.pathname === `/api/chats/${chatId}/messages`) {
      const before = url.searchParams.get('before_position');
      pageRequests.push({ limit: url.searchParams.get('limit'), before });
      if (before) {
        olderAttempts += 1;
        if (olderAttempts === 1) {
          await waitForOlder;
          await route.fulfill({ status: 503, json: {}, headers });
          return;
        }
      } else await waitForHistory;
      json = before ? messages.slice(0, Number(before)) : messages.slice(-50);
    }
    await route.fulfill({ json, headers });
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`/chats/${chatId}`);
  await expect(page.getByText('Abriendo conversación')).toBeVisible();
  await expect(page.getByText('Mensaje de prueba 64', { exact: true })).toBeHidden();
  releaseHistory();

  const history = page.getByRole('region', { name: 'Historial del chat' });
  const historyLoading = history.getByRole('status').filter({ hasText: 'Cargando mensajes anteriores' });
  const atBottom = () => history.evaluate(node => node.scrollHeight - node.clientHeight - node.scrollTop);
  const composer = page.getByRole('form', { name: 'Enviar un mensaje' });
  const main = page.getByRole('main');
  const aiNotice = page.getByText('Las respuestas las genera una IA y pueden contener errores o información inventada.');
  const goToLatest = page.getByRole('button', { name: 'Volver al último mensaje' });
  const expectComposerAnchored = async () => {
    const form = (await composer.boundingBox())!;
    const viewportHeight = page.viewportSize()!.height;
    const notice = (await aiNotice.boundingBox())!;
    expect(notice.y).toBeGreaterThanOrEqual(form.y + form.height);
    expect(viewportHeight - notice.y - notice.height).toBeLessThanOrEqual(16);
    expect(await main.evaluate(node => getComputedStyle(node).overflowY)).toBe('clip');
    await composer.hover();
    await page.mouse.wheel(0, 650);
    await page.mouse.wheel(0, -650);
    await expect.poll(() => main.evaluate(node => node.scrollTop)).toBe(0);
    expect(Math.abs((await composer.boundingBox())!.y - form.y)).toBeLessThanOrEqual(1);
  };
  await expect(page.getByText('Mensaje de prueba 64', { exact: true })).toBeInViewport();
  expect(await atBottom()).toBeLessThanOrEqual(1);
  await expect(page.getByText('Abriendo conversación')).toBeHidden();
  await expect(history.getByText(/^Mensaje de prueba /)).toHaveCount(50);
  expect(pageRequests[0]).toEqual({ limit: '50', before: null });
  await expect(history.getByRole('button', { name: 'Cargar mensajes anteriores' })).toHaveCount(0);
  await expect(historyLoading).toHaveCount(0);

  await expectComposerAnchored();
  await expect(goToLatest).toBeHidden();
  await history.hover();
  await page.mouse.wheel(0, -240);
  await expect(goToLatest).toBeVisible();
  await goToLatest.click();
  await expect.poll(atBottom).toBeLessThanOrEqual(1);
  await expect(goToLatest).toBeHidden();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(atBottom).toBeLessThanOrEqual(1);
  await expectComposerAnchored();

  const draft = composer.getByRole('textbox', { name: 'Mensaje' });
  await draft.fill(Array.from({ length: 30 }, (_, line) => 'Borrador ' + line).join('\n'));
  await expect.poll(() => draft.evaluate(node => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0);
  const composerTop = (await composer.boundingBox())!.y;
  await draft.evaluate(node => { node.scrollTop = 0; });
  await draft.hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(() => draft.evaluate(node => node.scrollTop)).toBeGreaterThan(0);
  expect(Math.abs((await composer.boundingBox())!.y - composerTop)).toBeLessThanOrEqual(1);
  await draft.clear();

  await history.hover();
  await page.mouse.wheel(0, -200);
  await expect.poll(atBottom).toBeGreaterThan(100);
  await expectComposerAnchored();
  await expect(goToLatest).toBeInViewport({ ratio: 1 });
  const arrow = (await goToLatest.boundingBox())!;
  expect(arrow.height).toBeGreaterThanOrEqual(44);
  expect(arrow.y + arrow.height).toBeLessThan((await composer.boundingBox())!.y);
  await goToLatest.tap();
  await expect.poll(atBottom).toBeLessThanOrEqual(1);
  await expect(goToLatest).toBeHidden();
  await expect(history).toBeFocused();
  const lastMessage = history.getByRole('article').filter({ hasText: 'Mensaje de prueba 64' });
  const actions = lastMessage.getByRole('button', { name: 'Acciones del mensaje de Tú' });
  await expect(lastMessage.getByRole('menuitem', { name: 'Editar' })).toHaveCount(0);
  await actions.tap();
  const menu = lastMessage.getByRole('menu');
  await expect(menu).toBeInViewport({ ratio: 1 });
  await expect(menu.getByRole('menuitem', { name: 'Generar otra respuesta' })).toHaveCount(0);
  await menu.getByRole('menuitem', { name: 'Editar' }).tap();
  await expect(menu).toBeHidden();
  const edit = lastMessage.getByRole('textbox', { name: 'Editar mensaje' });
  await expect(edit).toBeFocused();
  await expect(edit).toHaveValue('Mensaje de prueba 64');
  await lastMessage.getByRole('button', { name: 'Cancelar' }).tap();

  await actions.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Fijar en memoria' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(menu.getByRole('menuitem', { name: 'Recordar esto' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(actions).toBeFocused();
  await actions.tap();
  await expect(menu).toBeVisible();
  await page.getByRole('heading', { name: 'Chat', exact: true }).tap();
  await expect(menu).toBeHidden();

  await history.evaluate(node => { node.scrollTop = 0; });
  const anchor = history.getByText('Mensaje de prueba 15', { exact: true });
  const top = (await anchor.boundingBox())!.y;
  await expect.poll(() => pageRequests.length).toBe(2);
  await expect(historyLoading).toHaveText('Cargando mensajes anteriores…');
  await expect(history.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
  await history.evaluate(node => {
    node.scrollTop = 150;
    node.dispatchEvent(new Event('scroll'));
    node.scrollTop = 0;
    node.dispatchEvent(new Event('scroll'));
  });
  releaseOlder();
  const retry = history.getByRole('button', { name: 'Reintentar', exact: true });
  await expect(retry).toBeVisible();
  expect(pageRequests).toEqual([{ limit: '50', before: null }, { limit: '50', before: '15' }]);
  expect(Math.abs((await anchor.boundingBox())!.y - top)).toBeLessThanOrEqual(1);

  await retry.click();
  await expect(history.getByText(/^Mensaje de prueba /)).toHaveCount(65);
  await expect(retry).toHaveCount(0);
  await expect(historyLoading).toHaveCount(0);
  expect(pageRequests[2]).toEqual({ limit: '50', before: '15' });
  expect(Math.abs((await anchor.boundingBox())!.y - top)).toBeLessThanOrEqual(1);

  await history.evaluate(node => { node.scrollTop = node.scrollHeight; });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  try {
    const mobileDraft = 'Escribo en un chat con todo el historial cargado.';
    await draft.tap();
    await draft.pressSequentially(mobileDraft);
    await expect(draft).toHaveValue(mobileDraft);
    await expect(composer.getByRole('button', { name: 'Enviar' })).toBeEnabled();
    await expect(history.getByText(/^Mensaje de prueba /)).toHaveCount(65);
    await draft.clear();
  } finally {
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await cdp.detach();
  }
  const assistant = history.getByRole('article').filter({ hasText: 'Mensaje de prueba 63' });
  const variants = assistant.getByRole('group', { name: 'Variantes de respuesta' });
  const previous = variants.getByRole('button', { name: 'Respuesta anterior' });
  const next = variants.getByRole('button', { name: 'Respuesta siguiente' });
  await expect(variants).toBeInViewport({ ratio: 1 });
  await expect(previous).toBeDisabled();
  expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const paragraph = (await assistant.getByText('Mensaje de prueba 63', { exact: true }).boundingBox())!;
  expect((await variants.boundingBox())!.y).toBeGreaterThan(paragraph.y + paragraph.height);

  const assistantActions = assistant.getByRole('button', { name: 'Acciones del mensaje de Asistente' });
  await assistantActions.tap();
  const assistantMenu = assistant.getByRole('menu');
  await expect(assistantMenu.getByRole('menuitem', { name: 'Generar otra respuesta' })).toBeVisible();
  await expect(assistantMenu.getByRole('menuitem', { name: /Respuesta anterior|Respuesta siguiente/ })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await next.tap();
  await expect(variants.getByRole('status')).toHaveText('Respuesta 2 de 2');
  await expect(assistant.getByText('Mensaje de prueba 63 alternativo')).toBeVisible();
  await expect(next).toBeDisabled();
  await previous.tap();
  await expect(variants.getByRole('status')).toHaveText('Respuesta 1 de 2');
  await expect(assistant.getByText('Mensaje de prueba 63', { exact: true })).toBeVisible();

  // Open a chat whose last reply is still being generated in the background.
  const pending = {
    ...messages[64], id: 'message-65', position: 65, role: 'assistant',
    variants: [{ id: 'variant-65', is_active: true, status: 'pending', content: '' }],
  };
  messages.push(pending);
  await page.reload();
  await expect(page.getByText('Generando respuesta…', { exact: true })).toBeVisible();
  await history.evaluate(node => { node.scrollTop = 0; });
  await expect(history.getByText('Mensaje de prueba 0', { exact: true })).toBeAttached();

  const reading = history.getByText('Mensaje de prueba 16', { exact: true });
  await expect(reading).toBeInViewport();
  const readingTop = (await reading.boundingBox())!.y;
  await expect(goToLatest).toHaveAccessibleName('Volver al último mensaje');

  pending.variants[0].content = 'La nueva respuesta llegó mientras leías.';
  pending.variants[0].status = 'completed';
  await expect(goToLatest).toHaveAccessibleName(/hay una respuesta nueva/i);
  await expect(goToLatest.getByText('Respuesta nueva', { exact: true })).toBeVisible();
  await expect(reading).toBeInViewport();
  expect(Math.abs((await reading.boundingBox())!.y - readingTop)).toBeLessThanOrEqual(1);
  await expect(history.getByText('Mensaje de prueba 0', { exact: true })).toBeAttached();

  await goToLatest.tap();
  await expect(history.getByText('La nueva respuesta llegó mientras leías.')).toBeInViewport();
  await expect(goToLatest).toBeHidden();
  await history.evaluate(node => { node.scrollTop -= 200; });
  await expect(goToLatest).toHaveAccessibleName('Volver al último mensaje');
});
