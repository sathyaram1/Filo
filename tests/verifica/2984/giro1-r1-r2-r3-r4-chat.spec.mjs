// Verifica #2984, giro 1: le porte trovate sull'osservazione di più chat. La pagina imita WhatsApp Web
// (tests/helpers/whatsappFinto.mjs); dove serve, la lista disegna solo le prime righe, come l'elenco virtuale vero.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';
import { paginaWhatsapp } from '../../helpers/whatsappFinto.mjs';

const CHAT = () => ({
  A1: { msgs: [{ chi: 'A1', testo: 'ciao' }] },
  A2: { msgs: [{ chi: 'A2', testo: 'ciao' }] },
  A3: { msgs: [{ chi: 'A3', testo: 'ciao' }] },
  A4: { msgs: [{ chi: 'A4', testo: 'ciao' }] },
  Lavoro: { gruppo: true, msgs: [{ chi: 'Capo', testo: 'riunione alle 10' }] },
  Mario: { msgs: [{ chi: 'Mario', testo: 'messaggio vecchio' }] },
  'Gruppo cena': { gruppo: true, msgs: [{ chi: 'Marco', testo: 'ciao a tutti' }] },
});

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}

const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());
const casaId = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs
  .tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);
// I turni fatti dall'osservatore: le righe dell'utente nella sua conversazione, una per turno.
async function turni(app) {
  const [s] = await stato(app);
  if (!s) return [];
  const c = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  return ((c && c.messages) || []).filter((m) => m.role === 'user').map((m) => String(m.text || m.content || ''));
}

async function modelloFintoDelMain(app) {
  await modelloFinto(app, [{ text: 'Fatto.' }]);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const orig = P.completeWithFallback;
    const prima = globalThis.__chatFinta_restore;
    P.completeWithFallback = (opts) => (opts && Array.isArray(opts.tools) && opts.tools.length ? P.streamCompleteWithFallback(opts) : orig(opts));
    globalThis.__chatFinta_restore = () => { prima(); P.completeWithFallback = orig; };
  });
}

// Come l'elenco virtuale di WhatsApp Web: nel DOM ci sono solo le prime `n` righe.
const virtuale = (page, n) => page.evaluate((k) => {
  const orig = window.disegna;
  window.disegna = () => { orig(); [...document.querySelectorAll('#lista [role=listitem]')].slice(k).forEach((r) => r.remove()); };
  window.disegna();
}, n);

async function osservaWhatsapp(app, shell, testServer) {
  await home(app);
  await modelloFintoDelMain(app);
  const a = await apri(app, shell, testServer.html(paginaWhatsapp(CHAT(), 'Gruppo cena')));
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), a.id);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, acceso: true });
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), await casaId(app));
  return a;
}

test('r1 una chat scelta che è scesa nell\'elenco resta nel tasto destro, con la sua voce per toglierla', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const a = await osservaWhatsapp(app, shell, testServer);
  await virtuale(a.page, 4);
  const add = await shell.evaluate((i) => window.filoShell.tabs.osservaChat(i, { aggiungi: 'Lavoro' }), a.id);
  expect(add, JSON.stringify(add)).toMatchObject({ ok: true });
  await expect.poll(async () => (await stato(app)).map((x) => x.scelta), { timeout: 10_000 }).toEqual([{ tutte: false, chat: ['Gruppo cena', 'Lavoro'] }]);
  // Le chat non osservate ricevono messaggi e salgono: «Lavoro» esce dalle righe disegnate.
  await a.page.evaluate(() => { for (const c of ['A1', 'A2', 'A3', 'A4']) window.arriva(c, c, 'ciao di nuovo'); });
  await a.page.waitForTimeout(3500);
  const voci = await shell.evaluate(async (i) => window.SN_MENU_LINGUETTA.vociChat(await window.filoShell.tabs.osservaInfo(i)).map((v) => v.label), a.id);
  expect(voci, JSON.stringify(voci)).toContain('Togli «Lavoro»');
  await ripristina(app);
});

test('r1 Filo che apre una chat per leggerla torna alla chat che l\'utente aveva aperto anche se quella è scesa nell\'elenco', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const a = await osservaWhatsapp(app, shell, testServer);
  await virtuale(a.page, 4);
  await a.page.evaluate(() => window.apri('Mario'));
  await a.page.waitForTimeout(3500);
  // Altre chat salgono sopra «Mario», che esce dalle righe disegnate.
  await a.page.evaluate(() => { for (const c of ['A1', 'A2', 'A3']) window.arriva(c, c, 'ciao di nuovo'); });
  await a.page.waitForTimeout(3500);
  await a.page.evaluate(() => { window.arriva('Gruppo cena', 'Sara', 'ciao'); window.arriva('Gruppo cena', 'Sara', 'apri la mappa di Roma'); });
  await expect.poll(async () => (await turni(app)).length, { timeout: 30_000 }).toBe(1);
  await expect.poll(() => a.page.evaluate(() => window.aperte.at(-1)), { timeout: 8000 }).toBe('Mario');
  await ripristina(app);
});

test('r2 lo stesso comando scritto due volte dal telefono in una chat osservata ma chiusa fa due turni', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const a = await osservaWhatsapp(app, shell, testServer);
  await a.page.evaluate(() => window.apri('Mario'));
  await a.page.waitForTimeout(3500);
  await a.page.evaluate(() => window.arriva('Gruppo cena', 'Tu', 'metti il prossimo video', true));
  await expect.poll(async () => (await turni(app)).length, { timeout: 30_000 }).toBe(1);
  await a.page.waitForTimeout(3000);
  await a.page.evaluate(() => window.arriva('Gruppo cena', 'Tu', 'metti il prossimo video', true));
  await expect.poll(async () => (await turni(app)).length, { timeout: 20_000 }).toBe(2);
  await ripristina(app);
});

test('r3 una foto e un messaggio insieme in una chat chiusa: Filo legge il messaggio nuovo, non rifà la richiesta di prima', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const a = await osservaWhatsapp(app, shell, testServer);
  await a.page.evaluate(() => window.apri('Mario'));
  await a.page.waitForTimeout(3500);
  await a.page.evaluate(() => window.arriva('Gruppo cena', 'Anna', 'metti Bohemian Rhapsody'));
  await expect.poll(async () => (await turni(app)).length, { timeout: 30_000 }).toBe(1);
  await a.page.waitForTimeout(3000);
  // Una foto senza didascalia (nessun testo) e subito dopo un messaggio.
  await a.page.evaluate(() => { window.arriva('Gruppo cena', 'Anna', ''); window.arriva('Gruppo cena', 'Anna', 'e poi la playlist di ieri'); });
  await expect.poll(async () => (await turni(app)).length, { timeout: 30_000 }).toBe(2);
  const t = (await turni(app))[1];
  expect(t).toContain('e poi la playlist di ieri');
  expect(t).not.toContain('Bohemian Rhapsody');
  await ripristina(app);
});

test('r4 l\'utente apre la chat osservata appena arriva un messaggio: il messaggio non si perde', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  const a = await osservaWhatsapp(app, shell, testServer);
  await a.page.evaluate(() => window.apri('Mario'));
  await a.page.waitForTimeout(3500);
  await a.page.evaluate(() => window.arriva('Gruppo cena', 'Anna', 'apri il meteo di Milano'));
  await a.page.waitForTimeout(300);
  await a.page.evaluate(() => window.apri('Gruppo cena'));
  await expect.poll(async () => (await turni(app)).join('\n'), { timeout: 20_000 }).toContain('apri il meteo di Milano');
  await ripristina(app);
});
