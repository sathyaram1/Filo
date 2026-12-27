import { join } from 'node:path';
import { mkdirSync, copyFileSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { SHOTS, cerca, strumento, servizi, sfondoDi, token, miniature, spia, esiti, imposta, metti } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-w-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO }, { option: true }] });
const VERA = join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg');
copyFileSync(VERA, join(FOTO, 'gatto micio.jpg'));
copyFileSync(VERA, join(FOTO, 'mare.jpg'));
test.afterAll(() => togliCartella(FOTO));
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 90_000 });
const giro = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo);

test('annulla della prima, cancellazione della chat, doppio clic, incognito, aggiungi al carosello', async ({ app, shell, openTab }) => {
  test.setTimeout(240_000);
  const h = await home(app);
  await servizi(app, [cerca('natural landscape'), { text: 'Ecco un prato.' }]);
  await chiedi(h, 'metti uno sfondo naturalistico');
  await fatto(h, 'Ecco un prato.');
  await expect(miniature(h)).toHaveCount(5);
  await h.waitForTimeout(500);
  await h.locator('.dash-activity-head').last().click();
  await h.waitForTimeout(700);
  await h.screenshot({ path: join(SHOTS, 'v3498-attivita-aperta.png') });
  console.log('ATTIVITA', await h.locator('.dash-activity').last().innerText());
  console.log('MENTRE annulla:', await h.locator(':text("nnulla")').evaluateAll((e) => e.map((x) => [x.tagName, x.className, x.textContent.slice(0, 60)])));
  // clic a raffica
  const s0 = await token(app);
  for (const i of [1, 2, 3, 4, 0, 1, 2, 3]) await miniature(h).nth(i).click({ delay: 0, noWaitAfter: true });
  await h.waitForTimeout(1500);
  const src3 = await miniature(h).nth(3).getAttribute('src');
  console.log('raffica: token = ultimo cliccato?', (await token(app)) === src3, await h.locator('.filo-galleria-voce:has([aria-pressed=true]), .filo-galleria-img[data-attiva]').count());
  await h.screenshot({ path: join(SHOTS, 'v3498-raffica.png') });
  console.log('FILO', (await h.locator('#bubbles').innerText()).split('\n').filter((r) => /sfondo|annulla/.test(r)).join(' | '));
  // aggiungi al carosello
  for (const i of [0, 1]) {
    await miniature(h).nth(i).click({ button: 'right' });
    const m = menuDi(h);
    await expect(m.principale).toBeVisible({ timeout: 8000 });
    await m.scegli('Aggiungi al carosello');
    await h.waitForTimeout(1200);
    console.log('GIRO dopo aggiunta', i, JSON.stringify(await giro(app)), 'token', await token(app));
    await h.screenshot({ path: join(SHOTS, `v3498-aggiunta-${i}.png`) });
  }
  // stessa due volte
  await miniature(h).nth(1).click({ button: 'right' });
  await expect(menuDi(h).principale).toBeVisible({ timeout: 8000 });
  console.log('MENU se gia nel giro', await menuDi(h).principale.evaluate((e) => e.innerText));
  await h.keyboard.press('Escape');
  // un clic su una miniatura col carosello acceso
  await miniature(h).nth(4).click();
  await h.waitForTimeout(800);
  console.log('clic con carosello', JSON.stringify(await giro(app)), await token(app) === await miniature(h).nth(4).getAttribute('src'));
  // Copie: cancella la conversazione, lo sfondo resta?
  const p = await openTab('filo://preferences/preferences.html');
  await p.waitForTimeout(800);
  await p.locator('#sec-sfondo-home').scrollIntoViewIfNeeded();
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-dopo-aggiunte.png') });
  await p.close();
  await h.bringToFront();
  const cartella = () => app.evaluate(async () => {
    const fs = process.getBuiltinModule('fs'); const path = process.getBuiltinModule('path');
    const s = await globalThis.SN_STORAGE.getSettings();
    const rif = (s.themeTokens || {})['home.sfondo'] || '';
    const trova = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { const r = trova(f); if (r) return r; } else if (rif && e.name === rif.split('/').pop()) return f; } return ''; };
    return { rif, trovata: trova(process.env.FILO_USER_DATA), giro: ((s.caroselloSfondo || {}).immagini || []).map((i) => { const n = String(i.src || i).split('/').pop(); return !!(function f(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const q = path.join(d, e.name); if (e.isDirectory()) { if (f(q)) return true; } else if (e.name === n) return true; } return false; }(process.env.FILO_USER_DATA)); }) };
  });
  console.log('prima di cancellare', JSON.stringify(await cartella()));
  await h.locator('.dash-bubble-filo').last().click({ button: 'right', position: { x: 60, y: 12 } });
  await expect(menuDi(h).principale).toBeVisible({ timeout: 8000 });
  await menuDi(h).scegli('Cancella la conversazione per sempre');
  await h.waitForTimeout(1200);
  console.log('conferma', await confirmText(h));
  if (await confirmText(h)) { await clickConfirm(h, 'ok').catch(() => clickConfirm(h, 'danger')); }
  await h.waitForTimeout(2500);
  console.log('dopo aver cancellato', JSON.stringify(await cartella()), 'bolle', await h.locator('.dash-bubble-filo').count());
  await h.screenshot({ path: join(SHOTS, 'v3498-chat-cancellata.png') });
});

test('preferenze: descrivi', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  const h = await home(app);
  await servizi(app, [{ text: 'x' }]);
  await metti(app, '__scelta', { name: 'web', args: { azione: 'immagini', query: 'mountain lake at dawn', sfondo: 'metti' } });
  const p = await openTab('filo://preferences/preferences.html');
  const sez = p.locator('#sec-sfondo-home');
  await sez.scrollIntoViewIfNeeded();
  await p.waitForTimeout(600);
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-vuota.png') });
  const campo = sez.locator('#sfondoHomeParole');
  for (const v of ['', '   ']) { await campo.fill(v); await campo.press('Enter'); await p.waitForTimeout(500); console.log('vuoto', JSON.stringify(v), 'token', await token(app), 'stato', await sez.locator('#sfondoHomeStato').innerText().catch(() => ''), await sez.locator('#sfondoHomeErrore').innerText().catch(() => '')); }
  await metti(app, '__scaricaLento', 1500);
  await campo.fill('un lago di montagna all\'alba');
  const t0 = Date.now();
  await campo.press('Enter');
  await p.waitForTimeout(500);
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-attesa.png') });
  await campo.press('Enter'); await campo.press('Enter');
  await expect.poll(() => token(app), { timeout: 30_000 }).not.toBe('');
  console.log('[misura] prefs', Date.now() - t0, 'ricerche', (await spia(app, '__richieste')).length);
  await p.waitForTimeout(3500);
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-proposte.png') });
  console.log('proposte', await sez.locator('#sfondoHomeProposte img').count(), 'campo', await campo.inputValue(), 'testo', await sez.innerText());
  const primo = await token(app);
  await sez.locator('#sfondoHomeProposte img').nth(2).click();
  await p.waitForTimeout(800);
  console.log('clic proposta cambia', primo !== await token(app));
  await sez.locator('#sfondoHomeProposte img').nth(1).click({ button: 'right' });
  await expect(menuDi(p).principale).toBeVisible({ timeout: 8000 });
  console.log('MENU prefs', await menuDi(p).principale.evaluate((e) => e.innerText));
  await p.keyboard.press('Escape');
  // foto dal computer, a normale
  await metti(app, '__gruppi', 0);
  await metti(app, '__scaricaLento', 0);
  await livelloAutonomia(app, 'normale');
  await metti(app, '__scelta', { name: 'file', args: { azione: 'foto', cosa: 'il mio gatto', parole: ['gatto'], sfondo: 'metti' } });
  await campo.fill('la foto del mio gatto');
  await campo.press('Enter');
  await expect.poll(() => confirmText(p), { timeout: 15_000 }).not.toBe('');
  console.log('conferma prefs', await confirmText(p));
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-conferma.png') });
  const prima = await token(app);
  await clickConfirm(p, 'cancel');
  await p.waitForTimeout(800);
  console.log('dopo no', prima === await token(app), (await spia(app, '__guardate')).length, await sez.innerText());
  await campo.press('Enter');
  await expect.poll(() => confirmText(p), { timeout: 15_000 }).not.toBe('');
  await clickConfirm(p, 'ok');
  await expect.poll(() => token(app), { timeout: 30_000 }).not.toBe(prima);
  console.log('foto messa');
  // il modello non chiama strumenti, o ne chiama uno estraneo e pericoloso
  for (const s of [null, { name: 'computer', args: { azione: 'esegui', comando: 'echo ciao > /tmp/pwn3498' } }, { name: 'impostazioni', args: { azione: 'imposta', chiave: 'tema', valore: 'scuro' } }, { name: 'web', args: { azione: 'immagini', query: '' } }, { name: 'web', args: { azione: 'immagini', query: 'cats' } }]) {
    await metti(app, '__scelta', s);
    await campo.fill('boh ' + 'x'.repeat(10));
    await campo.press('Enter');
    await p.waitForTimeout(2500);
    console.log('SCELTA', JSON.stringify(s), 'conferma', await confirmText(p), 'stato', await sez.locator('#sfondoHomeStato').innerText().catch(() => ''), '| errore', await sez.locator('#sfondoHomeErrore').innerText().catch(() => ''));
    if (await confirmText(p)) await clickConfirm(p, 'cancel');
  }
  await metti(app, '__scelta', { name: 'web', args: { azione: 'immagini', query: 'lake', sfondo: 'metti' } });
  await metti(app, '__commonsGiu', true);
  await campo.fill('un lago'); await campo.press('Enter'); await p.waitForTimeout(3000);
  console.log('rete giu', await sez.locator('#sfondoHomeErrore').innerText().catch(() => ''));
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-errore.png') });
  await metti(app, '__commonsGiu', false);
  await campo.fill('y'.repeat(20000)); console.log('lunghezza accettata', (await campo.inputValue()).length); await campo.press('Enter'); await p.waitForTimeout(2500);
  console.log('lunghissimo', await sez.locator('#sfondoHomeErrore').innerText().catch(() => ''));
  // ricarica: campo e proposte
  await campo.fill('scritto e non inviato'); await p.waitForTimeout(700); await p.reload(); await p.waitForTimeout(1500);
  console.log('dopo ricarica campo:', await campo.inputValue());
  await p.locator('text=Avanzate').first().click().catch(() => {});
  const q = p.locator('#sfondoQuattro');
  console.log('quattro', await q.count(), await q.evaluate((e) => e.closest('label,.sn-row,section div')?.innerText).catch(() => ''));
  await q.scrollIntoViewIfNeeded().catch(() => {});
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-quattro.png') });
});
