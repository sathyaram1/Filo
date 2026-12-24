// #1876 — Il pannello degli strumenti dell'Editor: Salva nelle impostazioni di uno strumento non lo chiude (#1433.1), e
// con l'Aiuto ridotto alla casella striscia e pannello stanno contro il bordo destro (#1433.2).

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { EDITOR, strumento, pannelloAperto } from './helpers/strumentiEditor.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

const SHOTS = 'tests/.shots';
const finestra = (app, w, h) => app.evaluate(({ BrowserWindow }, d) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(d.w, d.h);
}, { w, h });
const aiutoDallaBarra = (app) => app.evaluate(({ BrowserWindow }) => {
  BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.barra.esegui('help');
});

async function apriEditor(openTab) {
  const ed = await openTab(EDITOR);
  await ed.waitForSelector('#doc');
  await ed.waitForSelector('.pd-elemento[data-elemento="word-count"]', { state: 'attached' });
  return ed;
}
async function scrivi(ed, testo) {
  await ed.click('#doc');
  await ed.keyboard.type(testo);
}
// Col puntatore, come l'utente: un clic sulla striscia apre il pannello «di passaggio», che si chiude uscendone.
async function apriDallaStriscia(ed) {
  const s = await ed.locator('.pd-striscia').boundingBox();
  await ed.mouse.click(s.x + s.width / 2, 400);
  await expect.poll(() => pannelloAperto(ed)).toBe(true);
}
async function contaCaratteri(ed, bottone = '#cfgSave') {
  await strumento(ed, 'word-count').locator('.pd-contenuto').click({ button: 'right' });
  await menuDi(ed).scegli('Impostazioni di');
  await expect(ed.locator('#cfgSave')).toBeVisible();
  await ed.selectOption('#cfgCount', 'chars');
  await ed.click(bottone);
  await expect(ed.locator('#cfgSave')).toHaveCount(0);
}
const conteggio = (ed) => strumento(ed, 'word-count').locator('.ed-wc').innerText().then((t) => t.replace(/\s+/g, ' ').trim());

test('aperto dalla striscia, Salva nelle impostazioni del Conteggio lascia aperto il pannello e mostra subito i caratteri', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await scrivi(ed, 'ciao mondo');
  await apriDallaStriscia(ed);
  await contaCaratteri(ed);
  await expect.poll(() => conteggio(ed)).toBe('10 caratteri');
  // Oltre il tempo d'uscita del pannello, col puntatore fermo dove ha premuto Salva.
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed), 'il pannello da cui si sono aperte le impostazioni resta aperto').toBe(true);
  await expect(strumento(ed, 'word-count')).toBeVisible();
  // Resta il pannello di passaggio: il puntatore che si sposta sul foglio lo chiude.
  await ed.mouse.move(200, 300, { steps: 5 });
  await expect.poll(() => pannelloAperto(ed)).toBe(false);
});

test('aperto dalla striscia, il pannello resta mentre si legge il menu di uno strumento e mentre le sue impostazioni sono aperte', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await apriDallaStriscia(ed);
  await strumento(ed, 'word-count').locator('.pd-contenuto').click({ button: 'right' });
  const menu = menuDi(ed);
  await menu.principale.waitFor({ state: 'visible' });
  // Più del tempo d'uscita del pannello (400 ms): chi legge il menu ci mette di più.
  await ed.waitForTimeout(1200);
  expect(await pannelloAperto(ed), 'il menu aperto dal pannello lo chiude').toBe(true);
  await menu.scegli('Impostazioni di');
  await expect(ed.locator('#cfgSave')).toBeVisible();
  await ed.waitForTimeout(1200);
  expect(await pannelloAperto(ed), 'le impostazioni aperte dal pannello lo chiudono').toBe(true);
  await ed.click('#cfgCancel');
  await ed.mouse.move(200, 300, { steps: 5 });
  await expect.poll(() => pannelloAperto(ed)).toBe(false);
});

test('aperto dalla striscia, Annulla nelle impostazioni del Conteggio lascia aperto il pannello e il conteggio com\'era', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await scrivi(ed, 'ciao mondo');
  await apriDallaStriscia(ed);
  await contaCaratteri(ed, '#cfgCancel');
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed)).toBe(true);
  expect(await conteggio(ed)).toBe('2 parole');
});

test('col lucchetto chiuso, Salva nelle impostazioni del Conteggio lascia il pannello aperto', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await scrivi(ed, 'ciao mondo');
  await apriDallaStriscia(ed);
  await ed.click('.pd-lucchetto');
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  await contaCaratteri(ed);
  await expect.poll(() => conteggio(ed)).toBe('10 caratteri');
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed)).toBe(true);
});

test('con l\'Aiuto ridotto alla casella, striscia e pannello stanno contro il bordo destro; riaperto l\'Aiuto, tornano accanto', async ({ app, openTab }) => {
  await finestra(app, 1280, 800);
  const ed = await apriEditor(openTab);
  await scrivi(ed, 'Un paragrafo per vedere dove sta il foglio.');
  await ed.waitForFunction(() => document.documentElement.dataset.filoContentScripts === '1' && typeof window.SN_SIDEBAR?.open === 'function');
  const misure = () => ed.evaluate(() => {
    const wrap = document.querySelector('.ed-doc-wrap');
    const cs = getComputedStyle(wrap);
    const p = document.querySelector('.pd-pannello').getBoundingClientRect();
    const s = document.querySelector('.pd-striscia').getBoundingClientRect();
    const a = document.querySelector('html > .sn-sidebar');
    return {
      vw: window.innerWidth,
      barra: Math.round(window.innerWidth - (wrap.getBoundingClientRect().left + wrap.clientLeft + wrap.clientWidth)),
      foglio: Math.round(wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)),
      pannello: { left: Math.round(p.left), right: Math.round(p.right) },
      striscia: { left: Math.round(s.left), right: Math.round(s.right) },
      aiuto: a ? { left: Math.round(a.getBoundingClientRect().left), ridotto: a.classList.contains('sn-sidebar-collapsed') } : null,
    };
  });
  const libero = (await misure()).foglio;

  await aiutoDallaBarra(app);
  await expect(ed.locator('.sn-sidebar')).toBeVisible();
  await ed.locator('.sn-sidebar-collapse').click();
  await expect(ed.locator('.sn-sidebar')).toHaveClass(/sn-sidebar-collapsed/);

  // La striscia è sul bordo destro, dopo la barra di scorrimento, e non a metà finestra.
  await expect.poll(async () => { const m = await misure(); return Math.abs(m.vw - m.barra - m.striscia.right); }).toBeLessThanOrEqual(1);
  await apriDallaStriscia(ed);
  const alBordo = async () => { const m = await misure(); return Math.abs(m.vw - m.barra - m.pannello.right); };
  await expect.poll(alBordo).toBeLessThanOrEqual(1);
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed), 'il puntatore fermo dove ha cliccato non lo chiude').toBe(true);
  const m1 = await misure();
  expect(m1.vw - m1.pannello.right, 'il pannello sta a pochi pixel dal bordo della finestra').toBeLessThanOrEqual(24);
  // Finisce sopra la casella dell'Aiuto, che resta da usare: in basso, nel mezzo della casella, si scrive all'Aiuto.
  expect(await ed.evaluate(() => {
    const p = document.querySelector('.pd-pannello').getBoundingClientRect();
    const a = document.querySelector('html > .sn-sidebar').getBoundingClientRect();
    const el = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
    return p.bottom <= a.top && !!(el && el.closest('.sn-sidebar'));
  })).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/editor-pannello-aiuto-ridotto.png` });
  await ed.mouse.click(200, 300);
  await expect.poll(() => pannelloAperto(ed)).toBe(false);

  // Col tasto, lo stesso posto.
  await ed.keyboard.press('Control+Backslash');
  await expect.poll(() => pannelloAperto(ed)).toBe(true);
  await expect.poll(alBordo).toBeLessThanOrEqual(1);

  // Col lucchetto il foglio si stringe solo del pannello.
  await ed.click('.pd-lucchetto');
  await expect.poll(() => ed.evaluate(() => document.documentElement.classList.contains('pd-bloccato'))).toBe(true);
  await expect.poll(async () => (await misure()).foglio).toBe(libero - 272);
  await ed.screenshot({ path: `${SHOTS}/editor-pannello-aiuto-ridotto-lucchetto.png` });

  // Riaperto l'Aiuto intero, striscia e pannello tornano alla sua sinistra.
  await aiutoDallaBarra(app);
  await expect(ed.locator('.sn-sidebar')).not.toHaveClass(/sn-sidebar-collapsed/);
  await expect.poll(async () => {
    const m = await misure();
    return Math.abs(m.pannello.right + 8 - m.aiuto.left) <= 1 && m.foglio < libero - 272;
  }).toBe(true);
  // E ridotto di nuovo, tornano sul bordo, senza ricaricare.
  await ed.locator('.sn-sidebar-collapse').click();
  await expect.poll(alBordo).toBeLessThanOrEqual(1);
  await expect.poll(async () => (await misure()).foglio).toBe(libero - 272);
});
