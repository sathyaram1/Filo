// #2886.3 — una scheda chiusa torna con Indietro da ogni strada: la chat (per voce o per indirizzo), le pagine di Filo e
// la sessione salvata dopo un riavvio, come con Ctrl+Shift+T. Siti del server di prova, modello finto.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';

const tm = (app, fn, arg) => app.evaluate(({ BrowserWindow }, { fn, arg }) => {
  const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return new Function('tm', 'arg', `return (${fn})(tm, arg);`)(t, arg);
}, { fn: fn.toString(), arg });
const schedaSu = (app, url) => tm(app, (t, u) => (t.tabs.find((x) => x.url === u) || {}).id || null, url);
const idInArchivio = (app, url) => app.evaluate(async (_e, u) => ((await globalThis.SN_ARCHIVED_TABS.listMeta()).find((x) => x.url === u) || {}).id || null, url);

// Una pagina, il suo collegamento seguito nella stessa scheda, e la scheda chiusa.
async function chiusaDopoUnCollegamento(app, openTab, testServer) {
  const seconda = testServer.html('<!doctype html><title>Seconda pagina</title><p>due</p>');
  const prima = testServer.html(`<!doctype html><title>Prima pagina</title><p><a id="avanti" href="${seconda}">avanti</a></p>`);
  const p = await openTab(prima);
  await p.click('#avanti');
  let id = null;
  await expect.poll(async () => (id = await schedaSu(app, seconda)), { timeout: 10_000 }).toBeTruthy();
  await expect.poll(() => tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'indietro'), id)).toBe(true);
  return { prima, seconda, id };
}

async function chiudiInArchivio(app, id, url) {
  await tm(app, (t, i) => t.closeTab(i), id);
  let arch = null;
  await expect.poll(async () => (arch = await idInArchivio(app, url)), { timeout: 10_000, message: 'nell\'archivio' }).toBeTruthy();
  // Come dopo un riavvio: la pila di Ctrl+Shift+T è vuota, la scheda sta solo nell'archivio.
  await tm(app, (t, a) => t._pilaChiuse().dimentica([a]), arch);
  return arch;
}

async function indietroTornaAllaPrima(app, url, prima) {
  let r = null;
  await expect.poll(async () => (r = await schedaSu(app, url)), { timeout: 10_000, message: 'la scheda è tornata' }).toBeTruthy();
  await tm(app, (t, i) => t.activate(i), r);
  await expect.poll(() => tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'indietro'), r), { message: 'Indietro ha dove andare' }).toBe(true);
  await tm(app, (t, i) => t.goBack(i), r);
  await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).url, r), { timeout: 10_000, message: 'Indietro torna alla prima pagina' }).toBe(prima);
  await expect.poll(() => tm(app, (t, i) => (t.tabs.find((x) => x.id === i) || {}).title, r), { timeout: 10_000 }).toBe('Prima pagina');
}

test('«riaprimi la pagina di prima» in chat e il «Riapri» delle pagine di Filo ridanno la scheda con Indietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await home(app);
  // Dalla chat, per voce dell'archivio.
  const a = await chiusaDopoUnCollegamento(app, openTab, testServer);
  const archA = await chiudiInArchivio(app, a.id, a.seconda);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'r1', name: 'RIAPRI_SCHEDA', arguments: JSON.stringify({ id: archA }) }] },
    { text: 'Eccola.' },
  ]);
  await chiedi(page, 'riaprimi la pagina di prima');
  await indietroTornaAllaPrima(app, a.seconda, a.prima);
  await ripristina(app);

  // Da una pagina di Filo (la ricerca nel filo, la cronologia): la stessa domanda che fanno loro.
  const b = await chiusaDopoUnCollegamento(app, openTab, testServer);
  const archB = await chiudiInArchivio(app, b.id, b.seconda);
  const h = await home(app);
  expect((await h.evaluate((id) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.REOPEN_ARCHIVED_TAB, id }), archB)).ok).toBe(true);
  await indietroTornaAllaPrima(app, b.seconda, b.prima);

  // E Ctrl+Shift+T dall'archivio, come dopo un riavvio.
  const c = await chiusaDopoUnCollegamento(app, openTab, testServer);
  await chiudiInArchivio(app, c.id, c.seconda);
  await tm(app, (t) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }));
  await indietroTornaAllaPrima(app, c.seconda, c.prima);
});

test('la chat che riapre una scheda chiusa col suo indirizzo la ridà con Indietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await home(app);
  const a = await chiusaDopoUnCollegamento(app, openTab, testServer);
  await chiudiInArchivio(app, a.id, a.seconda);
  const r = await app.evaluate((_e, url) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'NAVIGA', url }, { parole: 'riaprimi la seconda pagina' }), a.seconda);
  expect(r.executed, JSON.stringify(r)).toBe(true);
  await indietroTornaAllaPrima(app, a.seconda, a.prima);
});

test('una pagina tolta dal filo esce anche dall\'Indietro delle schede chiuse che l\'avevano dietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await home(app);
  const a = await chiusaDopoUnCollegamento(app, openTab, testServer);
  const arch = await chiudiInArchivio(app, a.id, a.seconda);
  const dietro = () => app.evaluate(async (_e, i) => (((await globalThis.SN_ARCHIVED_TABS.list()).find((t) => t.id === i) || {}).storia || { prima: [] }).prima.map((v) => v.url), arch);
  expect(await dietro()).toEqual([a.prima]);
  await app.evaluate(async (_e, url) => globalThis.SN_ARCHIVED_TABS.dimenticaPagine({ url }), a.prima);
  expect(await dietro(), 'la pagina tolta non resta dietro la scheda chiusa').toEqual([]);
  await tm(app, (t, i) => t.riapriChiusa({ tasto: 'ctrl_shift_t' }), arch);
  let r = null;
  await expect.poll(async () => (r = await schedaSu(app, a.seconda)), { timeout: 10_000 }).toBeTruthy();
  expect(await tm(app, (t, i) => t.puoTornare(t.tabs.find((x) => x.id === i), 'indietro'), r)).toBe(false);
});

test('riaperto Filo, la scheda della sessione salvata torna con Indietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  await home(app);
  const a = await chiusaDopoUnCollegamento(app, openTab, testServer);
  const stato = await tm(app, (t) => t.sessionState());
  expect(stato.storie && stato.storie.some((s) => s && s.prima.some((v) => v.url === a.prima)), 'la sessione ricorda la pagina di prima').toBe(true);
  await tm(app, (t, i) => t.closeTab(i), a.id);
  await tm(app, async (t, s) => { await globalThis.SN_STORAGE.setRaw(t._sessionKey(), s); await t.restoreSession(); }, stato);
  await indietroTornaAllaPrima(app, a.seconda, a.prima);
});
