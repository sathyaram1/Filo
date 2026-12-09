// #1378 giro 1 — Scacchissimi: la partita sopravvive a Filo chiuso e riaperto, la carta col tasto destro, la pagina.

import { test, expect, argomentiScala, chiudiApp } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { rmSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
const URL_GIOCO = 'filo://scacchissimi/scacchissimi.html';
mkdirSync(SHOTS, { recursive: true });

async function finestraCon(app, prefisso) {
  let w = null;
  await expect.poll(() => {
    w = app.windows().find((x) => { try { return x.url().startsWith(prefisso); } catch (_) { return false; } }) || null;
    return Boolean(w);
  }, { message: `nessuna finestra su ${prefisso}`, timeout: 15_000, intervals: [100] }).toBe(true);
  await w.waitForLoadState('domcontentloaded');
  return w;
}

const mosse = (gioco) => gioco.locator('#moves-list').innerText();
const righe = async (gioco) => (await mosse(gioco)).split('\n').filter((r) => r.trim()).length;

async function piazzaUnPezzo(gioco) {
  const prima = await mosse(gioco);
  if (!(await gioco.locator('#piece-gallery .piece-option.piece-selected').count())) {
    await gioco.locator('#piece-gallery .piece-option:not([disabled])').first().click();
  }
  for (const y of [9, 8, 7]) {
    for (let x = 0; x < 8; x++) {
      if (await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"] .token`).count()) continue;
      await gioco.locator(`#chessboard .square[data-x="${x}"][data-y="${y}"]`).click();
      if ((await mosse(gioco)) !== prima) return;
    }
  }
  throw new Error('nessuna casella ha accettato il pezzo');
}

test.skip('Filo chiuso e riaperto: dalla carta della home ritrovo la partita contro l’AI locale', async () => {
  test.setTimeout(150_000);
  const userData = cartellaTemporanea('filo-scacchi-');
  const lancia = () => electron.launch({
    args: [...argomentiScala, '.'],
    cwd: ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
  });
  let app = await lancia();
  let partita = '';
  try {
    let casa = await home(app);
    await casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"] .dash-carta-az.principale').click();
    let gioco = await finestraCon(app, URL_GIOCO);
    await expect(gioco.locator('#main-menu')).toBeVisible();
    await gioco.click('#llm-challenge-btn');
    await gioco.click('#llm-menu [data-model="AI"]');
    await gioco.locator('.family-picker__options button').first().click();
    await gioco.locator('.family-picker__confirm').click();
    await piazzaUnPezzo(gioco);
    await expect.poll(() => righe(gioco), { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
    partita = await mosse(gioco);
    await gioco.waitForTimeout(1500);
    await chiudiApp(app);

    app = await lancia();
    casa = await home(app);
    await casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"] .dash-carta-az.principale').click();
    gioco = await finestraCon(app, URL_GIOCO);
    await expect.poll(async () => (await mosse(gioco)).startsWith(partita), { timeout: 15_000 }).toBe(true);
    await expect(gioco.locator('#main-menu')).toBeHidden();
    await gioco.screenshot({ path: join(SHOTS, 'v1378-riaperto.png') });
  } finally {
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  }
});

test('la carta: foto, tasto destro, e la pagina del gioco', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  const carta = casa.locator('#tieni .dash-carta[data-tipo="scacchissimi"]');
  await expect(carta).toBeVisible();
  await casa.waitForTimeout(1500);
  await casa.screenshot({ path: join(SHOTS, 'v1378-home.png') });
  await carta.click({ button: 'right' });
  await casa.waitForTimeout(800);
  for (const w of app.windows()) {
    const u = w.url();
    if (u.startsWith('data:') || u.includes('menu')) await w.screenshot({ path: join(SHOTS, `v1378-menu-${app.windows().indexOf(w)}.png`) }).catch(() => {});
  }
  await casa.screenshot({ path: join(SHOTS, 'v1378-home-destro.png') });
  await casa.keyboard.press('Escape');
  await casa.mouse.click(600, 300);
  await casa.waitForTimeout(500);
  await casa.screenshot({ path: join(SHOTS, 'v1378-home-dopo-esc.png') });
  // La carta cliccata nel corpo, non sul tasto: apre anche lei?
  await carta.click({ timeout: 5000 });
  const gioco = await finestraCon(app, URL_GIOCO);
  await gioco.waitForTimeout(2500);
  await gioco.screenshot({ path: join(SHOTS, 'v1378-gioco.png') });
  // Il video del tutorial si può portare avanti?
  await gioco.locator('#home-settings .home-settings__tutorial').click();
  const salto = await gioco.evaluate(async () => {
    const v = document.getElementById('tutorial-video');
    v.preload = 'auto';
    v.load();
    await new Promise((ok) => { v.oncanplaythrough = ok; setTimeout(ok, 15000); });
    await new Promise((ok) => setTimeout(ok, 3000));
    const buf = v.buffered.length ? v.buffered.end(v.buffered.length - 1) : 0;
    console.log('BUF', buf, v.readyState);
    const seekable = v.seekable.length ? v.seekable.end(0) : 0;
    v.currentTime = 60;
    await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 8000); });
    return { durata: v.duration, seekable, dopo: v.currentTime };
  });
  console.log('VIDEO', JSON.stringify(salto));
  await gioco.keyboard.press('Escape');
  // In due sullo stesso schermo.
  await gioco.click('#local-game-btn');
  await gioco.waitForTimeout(1500);
  await gioco.screenshot({ path: join(SHOTS, 'v1378-locale.png') });
});
