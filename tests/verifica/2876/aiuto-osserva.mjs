// Aiuti comuni alle prove del giro 2 di #2876: pagina che imita una chat, modello finto anche per i turni del main.
import { expect } from '../../fixtures/electron.mjs';
import { modelloFinto, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { paginaDellaScheda } from '../../helpers/schede.mjs';

export const CHAT = (titolo, righe = []) => `<title>${titolo}</title><h1>${titolo}</h1><div id="msgs">${righe.map((r) => `<p>${r}</p>`).join('')}</div>
<script>window.aggiungi = (t) => { const p = document.createElement('p'); p.textContent = t; document.getElementById('msgs').appendChild(p); };</script>`;

export async function apri(app, shell, url) {
  const r = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  let page = null;
  await expect.poll(async () => Boolean(page = await paginaDellaScheda(app, r.id, (p) => p.url().startsWith(url))), { timeout: 15_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  return { id: r.id, page };
}

export const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());
const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join('\n'));
export const turniAlModello = async (app) => [...new Set((await chiamateAlModello(app))
  .flatMap((msgs) => msgs.map(testoDi).filter((t) => /scritto altri, non l'utente/.test(t))))];

export async function modelloFintoDelMain(app, giri) {
  await modelloFinto(app, giri);
  await app.evaluate(() => {
    const P = globalThis.SN_PROVIDERS;
    const orig = P.completeWithFallback;
    const prima = globalThis.__chatFinta_restore;
    P.completeWithFallback = (opts) => (opts && Array.isArray(opts.tools) && opts.tools.length ? P.streamCompleteWithFallback(opts) : orig(opts));
    globalThis.__chatFinta_restore = () => { prima(); P.completeWithFallback = orig; };
  });
}

export async function accendi(shell, id) {
  const r = await shell.evaluate((i) => window.filoShell.tabs.osserva(i), id);
  expect(r, JSON.stringify(r)).toMatchObject({ ok: true, acceso: true });
}

export const urlAperti = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => String(t.url || '')) : [])));
