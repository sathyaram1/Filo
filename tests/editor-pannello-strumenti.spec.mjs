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
async function contaCaratteri(ed) {
  await strumento(ed, 'word-count').locator('.pd-contenuto').click({ button: 'right' });
  await menuDi(ed).scegli('Impostazioni di');
  await expect(ed.locator('#cfgSave')).toBeVisible();
  await ed.selectOption('#cfgCount', 'chars');
  console.log('BOX', JSON.stringify(await ed.evaluate(() => ({ vw: innerWidth, salva: document.querySelector('#cfgSave').getBoundingClientRect(), annulla: document.querySelector('#cfgCancel').getBoundingClientRect(), pannello: document.querySelector('.pd-pannello').getBoundingClientRect() }))));
  await ed.click(process.env.ANNULLA ? '#cfgCancel' : '#cfgSave');
  await expect(ed.locator('#cfgSave')).toHaveCount(0);
}
const conteggio = (ed) => strumento(ed, 'word-count').locator('.ed-wc').innerText().then((t) => t.replace(/\s+/g, ' ').trim());

test('aperto dalla striscia, Salva nelle impostazioni del Conteggio lascia aperto il pannello e mostra subito i caratteri', async ({ openTab }) => {
  const ed = await apriEditor(openTab);
  await scrivi(ed, 'ciao mondo');
  await apriDallaStriscia(ed);
  await ed.evaluate(() => {
    window.__tracce = [];
    const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
    chrome.runtime.sendMessage = (m, ...r) => { if (m && /pannello_app_stato/i.test(String(m.type)) ) window.__tracce.push(JSON.stringify(m) + '\n' + new Error().stack); return orig(m, ...r); };
    window.addEventListener('message', () => {});
  });
  await contaCaratteri(ed);
  if (!process.env.ANNULLA) await expect.poll(() => conteggio(ed)).toBe('10 caratteri');
  await ed.waitForTimeout(900);
  console.log('APERTO', await pannelloAperto(ed));
  console.log('DEBUG', (await ed.evaluate(() => window.__tracce)).join('\n----\n'));
  // Oltre il tempo d'uscita del pannello, col puntatore fermo dove ha premuto Salva.
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed), 'il pannello da cui si sono aperte le impostazioni resta aperto').toBe(true);
  await expect(strumento(ed, 'word-count')).toBeVisible();
  // Resta il pannello di passaggio: un clic sul foglio lo chiude, come dopo Annulla.
  await ed.mouse.click(200, 300);
  await expect.poll(() => pannelloAperto(ed)).toBe(false);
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
  await expect.poll(async () => { const m = await misure(); return m.vw - m.barra - m.striscia.right; }).toBeLessThanOrEqual(1);
  await apriDallaStriscia(ed);
  await expect.poll(async () => { const m = await misure(); return m.vw - m.barra - m.pannello.right; }).toBeLessThanOrEqual(1);
  const m1 = await misure();
  expect(m1.vw - m1.pannello.right, 'il pannello sta a pochi pixel dal bordo della finestra').toBeLessThanOrEqual(24);
  // Sta sopra la casella dell'Aiuto: in basso, dove c'è la casella, si clicca il pannello.
  expect(await ed.evaluate(() => {
    const p = document.querySelector('.pd-pannello').getBoundingClientRect();
    const a = document.querySelector('html > .sn-sidebar').getBoundingClientRect();
    const el = document.elementFromPoint(p.left + p.width / 2, a.top + a.height / 2);
    return !!(el && el.closest('.pd-pannello'));
  })).toBe(true);
  mkdirSync(SHOTS, { recursive: true });
  await ed.screenshot({ path: `${SHOTS}/editor-pannello-aiuto-ridotto.png` });
  await ed.mouse.click(200, 300);
  await expect.poll(() => pannelloAperto(ed)).toBe(false);

  // Col tasto, lo stesso posto.
  await ed.keyboard.press('Control+Backslash');
  await expect.poll(() => pannelloAperto(ed)).toBe(true);
  await expect.poll(async () => { const m = await misure(); return m.vw - m.barra - m.pannello.right; }).toBeLessThanOrEqual(1);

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
  await expect.poll(async () => { const m = await misure(); return m.vw - m.barra - m.pannello.right; }).toBeLessThanOrEqual(1);
  await expect.poll(async () => (await misure()).foglio).toBe(libero - 272);
});
