// #1340.1 — Una parola selezionata nella casella del feedback o dell'Aiuto e trascinata più in là nella stessa casella
// si sposta, come in una casella qualunque, e Ctrl+Z la rimette; un testo trascinato dalla pagina entra ancora. Gesti veri del sistema
// (tests/helpers/gestiVeri.mjs): il trascinamento interno lo decide Chromium, e solo un gesto suo lo prova.

import { test, expect } from './fixtures/electron.mjs';
import * as Gesti from './helpers/gestiVeri.mjs';
import { nelMondoDiFilo, paginaDelloStrato } from './helpers/riquadri.mjs';

const SITO = `<!doctype html><html><head><meta charset="utf-8"><title>Sito</title></head>
  <body style="margin:0;padding:40px;font:20px sans-serif"><p>Una parola: <span id="fuori">ciao</span></p></body></html>`;

// I punti dello schermo dove stanno, nella casella `sel` dello strato, il centro della prima parola e la fine del testo.
async function puntiDellaCasella(app, sito, strato, sel) {
  const centro = await Gesti.sulloSchermo(app, sito, strato, sel);
  const b = await strato.locator(sel).first().boundingBox();
  const m = await strato.locator(sel).first().evaluate((ta) => {
    const cs = getComputedStyle(ta);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const sx = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
    const riga = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
    const parole = ta.value.split(' ');
    return {
      prima: sx + ctx.measureText(parole[0]).width / 2,
      fine: sx + ctx.measureText(ta.value).width + 4,
      y: parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth) + riga / 2,
    };
  });
  const ox = centro.x - (b.x + b.width / 2);
  const oy = centro.y - (b.y + b.height / 2);
  return {
    prima: { x: Math.round(ox + b.x + m.prima), y: Math.round(oy + b.y + m.y) },
    fine: { x: Math.round(ox + b.x + m.fine), y: Math.round(oy + b.y + m.y) },
  };
}

const parole = (v) => String(v).trim().split(/\s+/).join(' ');

async function spostaLaPrima(app, sito, strato, sel) {
  const casella = strato.locator(sel).first();
  // «uno » col suo spazio, lasciato in fondo: la parola cambia posto e gli spazi restano giusti.
  await casella.fill('uno due tre ');
  await casella.evaluate((ta) => { ta.focus(); ta.setSelectionRange(0, 4); });
  const { prima, fine } = await puntiDellaCasella(app, sito, strato, sel);
  Gesti.trascina(prima, fine);
  await expect.poll(async () => parole(await casella.inputValue()), { message: 'la parola non si è spostata' }).toBe('due tre uno');
}

test('nella casella del feedback su un sito una parola trascinata si sposta, e Ctrl+Z la rimette', async ({ app, openTab, testServer }) => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest (lo schermo virtuale delle prove su Linux)');
  test.setTimeout(90_000);
  const sito = await testServer.openReady(openTab, SITO);
  await Gesti.finestraASchermo(app);
  await nelMondoDiFilo(app, sito, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, sito);
  await expect(strato.locator('.sn-fb-text')).toBeVisible();
  await spostaLaPrima(app, sito, strato, '.sn-fb-text');
  // Ctrl+Z rimette la parola dov'era.
  await strato.keyboard.press('ControlOrMeta+Z');
  await expect.poll(async () => parole(await strato.locator('.sn-fb-text').inputValue())).toBe('uno due tre');
});

test('nella casella dell’Aiuto su un sito una parola trascinata si sposta, e un testo della pagina entra', async ({ app, shell, openTab, testServer }) => {
  test.skip(!Gesti.disponibili(), 'servono un display X e XTest (lo schermo virtuale delle prove su Linux)');
  test.setTimeout(90_000);
  const sito = await testServer.openReady(openTab, SITO);
  await Gesti.finestraASchermo(app);
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate((tabId) => window.filoShell.tabs.help(tabId), id);
  const strato = await paginaDelloStrato(app, sito);
  await strato.waitForSelector('.sn-sidebar-input textarea', { timeout: 10_000 });
  await spostaLaPrima(app, sito, strato, '.sn-sidebar-input textarea');
  // Un testo della pagina trascinato sulla casella entra anche lui, dove lo si lascia.
  await sito.evaluate(() => {
    const r = document.createRange();
    r.selectNodeContents(document.getElementById('fuori'));
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  });
  const { fine } = await puntiDellaCasella(app, sito, strato, '.sn-sidebar-input textarea');
  Gesti.trascina(await Gesti.sulloSchermo(app, sito, sito, '#fuori'), fine);
  await expect.poll(async () => parole(await strato.locator('.sn-sidebar-input textarea').inputValue()), { message: 'il testo da fuori non è entrato' })
    .toBe('due tre uno ciao');
});
