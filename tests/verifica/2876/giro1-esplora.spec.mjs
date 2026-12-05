// Verifica #2876, giro 1: la scheda osservata.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const CHAT = (titolo, righe = []) => `<title>${titolo}</title><h1>${titolo}</h1><div id="msgs">${righe.map((r) => `<p>${r}</p>`).join('')}</div>
<script>window.aggiungi = (t) => { const p = document.createElement('p'); p.textContent = t; document.getElementById('msgs').appendChild(p); };</script>`;

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  expect(r && r.id).toBeTruthy();
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}

const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());
const urlAperti = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => String(t.url || '')) : [])));
const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
const turniAlModello = async (app) => [...new Set((await chiamateAlModello(app))
  .flatMap((msgs) => msgs.map(testoDi).filter((t) => /scritto altri, non l'utente/.test(t))))];

async function modelloFintoDelMain(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const orig = P.completeWithFallback;
    const prima = globalThis.__chatFinta_restore;
    P.completeWithFallback = (opts) => (opts && Array.isArray(opts.tools) && opts.tools.length ? P.streamCompleteWithFallback(opts) : orig(opts));
    globalThis.__chatFinta_restore = () => { prima(); P.completeWithFallback = orig; };
  });
}

async function accendi(shell, id) {
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), id);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, acceso: true });
}

test('esplora: «metti Bohemian Rhapsody su YouTube» apre YouTube senza conferma', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'y1', name: 'NAVIGA', arguments: JSON.stringify({ url: 'https://www.youtube.com', cerca_nel_sito: 'Bohemian Rhapsody' }) }] },
    { text: 'Metto Bohemian Rhapsody su YouTube.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo cena', ['Marco: ciao'])));
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Luca: metti Bohemian Rhapsody su YouTube'));
  await expect.poll(async () => (await turniAlModello(app)).length, { timeout: 30_000 }).toBe(1);
  const [s] = await stato(app);
  await expect.poll(async () => {
    const c = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
    return (c && c.messages.filter((m) => m.role === 'filo').length) || 0;
  }, { timeout: 30_000 }).toBeGreaterThan(0);
  const chat = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  const esiti = chat.messages.filter((m) => m.role === 'filo').flatMap((m) => m.esiti || []);
  console.log('[verifica] esiti youtube:', JSON.stringify(esiti).slice(0, 1500));
  console.log('[verifica] url aperti:', JSON.stringify(await urlAperti(app)));
  await expect.poll(async () => (await urlAperti(app)).some((u) => /youtube\.com/.test(u)), { timeout: 10_000 }).toBe(true);
  await ripristina(app);
});

test('esplora: un contatore che sale ogni quattro secondi non fa partire turni', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const c = await apri(app, shell, testServer.html('<title>Contatore</title><p>Persone collegate: <span id="v">100</span></p><script>let n = 100; setInterval(() => { v.textContent = String(++n); }, 4000);</script>'));
  await accendi(shell, c.id);
  await c.page.waitForTimeout(30_000);
  const s = await stato(app);
  console.log('[verifica] contatore, turni:', JSON.stringify(s.map((x) => x.turni)), JSON.stringify(await turniAlModello(app)).slice(0, 800));
  expect(await turniAlModello(app)).toHaveLength(0);
  await ripristina(app);
});

test('esplora: a parole, da una chat della home, «osserva questa scheda» e «smetti» funzionano', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'o1', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({}) }] },
    { text: 'Osservo la scheda.' },
    { text: '', toolCalls: [{ id: 'o2', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ spegni: true }) }] },
    { text: 'Ho smesso.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), a.id);
  const chatId = 'verifica-' + Date.now();
  const r1 = await app.evaluate(async (_e, c) => JSON.parse(JSON.stringify(await globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'osserva questa scheda', chatId: c, threadHistory: [] }) || null)), chatId);
  console.log('[verifica] accendi a parole:', JSON.stringify(r1).slice(0, 800));
  await expect.poll(async () => (await stato(app)).map((x) => x.id), { timeout: 10_000 }).toEqual([a.id]);
  await expect(shell.locator(`.tab[data-id="${a.id}"] .tab-osserva`)).toBeVisible();
  await shell.screenshot({ path: 'tests/.shots/verifica-2876-linguetta-chiaro.png' });
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }); });
  await shell.waitForTimeout(800);
  await shell.locator(`.tab[data-id="${a.id}"] .tab-osserva`).hover();
  await shell.waitForTimeout(900);
  await shell.screenshot({ path: 'tests/.shots/verifica-2876-linguetta-scuro.png' });
  const r2 = await app.evaluate(async (_e, c) => JSON.parse(JSON.stringify(await globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'smetti di osservare', chatId: c, threadHistory: [] }) || null)), chatId);
  console.log('[verifica] spegni a parole:', JSON.stringify(r2).slice(0, 800));
  await expect.poll(async () => (await stato(app)).length, { timeout: 10_000 }).toBe(0);
  await ripristina(app);
});

test('esplora: l\'utente scrive «smetti» nella conversazione della scheda osservata', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [
    { text: 'Ciao a tutti, niente da fare.' },
    { text: '', toolCalls: [{ id: 's1', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ spegni: true }) }] },
    { text: 'Ho smesso di osservare.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await accendi(shell, a.id);
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Anna: ciao!'));
  await expect.poll(async () => (await turniAlModello(app)).length, { timeout: 30_000 }).toBe(1);
  const [s] = await stato(app);
  await expect.poll(async () => {
    const ch = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
    return (ch && ch.messages.filter((m) => m.role === 'filo').length) || 0;
  }, { timeout: 30_000 }).toBeGreaterThan(0);
  // Il turno dell'utente nella conversazione dell'osservatore, come la manda la home.
  const r = await app.evaluate(async (_e, chatId) => {
    const ch = globalThis.SN_FILO_CHATS.get(chatId);
    const storia = (await ch).messages.map((m) => ({ role: m.role === 'filo' ? 'assistant' : 'user', content: m.text }));
    const out = await globalThis.SN_HANDLE_FILO_CHAT({ userMessage: 'smetti di osservare', chatId, threadHistory: storia });
    return JSON.parse(JSON.stringify(out || null));
  }, s.chat);
  console.log('[verifica] smetti dalla conversazione:', JSON.stringify(r).slice(0, 1500));
  const dopo = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  console.log('[verifica] esiti nella conversazione:', JSON.stringify(dopo.messages.map((m) => [m.role, m.text, m.esiti])).slice(0, 2500));
  const ch = await chiamateAlModello(app);
  console.log('[verifica] ultima chiamata, coda:', JSON.stringify(ch[ch.length - 1].slice(-2)).slice(0, 1500));
  await expect.poll(async () => (await stato(app)).length, { timeout: 10_000 }).toBe(0);
  await ripristina(app);
});
