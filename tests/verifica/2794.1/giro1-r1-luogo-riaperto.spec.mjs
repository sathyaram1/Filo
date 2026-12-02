// Verifica #2794.1, giro 1: riaperta la chat, «Aggiungi al calendario» manda l'evento come lo manda in diretta.

import { test, expect } from '../../fixtures/electron.mjs';
import { readFileSync } from 'node:fs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const chatsDellaHome = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => l.filter((c) => !c.app)));
const chatCon = async (app, testo) => (await chatsDellaHome(app)).find((c) => c.messages.some((m) => m.text === testo)) || null;
const dimenticaLaMemoria = (app, id) => app.evaluate((_e, c) => globalThis.SN_CONTESTO_FILO.dimentica(c), id);
async function riapri(app, page, id) {
  await app.evaluate((_e, c) => globalThis.SN_CLOSE_FILO_CHAT(c), id);
  await page.goto(`filo://dashboard/dashboard.html?chat=${encodeURIComponent(id)}`);
}
const campoIcs = (f, campo) => {
  const testo = readFileSync(f, 'utf8').replace(/\r?\n[ \t]/g, '');
  return ((testo.match(new RegExp(`^${campo}:(.*)$`, 'm')) || [])[1] || '').trim();
};

test('r1 l\'evento aggiunto dalla chat riaperta ha il luogo su più righe come in diretta', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(({ shell }) => {
    globalThis.__openPathVero = shell.openPath;
    globalThis.__icsAperti = [];
    shell.openPath = async (f) => { globalThis.__icsAperti.push(f); return ''; };
  });
  const luogo = 'Ospedale San Paolo\nPadiglione B, secondo piano';
  const evento = { id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ data: '2026-12-10', ora: '10:00', titolo: 'Visita', luogo }) };
  const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' });
  try {
    await modelloFinto(app, [{ text: 'Ecco la visita.', toolCalls: [evento] }, { text: '' }]);
    await chiedi(page, 'visita il 10 alle 10 al San Paolo, padiglione B');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    await expect(bottone).toHaveCount(1, { timeout: 8_000 });
    await bottone.click();
    await expect.poll(async () => (await app.evaluate(() => globalThis.__icsAperti.length)), { timeout: 10_000 }).toBe(1);

    await page.goto('filo://dashboard/dashboard.html');
    await modelloFinto(app, [{ text: 'Ecco di nuovo la visita.', toolCalls: [evento] }, { text: '' }]);
    await chiedi(page, 'segna la visita al San Paolo, padiglione B');
    await expect(bottone).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const chat = await chatCon(app, 'segna la visita al San Paolo, padiglione B');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    await expect(bottone).toHaveCount(1, { timeout: 8_000 });
    await bottone.click();
    await expect.poll(async () => (await app.evaluate(() => globalThis.__icsAperti.length)), { timeout: 10_000 }).toBe(2);
    const [inDiretta, daRiaperta] = (await app.evaluate(() => globalThis.__icsAperti)).map((f) => campoIcs(f, 'LOCATION'));
    expect(inDiretta, 'in diretta il luogo va a capo').toContain('Ospedale San Paolo\\nPadiglione B');
    expect(daRiaperta, 'riaperta, lo stesso luogo').toBe(inDiretta);
  } finally {
    await app.evaluate(({ shell }) => { if (globalThis.__openPathVero) shell.openPath = globalThis.__openPathVero; });
    await ripristina(app);
  }
});
