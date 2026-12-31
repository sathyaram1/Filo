import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const esegui = (app, a, ctx = {}) => app.evaluate(async (_e, [x, c]) => {
  const t0 = Date.now();
  try { const r = await globalThis.SN_EXECUTE_FILO_ACTION(x, c); return { ex: r.executed, conf: r.needsConfirm ? JSON.stringify(r).slice(0, 500) : '', out: JSON.stringify(r.output || null).slice(0, 400), ms: Date.now() - t0 }; } catch (e) { return { errore: String(e).slice(0, 300) }; }
}, [a, ctx]);
const dico = (k, v) => console.log(`§§ ${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const PAG = `<!doctype html><title>Impostazioni segrete</title><h1>Dati personali SEGRETO-42</h1><p>${'This is an english paragraph about personal data. '.repeat(10)}</p><div id="msgs"></div>
<button onclick="document.title='CLICCATO'">Vai</button><img width=300 height=300 src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><rect width='300' height='300' fill='red'/></svg>"><textarea aria-label="Nome"></textarea>`;
const stato = (app) => app.evaluate(() => globalThis.SN_OSSERVA_MAIN.stato());

async function preso(app, openTab, testServer, prepara) {
  await home(app);
  const p = await openTab(testServer.html(PAG));
  await prepara();
  return p;
}
async function giro(app, p, k) {
  for (const a of [{ type: 'OSSERVA_SCHEDA', scheda: 2 }, { type: 'CERCA_IMMAGINE', scheda: 2 }]) dico(`${k} ${a.type}`, await esegui(app, a, { confirmed: true }));
  dico(`${k} osservate`, await stato(app));
  dico(`${k} schede`, await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.map((t) => String(t.url || '').slice(0, 80)) : []))));
}

test('interruttore spento, dopo il sì', async ({ app, openTab, testServer }) => {
  test.setTimeout(100_000);
  const p = await preso(app, openTab, testServer, () => app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } })));
  await giro(app, p, 'spento');
});

test('osservazione già accesa, poi si spegne la lettura', async ({ app, openTab, testServer }) => {
  test.setTimeout(100_000);
  const p = await preso(app, openTab, testServer, async () => {});
  dico('acceso', await esegui(app, { type: 'OSSERVA_SCHEDA', scheda: 2 }, { confirmed: true }));
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ schedeAperte: { leggere: false } }));
  await p.waitForTimeout(3000);
  dico('osservata dopo lo spegnimento', await stato(app));
});

test('pagina dell\'account Google', async ({ app, openTab, testServer }) => {
  test.setTimeout(100_000);
  const p = await preso(app, openTab, testServer, () => app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) for (const t of (w._filoTabs ? w._filoTabs.tabs : [])) {
      if (!/^http/.test(String(t.url))) continue;
      t.view.webContents.getURL = () => 'https://myaccount.google.com/personal-info';
      t.url = 'https://myaccount.google.com/personal-info';
    }
  }));
  for (const a of [{ type: 'ELEMENTI_PAGINA', scheda: 2 }, { type: 'LEGGI_PAGINA', scheda: 2 }, { type: 'STILE_PAGINA', regole: [{ selettore: 'h1', css: 'color: red' }] }, { type: 'TRADUCI_PAGINA' }]) dico(`google ${a.type}`, await esegui(app, a));
  dico('google h1', await p.evaluate(() => getComputedStyle(document.querySelector('h1')).color));
  await giro(app, p, 'google');
});

test('aspetto preferenze', async ({ app, openTab }) => {
  test.setTimeout(100_000);
  await app.evaluate(async () => {
    const mittenti = []; for (let i = 0; i < 12; i++) mittenti.push({ indirizzo: `persona${i}@azienda-esempio-${i}.it`, via: i % 3 ? 'inviati' : 'chat', dal: 1000 + i });
    await globalThis.SN_STORAGE.setRaw('filo_fiducia', { mittenti, siti: [{ sito: 'bancaesempio.it', via: 'chat', dal: 1 }] });
  });
  const page = await openTab('filo://preferences/');
  const sez = page.locator('#sec-schede');
  await sez.scrollIntoViewIfNeeded();
  await expect(sez.locator('#fidatiMittentiConto')).toHaveText('(12)');
  await sez.locator('#fidatiMittenti .mem-riga').first().hover();
  await page.screenshot({ path: join(SHOTS, 'g5-pref-chiaro.png') });
  await sez.locator('#fidatiMittenti .mem-riga').first().click({ button: 'right' });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, 'g5-pref-destro.png') });
  await page.keyboard.press('Escape');
  await page.locator('#theme').selectOption('dark');
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.snTheme)).toBe('dark');
  await sez.scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, 'g5-pref-scuro.png') });
});
