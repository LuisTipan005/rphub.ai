import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';

const api = 'http://localhost:58000/api';
const objective = 'Encender el faro antes del amanecer.';

test.setTimeout(90_000);

test('una misión se juega en su propia pantalla, se retoma desde Mis partidas y termina en solo lectura', async ({ page }) => {
  const suffix = randomUUID().slice(0, 8);
  const email = `mision-${suffix}@example.test`;
  const password = 'Browser-QA-passphrase-93!';

  // Registro e inicio de sesión por la interfaz
  await page.goto('/register');
  await page.locator('input[type=email]').fill(email);
  await page.getByPlaceholder('Tu nombre de usuario').fill(`Mision${suffix}`);
  await page.locator('input[type=password]').fill(password);
  await page.getByRole('button', { name: 'Registrarse', exact: true }).click();
  await page.waitForURL('**/login');
  await page.getByRole('button', { name: 'Iniciar Sesión', exact: true }).click();
  await page.locator('input[type=email]').fill(email);
  await page.locator('input[type=password]').fill(password);
  const login = page.waitForResponse(response => new URL(response.url()).pathname === '/api/auth/login');
  await page.getByRole('button', { name: 'Ingresar', exact: true }).click();
  const { access_token: token } = await (await login).json();
  const headers = { Authorization: `Bearer ${token}` };

  // Datos: un personaje, una persona y una misión
  const request = page.request;
  const missionName = `El faro ${suffix}`;
  const created = await request.post(`${api}/characters/`, { headers, data: { name: 'Farera', personality: 'Valiente y desconfiada.', visibility: 'public' } });
  expect(created.ok()).toBeTruthy();
  const character = await created.json();
  const personaResponse = await request.post(api + '/personas/', { headers, data: { name: 'Viajero', is_default: true, description: 'Una cartógrafa curiosa.' } });
  expect(personaResponse.ok()).toBeTruthy();
  const persona = await personaResponse.json();
  const chosenResponse = await request.post(api + '/personas/', { headers, data: { name: 'Cartógrafa' } });
  expect(chosenResponse.ok()).toBeTruthy();
  const chosenPersona = await chosenResponse.json();
  const normalResponse = await request.post(api + '/chats/', {
    headers, data: { character_id: character.id, persona_id: persona.id },
  });
  expect(normalResponse.ok()).toBeTruthy();
  const normalChat = await normalResponse.json();
  const scenario = await (await request.post(`${api}/scenarios/`, { headers, data: { name: missionName, opening_scenario: '*La tormenta golpea la isla.*', objective, visibility: 'private' } })).json();

  // Empezar desde el lobby de la misión
  await page.goto('/scenarios'); // ruta anterior: redirige a /missions
  await expect(page).toHaveURL(/\/missions$/);
  await page.goto(`/scenarios/${scenario.id}/lobby`); // ruta anterior del lobby
  await expect(page).toHaveURL(new RegExp(`/missions/${scenario.id}/lobby`));
  await page.getByRole('button', { name: 'Elegir personaje' }).click();
  await page.getByRole('button', { name: /Farera/ }).click();
  const personaSelect = page.getByRole('combobox', { name: 'Tu persona' });
  await expect(personaSelect).toHaveValue(persona.id);
  await personaSelect.selectOption(chosenPersona.id);
  await page.getByRole('button', { name: 'Empezar partida' }).click();

  // Pantalla de partida: misión, objetivo y el chat de siempre
  await expect(page).toHaveURL(/\/missions\/runs\/[0-9a-f-]{36}$/);
  const runUrl = page.url();
  const chatId = runUrl.split('/').pop()!;
  await expect(page.getByRole('heading', { level: 1, name: missionName })).toBeVisible();
  const goal = page.getByRole('region', { name: 'Objetivo de la misión' });
  const goalToggle = goal.locator('summary');
  const goalText = goal.getByText(objective, { exact: true });
  await expect(goalText).toBeHidden();
  await goalToggle.press('Enter');
  await expect(goalText).toBeVisible();
  const saved = page.getByRole('navigation', { name: 'Mis partidas', exact: true });
  const savedRun = saved.getByRole('link', { name: new RegExp(missionName) });
  await expect(savedRun).toContainText('En curso');
  await expect(savedRun.getByText('Objetivo cumplido', { exact: true })).toHaveCount(0);
  await goal.getByRole('button', { name: 'Marcar objetivo como cumplido' }).click();
  await expect(savedRun).toContainText('Objetivo cumplido');
  await expect(savedRun).toContainText('En curso');
  await expect(goalToggle).toContainText('Objetivo cumplido');
  await expect(page.getByRole('button', { name: 'Terminar misión' })).toBeEnabled();
  await expect(page.getByText('La tormenta golpea la isla.')).toBeVisible();

  const composer = page.getByRole('textbox', { name: 'Mensaje', exact: true });
  await composer.fill('Subo las escaleras del faro.');
  await page.getByRole('button', { name: 'Enviar', exact: true }).click();
  await expect(page.getByText('Subo las escaleras del faro.')).toBeVisible();
  try {
    await expect(page.getByText('La luz del faro gira.', { exact: true })).toBeVisible();
  } finally {
    const released = await request.post('http://localhost:58000/__e2e__/release-stream');
    expect(released.status()).toBe(204);
  }
  const reply = 'La luz del faro gira. Las olas golpean las rocas.';
  await expect(page.getByText(reply, { exact: true })).toBeVisible();

  // Los ajustes de la partida: persona fija y sin historial de sesiones
  await page.getByRole('button', { name: 'Ajustes de la partida' }).click();
  const settings = page.getByRole('complementary');
  await expect(settings.getByRole('heading', { name: 'Ajustes de la partida' })).toBeVisible();
  await expect(settings.getByText('La persona se queda fija durante toda la misión.')).toBeVisible();
  await expect(settings.getByText('Cartógrafa', { exact: true })).toBeVisible();
  await expect(settings.getByRole('button', { name: /Historial/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Cerrar ajustes de la partida' }).click();

  // Retomar desde el lobby conserva la persona de la partida, aunque haya otra predeterminada.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/missions/' + scenario.id + '/lobby');
  await expect(personaSelect).toHaveValue(persona.id);
  await page.getByRole('button', { name: 'Elegir personaje' }).click();
  await page.getByRole('button', { name: /Farera/ }).click();
  const savedPersona = page.getByRole('region', { name: 'Tu persona' });
  await expect(savedPersona.getByText('Cartógrafa', { exact: true })).toBeVisible();
  await expect(personaSelect).toHaveCount(0);
  await page.getByRole('button', { name: 'Continuar partida' }).click();
  await expect(page).toHaveURL(runUrl);
  const resumedChat = await request.get(api + '/chats/' + chatId, { headers });
  expect(resumedChat.ok()).toBeTruthy();
  const resumed = await resumedChat.json();
  expect(resumed.persona_id).toBe(chosenPersona.id);
  expect(resumed.objective_completed).toBe(true);
  expect(resumed.mission_status).toBe('in_progress');
  await expect(goalToggle).toContainText('Objetivo cumplido');
  const transcript = page.getByRole('region', { name: 'Historial del chat' });
  await expect(goalToggle).toBeInViewport();
  await expect(goalText).toBeHidden();
  const foldedHeight = (await transcript.boundingBox())!.height;
  await goalToggle.click();
  await expect(goalText).toBeVisible();
  expect((await transcript.boundingBox())!.height).toBeLessThan(foldedHeight);
  await goalToggle.click();
  await expect(goalText).toBeHidden();
  expect((await transcript.boundingBox())!.height).toBe(foldedHeight);
  await page.setViewportSize({ width: 1280, height: 800 });

  // Las partidas no aparecen entre los chats; el enlace antiguo de chat lleva a la partida
  await expect(saved.getByRole('link', { name: new RegExp(missionName) })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('a[href="/chats/' + normalChat.id + '"]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Chats Recientes' })).toHaveCount(0);
  await page.goto(`/chats/${chatId}`);
  await expect(page).toHaveURL(runUrl);

  // Mis partidas: la partida en curso se retoma desde ahí
  await page.getByRole('link', { name: 'Volver a Mis partidas' }).click();
  await expect(page).toHaveURL(/\/missions\/runs$/);
  await expect(page.getByRole('heading', { name: 'Mis partidas' })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'En curso' })).toHaveAttribute('aria-selected', 'true');
  const activeRunCard = page.getByRole('main').getByRole('link', { name: new RegExp(missionName) });
  await expect(activeRunCard).toContainText('Objetivo cumplido');
  const objectiveFilter = page.getByRole('combobox', { name: 'Estado del objetivo' });
  await objectiveFilter.selectOption('pendiente');
  await expect(activeRunCard).toHaveCount(0);
  await expect(page.getByText(/No hay partidas con ese estado/)).toBeVisible();
  await objectiveFilter.selectOption('cumplido');
  await expect(activeRunCard).toBeVisible();
  await page.getByRole('tab', { name: 'Completadas' }).click();
  await expect(objectiveFilter).toHaveValue('cumplido');
  await expect(activeRunCard).toHaveCount(0);
  await page.getByRole('tab', { name: 'En curso' }).click();
  await expect(activeRunCard).toBeVisible();
  await activeRunCard.click();
  await expect(page).toHaveURL(runUrl);
  await expect(page.getByText('Subo las escaleras del faro.')).toBeVisible();

  await goalToggle.click();
  await goal.getByRole('button', { name: 'Desmarcar objetivo', exact: true }).click();
  await expect(goal.getByRole('button', { name: 'Marcar objetivo como cumplido' })).toBeVisible();
  await expect(savedRun.getByText('Objetivo cumplido', { exact: true })).toHaveCount(0);
  await expect(savedRun).toContainText('En curso');
  await page.getByRole('link', { name: 'Volver a Mis partidas' }).click();
  await expect(activeRunCard).toBeVisible();
  await expect(activeRunCard.getByText('Objetivo cumplido', { exact: true })).toHaveCount(0);
  await objectiveFilter.selectOption('pendiente');
  await expect(activeRunCard).toBeVisible();
  await activeRunCard.click();
  await page.reload();
  await goalToggle.click();
  await expect(goal.getByRole('button', { name: 'Marcar objetivo como cumplido' })).toBeVisible();
  await expect(composer).toBeEnabled();

  // Terminar la misión: solo lectura, y sigue guardada
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Terminar misión' }).click();
  await expect(page.getByText(/Misión terminada. La partida queda guardada/)).toBeVisible();
  await expect(composer).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Terminar misión' })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('Subo las escaleras del faro.')).toBeVisible();
  await expect(composer).toHaveCount(0);
  await expect(page.getByText(reply, { exact: true })).toBeVisible();
  await expect(saved.getByRole('link', { name: /Completada/ })).toBeVisible();

  await page.getByRole('link', { name: 'Volver a Mis partidas' }).first().click();
  await page.getByRole('tab', { name: 'Completadas' }).click();
  await expect(page.getByRole('main').getByRole('link', { name: new RegExp(missionName) })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Abrir menú' }).click();
  await saved.getByRole('link', { name: new RegExp(missionName) }).click();
  await expect(page).toHaveURL(runUrl);
  await expect(page.getByRole('button', { name: 'Abrir menú' })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText(reply, { exact: true })).toBeVisible();

  await page.goto('/chats/' + normalChat.id);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('heading', { name: 'Chats Recientes' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Mis partidas' })).toHaveCount(0);
});
