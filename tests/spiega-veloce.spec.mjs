// La spiegazione del tasto destro è veloce: pronta, il riquadro si apre pieno; non pronta, le prime parole si leggono
// mentre il resto arriva. Il modello è finto, col primo pezzo dopo 400 ms e gli altri ogni 60.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi, superficieDelMenu } from './helpers/menuContestuale.mjs';
import { modelloAPezzi, richieste, misura } from './helpers/modelloAPezzi.mjs';

const SPIEGA = 'Testo selezionato';
const TESTO = 'La fotosintesi è il processo con cui le piante trasformano luce, acqua e anidride carbonica in zuccheri e ossigeno.';
const PAGINA = '<!doctype html><html lang="it"><meta charset="utf-8"><title>Piante</title><body style="font:20px sans-serif;margin:60px 40px">'
  + '<p>La <span id="a">fotosintesi</span> avviene nelle foglie. Senza <span id="b">clorofilla</span> non parte.</p>'
  + '<p>Di notte la <span id="c">fotosintesi</span> si ferma e la pianta respira soltanto.</p></body></html>';

// Dal tasto destro (l'orologio è quello della macchina) alla prima parola della risposta e alla risposta intera.
async function tempiDelRiquadro(page, id, { prima = 'La', ultima = 'ossigeno.' } = {}) {
  const strato = superficieDelMenu(page);
  await strato.evaluate(([p, u]) => {
    window.__tempi = {};
    window.__oss?.disconnect();
    const guarda = () => {
      const el = document.querySelector('.sn-menu-inline-explain');
      if (!el || el.classList.contains('sn-menu-inline-loading')) return;
      const t = el.textContent;
      if (!window.__tempi.prima && t.includes(p)) window.__tempi.prima = Date.now();
      if (!window.__tempi.intera && t.includes(u)) window.__tempi.intera = Date.now();
    };
    window.__oss = new MutationObserver(guarda);
    window.__oss.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
  }, [prima, ultima]);
  await page.evaluate(() => { window.addEventListener('mousedown', (e) => { if (e.button === 2) window.__giu = Date.now(); }, { capture: true, once: true }); });
  const quando = Date.now();
  await page.locator(id).click({ button: 'right' });
  await expect.poll(() => strato.evaluate(() => window.__tempi.intera || 0), { timeout: 15_000 }).toBeGreaterThan(0);
  const t = await strato.evaluate(() => window.__tempi);
  const giu = await page.evaluate(() => window.__giu || 0) || quando;
  return { prima: t.prima - giu, intera: t.intera - giu };
}
const chiudi = async (page) => { await page.keyboard.press('Escape'); await expect(menuDi(page).locator('.sn-menu')).toHaveCount(0); };

async function apri(app, openTab, testServer, opzioni = {}) {
  await modelloAPezzi(app, { testo: TESTO, ...opzioni });
  const page = await testServer.openReady(openTab, PAGINA);
  // Lo strato del menu nasce col primo tasto destro: il primo giro non misura lui.
  await page.locator('p').first().click({ button: 'right', position: { x: 600, y: 10 } });
  await expect(menuDi(page).locator('.sn-menu').first()).toBeVisible({ timeout: 10_000 });
  await chiudi(page);
  return page;
}

test('pronta: il riquadro si apre pieno; non pronta: le prime parole arrivano mentre il resto si scrive', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await apri(app, openTab, testServer);

  await page.locator('#a').dblclick();
  await expect.poll(async () => (await richieste(app, SPIEGA)).length, { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(2500);
  const pronta = await tempiDelRiquadro(page, '#a');
  misura('pronta', pronta);
  await chiudi(page);

  // Un'altra parola col tasto destro subito dopo la selezione: la richiesta parte adesso.
  await page.locator('#b').dblclick();
  const nonPronta = await tempiDelRiquadro(page, '#b');
  misura('non pronta', nonPronta);
  await chiudi(page);
  expect(await richieste(app, SPIEGA), 'una richiesta per parola').toHaveLength(2);

  // La prima parola di prima: la risposta è ancora qui, senza un'altra richiesta.
  await page.locator('#a').dblclick();
  const riaperta = await tempiDelRiquadro(page, '#a');
  misura('riaperta', riaperta);
  await chiudi(page);

  expect(pronta.intera).toBeLessThan(100);
  expect(nonPronta.prima).toBeLessThan(700);
  expect(nonPronta.intera - nonPronta.prima, 'il testo compare a pezzi').toBeGreaterThan(300);
  expect(riaperta.intera).toBeLessThan(100);
  expect(await richieste(app, SPIEGA)).toHaveLength(2);
});
