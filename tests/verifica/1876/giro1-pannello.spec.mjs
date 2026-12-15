// Verifica #1876 giro 1: il pannello strumenti dell'Editor rifatto coi passi dell'utente (#1433.1 e #1433.2).
import { test, expect } from '../../fixtures/electron.mjs';
import { EDITOR, strumento, pannelloAperto, apriDocConStrumenti, apriAiuto } from '../../helpers/strumentiEditor.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const finestra = (app, w, h) => app.evaluate(({ BrowserWindow }, s) => {
  BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setSize(s.w, s.h);
}, { w, h });

async function apriEditor(app, openTab) {
  const ed = await openTab(EDITOR);
  await ed.waitForFunction(() => document.querySelector('.pd-elemento[data-elemento="word-count"]'));
  await apriDocConStrumenti(app, ed, ['word-count', 'search-replace', 'comment']);
  return ed;
}

async function apriDallaStriscia(ed) {
  await ed.locator('.pd-striscia').click();
  await expect.poll(() => pannelloAperto(ed)).toBe(true);
}

async function impostazioniDalMenu(ed, id, bersaglio = '.pd-contenuto') {
  await strumento(ed, id).locator(bersaglio).first().click({ button: 'right' });
  await menuDi(ed).scegli('Impostazioni di');
  await expect(ed.locator('#cfgSave')).toBeVisible();
}

const misure = (ed) => ed.evaluate(() => {
  const r = (s) => document.querySelector(s).getBoundingClientRect();
  const w = document.querySelector('.ed-doc-wrap');
  const cs = getComputedStyle(w);
  return {
    vw: window.innerWidth,
    pannello: { left: r('.pd-pannello').left, right: r('.pd-pannello').right, width: r('.pd-pannello').width },
    striscia: { right: r('.pd-striscia').right, top: r('.pd-striscia').top, bottom: r('.pd-striscia').bottom },
    foglio: w.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
    aiuto: (() => { const a = document.querySelector('html > .sn-sidebar'); return a ? a.getBoundingClientRect().left : null; })(),
  };
});

test('Salva nelle impostazioni del Conteggio, dal pannello aperto con la striscia: resta aperto e conta i caratteri', async ({ app, openTab }) => {
  const ed = await apriEditor(app, openTab);
  await apriDallaStriscia(ed);
  await impostazioniDalMenu(ed, 'word-count');
  await ed.selectOption('#cfgCount', 'chars');
  await ed.click('#cfgSave');
  await expect(ed.locator('#cfgSave')).toHaveCount(0);
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed)).toBe(true);
  await expect(strumento(ed, 'word-count')).toContainText('caratteri');
  // L'utente porta il puntatore sul pannello per leggere il conteggio: non si chiude per strada.
  const box = await strumento(ed, 'word-count').boundingBox();
  await ed.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  await ed.waitForTimeout(700);
  expect(await pannelloAperto(ed)).toBe(true);
  await expect(strumento(ed, 'word-count')).toContainText('10');
});

test('Salva nelle impostazioni di un altro strumento (Commento) non chiude il pannello aperto con la striscia', async ({ app, openTab }) => {
  const ed = await apriEditor(app, openTab);
  await apriDallaStriscia(ed);
  await impostazioniDalMenu(ed, 'comment');
  await ed.click('#cfgSave');
  await expect(ed.locator('#cfgSave')).toHaveCount(0);
  await ed.waitForTimeout(900);
  expect(await pannelloAperto(ed)).toBe(true);
});

test('Aiuto ridotto a 1280 pixel: striscia e pannello contro il bordo, lucchetto stringe del solo pannello, Aiuto riaperto riporta accanto', async ({ app, openTab }) => {
  await finestra(app, 1280, 800);
  const ed = await apriEditor(app, openTab);
  const base = await misure(ed);

  await apriAiuto(app, ed);
  await ed.click('.sn-sidebar-collapse');
  await expect(ed.locator('html > .sn-sidebar')).toHaveClass(/sn-sidebar-collapsed/);
  await ed.waitForTimeout(600);

  let m = await misure(ed);
  expect(m.striscia.right).toBeGreaterThan(m.vw - 24);
  await apriDallaStriscia(ed);
  await ed.waitForTimeout(500);
  m = await misure(ed);
  expect(m.pannello.right).toBeGreaterThan(m.vw - 24);
  await ed.keyboard.press('Escape');
  await expect.poll(() => pannelloAperto(ed)).toBe(false);

  await ed.click('#doc');
  await ed.keyboard.press('Control+Backslash');
  await expect.poll(() => pannelloAperto(ed)).toBe(true);
  await ed.waitForTimeout(500);
  m = await misure(ed);
  expect(m.pannello.right).toBeGreaterThan(m.vw - 24);

  await ed.click('.pd-lucchetto');
  await ed.waitForTimeout(700);
  m = await misure(ed);
  expect(Math.abs((base.foglio - m.foglio) - m.pannello.width)).toBeLessThan(6);

  await ed.click('.pd-lucchetto');
  await apriAiuto(app, ed);
  await ed.keyboard.press('Control+Backslash');
  await ed.waitForTimeout(700);
  m = await misure(ed);
  if (!(await pannelloAperto(ed))) {
    await ed.keyboard.press('Control+Backslash');
    await ed.waitForTimeout(700);
    m = await misure(ed);
  }
  expect(await pannelloAperto(ed)).toBe(true);
  expect(m.pannello.right).toBeLessThanOrEqual(m.aiuto + 2);
  expect(m.pannello.right).toBeGreaterThan(m.aiuto - 40);
});
