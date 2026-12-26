// #3332.1, giro 1: chi apre Filo senza un modello legge perché e arriva dove si rimedia, con ogni strada della home,
// e nessuna gli chiede un codice d'invito che non serve più (#3148).
import { test, expect } from '../../fixtures/electron.mjs';

async function home(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(p); }, { timeout: 15_000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}
async function usoDiFilo(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://credits')); return Boolean(p); }, { timeout: 15_000 }).toBe(true);
  await p.waitForLoadState('domcontentloaded');
  return p;
}

test('la frase della home e la carta portano dove si mette la chiave', async ({ app }, info) => {
  const casa = await home(app);
  await expect(casa.locator('#homeMessage')).toHaveText('Filo sta ancora preparando il tuo accesso: riprova fra qualche minuto. Intanto puoi usare una tua chiave OpenRouter.');
  await casa.screenshot({ path: info.outputPath('home.png') });
  await casa.locator('.dash-carta[data-tipo="crediti"] .dash-carta-az.principale').click();
  const uso = await usoDiFilo(app);
  await expect(uso.getByRole('button', { name: 'Usa questa chiave' })).toBeVisible({ timeout: 15_000 });
  await uso.screenshot({ path: info.outputPath('uso.png') });
});

test('chi scrive in chat lo stesso trova il tasto, il suo nome non parla di inviti e porta alla chiave', async ({ app }, info) => {
  const casa = await home(app);
  await casa.locator('#input').fill('ciao, cosa sai fare?');
  await casa.locator('#sendBtn').click();
  const tasto = casa.locator('.dash-bubble-actions .dash-action-btn-primary');
  await expect(tasto).toHaveText('Apri Uso di Filo', { timeout: 20_000 });
  const nome = await tasto.evaluate((el) => el.title || el.getAttribute('data-sn-title') || el.getAttribute('aria-label') || '');
  expect(nome).toMatch(/chiave/i);
  expect(await casa.locator('#bubbles').innerText()).not.toMatch(/invito/i);
  expect(nome).not.toMatch(/invito/i);
  await tasto.hover();
  await casa.screenshot({ path: info.outputPath('chat.png') });
  await tasto.click();
  const uso = await usoDiFilo(app);
  await expect(uso.getByRole('button', { name: 'Usa questa chiave' })).toBeVisible({ timeout: 15_000 });
});
