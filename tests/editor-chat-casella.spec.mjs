// #1687 (#256.15, #933.3) — La chat dell'Editor (l'Aiuto): la richiesta si legge mentre si scrive, a ogni finestra
// comune. La casella cresce col testo fino al suo tetto; oltre, microfono e invio vanno dove nascondono meno.

import { test, expect } from './fixtures/electron.mjs';
import { mkdirSync } from 'node:fs';
import { EDITOR, apriAiuto } from './helpers/strumentiEditor.mjs';

const SHOTS = 'tests/.shots';
const CASELLA = '.sn-sidebar-input textarea';

const FRASI = [
  'Riassumi il secondo paragrafo in tre righe e dimmi se il tono è adatto a una lettera formale da mandare domani.',
  'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina.',
  'Riassumi il secondo paragrafo in tre righe, poi dimmi se il tono è adatto a una lettera formale da mandare al direttore domani mattina e correggi gli errori.',
];
const DOMANDA_933 = 'riassumi il secondo paragrafo e dimmi se il tono è adatto a una lettera';
const LUNGHISSIMA = Array.from({ length: 9 }, () => FRASI[2]).join(' ');

async function finestra(app, w, h) {
  await app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).setContentSize(w, h), [w, h]);
}

async function apri(app, openTab, w, h) {
  const page = await openTab(EDITOR);
  await page.waitForSelector('#doc');
  await finestra(app, w, h);
  await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThanOrEqual(w);
  await apriAiuto(app, page);
  return page;
}

// Come la vede l'utente: righe nascoste, dove stanno i tasti, quanto testo ci sta in riga e se una parola si spezza.
const misura = (page) => page.evaluate(() => {
  const form = document.querySelector('.sn-sidebar-input');
  const ta = form.querySelector('textarea');
  const invio = form.querySelector('button[type="submit"]');
  const r = ta.getBoundingClientRect();
  const ri = invio.getBoundingClientRect();
  const cs = getComputedStyle(ta);
  const riga = ta.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
  const parolaPiuLunga = Math.max(0, ...ta.value.split(/\s+/).map((p) => ctx.measureText(p).width));
  return {
    altezza: r.height,
    nascosto: ta.scrollHeight - ta.clientHeight,
    sotto: ri.top >= r.bottom - 1,
    riga,
    parolaPiuLunga,
    spezza: cs.wordBreak === 'break-all' || cs.overflowWrap === 'anywhere',
  };
});

// Quanto nasconderebbe l'altra disposizione, alla stessa altezza: per confrontare le due a parità di casella.
const nascostoAccanto = (page) => page.evaluate(() => {
  const form = document.querySelector('.sn-sidebar-input');
  const ta = form.querySelector('textarea');
  const era = form.classList.contains('sn-sidebar-sotto');
  form.classList.remove('sn-sidebar-sotto');
  const n = ta.scrollHeight - ta.clientHeight;
  form.classList.toggle('sn-sidebar-sotto', era);
  return n;
});

for (const [w, h] of [[1280, 800], [1366, 768]]) {
  test(`#256.15 — a ${w}x${h} le richieste da 115 a 160 caratteri si leggono intere`, async ({ app, openTab }) => {
    const page = await apri(app, openTab, w, h);
    for (const frase of FRASI) {
      await page.fill(CASELLA, '');
      await page.locator(CASELLA).pressSequentially(frase.slice(0, 20));
      await page.fill(CASELLA, frase);
      const m = await misura(page);
      expect(m.nascosto, frase.length + ' caratteri').toBeLessThanOrEqual(1);
      expect(m.altezza).toBeGreaterThan(40);
    }
  });
}

test('#256.15 — oltre il tetto i tasti vanno sotto, dove la casella nasconde meno; tolto il testo tornano accanto', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.fill(CASELLA, LUNGHISSIMA);
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: `${SHOTS}/editor-chat-casella-sotto.png` });
  const m = await misura(page);
  expect(m.sotto).toBe(true);
  expect(m.nascosto).toBeGreaterThan(0);
  expect(m.nascosto).toBeLessThan(await nascostoAccanto(page));

  // Un tasto in più o in meno non fa saltare la disposizione.
  await page.locator(CASELLA).press('End');
  await page.locator(CASELLA).press('a');
  expect((await misura(page)).sotto).toBe(true);
  await page.locator(CASELLA).press('Backspace');
  expect((await misura(page)).sotto).toBe(true);

  await page.fill(CASELLA, FRASI[0]);
  const corta = await misura(page);
  expect(corta.sotto).toBe(false);
  expect(corta.nascosto).toBeLessThanOrEqual(1);
  await page.fill(CASELLA, '');
  expect((await misura(page)).altezza).toBe(32);
});

test('#256.15 — mandata la richiesta la casella torna alta una riga', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.fill(CASELLA, LUNGHISSIMA);
  expect((await misura(page)).sotto).toBe(true);
  await page.locator(CASELLA).press('Enter');
  await expect(page.locator(CASELLA)).toHaveValue('');
  const m = await misura(page);
  expect(m.altezza).toBe(32);
  expect(m.sotto).toBe(false);
});

test('#256.15 — la casella che cresce non copre la fine della conversazione', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.evaluate(() => {
    const conv = document.querySelector('.sn-sidebar-conv');
    for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.textContent = `risposta ${i}`; d.style.height = '40px'; conv.appendChild(d); }
    conv.scrollTop = conv.scrollHeight;
  });
  await page.fill(CASELLA, FRASI[2]);
  const ultima = await page.evaluate(() => {
    const conv = document.querySelector('.sn-sidebar-conv');
    const r = conv.lastElementChild.getBoundingClientRect();
    return { fondo: r.bottom, conv: conv.getBoundingClientRect().bottom };
  });
  expect(ultima.fondo).toBeLessThanOrEqual(ultima.conv + 1);
});

for (const [w, h] of [[1000, 800], [960, 800]]) {
  test(`#933.3 — a ${w}x${h} la casella è larga, le parole intere e la domanda si legge tutta`, async ({ app, openTab }) => {
    const page = await apri(app, openTab, w, h);
    await page.locator(CASELLA).pressSequentially(DOMANDA_933);
    if (w === 960) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/editor-chat-casella-960.png` });
    }
    const m = await misura(page);
    expect(m.riga).toBeGreaterThanOrEqual(180);
    expect(m.riga).toBeGreaterThanOrEqual(m.parolaPiuLunga);
    expect(m.spezza).toBe(false);
    expect(m.nascosto).toBeLessThanOrEqual(1);
  });
}

test('#933.3 — se accanto ai tasti la casella resterebbe stretta, i tasti vanno sotto anche a richiesta corta', async ({ app, openTab }) => {
  const page = await apri(app, openTab, 1280, 800);
  await page.evaluate(() => { document.querySelector('.sn-sidebar').style.width = '230px'; });
  await page.locator(CASELLA).pressSequentially('ciao');
  const m = await misura(page);
  expect(m.sotto).toBe(true);
  expect(m.riga).toBeGreaterThanOrEqual(180);
  await page.evaluate(() => { document.querySelector('.sn-sidebar').style.width = ''; window.dispatchEvent(new Event('resize')); });
  await expect.poll(async () => (await misura(page)).sotto).toBe(false);
});
