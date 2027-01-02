// #4300 — ciò che fa trovare la barra destra: il cartellino la prima volta per ogni tipo di contenuto, poi il bordo di
// carta che esce quando il mouse si avvicina. La barra si apre solo con un gesto di chi la usa.

import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test, expect } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { barraAperta, puntoLinguetta } from './helpers/linguetta.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });
const MARCHI = join(process.cwd(), 'tests', 'fixtures', 'marchi');

const lettori = (app) => app.windows().filter((w) => w.url().includes('foto.html?f='));
async function apriFoto(app, nome) {
  const file = join(cartellaTemporanea('linguetta-'), nome);
  copyFileSync(join(MARCHI, nome), file);
  const prima = lettori(app);
  await app.evaluate(({ BrowserWindow }, url) => {
    BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(url, { fileDelComputer: true });
  }, pathToFileURL(file).href);
  const nuovo = () => lettori(app).find((w) => !prima.includes(w));
  await expect.poll(() => !!nuovo(), { timeout: 20_000 }).toBe(true);
  const p = nuovo();
  await expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
  return p;
}
const cartellino = (p) => p.locator('.pd-cartellino');
const carta = (p) => p.locator('.pd-carta');
const segno = (p) => p.evaluate(() => document.querySelector('.pd-segno').innerHTML);
// Di quanto è fuori un pezzo, in px dal suo bordo.
const fuori = (p, sel) => p.evaluate((s) => {
  const r = document.querySelector(s).getBoundingClientRect();
  return Math.round(document.querySelector('.pd-linguetta').getBoundingClientRect().right - r.left);
}, sel);

test('una foto: il cartellino esce e apre la barra; dalla seconda c\'è solo la carta; l\'Editor ha il suo cartellino', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const p = await apriFoto(app, 'foto-gatto.jpg');
  await expect(cartellino(p)).toBeVisible({ timeout: 4000 });
  await expect.poll(() => fuori(p, '.pd-cartellino')).toBeGreaterThan(70);
  const matita = await segno(p);
  await p.screenshot({ path: `${SHOTS}/linguetta-cartellino-foto.png` });
  // Il mouse mai mosso: la barra non si apre da sola.
  expect(await barraAperta(p)).toBe(false);
  const { x, y } = await puntoLinguetta(p);
  await p.mouse.move(x - 200, y);
  await p.mouse.move(x - 20, y + 10, { steps: 6 });
  await expect.poll(() => barraAperta(p)).toBe(true);

  const q = await apriFoto(app, 'foto-caffe.jpg');
  await q.waitForTimeout(1800);
  await expect(cartellino(q)).toBeHidden();
  expect(await barraAperta(q)).toBe(false);
  const qui = await puntoLinguetta(q);
  await q.mouse.move(qui.x * 0.5, qui.y);
  await q.waitForTimeout(300);
  await expect(carta(q)).toBeHidden();
  await q.mouse.move(qui.x - 30, qui.y - 60, { steps: 5 });
  await expect(carta(q)).toBeVisible();
  await expect.poll(() => fuori(q, '.pd-carta')).toBeGreaterThan(16);
  expect(await fuori(q, '.pd-carta')).toBeLessThanOrEqual(20);
  await q.screenshot({ path: `${SHOTS}/linguetta-carta-foto.png` });
  await q.mouse.move(qui.x * 0.4, qui.y);
  await expect(carta(q)).toBeHidden();
  await q.mouse.move(qui.x - 60, qui.y - 60);
  await q.mouse.move(qui.x, qui.y, { steps: 4 });
  await expect.poll(() => barraAperta(q)).toBe(true);

  const ed = await openTab('filo://editor/editor.html');
  await expect(cartellino(ed)).toBeVisible({ timeout: 6000 });
  expect(await segno(ed), 'nell\'Editor è un altro strumento').not.toBe(matita);
  await ed.screenshot({ path: `${SHOTS}/linguetta-cartellino-editor.png` });
});

test('il movimento non fa salti, e la carta tiene la sua misura', async ({ openTab }) => {
  const ed = await openTab('filo://editor/editor.html');
  const registra = () => ed.evaluate(() => {
    window.__passi = [];
    const giro = () => {
      const t = document.querySelector('.pd-cartellino').style.transform.match(/-?[\d.]+/);
      const c = document.querySelector('.pd-carta').getBoundingClientRect();
      window.__passi.push([performance.now(), t ? Number(t[0]) : 78, c.left, c.height]);
      window.__giro = requestAnimationFrame(giro);
    };
    window.__giro = requestAnimationFrame(giro);
  });
  // Un fotogramma perso dalla macchina fa fare al pezzo la strada di due: si misura lo spostamento per 16,7 ms.
  const salti = () => ed.evaluate(() => {
    cancelAnimationFrame(window.__giro);
    const max = (k) => Math.max(...window.__passi.slice(1).map((p, i) => Math.abs(p[k] - window.__passi[i][k]) / Math.max(1, (p[0] - window.__passi[i][0]) / 16.7)));
    return { tag: max(1), carta: max(2), altezze: [...new Set(window.__passi.map((p) => Math.round(p[3])))] };
  });
  await ed.waitForSelector('.pd-cartellino', { state: 'attached' });
  await registra();
  await expect(cartellino(ed)).toBeVisible({ timeout: 6000 });
  await ed.waitForTimeout(1200);
  const invito = await salti();
  expect(invito.tag).toBeGreaterThan(1);
  expect(invito.tag).toBeLessThan(8);

  const { x, y } = await puntoLinguetta(ed);
  await cartellino(ed).click();
  await expect.poll(() => barraAperta(ed)).toBe(true);
  await ed.mouse.click(200, 300);
  await expect.poll(() => barraAperta(ed)).toBe(false);
  await ed.waitForTimeout(600);
  await registra();
  // Piano, poi di scatto avanti e indietro: cambiare idea a metà strada non lo fa ripartire da capo.
  await ed.mouse.move(x - 40, y - 90, { steps: 30 });
  await ed.waitForTimeout(250);
  for (const dx of [700, 30, 400, 20]) { await ed.mouse.move(x - dx, y - 90); await ed.waitForTimeout(70); }
  await expect(carta(ed)).toBeVisible();
  const m = await salti();
  expect(m.carta).toBeGreaterThan(0.2);
  expect(m.carta).toBeLessThan(3);
  expect(m.altezze).toEqual([64]);
});

test('ignorato torna con la foto dopo; «Non mostrarlo più» lo toglie per tutti, e chiedendolo a Filo riparte', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const ed = await openTab('filo://editor/editor.html');
  await expect(cartellino(ed)).toBeVisible({ timeout: 6000 });
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'pannello_cartellino', valore: 'no' }));
  await expect(cartellino(ed)).toBeHidden();
  const p = await apriFoto(app, 'foto-gatto.jpg');
  await p.waitForTimeout(1800);
  await expect(cartellino(p)).toBeHidden();
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'pannello_cartellino', valore: 'sì' }));
  await expect(cartellino(p)).toBeVisible({ timeout: 6000 });
});
