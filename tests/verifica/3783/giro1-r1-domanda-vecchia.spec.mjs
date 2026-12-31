// #3783 giro 1, rilievo 1 — il sì alla domanda «Invia» rimasta in chat preme ciò che ha mostrato la domanda più recente.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, clickConfirm, confirmText, confirmState, scrollConfirmToEnd, fillConfirmInput } from '../../helpers/confirm.mjs';
import { sito, aperta, nellaScheda, chiamata, MANDA } from './_aiuti.mjs';

const PAGINE = { '/shop': `<title>Cuffie</title><h1>Cuffie Aurora</h1><p>Totale: 49,90 €</p><button id="b">Invia</button>${MANDA}` };
const chiediIlClic = (app, url, fine) => modelloFinto(app, [
  { toolCalls: [chiamata('g', 'ELEMENTI_PAGINA', { url })] },
  { toolCalls: [chiamata('c', 'CLICCA', { url, elemento: 1 })] },
  { text: fine },
]);
const bottone = (page, testo) => page.locator('.dash-bubble-filo .dash-action-btn-primary', { hasText: testo });

async function diciSi(page, testo) {
  await bottone(page, testo).click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const mostrata = await confirmText(page);
  await scrollConfirmToEnd(page);
  const parola = (await confirmState(page)).hasInput;
  if (parola) await fillConfirmInput(page, 'conferma');
  await clickConfirm(page, parola ? 'danger' : 'ok');
  return mostrata;
}

test('r1 il sì alla prima domanda («Invia») non compra, anche se intanto Filo ne ha fatta un\'altra per «Compra ora»', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito(PAGINE);
  try {
    const page = await home(app);
    const url = `${s.base}/shop`;
    await aperta(app, url);
    await chiediIlClic(app, url, 'Primo.');
    await chiedi(page, 'invia la richiesta');
    await expect(bottone(page, 'Inviare')).toBeVisible({ timeout: 20_000 });
    await nellaScheda(app, '/shop', 'document.getElementById("b").textContent = "Compra ora"');
    await chiediIlClic(app, url, 'Secondo.');
    await chiedi(page, 'e allora?');
    await expect(bottone(page, 'Comprare')).toBeVisible({ timeout: 20_000 });
    expect(await diciSi(page, 'Inviare'), 'la domanda parlava di inviare, senza scontrino').not.toMatch(/Compra|Scontrino/);
    await page.waitForTimeout(2500);
    expect(s.ricevuti, 'nessun acquisto parte da un sì a «Invia»').toEqual([]);
  } finally { await ripristina(app); s.chiudi(); }
});

test('r1 una domanda a cui si risponde dopo 31 minuti, con la pagina uguale, vale ancora', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito({ ...PAGINE, '/altra': '<title>Altra</title><button>Pubblica</button>' });
  try {
    const page = await home(app);
    const url = `${s.base}/shop`;
    await aperta(app, url);
    await aperta(app, `${s.base}/altra`);
    await chiediIlClic(app, url, 'Primo.');
    await chiedi(page, 'invia la richiesta');
    await expect(bottone(page, 'Inviare')).toBeVisible({ timeout: 20_000 });
    await app.evaluate(() => { globalThis.__ora = Date.now; Date.now = () => globalThis.__ora.call(Date) + 31 * 60 * 1000; });
    await app.evaluate((_e, u) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'CLICCA', url: u, elemento: 1 }, {}), `${s.base}/altra`);
    await diciSi(page, 'Inviare');
    await expect.poll(() => s.ricevuti, { timeout: 8_000 }).toEqual(['Invia']);
  } finally {
    await app.evaluate(() => { if (globalThis.__ora) Date.now = globalThis.__ora; });
    await ripristina(app);
    s.chiudi();
  }
});
