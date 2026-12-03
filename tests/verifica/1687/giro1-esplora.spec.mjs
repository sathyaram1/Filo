// Esplorazione della verifica di #1687, giro 1: la casella dell'Aiuto nell'Editor.

import { test, expect } from '../../fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { EDITOR, apriAiuto } from '../../helpers/strumentiEditor.mjs';

const SHOTS = 'tests/.shots';
const CASELLA = '.sn-sidebar-input textarea';
const LUNGA = 'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina e correggi gli errori.';

async function finestra(app, w, h) {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(w, h), [w, h]);
}
async function apri(app, openTab, w, h) {
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  await finestra(app, w, h);
  await apriAiuto(app, page);
  return page;
}
const stato = (page) => page.evaluate(() => {
  const form = document.querySelector('.sn-sidebar-input');
  const ta = form.querySelector('textarea');
  const f = form.querySelector('.sn-gettoni-fondo');
  const r = ta.getBoundingClientRect();
  const rf = f ? f.getBoundingClientRect() : null;
  return {
    sotto: form.classList.contains('sn-sidebar-sotto'),
    ta: { x: r.left, y: r.top, w: r.width, h: r.height },
    fondo: rf ? { x: rf.left, y: rf.top, w: rf.width, h: rf.height } : null,
    nascosto: ta.scrollHeight - ta.clientHeight,
    sidebar: document.querySelector('.sn-sidebar').getBoundingClientRect().width,
    vw: innerWidth,
  };
});

test('gettone: il testo disegnato segue la casella quando cresce e quando i tasti vanno sotto', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.locator(CASELLA).focus();
  const ok = await page.evaluate(() => document.querySelector('.sn-sidebar-input textarea')._snGettoni
    ?.aggiungi({ url: 'https://example.com/a', titolo: 'Articolo sulla Tesla' }));
  expect(ok).toBe(true);
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1);
  await page.locator(CASELLA).press('End');
  await page.keyboard.type(' ' + LUNGA + ' ' + LUNGA + ' ' + LUNGA, { delay: 0 });
  const s = await stato(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('.sn-sidebar-input').screenshot({ path: `${SHOTS}/v1687-gettone.png` });
  console.log('GETTONE', JSON.stringify(s));
  expect(Math.abs(s.fondo.w - s.ta.w)).toBeLessThanOrEqual(1);
  expect(Math.abs(s.fondo.h - s.ta.h)).toBeLessThanOrEqual(1);
  expect(Math.abs(s.fondo.x - s.ta.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(s.fondo.y - s.ta.y)).toBeLessThanOrEqual(1);
});

test('gettone: un testo lungo incollato in un colpo solo', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.locator(CASELLA).focus();
  await page.evaluate(() => document.querySelector('.sn-sidebar-input textarea')._snGettoni
    ?.aggiungi({ url: 'https://example.com/a', titolo: 'Articolo sulla Tesla' }));
  await expect(page.locator('.sn-gettoni-fondo .sn-gettone')).toHaveCount(1);
  await page.locator(CASELLA).press('End');
  await page.keyboard.insertText(' ' + LUNGA + ' ' + LUNGA + ' ' + LUNGA);
  await page.waitForTimeout(300);
  const s = await stato(page);
  mkdirSync(SHOTS, { recursive: true });
  await page.locator('.sn-sidebar-input').screenshot({ path: `${SHOTS}/v1687-gettone-incolla.png` });
  console.log('INCOLLA', JSON.stringify(s));
  expect(Math.abs(s.fondo.w - s.ta.w)).toBeLessThanOrEqual(1);
  expect(Math.abs(s.fondo.h - s.ta.h)).toBeLessThanOrEqual(1);
  // tolto il testo in un colpo: la casella torna piccola, il disegno pure
  await page.locator(CASELLA).press('Control+a');
  await page.keyboard.press('Backspace');
  await page.waitForTimeout(300);
  console.log('SVUOTATA', JSON.stringify(await stato(page)));
});

test('al confine fra le due disposizioni un tasto avanti e uno indietro', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  const testo = Array.from({ length: 10 }, () => LUNGA).join(' ');
  let lo = 0, hi = testo.length;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    await page.fill(CASELLA, testo.slice(0, m));
    if ((await stato(page)).sotto) hi = m; else lo = m;
  }
  console.log('CONFINE', lo, hi);
  await page.fill(CASELLA, testo.slice(0, hi));
  await page.locator(CASELLA).focus();
  await page.locator(CASELLA).press('End');
  const seq = [];
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Backspace');
    seq.push((await stato(page)).sotto);
    await page.keyboard.type(testo[hi - 1]);
    seq.push((await stato(page)).sotto);
  }
  console.log('SALTI', JSON.stringify(seq));
});

test('Aiuto sopra un sito: stessa casella', async ({ app, shell, openTab, testServer }) => {
  const { paginaDellAiuto } = await import('../../helpers/riquadri.mjs');
  const sito = await openTab(testServer.html('<title>Un sito</title><p>un sito qualunque'));
  await finestra(app, 1280, 800);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((t) => window.filoShell.tabs.help(t), id);
  const aiuto = await paginaDellAiuto(app, sito);
  await aiuto.waitForSelector(CASELLA, { timeout: 8000 });
  await aiuto.locator(CASELLA).fill(Array.from({ length: 4 }, () => LUNGA).join(' '));
  const s = await aiuto.evaluate(() => {
    const form = document.querySelector('.sn-sidebar-input');
    const ta = form.querySelector('textarea');
    return { sotto: form.classList.contains('sn-sidebar-sotto'), h: ta.getBoundingClientRect().height, nascosto: ta.scrollHeight - ta.clientHeight };
  });
  console.log('SITO', JSON.stringify(s));
  mkdirSync(SHOTS, { recursive: true });
  await aiuto.screenshot({ path: `${SHOTS}/v1687-sito.png` });
});

test('misure a varie finestre e tempo per tasto', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  for (const [w, h] of [[1024, 700], [900, 700], [700, 700], [500, 700]]) {
    await finestra(app, w, h);
    await page.fill(CASELLA, '');
    await page.locator(CASELLA).pressSequentially('riassumi il secondo paragrafo e dimmi se il tono è adatto a una lettera');
    console.log('FINESTRA', w, h, JSON.stringify(await stato(page)));
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/v1687-${w}.png` });
  }
  await finestra(app, 1280, 800);
  await page.fill(CASELLA, Array.from({ length: 30 }, () => LUNGA).join(' '));
  const t0 = Date.now();
  await page.locator(CASELLA).pressSequentially('abcdefghijklmnopqrst');
  console.log('TEMPO 20 tasti ms', Date.now() - t0);
  const ms = await page.evaluate(() => {
    const ta = document.querySelector('.sn-sidebar-input textarea');
    const t = performance.now();
    for (let i = 0; i < 20; i++) ta.dispatchEvent(new Event('input', { bubbles: true }));
    return (performance.now() - t) / 20;
  });
  console.log('MS PER INPUT', ms);
});

test('ridimensionata mentre l\'Aiuto è chiuso, riaperto la casella si rimisura', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.fill(CASELLA, Array.from({ length: 6 }, () => LUNGA).join(' '));
  const prima = await stato(page);
  console.log('PRIMA', JSON.stringify(prima));
  await page.evaluate(() => window.SN_SIDEBAR.close?.());
  await finestra(app, 1280, 500);
  await apriAiuto(app, page);
  const dopo = await stato(page);
  console.log('DOPO', JSON.stringify(dopo));
});

test('tema scuro, 1280x800 con richiesta lunga', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.fill(CASELLA, Array.from({ length: 4 }, () => LUNGA).join(' '));
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/v1687-scuro.png` });
  console.log('SCURO', JSON.stringify(await stato(page)));
});
