// r2, r4, r6 — le foto del computer: quante ne partono dopo aver trovato quella giusta, la cartella con le sottocartelle,
// la domanda doppia oltre il tetto.
import { join } from 'node:path';
import { copyFileSync, mkdirSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { strumento, servizi, token, spia, esiti, metti } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-r-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO }, { option: true }] });
const VERA = join(process.cwd(), 'giochi', 'scacchissimi', 'tutorial', 'insetti.jpg');
for (const s of ['2023', '2024']) { mkdirSync(join(FOTO, s)); for (let i = 0; i < 155; i++) copyFileSync(VERA, join(FOTO, s, `IMG_${s}${i}.jpg`)); }
copyFileSync(VERA, join(FOTO, '2024', 'il mio gatto.jpg'));
test.afterAll(() => togliCartella(FOTO));
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 60_000 });

test('r2 trovata «il mio gatto.jpg», le altre foto non partono verso il modello', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await livelloAutonomia(app, 'automatico');
  await servizi(app, [strumento('file', { azione: 'foto', cosa: 'il mio gatto', parole: ['gatto'], sfondo: 'metti' }), { text: 'Eccolo.' }]);
  await chiedi(h, 'metti come sfondo la foto del mio gatto');
  await fatto(h, 'Eccolo.');
  expect(await token(app)).not.toBe('');
  const n = (await spia(app, '__guardate')).length;
  expect(n, 'foto mandate al modello, con una sola che si chiama gatto ed è quella giusta').toBeLessThanOrEqual(36);
});

test('r4 «un carosello con le mie foto» quando le foto stanno nelle sottocartelle', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await servizi(app, [strumento('impostazioni', { azione: 'carosello', cartella: 'Immagini' }), { text: 'Fatto.' }]);
  await chiedi(h, 'metti un carosello con le mie foto');
  await h.waitForTimeout(3000);
  if (await confirmText(h)) await clickConfirm(h, 'ok');
  await h.waitForTimeout(6000);
  console.log('ESITO', JSON.stringify((await esiti(app)).slice(-1)));
  const g = await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo);
  expect(((g && g.immagini) || []).length).toBeGreaterThan(1);
});

test('r6 oltre il tetto la domanda «continuo?» arriva una volta sola', async ({ app }) => {
  test.setTimeout(120_000);
  const h = await home(app);
  await livelloAutonomia(app, 'automatico');
  const args = { azione: 'foto', cosa: 'tramonto', sfondo: 'metti' };
  await servizi(app, [strumento('file', args), { text: 'Ho guardato 300 foto: continuo?' }, strumento('file', { ...args, da: 300 }), { text: 'Finito.' }]);
  await metti(app, '__nessunaTrovata', true);
  await chiedi(h, 'metti come sfondo il mio tramonto');
  await fatto(h, 'continuo?');
  const detto = (await esiti(app)).slice(-1)[0];
  await chiedi(h, 'sì, continua');
  await h.waitForTimeout(4000);
  const riquadro = await confirmText(h);
  console.log('ESITO', detto, 'RIQUADRO', riquadro);
  expect(/chiedi se continuare/.test(detto) && !!riquadro, 'la domanda la fanno sia il modello sia il riquadro').toBe(false);
});
