// Le spiegazioni preparate per la pagina che l'utente sta leggendo: una chiamata sola dopo venti secondi e due
// scorrimenti veri, il tasto destro le trova pronte, e dove qualcosa ferma le automatiche non parte niente.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { tempiDelRiquadro, chiudi } from './helpers/tempiSpiega.mjs';
import { modelloAPezzi, richieste, misura } from './helpers/modelloAPezzi.mjs';
import { livelloPrivacy } from './helpers/privacy.mjs';

const DELLA_PAGINA = 'Prepara le spiegazioni';
const SPIEGA = 'Testo selezionato';
const LETTURA_MS = 20_000;
const VOCI = '{"t":"fotosintesi","s":"La trasformazione di luce e acqua in zuccheri nelle piante."}\n{"t":"stomi","s":"Le aperture delle foglie."}\n';
const pagina = (titolo, extra = '') => `<!doctype html><html lang="it"><meta charset="utf-8"><title>${titolo}</title><body style="font:20px sans-serif;margin:60px 40px"><article>`
  + '<p>La <span id="a">fotosintesi</span> avviene nelle foglie. Senza <span id="b">clorofilla</span> non parte.</p>'
  + Array.from({ length: 40 }, (_, i) => `<p>Capoverso ${i}: la luce arriva sulla pianta e la foglia la raccoglie per tutto il giorno.</p>`).join('')
  + `</article>${extra}</body></html>`;

async function prepara(app, impostazioni = {}) {
  await modelloAPezzi(app, { testo: 'Spiegazione della selezione.', impostazioni, quando: [{ se: DELLA_PAGINA, testo: VOCI }] });
}
// Come chi legge: due scorrimenti con la rotella, staccati, e il tempo davanti alla pagina.
async function leggi(page, ms = LETTURA_MS + 1500) {
  await page.mouse.move(400, 300);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(2000);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(500);
  await page.mouse.wheel(0, -900);
  await page.waitForTimeout(ms - 2500);
}
const quante = async (app) => (await richieste(app, DELLA_PAGINA)).length;

test('chi legge trova le parole già spiegate: una chiamata per pagina, nessuna alla selezione, riquadro pieno', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await prepara(app);
  const page = await testServer.openReady(openTab, pagina('Piante'), { pubblico: true });
  await page.locator('p').first().click({ button: 'right', position: { x: 600, y: 10 } });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 10_000 });
  await chiudi(page);
  await page.waitForTimeout(LETTURA_MS);
  expect(await quante(app), 'una pagina aperta e mai scorsa non si prepara').toBe(0);

  await leggi(page);
  await expect.poll(() => quante(app), { timeout: 10_000 }).toBe(1);
  const [r] = await richieste(app, DELLA_PAGINA);
  expect(r.prompt).toContain('La fotosintesi avviene nelle foglie.');
  await page.waitForTimeout(1500);

  await page.locator('#a').dblclick();
  await page.waitForTimeout(800);
  const pronta = await tempiDelRiquadro(page, '#a', { prima: 'La trasformazione', ultima: 'nelle piante.' });
  misura('preparata con la pagina', pronta);
  await chiudi(page);
  expect(await richieste(app, SPIEGA), 'la parola pronta non si chiede').toHaveLength(0);
  expect(pronta.intera).toBeLessThan(100);

  // Una parola che il modello non ha scelto si spiega come sempre.
  await page.locator('#b').dblclick();
  await expect.poll(async () => (await richieste(app, SPIEGA)).length, { timeout: 10_000 }).toBe(1);
  await leggi(page);
  expect(await quante(app), 'la stessa pagina non si rifà').toBe(1);
});

test('dove qualcosa ferma le automatiche non parte niente, e tolto il freno la stessa lettura parte', async ({ app, openTab, testServer }) => {
  test.setTimeout(300_000);
  await prepara(app);
  const imposta = (s) => app.evaluate((_e, x) => globalThis.SN_STORAGE.updateSettings(x), s);
  const legge = async (titolo, extra = '') => {
    const page = await testServer.openReady(openTab, pagina(titolo, extra), { pubblico: true });
    await leggi(page);
    await page.waitForTimeout(500);
    return page;
  };

  await imposta({ spiegaPagina: { enabled: false } });
  await legge('Spenta nelle Preferenze');
  expect(await quante(app)).toBe(0);
  await imposta({ spiegaPagina: { enabled: true } });

  await imposta({ blocklist: ['sito-pubblico.test'] });
  await legge('Sito dove Filo è spento');
  expect(await quante(app)).toBe(0);
  await imposta({ blocklist: [] });

  await livelloPrivacy(app, 'delicate');
  await legge('Pagina con una password', '<form><input name="utente"><input type="password" name="pw"></form>');
  expect(await quante(app)).toBe(0);
  await livelloPrivacy(app, 'sempre');
  await legge('Livello «Chiedi sempre»');
  expect(await quante(app)).toBe(0);
  await livelloPrivacy(app, 'anticipo');

  // Il tetto è quello delle spiegazioni alla selezione: consumato da loro, la pagina non si prepara.
  const page = await testServer.openReady(openTab, pagina('Oltre il tetto'), { pubblico: true });
  await leggi(page, LETTURA_MS - 6000);
  const passate = await app.evaluate(async ({ webContents }, url) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL() === url);
    const chiedi = (n) => globalThis.__filoHandlers.handleMessage({
      type: globalThis.SN_MSG.MSG.AI_REQUEST, action: globalThis.SN_CONST.ACTIONS.EXPLAIN, payload: { selection: `parola ${n}`, sentence: `frase ${n}` },
    }, { wc, url });
    const r = await Promise.all(Array.from({ length: 121 }, (_, n) => chiedi(n)));
    return r.filter((x) => x && x.ok).length;
  }, page.url());
  expect(passate).toBe(120);
  await page.waitForTimeout(8000);
  expect(await quante(app)).toBe(0);

  await legge('Libera');
  expect(await quante(app)).toBe(1);
});
