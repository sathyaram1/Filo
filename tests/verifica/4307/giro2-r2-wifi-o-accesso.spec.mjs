// #4307 giro 2, rilievo 2: su un sito http una pagina al posto del file è presa per il wi-fi o per l'accesso guardando
// solo se il rimando cambia sito, e nei due casi opposti il download non arriva in fondo o non dice cosa serve.
import { test, expect } from '../../fixtures/electron.mjs';
import { MB, corpoACaso, serverCheCade } from '../../helpers/serverCheCade.mjs';

const pagina = (testo) => (_q, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(`<!doctype html><html><body>${testo}</body></html>`); return true; };

async function scendi({ app, shell }, srv, nome) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${srv.base}/`);
  let page = null;
  await expect.poll(() => Boolean(page = app.windows().find((w) => w.url() === `${srv.base}/`))).toBe(true);
  await page.locator(`a[href="/${nome}"]`).click();
  const voce = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).find((r) => r.url.includes(nome)) || {};
  await expect.poll(async () => (await voce()).receivedBytes || 0, { timeout: 30_000 }).toBeGreaterThan(MB);
  return voce;
}

test('r2 la pagina del wi-fi data al posto del file, senza rimando: andata via, il file arriva da solo', async ({ app, shell }) => {
  test.setTimeout(150_000);
  const file = { 'orario.pdf': { corpo: corpoACaso(5), riprese: true, etag: '"e"', pezzo: 24 * 1024 } };
  const srv = await serverCheCade(file);
  try {
    const voce = await scendi({ app, shell }, srv, 'orario.pdf');
    file['orario.pdf'].rispondi = pagina('Benvenuto in hotel. <form><input name="camera"><button>Naviga</button></form>');
    srv.singhiozza();
    await new Promise((r) => setTimeout(r, 15_000));
    delete file['orario.pdf'].rispondi;
    await expect.poll(async () => (await voce()).state, { timeout: 75_000 }).toBe('completed');
  } finally { await srv.close(); }
});

test('r2 l’accesso scaduto che rimanda alla pagina di accesso di un altro sito lo dice, con «Accedi»', async ({ app, shell }) => {
  test.setTimeout(150_000);
  const sso = await serverCheCade({ login: { rispondi: pagina('<form><input name="u"><input type="password"></form>') } }, { host: '127.0.0.3' });
  const file = { 'dispensa.pdf': { corpo: corpoACaso(5), riprese: true, etag: '"e"', pezzo: 24 * 1024 } };
  const srv = await serverCheCade(file);
  try {
    const voce = await scendi({ app, shell }, srv, 'dispensa.pdf');
    file['dispensa.pdf'].rispondi = (_q, res) => { res.writeHead(302, { Location: `${sso.base}/login` }); res.end(); return true; };
    srv.singhiozza();
    await expect.poll(async () => (await voce()).causa || '', { timeout: 75_000 }).toBe('accesso');
  } finally { await srv.close(); await sso.close(); }
});
