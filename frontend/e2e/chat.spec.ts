import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const firstFragment = 'La luz del faro gira.';
const fullReply = firstFragment + ' Las olas golpean las rocas.';
const prompt = 'Describe el faro de noche.';
const character = 'Guía del faro';

test('inicia sesión, recibe el chat por SSE y recupera la respuesta guardada', async ({ page, request }) => {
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
  expect((await login).ok()).toBeTruthy();

  await page.getByRole('button', { name: 'Crear Personaje' }).click();
  await page.getByLabel('Nombre', { exact: false }).first().fill(character);
  await page.getByRole('button', { name: 'Guardar Personaje' }).click();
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

  await page.getByPlaceholder('Escribe tu mensaje...').fill(prompt);
  const stream = responseFor('POST', messagesPath);
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  const streamed = await stream;
  expect(streamed.status()).toBe(200);
  expect(streamed.headers()['content-type']).toContain('text/event-stream');
  try {
    await expect(page.getByText(firstFragment, { exact: true })).toBeVisible();
    await expect(page.getByText(fullReply, { exact: true })).toHaveCount(0);
  } finally {
    const released = await request.post('http://localhost:58000/__e2e__/release-stream');
    expect(released.status()).toBe(204);
  }
  await expect(page.getByText(fullReply, { exact: true })).toBeVisible();
  await expect(page.getByPlaceholder('Escribe tu mensaje...')).toBeEnabled();

  await page.getByRole('link', { name: 'Explorar' }).click();
  await expect(page).toHaveURL(/\/characters$/);
  await page.locator(`a[href="${chatPath}"]`).click();
  await expect(page).toHaveURL(new RegExp(`${chatPath}$`));

  const stored = responseFor('GET', messagesPath);
  await page.reload();
  const response = await stored;
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual(expect.arrayContaining([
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
  await expect(page.getByText(prompt, { exact: true })).toBeVisible();
  await expect(page.getByText(fullReply, { exact: true })).toBeVisible();
});
