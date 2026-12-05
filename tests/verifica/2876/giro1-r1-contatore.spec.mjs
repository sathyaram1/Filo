// Verifica #2876, giro 1, rilievo 1: una pagina con un numero che cambia ogni pochi secondi non deve far partire turni.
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

test('r1 un contatore che sale ogni quattro secondi, osservato per mezzo minuto, non fa partire nessun turno', async ({ app, shell, testServer }) => {
  test.setTimeout(120_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const c = await apri(app, shell, testServer.html('<title>Contatore</title><p>Persone collegate: <span id="v">100</span></p><script>let n = 100; setInterval(() => { v.textContent = String(++n); }, 4000);</script>'));
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), c.id);
  expect(r).toMatchObject({ ok: true, acceso: true });
  await c.page.waitForTimeout(30_000);
  expect(await turniAlModello(app)).toHaveLength(0);
  await ripristina(app);
});
