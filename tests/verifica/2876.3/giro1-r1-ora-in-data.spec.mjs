// Verifica #2876.3, giro 1: l'ora corta di X che dopo un giorno diventa la data («23 h» → «6 dic», «23h» → «Dec 6») è
// lo stesso scorrere del tempo: niente turno pagato.

import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  expect(r && r.id).toBeTruthy();
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}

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

for (const [prima, dopo] of [['23 h', '6 dic'], ['23h', 'Dec 6']]) {
  test(`r1 su X «${prima}» che diventa «${dopo}» non fa partire turni`, async ({ app, shell, testServer }) => {
    test.setTimeout(90_000);
    await home(app);
    await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
    const p = await apri(app, shell, testServer.html(`<title>Profilo</title><p>Marco @marco · <span id="r">${prima}</span></p><p>Stasera concerto in piazza</p>`));
    const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), p.id);
    expect(r).toMatchObject({ ok: true });
    await p.page.waitForTimeout(2000);
    await p.page.evaluate((t) => { document.getElementById('r').textContent = t; }, dopo);
    await p.page.waitForTimeout(8000);
    expect(await turniAlModello(app)).toEqual([]);
    expect((await app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato()))[0].turni).toBe(0);
    await ripristina(app);
  });
}
