// #3927 — col testo ingrandito dalle Preferenze i riquadri della home si aprono accanto a ciò che si è cliccato e stanno
// interi nella finestra, come col testo normale. Foto in tests/.shots/testo-grande-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { segniDi, riquadroDelSegno } from './helpers/segniDelCorrettore.mjs';

const PIENO = {
  batteria: { livello: 87, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa di Anna' },
  bluetooth: { acceso: true, dispositivi: ['Cuffie'] },
  volume: { livello: 58, muto: false },
};

async function homeConTesto(app, scala) {
  await app.evaluate(async (_, l) => {
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => l);
  }, PIENO);
  await homeIntera(app);
  let page = await home(app);
  await page.evaluate((s) => window.filo.message({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { textScale: s } }), scala);
  await page.reload();
  page = await home(app);
  await expect.poll(() => page.evaluate(() => document.documentElement.style.zoom || '1')).toBe(String(scala));
  await expect(page.locator('#altro .dash-sis-voce[data-voce="volume"]')).toBeVisible({ timeout: 10_000 });
  return page;
}

// Il riquadro è intero nella finestra e a pochi punti da ciò che l'ha aperto (un elemento, o il punto del clic). Si aspetta
// la posizione finale: un elenco che arriva dopo lo accorcia, e lui si rimette a posto l'istante dopo.
async function accanto(page, riquadro, ancora, cosa) {
  await expect(riquadro).toBeVisible();
  const v = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  await expect(async () => {
    const r = await riquadro.boundingBox();
    const a = ancora.x == null ? await ancora.boundingBox() : { width: 0, height: 0, ...ancora };
    const dove = `${cosa}: ${JSON.stringify(r)} per ${JSON.stringify(a)} in ${v.w}x${v.h}`;
    expect(r.x, dove).toBeGreaterThanOrEqual(0);
    expect(r.y, dove).toBeGreaterThanOrEqual(0);
    expect(r.x + r.width, dove).toBeLessThanOrEqual(v.w + 1);
    expect(r.y + r.height, dove).toBeLessThanOrEqual(v.h + 1);
    const distanza = (da, lungo, dB, lB) => Math.max(0, dB - (da + lungo), da - (dB + lB));
    expect(distanza(r.x, r.width, a.x, a.width), dove).toBeLessThan(20);
    expect(distanza(r.y, r.height, a.y, a.height), dove).toBeLessThan(20);
  }).toPass({ timeout: 5_000 });
}

for (const scala of [1.5, 2]) {
  test(`testo ${scala * 100}%: volume, Bluetooth, campo di un sito, menu di riserva e nodo del filo si aprono accanto a ciò che si è cliccato`, async ({ app }) => {
    test.setTimeout(90_000);
    const page = await homeConTesto(app, scala);
    const foto = (nome) => page.screenshot({ path: `tests/.shots/testo-grande-${scala * 100}-${nome}.png` });
    const box = page.locator('.dash-sis-box');

    for (const voce of ['volume', 'bluetooth']) {
      const v = page.locator(`#altro .dash-sis-voce[data-voce="${voce}"]`);
      await v.scrollIntoViewIfNeeded();
      await v.click({ button: 'right' });
      const b = await v.boundingBox();
      await accanto(page, box, { x: b.x + b.width / 2, y: b.y + b.height / 2 }, `${voce} al tasto destro`);
      await foto(voce);
      await page.keyboard.press('Escape');
      await expect(box).toHaveCount(0);
    }

    // Al clic: il riquadro sta sopra la voce, o sotto.
    const ora = page.locator('#altro .dash-sis-voce[data-voce="ora"]');
    await ora.scrollIntoViewIfNeeded();
    await ora.click();
    await accanto(page, box, ora, 'ora al clic');
    await page.keyboard.press('Escape');

    // Il campo dell'indirizzo, accanto al «+».
    const piu = page.locator('#altroPiu');
    await piu.scrollIntoViewIfNeeded();
    await piu.click({ button: 'right' });
    await menuDi(page).scegli('Aggiungi sito…');
    await accanto(page, page.locator('.dash-collegamento-campo'), piu, 'campo del sito');
    await foto('campo-sito');
    await page.keyboard.press('Escape');

    // Il menu di riserva, dove quello a icone non c'è: vicino all'angolo, dove deve rientrare.
    const angolo = await page.evaluate(() => {
      window.SN_MENU_ICONS.apriVoci = null;
      const p = { x: innerWidth - 30, y: innerHeight - 30 };
      window.SN_DASH_CARTE.apriMenu(p.x, p.y, [{ etichetta: 'Prima voce', fai() {} }, { etichetta: 'Seconda voce', fai() {} }]);
      return p;
    });
    await accanto(page, page.locator('.dash-menu'), angolo, 'menu di riserva');
    await foto('menu');
    await page.keyboard.press('Escape');

    // La nuvoletta di un nodo del filo.
    // Un timer riuscito chiude il turno: la risposta arriva con lui.
    await modelloFinto(app, [
      { toolCalls: [{ id: 't1', name: 'TIMER', arguments: JSON.stringify({ etichetta: 'Pasta', secondi: 600 }) }], text: 'Timer partito.' },
    ]);
    try {
      await page.fill('#input', 'timer per la pasta');
      await page.keyboard.press('Enter');
      await expect(page.locator('.dash-bubble-filo', { hasText: 'Timer partito' })).toBeVisible({ timeout: 20_000 });
      await page.locator('.dash-activity-head').click();
      const nodo = page.locator('.dash-activity-nodo-presa').first();
      await page.waitForTimeout(1_200);
      await nodo.hover();
      const hint = page.locator('.dash-filo-hint.dash-filo-hint-vis');
      await accanto(page, hint, nodo, 'nuvoletta del nodo');
      await foto('nodo');
    } finally { await ripristina(app); }
  });
}

test('testo 150%: la spiegazione di una parola, il segno di un errore, la cornice di «lascia qui» e «Invia feedback» stanno al loro posto', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await homeConTesto(app, 1.5);
  const foto = (nome) => page.screenshot({ path: `tests/.shots/testo-grande-150-${nome}.png` });
  const allaHome = (msg) => app.evaluate(({ webContents }, m) => {
    for (const w of webContents.getAllWebContents()) if (w.getURL().startsWith('filo://newtab')) w.send('filo:broadcast', m);
  }, msg);

  // Una scheda trascinata sul campo: la cornice gli sta intorno.
  await page.evaluate(() => {
    const vera = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (o) { const s = vera.call(this, o); if (this.localName === 'filo-luce') window.__luce = s; return s; };
  });
  const campo = await page.locator('#inputForm').boundingBox();
  const tipo = await page.evaluate(() => window.SN_MSG.MSG.SCHEDA_TRASCINATA);
  const scheda = { id: 1, titolo: 'Un sito', url: 'https://example.org/', icona: '' };
  await allaHome({ type: tipo, fase: 'sopra', x: Math.round(campo.x + 60), y: Math.round(campo.y + campo.height / 2), scheda });
  await expect(async () => {
    const luce = await page.evaluate(() => { const r = window.__luce.firstChild.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
    for (const k of ['x', 'y', 'width', 'height']) expect(Math.abs(luce[k] - campo[k]), `${k}: ${luce[k]} per ${campo[k]}`).toBeLessThan(15);
  }).toPass({ timeout: 5_000 });
  await foto('cornice');
  await allaHome({ type: tipo, fase: 'fine' });

  // La parola sbagliata ha il segno sotto di sé, dentro il campo.
  await page.locator('#input').click();
  await page.keyboard.type('ciiao come stai ', { delay: 20 });
  await allaHome({ type: '_spell:native', word: 'ciiao', suggestions: ['ciao'], segnoPerLeProve: true });
  const segno = await riquadroDelSegno(segniDi(page, '.sn-spell-overlay *', { hasText: 'ciiao' }).first(), { timeout: 10_000 });
  const scritto = await page.locator('#input').boundingBox();
  expect(segno.x, 'il segno è sulla parola').toBeLessThan(scritto.x + 40);
  expect(segno.y).toBeGreaterThanOrEqual(scritto.y - 4);
  expect(segno.y + segno.height).toBeLessThanOrEqual(scritto.y + scritto.height + 4);
  await foto('errore');

  // La spiegazione si apre accanto alla parola in corsivo.
  await modelloFinto(app, [{ text: 'Quando scrivi un indirizzo il {{DNS|Traduce il nome di un sito nel suo numero.}} risponde subito.' }]);
  try {
    await page.locator('#input').fill('');
    await chiedi(page, 'come fa il browser?');
    const parola = page.locator('.dash-bubble-md .filo-spiega', { hasText: 'DNS' }).last();
    await expect(parola).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(800);
    await parola.hover();
    await accanto(page, page.locator('.filo-spiega-riquadro').first(), parola, 'spiegazione');
    await foto('spiegazione');
  } finally { await ripristina(app); }

  // Il riquadro delle segnalazioni sta intero nella finestra, col suo Invia.
  await page.mouse.click(640, 300, { button: 'right' });
  await menuDi(page).scegli('Invia feedback');
  const invia = page.locator('.sn-fb-overlay button', { hasText: 'Invia' }).last();
  await expect(invia).toBeVisible({ timeout: 8_000 });
  await expect(invia).toBeInViewport({ ratio: 1 });
  await foto('feedback');
});
