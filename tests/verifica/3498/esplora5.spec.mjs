import { join } from 'node:path';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { SHOTS, cerca, strumento, servizi, sfondoDi, token, miniature, spia, esiti, imposta, metti } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-y-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO, FILO_CAROSELLO_MS: '4000' }, { option: true }] });
const VERA = join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg');
for (const s of ['2023', '2024']) { mkdirSync(join(FOTO, s)); for (let i = 0; i < 3; i++) { copyFileSync(VERA, join(FOTO, s, `IMG_${s}${i}.jpg`)); } }
test.afterAll(() => togliCartella(FOTO));
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 90_000 });
const giro = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo);
const tokens = (shell, t) => shell.evaluate((x) => window.filoShell.message({ type: 'update_settings', settings: { themeTokens: x } }), t);

test('E privacy sempre, cartella con sottocartelle, incognito', async ({ app, shell }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await livelloAutonomia(app, 'automatico');
  for (const l of ['delicate', 'sempre']) {
    await app.evaluate((_e, v) => globalThis.SN_STORAGE.updateSettings({ security: { privacy: { livello: v } } }), l);
    await servizi(app, [strumento('file', { azione: 'foto', cosa: `mare ${l}`, sfondo: 'metti' }), { text: `P ${l}.` }]);
    await chiedi(h, `il mio mare ${l}`);
    await h.waitForTimeout(3500);
    console.log('privacy', l, 'conferma', !!(await confirmText(h)), 'guardate', (await spia(app, '__guardate')).length);
    if (await confirmText(h)) await clickConfirm(h, 'cancel');
    await h.waitForTimeout(400);
  }
  await servizi(app, [strumento('impostazioni', { azione: 'carosello', cartella: 'Immagini' }), { text: 'Cartella.' }]);
  await chiedi(h, 'metti un carosello con le mie foto');
  await h.waitForTimeout(3000);
  console.log('cartella Immagini: conferma', await confirmText(h), JSON.stringify((await esiti(app)).slice(-1)), JSON.stringify(await giro(app)).slice(0, 300));
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(() => { inc = app.windows().find((w) => /^filo:\/\/newtab/.test(w.url()) && w !== h); return !!inc; }, { timeout: 15_000 }).toBe(true);
  await expect(inc.locator('#input')).toBeVisible({ timeout: 10_000 });
  await servizi(app, [cerca('dune'), { text: 'Dune.' }]);
  const prima = await token(app);
  await chiedi(inc, 'metti uno sfondo di dune');
  await inc.waitForTimeout(3500);
  await inc.screenshot({ path: join(SHOTS, 'v3498-incognito.png') });
  const m = inc.locator('.filo-galleria-sfondi .filo-galleria-img');
  console.log('incognito: conferma', await confirmText(inc), 'cambia', prima !== await token(app), 'mini', await m.count(), (await m.first().getAttribute('src').catch(() => '') || '').slice(0, 60));
  if (await m.count()) { const k = await token(app); await m.nth(1).click(); await inc.waitForTimeout(1500); console.log('incognito clic cambia', k !== await token(app)); }
});

test('F motion 0, fotogrammi, stop, stima, drag in preferenze, togli tutto', async ({ app, shell, openTab }) => {
  test.setTimeout(240_000);
  const h = await home(app);
  await servizi(app, [cerca('landscapes', 'carosello'), { text: 'Gira.' }], { schermo: { larghezza: 3840, altezza: 2160 }, foto: Array.from({ length: 8 }, (_, k) => ({ w: 3840, h: 2400, titolo: `G${k}` })) });
  await chiedi(h, 'metti un carosello di paesaggi');
  await fatto(h, 'Gira.');
  // luminosità media a ogni istante: un lampo verso la carta si vedrebbe
  const righe = [];
  const t0 = Date.now(); let ultimo = await token(app);
  while (Date.now() - t0 < 9000) {
    const c = await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito); const t = w._filoTabs.tabs.find((x) => x.id === w._filoTabs.activeId); const im = await t.view.webContents.capturePage({ x: 20, y: 500, width: 40, height: 40 }); const b = im.toBitmap(); return [b[2], b[1], b[0]]; });
    const k = await token(app);
    righe.push([Date.now() - t0, c.join(','), k !== ultimo ? 'CAMBIO' : '']); ultimo = k;
  }
  console.log('FOTOGRAMMI', JSON.stringify(righe.filter((r, i) => r[2] || !i || righe[i - 1][1] !== r[1])));
  const attuali = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).themeTokens);
  await tokens(shell, { ...attuali, motion: '0' });
  await h.waitForTimeout(400);
  console.log('motion 0', await h.evaluate(() => [getComputedStyle(document.documentElement, '::before').transitionDuration, getComputedStyle(document.documentElement).getPropertyValue('--sn-motion')]));
  await tokens(shell, attuali);
  // Preferenze: togli una per una
  const p = await openTab('filo://preferences/preferences.html');
  const sez = p.locator('#sec-sfondo-home');
  await p.waitForTimeout(800);
  for (let k = 0; k < 8; k++) {
    const v = sez.locator('.sfondo-home-voce').first();
    if (!await v.count()) break;
    await v.hover(); await v.locator('button').click(); await p.waitForTimeout(500);
    const g = await giro(app);
    console.log('tolte', k + 1, 'restano', g.immagini.length, 'mostrate', await sez.locator('.sfondo-home-voce').count(), 'sfondo nel giro', g.immagini.some((i) => i.src === ultimo), 'fermo:', await sez.locator('#sfondoHomeFermo').innerText().catch(() => ''), 'token', (await token(app)).slice(-10));
    if (k === 6) await p.screenshot({ path: join(SHOTS, 'v3498-giro-una.png') });
  }
  await p.screenshot({ path: join(SHOTS, 'v3498-giro-zero.png') });
  // stima con prezzi veri
  await app.evaluate(() => { const v = globalThis.fetch; globalThis.fetch = async (u, i) => { const s = String((u && u.url) || u); if (/\/images\/models\/.+\/endpoints/.test(s)) { const r = (variant, cost_usd) => ({ billable: 'output_image', unit: 'image', variant, cost_usd }); return new Response(JSON.stringify({ endpoints: [{ provider_name: 'Black Forest Labs', pricing: [r('low_1k', 0.01125), r('low_2k', 0.0225), r('high_2k', 0.07)] }] }), { status: 200 }); } return v(u, i); }; });
  await app.evaluate(async () => { const C = globalThis.SN_CONST; const I = globalThis.SN_IMMAGINI_MODELLI; const s = await globalThis.SN_STORAGE.getSettings(); await globalThis.SN_STORAGE.updateSettings({ models: { ...s.models, [C.ACTIONS.IMAGE_GEN]: 'flux-veloce' }, modelRegistry: { ...s.modelRegistry, ...I.REGISTRO } }); });
  await p.reload(); await p.waitForTimeout(3000);
  console.log('STIMA', await p.locator('#sfondoQuattro').evaluate((e) => e.closest('label').innerText));
  // drag vero dentro le preferenze
  await metti(app, '__scelta', { name: 'web', args: { azione: 'immagini', query: 'lake', sfondo: 'metti' } });
  await sez.locator('#sfondoHomeParole').fill('un lago'); await sez.locator('#sfondoHomeParole').press('Enter');
  await expect(sez.locator('#sfondoHomeProposte img')).toHaveCount(5, { timeout: 20_000 });
  const prima = await token(app);
  const a = await sez.locator('#sfondoHomeProposte img').nth(3).boundingBox(); const b = await sez.locator('#sfondoHomeScegli').boundingBox();
  await p.mouse.move(a.x + 30, a.y + 30); await p.mouse.down(); await p.mouse.move(a.x + 50, a.y + 10, { steps: 5 }); await p.mouse.move(b.x + 20, b.y + 10, { steps: 10 }); await p.waitForTimeout(300); await p.mouse.up(); await p.waitForTimeout(1500);
  console.log('drag prefs: cambia', prima !== await token(app), 'è quella', (await token(app)) === await sez.locator('#sfondoHomeProposte img').nth(3).getAttribute('src'));
  // ferma un disegno in chat
  await h.bringToFront();
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un drago', sfondo: 'metti' }), { text: 'Drago.' }]);
  await metti(app, '__pittoreLento', 4000);
  const pr = await token(app);
  await chiedi(h, 'crea un drago');
  await h.waitForTimeout(1500);
  await h.locator('#sendBtn').click();
  await h.waitForTimeout(5500);
  console.log('fermato: sfondo cambiato lo stesso?', pr !== await token(app), 'mini nella bolla', await h.locator('.dash-bubble-filo').last().locator('img').count());
  await h.screenshot({ path: join(SHOTS, 'v3498-fermato.png') });
});
