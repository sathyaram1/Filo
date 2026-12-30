// #3927 — col testo ingrandito dalle Preferenze i riquadri della home si aprono accanto a ciò che si è cliccato e stanno
// interi nella finestra, come col testo normale. Foto in tests/.shots/testo-grande-*.png.

import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, ripristina } from './helpers/chatFinta.mjs';
import { homeIntera } from './helpers/tastiHome.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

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

// Il riquadro è intero nella finestra e a pochi punti da ciò che l'ha aperto (un elemento, o il punto del clic).
async function accanto(page, riquadro, ancora, cosa) {
  await expect(riquadro).toBeVisible();
  const r = await riquadro.boundingBox();
  const a = ancora.x == null ? await ancora.boundingBox() : { width: 0, height: 0, ...ancora };
  const v = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
  const dove = `${cosa}: ${JSON.stringify(r)} per ${JSON.stringify(a)} in ${v.w}x${v.h}`;
  expect(r.x, dove).toBeGreaterThanOrEqual(0);
  expect(r.y, dove).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width, dove).toBeLessThanOrEqual(v.w + 1);
  expect(r.y + r.height, dove).toBeLessThanOrEqual(v.h + 1);
  const distanza = (da, lungo, dB, lB) => Math.max(0, dB - (da + lungo), da - (dB + lB));
  expect(distanza(r.x, r.width, a.x, a.width), dove).toBeLessThan(20);
  expect(distanza(r.y, r.height, a.y, a.height), dove).toBeLessThan(20);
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
