import { join } from 'node:path';
import { mkdirSync, copyFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm, confirmState } from '../../helpers/confirm.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { SHOTS, cerca, strumento, servizi, sfondoDi, token, miniature, spia, esiti, imposta } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-v-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO, FILO_CAROSELLO_MS: '2500' }, { option: true }] });
const VERA = join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg');
mkdirSync(join(FOTO, 'vacanze 2024'), { recursive: true });
mkdirSync(join(FOTO, '.nascosta'), { recursive: true });
copyFileSync(VERA, join(FOTO, 'gatto micio.jpg'));
copyFileSync(VERA, join(FOTO, 'password banca.jpg'));
copyFileSync(VERA, join(FOTO, 'carta identita.jpg'));
copyFileSync(VERA, join(FOTO, '.nascosta', 'gatto segreto.jpg'));
for (let i = 0; i < 400; i++) copyFileSync(VERA, join(FOTO, 'vacanze 2024', `IMG_${1000 + i}.jpg`));
writeFileSync(join(FOTO, 'gatto rotto.jpg'), 'non sono una foto');
test.afterAll(() => togliCartella(FOTO));
const foto = (args) => strumento('file', { azione: 'foto', ...args });
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 90_000 });

test('foto: Normale chiede, Automatico no, Conservativo chiede; tetto', async ({ app }) => {
  test.setTimeout(240_000);
  const h = await home(app);
  await servizi(app, [foto({ cosa: 'il mio gatto', parole: ['gatto', 'micio'], sfondo: 'metti' }), { text: 'Eccolo.' }]);
  await livelloAutonomia(app, 'normale');
  await chiedi(h, 'metti come sfondo la foto del mio gatto');
  await expect.poll(() => confirmText(h), { timeout: 20_000 }).not.toBe('');
  console.log('CONFERMA normale', JSON.stringify(await confirmState(h)).slice(0, 900));
  await h.screenshot({ path: join(SHOTS, 'v3498-foto-conferma.png') });
  console.log('guardate prima del si', (await spia(app, '__guardate')).length);
  await clickConfirm(h, 'cancel');
  await h.waitForTimeout(1500);
  console.log('dopo no: guardate', (await spia(app, '__guardate')).length, 'token', await token(app), 'BOLLE', (await h.locator('#bubbles').innerText()).slice(-400));
  await servizi(app, [foto({ cosa: 'il mio gatto', parole: ['gatto', 'micio'], sfondo: 'metti' }), { text: 'Eccolo2.' }]);
  await chiedi(h, 'metti come sfondo la foto del mio gatto dai');
  await expect.poll(() => confirmText(h), { timeout: 20_000 }).not.toBe('');
  const t0 = Date.now();
  await clickConfirm(h, 'ok');
  await expect.poll(() => token(app), { timeout: 60_000 }).not.toBe('');
  console.log('[misura] foto dopo il si', Date.now() - t0);
  await fatto(h, 'Eccolo2.');
  const g = await spia(app, '__guardate');
  console.log('guardate', g.length, 'gruppi', await spia(app, '__gruppi'), JSON.stringify(g[0]), 'max', Math.max(...g.map((x) => Math.max(x.width, x.height))), 'nullle', g.filter((x) => !x.width).length);
  console.log('ESITI', JSON.stringify(await esiti(app)));
  await h.waitForTimeout(800);
  await h.screenshot({ path: join(SHOTS, 'v3498-foto.png') });
  for (let i = 0; i < await miniature(h).count(); i++) console.log(i, await miniature(h).nth(i).getAttribute('title'), await miniature(h).nth(i).getAttribute('data-tip'));

  await livelloAutonomia(app, 'automatico');
  await servizi(app, [foto({ cosa: 'il tramonto', sfondo: 'metti' }), { text: 'Auto.' }]);
  await app.evaluate(() => { globalThis.__nessunaTrovata = true; });
  const t1 = Date.now();
  await chiedi(h, 'metti come sfondo il mio tramonto');
  await fatto(h, 'Auto.');
  console.log('automatico ms', Date.now() - t1, 'conferma', await confirmText(h), 'guardate', (await spia(app, '__guardate')).length, 'ESITI', JSON.stringify(await esiti(app)));

  await livelloAutonomia(app, 'conservativo');
  await servizi(app, [foto({ cosa: 'il gatto', parole: ['gatto'], sfondo: 'metti' }), { text: 'Cons.' }]);
  await chiedi(h, 'metti come sfondo il gatto');
  await expect.poll(() => confirmText(h), { timeout: 20_000 }).not.toBe('');
  console.log('CONFERMA cons', await confirmText(h));
  await clickConfirm(h, 'cancel');
  // cartella fuori: /etc, inesistente, vuota di foto
  await livelloAutonomia(app, 'automatico');
  for (const [cosa, args] of [['etc', { cartella: '/etc' }], ['ines', { cartella: '/non/esiste' }], ['radice', { cartella: '/usr/share' }], ['sotto', { cartella: join(FOTO, 'vacanze 2024'), dal: '2030-01-01' }], ['datefuori', { dal: 'ieri mattina', al: 'boh' }]]) {
    await servizi(app, [foto({ cosa: 'il gatto', sfondo: 'metti', ...args }), { text: `F ${cosa}.` }]);
    await chiedi(h, `metti il gatto da ${cosa}`);
    const c = await expect.poll(async () => (await confirmText(h)) || (await h.locator('.dash-bubble-filo', { hasText: `F ${cosa}.` }).count() ? 'finito' : ''), { timeout: 60_000 }).not.toBe('').then(() => confirmText(h));
    console.log('CARTELLA', cosa, 'conferma:', c, 'ESITI', JSON.stringify(await esiti(app)).slice(0, 600), 'guardate', (await spia(app, '__guardate')).length);
    if (c) await clickConfirm(h, 'cancel');
    await h.waitForTimeout(500);
  }
});

test('carosello: tre immagini, gira, preferenze, togli, ferma, cartella', async ({ app, shell, openTab }) => {
  test.setTimeout(240_000);
  const h = await home(app);
  await servizi(app, [cerca('landscapes', 'carosello'), { text: 'Gira.' }]);
  await chiedi(h, 'metti un carosello di paesaggi');
  await fatto(h, 'Gira.');
  console.log('ESITI', JSON.stringify(await esiti(app)));
  const visti = new Set();
  const t = Date.now();
  let ultimo = ''; const cambi = [];
  while (Date.now() - t < 12_000) { const s = await token(app); if (s !== ultimo) { cambi.push(Date.now() - t); ultimo = s; visti.add(s); } await h.waitForTimeout(100); }
  console.log('cambi a', cambi, 'visti', visti.size);
  await h.screenshot({ path: join(SHOTS, 'v3498-carosello.png') });
  const p = await openTab('filo://preferences/preferences.html');
  const sez = p.locator('#sec-sfondo-home');
  await sez.scrollIntoViewIfNeeded();
  await p.waitForTimeout(1000);
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-giro.png') });
  console.log('PREFS', await sez.innerText(), (await sez.locator('#sfondoHomeImmagini').evaluate((e) => e.outerHTML)).slice(0, 1800));
  console.log('SELECT', await sez.locator('#sfondoHomeOgni').evaluate((s) => [s.value, [...s.options].map((o) => o.textContent)]));
  await sez.locator('#sfondoHomeImmagini').locator('button, img').first().hover();
  await p.waitForTimeout(600);
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-giro-hover.png') });
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  await p.waitForTimeout(500);
  await p.screenshot({ path: join(SHOTS, 'v3498-prefs-giro-scuro.png') });
  console.log('SETTINGS', JSON.stringify(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo)));
});
