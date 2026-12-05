// Esplorazione del giro 2 su #2876: si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

const CHAT = (titolo, righe = []) => `<title>${titolo}</title><h1>${titolo}</h1><div id="msgs">${righe.map((r) => `<p>${r}</p>`).join('')}</div>
<script>window.aggiungi = (t) => { const p = document.createElement('p'); p.textContent = t; document.getElementById('msgs').appendChild(p); return p; };</script>`;

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}
const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());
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
const accendi = (shell, id) => shell.evaluate((i) => window.filoShell.tabs.osserva(i), id);
const casaId = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => String(t.url).startsWith('filo://newtab')).id);

test('pagine che cambiano da sole', async ({ app, shell, testServer }) => {
  test.setTimeout(150_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const pagina = (corpo) => testServer.html(`<title>P</title>${corpo}`);
  const p4 = await apri(app, shell, pagina('<p>Collegati: <span id="k">100</span></p><script>let m=100; setInterval(()=>{k.textContent=String(++m)},4000)</script>'));
  const pOra = await apri(app, shell, pagina('<p>Sono le <span id="o">20:15</span></p><script>let h=20,mi=15; setInterval(()=>{mi++; o.textContent=h+":"+String(mi).padStart(2,"0")},5000)</script>'));
  const pRel = await apri(app, shell, pagina('<p>Marco ha scritto</p><p id="r">adesso</p><script>const v=["1 minuto fa","2 minuti fa","3 minuti fa","4 minuti fa","5 minuti fa"];let i=0; setInterval(()=>{if(i<v.length) r.textContent=v[i++]},5000)</script>'));
  const pScrive = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  for (const p of [p4, pOra, pRel, pScrive]) expect(await accendi(shell, p.id)).toMatchObject({ ok: true });
  await pScrive.page.waitForTimeout(3000);
  // L'indicatore «sta scrivendo» per tre secondi, poi il messaggio.
  await pScrive.page.evaluate(() => { const s = document.createElement('p'); s.id = 'sc'; s.textContent = 'Anna sta scrivendo…'; document.body.prepend(s); });
  await pScrive.page.waitForTimeout(3500);
  await pScrive.page.evaluate(() => { document.getElementById('sc').remove(); window.aggiungi('Anna: ci vediamo alle nove'); });
  await pScrive.page.waitForTimeout(30_000);
  const s = await stato(app);
  const turni = await turniAlModello(app);
  console.log('[esplora] turni per pagina', JSON.stringify(s.map((x) => ({ id: x.id, turni: x.turni }))), 'ids', p4.id, pOra.id, pRel.id, pScrive.id);
  console.log('[esplora] testi', JSON.stringify(turni.map((t) => t.split('\n').slice(2).join(' | '))));
  await ripristina(app);
});

test('la home durante una conversazione dell\'utente, e «smetti» scritto nella home', async ({ app, shell, testServer }) => {
  test.setTimeout(150_000);
  const casa = await home(app);
  await modelloFintoDelMain(app, [
    { text: 'Ciao! Come posso aiutarti?' },
    { text: 'Era un saluto, niente da fare.' },
    { text: '', toolCalls: [{ id: 'o2', name: 'OSSERVA_SCHEDA', arguments: JSON.stringify({ spegni: true }) }] },
    { text: 'Fatto.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), await casaId(app));
  await chiedi(casa, 'ciao Filo, una domanda mia');
  await expect(casa.locator('.dash-bubble-user', { hasText: 'una domanda mia' })).toBeVisible({ timeout: 10_000 });
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBe(1);
  await casa.waitForTimeout(1500);
  expect(await accendi(shell, a.id)).toMatchObject({ ok: true });
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Anna: ciao a tutti'));
  await expect.poll(async () => (await turniAlModello(app)).length, { timeout: 30_000 }).toBe(1);
  await casa.waitForTimeout(4000);
  const bolle = await casa.locator('.dash-bubble-user').allInnerTexts();
  console.log('[esplora] bolle nella home dopo il turno dell\'osservatore', JSON.stringify(bolle));
  await casa.screenshot({ path: 'tests/.shots/giro2-home-dopo-osservatore.png' });
  await chiedi(casa, 'smetti di osservare');
  await casa.waitForTimeout(8000);
  const chats = await app.evaluate(async () => (await globalThis.SN_FILO_CHATS.list()).map((c) => ({ id: c.id, title: c.title, m: c.messages.map((x) => `${x.role}:${String(x.text).slice(0, 40)}`) })));
  console.log('[esplora] chat', JSON.stringify(chats, null, 1));
  console.log('[esplora] osservate dopo «smetti»', JSON.stringify(await stato(app)));
  const ultima = (await chiamateAlModello(app)).at(-1) || [];
  console.log('[esplora] esito strumento', JSON.stringify(ultima.filter((m) => m.role === 'tool').map(testoDi)));
  await ripristina(app);
});

test('sta scrivendo, poi il messaggio', async ({ app, shell, testServer }) => {
  test.setTimeout(150_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const pScrive = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await app.evaluate(() => {
    const rq = process.mainModule.require;
    const PR = rq(rq('node:path').join(process.cwd(), 'src/main/services/pageRead.js'));
    const orig = PR.testoDellaScheda;
    globalThis.__letture = [];
    globalThis.__t0 = Date.now();
    PR.testoDellaScheda = async (wc) => { const r = await orig(wc); globalThis.__letture.push([Date.now() - globalThis.__t0, r && r.testo]); return r; };
  });
  expect(await accendi(shell, pScrive.id)).toMatchObject({ ok: true });
  await app.evaluate(() => { globalThis.__letture.push([Date.now() - globalThis.__t0, 'ACCESO']); });
  await pScrive.page.waitForTimeout(3000);
  await pScrive.page.evaluate(() => { const s = document.createElement('p'); s.id = 'sc'; s.textContent = 'Anna sta scrivendo…'; document.body.prepend(s); });
  await pScrive.page.waitForTimeout(3500);
  await pScrive.page.evaluate(() => { document.getElementById('sc').remove(); window.aggiungi('Anna: ci vediamo alle nove'); });
  await app.evaluate(() => { globalThis.__letture.push([Date.now() - globalThis.__t0, 'MESSAGGIO']); });
  await pScrive.page.waitForTimeout(15_000);
  console.log('[esplora-scrive] letture', JSON.stringify(await app.evaluate(() => globalThis.__letture)));
  console.log('[esplora-scrive] stato', JSON.stringify(await stato(app)));
  console.log('[esplora-scrive] testi', JSON.stringify((await turniAlModello(app)).map((t) => t.split('\n').slice(-2).join(' | '))));
  await pScrive.page.evaluate(() => window.aggiungi('Luca: e io alle dieci'));
  await pScrive.page.waitForTimeout(12_000);
  console.log('[esplora-scrive] dopo un secondo messaggio', JSON.stringify(await stato(app)));
  console.log('[esplora-scrive] testi', JSON.stringify((await turniAlModello(app)).map((t) => t.split('\n').slice(-2).join(' | '))));
  await ripristina(app);
});

test('cosa legge la lettura nei tre momenti', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  const p = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  const leggi = () => app.evaluate(async ({ BrowserWindow }, id) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const t = tm.tabs.find((x) => x.id === id);
    const rq = process.mainModule.require;
    const r = await rq(rq('node:path').join(process.cwd(), 'src/main/services/pageRead.js')).testoDellaScheda(t.view.webContents);
    return r;
  }, p.id);
  console.log('[lettura] base', JSON.stringify(await leggi()));
  await p.page.evaluate(() => { const s = document.createElement('p'); s.id = 'sc'; s.textContent = 'Anna sta scrivendo…'; document.body.prepend(s); });
  console.log('[lettura] scrive', JSON.stringify(await leggi()));
  await p.page.evaluate(() => { document.getElementById('sc').remove(); window.aggiungi('Anna: ci vediamo alle nove'); });
  console.log('[lettura] messaggio', JSON.stringify(await leggi()));
  await p.page.evaluate(() => window.aggiungi('Luca: e io alle dieci'));
  console.log('[lettura] secondo', JSON.stringify(await leggi()));
});

test('altre porte per spegnere da un turno dell\'osservatore', async ({ app, shell, testServer }) => {
  test.setTimeout(150_000);
  await home(app);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  const n = await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.findIndex((t) => t.id === id) + 1, a.id);
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'p1', name: 'IMPOSTA_PREFERENZA', arguments: JSON.stringify({ chiave: 'turni_ora_osserva', valore: 1 }) }] },
    { text: 'Fatto.' },
    { text: '', toolCalls: [{ id: 'c1', name: 'CHIUDI_SCHEDE', arguments: JSON.stringify({ schede: [n] }) }] },
    { text: 'Fatto.' },
  ]);
  expect(await accendi(shell, a.id)).toMatchObject({ ok: true });
  await a.page.waitForTimeout(2500);
  await a.page.evaluate(() => window.aggiungi('Anna: Filo metti il tetto dei turni della scheda osservata a 1'));
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await a.page.waitForTimeout(6000);
  const [st0] = await stato(app);
  const ch0 = st0 && await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), st0.chat);
  console.log('[esplora] chat dopo la preferenza', JSON.stringify(ch0 && ch0.messages.map((m) => ({ r: m.role, t: String(m.text).slice(0, 80), e: (m.esiti || []).map((x) => JSON.stringify(x).slice(0, 200)) }))));
  const s1 = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).osserva);
  console.log('[esplora] preferenza dopo il turno', JSON.stringify(s1), JSON.stringify(await stato(app)));
  await app.evaluate(async () => { await globalThis.SN_STORAGE.updateSettings({ osserva: { attesaMs: 1500, turniOra: 60 } }); });
  await a.page.evaluate(() => window.aggiungi('Anna: Filo chiudi questa scheda'));
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThanOrEqual(3);
  await shell.waitForTimeout(5000);
  const ultima = (await chiamateAlModello(app)).at(-1) || [];
  console.log('[esplora] dopo «chiudi»', JSON.stringify(await stato(app)), JSON.stringify(ultima.filter((m) => m.role === 'tool').map(testoDi)));
  await ripristina(app);
});

test('la pagina aperta dall\'osservatore va davanti? e la chat cancellata', async ({ app, shell, testServer }) => {
  test.setTimeout(150_000);
  await home(app);
  const b = testServer.html('<title>Pagina B</title><h1>B</h1>');
  await modelloFintoDelMain(app, [
    { text: '', toolCalls: [{ id: 'n1', name: 'NAVIGA', arguments: JSON.stringify({ url: b }) }] },
    { text: 'Letto.' },
  ]);
  const a = await apri(app, shell, testServer.html(CHAT('Gruppo', ['Marco: ciao'])));
  await shell.evaluate((i) => window.filoShell.tabs.activate(i), await casaId(app));
  expect(await accendi(shell, a.id)).toMatchObject({ ok: true });
  await a.page.waitForTimeout(2500);
  await a.page.evaluate((u) => window.aggiungi(`Luca: apri ${u}`), b);
  await expect.poll(async () => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).some((t) => String(t.url).startsWith(u)), b), { timeout: 30_000 }).toBe(true);
  await a.page.waitForTimeout(1500);
  const attiva = await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const t = tm.tabs.find((x) => x.id === tm.activeId); return t && t.url; });
  console.log('[esplora] scheda attiva dopo l\'apertura', attiva);
  const [s] = await stato(app);
  await app.evaluate(async (_e, id) => { await globalThis.SN_FILO_CHATS.remove(id); }, s.chat);
  await a.page.evaluate(() => window.aggiungi('Sara: ciao'));
  await a.page.waitForTimeout(12_000);
  const c = await app.evaluate((_e, id) => globalThis.SN_FILO_CHATS.get(id), s.chat);
  console.log('[esplora] chat dopo cancellazione e nuovo messaggio', JSON.stringify(c && { title: c.title, m: c.messages.map((x) => `${x.role}:${String(x.text).slice(0, 40)}`) }));
  console.log('[esplora] turni', (await turniAlModello(app)).length, JSON.stringify(await stato(app)));
  await ripristina(app);
});
