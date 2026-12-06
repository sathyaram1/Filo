// Esplorazione della verifica di #2872: foto della home con una conversazione lunga, chiaro e scuro, finestra larga e stretta.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';

const SHOTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '.shots');
const scatta = async (page, nome) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `verifica-2872-${nome}.png`) });
};
const imposta = (page, settings) => page.evaluate((s) => new Promise((ok) => chrome.runtime.sendMessage(
  { type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: s }, ok)), settings);

test('home con conversazione lunga: ultima risposta leggibile sopra il campo', async ({ app }) => {
  test.setTimeout(120_000);
  const p = await home(app);
  const lunga = Array.from({ length: 30 }, (_, i) => `Riga ${i + 1} di una risposta lunga.`).join('\n\n');
  await modelloFinto(app, [{ text: 'Prima risposta breve.' }, { text: lunga + '\n\nULTIMA RIGA' }]);
  try {
    await p.locator('#input').fill('ciao');
    await p.locator('#sendBtn').click();
    await expect(p.locator('.dash-bubble-filo', { hasText: 'Prima risposta breve.' })).toBeVisible({ timeout: 10_000 });
    await p.locator('#input').fill('scrivi tanto');
    await p.locator('#sendBtn').click();
    await expect(p.locator('.dash-bubble-filo', { hasText: 'ULTIMA RIGA' })).toBeVisible({ timeout: 10_000 });
  } finally { await ripristina(app); }
  const ultima = p.getByText('ULTIMA RIGA');
  await expect(ultima).toBeInViewport();
  const r = await ultima.boundingBox();
  const campo = await p.locator('#inputForm').boundingBox();
  expect(r.y + r.height).toBeLessThanOrEqual(campo.y);
  console.log('distanza chat-campo', campo.y - (await p.locator('#threadView').boundingBox()).y - (await p.locator('#threadView').boundingBox()).height);
  await scatta(p, 'lunga-chiara');
  await imposta(p, { theme: 'dark' });
  await expect(p.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
  await scatta(p, 'lunga-scura');
  await p.setViewportSize?.({ width: 700, height: 600 }).catch?.(() => {});
  await imposta(p, { theme: 'light' });
});

test('home vuota appena aperta', async ({ app }) => {
  const p = await home(app);
  await expect(p.locator('#inputForm')).toBeVisible();
  await scatta(p, 'vuota');
});
