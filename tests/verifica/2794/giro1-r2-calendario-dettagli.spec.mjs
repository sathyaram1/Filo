// Verifica #2794 giro 1, rilievo 2: riaperta la chat, «Aggiungi al calendario» mette nel calendario le note
// dell'evento come le aveva la proposta: a capo compresi e senza taglio.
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
// La DESCRIPTION del file .ics, con le righe piegate rimesse insieme.
const descrizioni = async (app) => (await app.evaluate(() => globalThis.__icsAperti || [])).map((f) => {
  const testo = readFileSync(f, 'utf8').replace(/\r?\n[ \t]/g, '');
  return ((testo.match(/^DESCRIPTION:(.*)$/m) || [])[1] || '').trim();
});

test('r2 riaperta, l\'evento aggiunto ha le note intere, a capo compresi', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await home(app);
  await app.evaluate(({ shell }) => {
    globalThis.__openPathVero = shell.openPath;
    globalThis.__icsAperti = [];
    shell.openPath = async (f) => { globalThis.__icsAperti.push(f); return ''; };
  });
  const coda = 'Fine delle note.';
  const dettagli = `Portare:\n- tessera sanitaria\n- impegnativa\n${'Ricordarsi di arrivare dieci minuti prima. '.repeat(14)}${coda}`;
  try {
    await modelloFinto(app, [{ text: 'Ecco la visita.', toolCalls: [{ id: 'e1', name: 'EVENTO_CALENDARIO', arguments: JSON.stringify({ data: '2026-12-10', ora: '10:00', titolo: 'Visita', dettagli }) }] }, { text: '' }]);
    await chiedi(page, 'visita il 10 alle 10, porta tessera e impegnativa');
    await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 10_000 });
    const chat = await chatCon(app, 'visita il 10 alle 10, porta tessera e impegnativa');
    await dimenticaLaMemoria(app, chat.id);
    await riapri(app, page, chat.id);
    const bottone = page.locator('.dash-bubble-filo .dash-action-btn', { hasText: 'Aggiungi al calendario' });
    await expect(bottone).toHaveCount(1, { timeout: 8_000 });
    await bottone.click();
    await expect.poll(async () => (await descrizioni(app)).length, { timeout: 10_000 }).toBe(1);
    const [d] = await descrizioni(app);
    expect(d, 'gli a capo delle note restano').toContain('Portare:\\n- tessera sanitaria\\n- impegnativa\\n');
    expect(d, 'le note non si tagliano').toContain(coda);
  } finally {
    await app.evaluate(({ shell }) => { if (globalThis.__openPathVero) shell.openPath = globalThis.__openPathVero; });
    await ripristina(app);
  }
});
