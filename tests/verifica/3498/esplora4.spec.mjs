import { join } from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { SHOTS, cerca, strumento, servizi, sfondoDi, token, miniature, spia, esiti, imposta, metti } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-x-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO, FILO_CAROSELLO_MS: '4000' }, { option: true }] });
const VERA = join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg');
mkdirSync(join(FOTO, 'v'));
for (let i = 0; i < 320; i++) copyFileSync(VERA, join(FOTO, 'v', `IMG_${1000 + i}.jpg`));
test.afterAll(() => togliCartella(FOTO));
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 90_000 });
const giro = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo);

test('A annulla dal segno, riga, cancella chat', async ({ app }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await servizi(app, [cerca('natural landscape'), { text: 'Ecco un prato.' }]);
  await chiedi(h, 'metti uno sfondo naturalistico');
  await fatto(h, 'Ecco un prato.');
  await expect(miniature(h)).toHaveCount(5);
  await h.waitForTimeout(800);
  await h.locator('.dash-cambi-segno').last().click();
  await h.waitForTimeout(500);
  await h.screenshot({ path: join(SHOTS, 'v3498-segno.png') });
  console.log('POP', await h.locator('.dash-cambi-pop').last().innerText());
  await h.locator('.dash-cambi-annulla').last().click();
  await h.waitForTimeout(1200);
  console.log('dopo annulla: token', JSON.stringify(await token(app)), await sfondoDi(h), 'evidenziate', await h.locator('.filo-galleria-sfondi [aria-current], .filo-galleria-sfondi .attiva, .filo-galleria-sfondi [aria-pressed=true]').count());
  await h.screenshot({ path: join(SHOTS, 'v3498-segno-annullato.png') });
  await miniature(h).nth(2).click();
  await h.waitForTimeout(800);
  console.log('dopo clic', await token(app));
  await miniature(h).nth(0).click({ button: 'right' });
  await expect(menuDi(h).principale).toBeVisible({ timeout: 8000 });
  await menuDi(h).scegli('Cancella la conversazione per sempre');
  await h.waitForTimeout(1200);
  console.log('conferma', await confirmText(h));
  if (await confirmText(h)) await clickConfirm(h, 'ok').catch(async () => { await clickConfirm(h, 'danger'); });
  await h.waitForTimeout(3000);
  console.log('dopo cancella: token', await token(app), 'mini', await miniature(h).count(), 'si carica', await h.evaluate(async () => {
    const m = /filo:\/\/icone\/[^")]+/.exec(getComputedStyle(document.documentElement, '::before').backgroundImage); const im = new Image(); im.src = m ? m[0] : ''; try { await im.decode(); } catch (_) { return 0; } return im.naturalWidth;
  }));
});

test('B riprova, immagine di chat come sfondo, ids', async ({ app }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un unicorno', sfondo: 'metti' }), { text: 'Non riuscita.' }]);
  await metti(app, '__pittoreRotto', true);
  await chiedi(h, 'crea uno sfondo con un unicorno');
  await fatto(h, 'Non riuscita.');
  await metti(app, '__pittoreRotto', false);
  await app.evaluate(() => { globalThis.__chatFinta_calls.length = 0; });
  await h.getByRole('button', { name: 'Riprova' }).click();
  await h.waitForTimeout(3000);
  console.log('RIPROVA ultimo messaggio al modello:', JSON.stringify(await app.evaluate(() => { const c = globalThis.__chatFinta_calls[0] || []; return c.filter((m) => m.role === 'user').slice(-1); })).slice(0, 1500));
  // chat gallery → sfondo
  await servizi(app, [strumento('web', { azione: 'immagini', query: 'cat' }), { text: 'Gatti.' }]);
  await app.evaluate(({ nativeImage }) => { const D = globalThis.__filoImmaginiDelleRisposte._dip; D.commons = async () => [0, 1, 2].map((k) => ({ immagine: `https://upload.wikimedia.org/f-${k}.jpg`, titolo: `Gatto ${k}`, sito: 'commons.wikimedia.org', pagina: `https://commons.wikimedia.org/wiki/File:F_${k}.jpg` })); });
  await chiedi(h, 'trovami una foto di un gatto');
  await fatto(h, 'Gatti.');
  console.log('GATTI', JSON.stringify((await esiti(app)).slice(-1)).slice(-500));
  await h.waitForTimeout(800);
  await h.screenshot({ path: join(SHOTS, 'v3498-gatti.png') });
  const g = h.locator('.dash-bubble-filo', { hasText: 'Gatti.' }).last().locator('.filo-galleria-img');
  console.log('n', await g.count());
  const ids = await app.evaluate(() => (JSON.stringify(globalThis.__chatFinta_calls.slice(-1)).match(/\bi\d+(?=: Gatto)/g) || []));
  console.log('ids', ids);
  for (const [n, a] of [['estetica', strumento('impostazioni', { azione: 'aspetto', token: 'home.sfondo', valore: ids[1] || 'i2' })], ['carosello1', strumento('impostazioni', { azione: 'carosello', immagini: [ids[1] || 'i2'] })], ['ogni', strumento('impostazioni', { azione: 'carosello', ogni: 'giorno' })]]) {
    const prima = await token(app);
    await servizi(app, [a, { text: `R ${n}.` }]);
    await chiedi(h, `metti la seconda come sfondo ${n}`);
    await h.waitForTimeout(3000);
    console.log(n, 'conferma', await confirmText(h), 'cambiato', prima !== await token(app), JSON.stringify((await esiti(app)).slice(-1)).slice(0, 900));
    if (await confirmText(h)) { await clickConfirm(h, 'ok'); await h.waitForTimeout(1500); console.log(n, 'dopo ok cambiato', prima !== await token(app)); }
  }
  if (await g.count()) {
    await g.nth(0).click({ button: 'right' });
    await expect(menuDi(h).principale).toBeVisible({ timeout: 8000 });
    console.log('MENU gatti', (await menuDi(h).principale.evaluate((e) => e.innerText)).replace(/\n/g, ' | '));
    await h.keyboard.press('Escape');
  }
});

test('C siti, dissolvenza, 4K, trascinamento', async ({ app, openTab, testServer }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await servizi(app, [cerca('landscapes', 'carosello'), { text: 'Gira.' }], { schermo: { larghezza: 3840, altezza: 2160 }, foto: Array.from({ length: 8 }, (_, k) => ({ w: 5000, h: 3000, titolo: `G${k}` })) });
  await chiedi(h, 'metti un carosello di paesaggi');
  await fatto(h, 'Gira.');
  console.log('4K richieste', (await spia(app, '__richieste'))[0], 'scaricate', JSON.stringify(await spia(app, '__scaricate')));
  const css = () => h.evaluate(() => { const c = (e) => { const s = getComputedStyle(document.documentElement, e); return [s.transitionProperty, s.transitionDuration, s.animationName, s.animationDuration, s.opacity]; }; return { before: c('::before'), after: c('::after'), html: c(null) }; });
  console.log('CSS', JSON.stringify(await css()));
  // Fotogrammi durante un cambio: la dissolvenza c'è?
  const campiona = () => h.evaluate(() => new Promise((res) => { const out = []; const t0 = performance.now(); let u = ''; const giro = () => { const b = getComputedStyle(document.documentElement, '::before').backgroundImage; const a = document.getAnimations({ subtree: true }).filter((x) => x.playState === 'running').map((x) => `${x.transitionProperty || x.animationName}:${x.effect.getTiming().duration}`); const s = `${b.slice(-30)}|${a.join()}`; if (s !== u) { out.push([Math.round(performance.now() - t0), s]); u = s; } if (performance.now() - t0 > 6000) res(out); else requestAnimationFrame(giro); }; giro(); }));
  console.log('CAMPIONI', JSON.stringify(await campiona()).slice(0, 1500));
  await imposta(app, { themeTokens: { ...(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).themeTokens)), motion: '0' } });
  await h.waitForTimeout(500);
  console.log('CSS motion 0', JSON.stringify(await css()));
  // Trascinamento: cosa porta la miniatura
  await imposta(app, { caroselloSfondo: { immagini: [], ogni: 'giorno' } });
  const dati = await miniature(h).nth(2).evaluate((e) => { const dt = new DataTransfer(); e.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true, cancelable: true })); return [...dt.types].map((t) => [t, dt.getData(t).slice(0, 300)]); });
  console.log('DRAG tipi', JSON.stringify(dati));
  const b = await miniature(h).nth(2).boundingBox(); const i = await h.locator('#input').boundingBox();
  await h.mouse.move(b.x + 20, b.y + 20); await h.mouse.down(); await h.mouse.move(b.x + 40, b.y + 60, { steps: 5 }); await h.mouse.move(i.x + 50, i.y + 10, { steps: 10 }); await h.waitForTimeout(300); await h.mouse.up();
  await h.waitForTimeout(1500);
  console.log('trascinata in chat: anteprime', await h.locator('#imgPreviews img').count(), 'testo', await h.locator('#input').inputValue().catch(() => ''));
  await h.screenshot({ path: join(SHOTS, 'v3498-drag.png') });
  const p = await openTab('filo://preferences/preferences.html');
  await p.waitForTimeout(700);
  const prima = await token(app);
  await p.evaluate((d) => { const dt = new DataTransfer(); for (const [t, v] of d) dt.setData(t, v); const s = document.getElementById('sec-sfondo-home'); s.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true })); s.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true })); }, dati);
  await p.waitForTimeout(1500);
  console.log('trascinata in preferenze: cambia', prima !== await token(app), await p.locator('#sfondoHomeErrore').innerText().catch(() => ''));
  // un sito non può
  const s = await testServer.openReady(openTab, '<h1>sito</h1><img src="filo://icone/x.jpg">');
  const t1 = await token(app);
  console.log('SITO', JSON.stringify(await s.evaluate(async () => { const r = []; for (const m of [{ type: 'sfondo_a_parole', testo: 'x' }, { type: 'sfondo_carosello', fai: 'spegni' }, { type: 'sfondo_home_imposta', rif: 'x' }]) { try { r.push(await (window.chrome?.runtime?.sendMessage ? window.chrome.runtime.sendMessage(m) : 'niente api')); } catch (e) { r.push(String(e)); } } return r; })), t1 === await token(app));
});

test('D automatico: oltre il tetto, incognito', async ({ app, shell }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await livelloAutonomia(app, 'automatico');
  await servizi(app, [strumento('file', { azione: 'foto', cosa: 'tramonto', sfondo: 'metti' }), { text: 'Guardate 300. Continuo?' }, strumento('file', { azione: 'foto', cosa: 'tramonto', sfondo: 'metti', da: 300 }), { text: 'Finito.' }]);
  await metti(app, '__nessunaTrovata', true);
  await chiedi(h, 'metti come sfondo il mio tramonto');
  await fatto(h, 'Guardate 300.');
  console.log('auto guardate', (await spia(app, '__guardate')).length);
  await chiedi(h, 'sì, continua');
  await h.waitForTimeout(3000);
  console.log('CONTINUA conferma:', await confirmText(h));
  if (await confirmText(h)) await clickConfirm(h, 'ok');
  await h.waitForTimeout(3000);
  console.log('guardate', (await spia(app, '__guardate')).length);
  await livelloAutonomia(app, 'default');
  for (const l of ['anticipo', 'delicate', 'sempre']) {
    await livelloAutonomia(app, 'automatico');
    await app.evaluate((_e, v) => globalThis.SN_STORAGE.updateSettings({ privacy: { livello: v } }), l);
    await servizi(app, [strumento('file', { azione: 'foto', cosa: `mare ${l}`, sfondo: 'metti' }), { text: `P ${l}.` }]);
    await chiedi(h, `il mio mare ${l}`);
    await h.waitForTimeout(3500);
    console.log('privacy', l, 'conferma', !!(await confirmText(h)), 'guardate', (await spia(app, '__guardate')).length);
    if (await confirmText(h)) await clickConfirm(h, 'cancel');
    await h.waitForTimeout(400);
  }
  await shell.evaluate(() => window.filoShell.openIncognito());
  let inc = null;
  await expect.poll(() => { inc = app.windows().find((w) => w.url().includes('incognito=1')); return !!inc; }, { timeout: 15_000 }).toBe(true);
  await inc.waitForTimeout(1500);
  await servizi(app, [cerca('dune'), { text: 'Dune.' }]);
  const prima = await token(app);
  const casa = app.windows().filter((w) => w.url().startsWith('filo://newtab') && w !== h && w.url().includes('incognito')).pop() || inc;
  console.log('incognito url', casa.url());
  await chiedi(casa, 'metti uno sfondo di dune');
  await casa.waitForTimeout(3500);
  await casa.screenshot({ path: join(SHOTS, 'v3498-incognito.png') });
  console.log('incognito: cambia', prima !== await token(app), 'mini', await casa.locator('.filo-galleria-sfondi .filo-galleria-img').count(), (await casa.locator('.filo-galleria-sfondi .filo-galleria-img').first().getAttribute('src').catch(() => '')).slice(0, 60));
  const m = casa.locator('.filo-galleria-sfondi .filo-galleria-img').nth(1);
  if (await m.count()) { const k = await token(app); await m.click(); await casa.waitForTimeout(1500); console.log('incognito clic cambia', k !== await token(app)); }
});
