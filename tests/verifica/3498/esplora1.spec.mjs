import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { confirmText } from '../../helpers/confirm.mjs';
import { SHOTS, cerca, strumento, servizi, sfondoDi, token, miniature, spia, esiti, imposta } from './servizi.mjs';

test('cercata: metti, clic, annulla, menu, hover', async ({ app, shell }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await h.screenshot({ path: join(SHOTS, 'v3498-prima.png') });
  await servizi(app, [cerca('natural landscape'), { text: 'Ecco un prato.' }]);
  const t0 = Date.now();
  await chiedi(h, 'metti uno sfondo naturalistico');
  await expect.poll(() => sfondoDi(h), { timeout: 20_000 }).toContain('filo://icone/');
  console.log('[misura] cercata', Date.now() - t0);
  await expect(miniature(h).first()).toBeVisible({ timeout: 20_000 });
  await h.waitForTimeout(1500);
  console.log('n miniature', await miniature(h).count(), 'conferma', await confirmText(h));
  console.log('ESITI', JSON.stringify(await esiti(app)));
  console.log('richieste', await spia(app, '__richieste'));
  await h.screenshot({ path: join(SHOTS, 'v3498-cercata-chiaro.png') });
  console.log('HTML', (await h.locator('.dash-bubble-filo').last().evaluate((e) => e.outerHTML)).slice(0, 3500));
  const s0 = await token(app);
  for (let i = 0; i < await miniature(h).count(); i++) { console.log(i, await miniature(h).nth(i).getAttribute('src'), await miniature(h).nth(i).getAttribute('title'), await miniature(h).nth(i).getAttribute('data-tip')); }
  await miniature(h).nth(1).click();
  await expect.poll(() => token(app)).not.toBe(s0);
  await h.waitForTimeout(800);
  console.log('dopo clic', s0, await token(app), 'lightbox', await h.locator('#lightbox.open').count());
  await h.screenshot({ path: join(SHOTS, 'v3498-cercata-clic.png') });
  await miniature(h).nth(1).hover();
  await h.waitForTimeout(900);
  await h.screenshot({ path: join(SHOTS, 'v3498-hover.png') });
  await miniature(h).nth(1).click({ button: 'right' });
  const m = menuDi(h);
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  console.log('MENU', JSON.stringify(await m.voci.evaluateAll((vs) => vs.map((v) => v.textContent.trim() || v.getAttribute('title') || v.getAttribute('data-tip')))));
  console.log('MENU2', (await m.principale.evaluate((e) => e.innerText)));
  await h.keyboard.press('Escape');
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  await h.waitForTimeout(700);
  await h.screenshot({ path: join(SHOTS, 'v3498-cercata-scuro.png') });
  // Annulla a parole/ctrl+z
  await h.locator('body').click({ position: { x: 5, y: 5 } });
  await h.keyboard.press('Control+z');
  await h.waitForTimeout(1000);
  console.log('dopo ctrl+z', await token(app));
  await h.keyboard.press('Control+z');
  await h.waitForTimeout(1000);
  console.log('dopo 2 ctrl+z', await token(app));
  console.log('BOLLE', await h.locator('#bubbles').innerText());
  await h.reload();
  await h.waitForTimeout(1500);
  console.log('dopo ricarica', await miniature(h).count(), await sfondoDi(h));
});

test('creata: una sola a 2K, proporzione, attesa, fammene altre 100', async ({ app }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un elefante rosa che palleggia con delle uova', sfondo: 'metti' }), { text: 'Ecco.' }], { schermo: { larghezza: 2560, altezza: 1080 } });
  await app.evaluate(() => { globalThis.__pittoreLento = 4000; });
  const t0 = Date.now();
  await chiedi(h, 'metti uno sfondo con un elefante rosa che palleggia con delle uova');
  await h.waitForTimeout(2500);
  await h.screenshot({ path: join(SHOTS, 'v3498-creata-attesa.png') });
  await expect.poll(() => sfondoDi(h), { timeout: 20_000 }).toContain('filo://icone/');
  console.log('[misura] creata', Date.now() - t0);
  await h.waitForTimeout(1000);
  console.log('disegni', JSON.stringify(await spia(app, '__disegni')), 'mini', await miniature(h).count());
  console.log('ESITI', JSON.stringify(await esiti(app)));
  console.log('BOLLE', await h.locator('#bubbles').innerText());
  await h.screenshot({ path: join(SHOTS, 'v3498-creata.png') });
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un elefante rosa che palleggia con delle uova', sfondo: 'alternative', quante: 100 }), { text: 'Altre.' }], { schermo: { larghezza: 1080, altezza: 1920 } });
  await chiedi(h, 'fammene altre cento');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Altre.' })).toBeVisible({ timeout: 60_000 });
  const d = await spia(app, '__disegni');
  console.log('disegni quante=100', d.length, JSON.stringify(d[0]), 'token', await token(app));
  console.log('ESITI', JSON.stringify(await esiti(app)));
  await imposta(app, { creaImmagini: { quattroProposte: true } });
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un drago', sfondo: 'metti' }), { text: 'Quattro.' }], { schermo: { larghezza: 1920, altezza: 1080 } });
  await chiedi(h, 'crea uno sfondo con un drago');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Quattro.' })).toBeVisible({ timeout: 60_000 });
  console.log('disegni con 4 proposte', JSON.stringify(await spia(app, '__disegni')), await miniature(h).count());
  await h.screenshot({ path: join(SHOTS, 'v3498-creata-quattro.png') });
  // pittore rotto
  await servizi(app, [strumento('web', { azione: 'disegna', descrizione: 'un unicorno', sfondo: 'metti' }), { text: 'Non riuscita.' }]);
  await app.evaluate(() => { globalThis.__pittoreRotto = true; });
  const prima = await token(app);
  await chiedi(h, 'crea uno sfondo con un unicorno');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Non riuscita.' })).toBeVisible({ timeout: 90_000 });
  console.log('rotto: invariato', prima === await token(app), JSON.stringify(await esiti(app)));
  await h.screenshot({ path: join(SHOTS, 'v3498-creata-rotta.png') });
});

test('cercata: piccole, verticali, bugiarde, niente rete', async ({ app }) => {
  test.setTimeout(180_000);
  const h = await home(app);
  await servizi(app, [cerca('dolomites'), { text: 'Uno.' }], { foto: [{ w: 800, h: 500, titolo: 'piccola' }, { w: 1300, h: 3000, titolo: 'verticale' }, { w: 1600, h: 1000, veraW: 640, veraH: 400, titolo: 'bugiarda' }, { w: 1920, h: 1200, titolo: 'buona' }] });
  await chiedi(h, 'metti le dolomiti');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Uno.' })).toBeVisible({ timeout: 60_000 });
  console.log('scaricate', JSON.stringify(await spia(app, '__scaricate')), 'mini', await miniature(h).count(), 'ESITI', JSON.stringify(await esiti(app)));
  const prima = await token(app);
  await servizi(app, [cerca('dolomites 2'), { text: 'Due.' }], { foto: [{ w: 800, h: 500, titolo: 'piccola' }] });
  await chiedi(h, 'metti le dolomiti di nuovo');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Due.' })).toBeVisible({ timeout: 60_000 });
  console.log('solo piccole: invariato', prima === await token(app), JSON.stringify(await esiti(app)));
  await servizi(app, [cerca('dolomites 3'), { text: 'Tre.' }]);
  await app.evaluate(() => { globalThis.__commonsGiu = true; });
  await chiedi(h, 'metti le dolomiti ancora');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Tre.' })).toBeVisible({ timeout: 60_000 });
  console.log('rete giù: invariato', prima === await token(app), JSON.stringify(await esiti(app)));
  // query vuota, spazi, html
  for (const q of ['', '   ', '<img src=x onerror=alert(1)>', 'x'.repeat(5000)]) {
    await servizi(app, [cerca(q), { text: `Q${q.length}.` }]);
    await chiedi(h, `prova ${q.length}`);
    await expect(h.locator('.dash-bubble-filo', { hasText: `Q${q.length}.` })).toBeVisible({ timeout: 60_000 });
    console.log('q', q.length, JSON.stringify(await esiti(app)).slice(0, 500));
  }
  // immagine già mostrata in chat e poi «mettila come sfondo»
  await servizi(app, [strumento('web', { azione: 'immagini', query: 'cat' }), { text: 'Gatti.' }]);
  await chiedi(h, 'trovami una foto di un gatto');
  await expect(h.locator('.dash-bubble-filo', { hasText: 'Gatti.' })).toBeVisible({ timeout: 60_000 });
  console.log('gatti ESITI', JSON.stringify(await esiti(app)));
});
