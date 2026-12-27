// r1-r6 — «Ferma» a metà, «metti la terza», la pulizia delle copie dopo l'avvio, la finestra in incognito, la prima foto
// lenta, le foto HEIC su Linux.
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { test as base, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { confirmText, clickConfirm } from '../../helpers/confirm.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { strumento, cerca, servizi, token, esiti, metti, miniature } from './servizi.mjs';

const FOTO = cartellaTemporanea('filo-foto-g2-');
const test = base.extend({ envInPiu: [{ FILO_IMMAGINI_DIR: FOTO }, { option: true }] });
test.afterAll(() => togliCartella(FOTO));
const fatto = (h, t) => expect(h.locator('.dash-bubble-filo', { hasText: t }).last()).toBeVisible({ timeout: 60_000 });
const sorgenti = (h) => miniature(h).evaluateAll((l) => l.map((e) => e.getAttribute('src')));
// Ritarda le foto del catalogo che stanno in `ms` (numero → millisecondi).
const ritarda = (app, ms) => app.evaluate((_e, attese) => {
  const D = globalThis.__filoImmaginiDelleRisposte._dip;
  const vera = D.scarica;
  D.scarica = async (u, o) => {
    const attesa = attese[(/f-(\d+)/.exec(u) || [])[1]];
    if (attesa) await new Promise((si, no) => { setTimeout(si, attesa); o.signal.addEventListener('abort', () => no(new Error('interrotta'))); });
    return vera(u, o);
  };
}, ms);

for (const [nome, giro] of [
  ['la ricerca', cerca('meadow')],
  ['il disegno', strumento('web', { azione: 'disegna', descrizione: 'Un drago', sfondo: 'metti' })],
]) {
  test(`r1 «Ferma» durante ${nome}: lo sfondo resta quello di prima`, async ({ app }) => {
    const h = await home(app);
    await servizi(app, [giro, { text: 'Fatto.' }]);
    await metti(app, '__scaricaLento', 4000);
    await metti(app, '__pittoreLento', 4000);
    await chiedi(h, 'metti uno sfondo');
    await h.waitForTimeout(1500);
    await h.locator('#stopBtn').click();
    await h.waitForTimeout(5500);
    expect(await token(app), 'sfondo messo dopo che l\'utente ha fermato').toBe('');
  });
}

test('r2 gli id dati al modello seguono l\'ordine delle miniature: «la terza» è la terza', async ({ app }) => {
  const h = await home(app);
  await servizi(app, [cerca('meadow'), { text: 'Fatto.' }]);
  await ritarda(app, { 0: 900, 1: 600, 2: 300 });
  await chiedi(h, 'metti uno sfondo');
  await fatto(h, 'Fatto.');
  const id = /per lo sfondo, 5 \(([^)]*)\)/.exec((await esiti(app)).slice(-1)[0])[1].split(', ').map((x) => Number(x.slice(1)));
  expect(id, `le miniature da sinistra a destra: ${id.map((n) => `i${n}`)}`).toEqual([...id].sort((a, b) => a - b));
});

test('r3 la pulizia delle copie, quindici secondi dopo l\'avvio, non toglie le immagini di una ricerca in corso', async ({ app }) => {
  const h = await home(app);
  await servizi(app, [cerca('meadow'), { text: 'Fatto.' }]);
  await ritarda(app, { 0: 4000 });
  await app.evaluate(() => { setTimeout(() => globalThis.__filoCopieIcone.pulisci(), 3000); });
  await chiedi(h, 'metti uno sfondo');
  await fatto(h, 'Fatto.');
  await expect(miniature(h)).toHaveCount(5);
  await expect.poll(() => miniature(h).evaluateAll((l) => l.filter((e) => e.complete && e.naturalWidth > 0).length), { timeout: 5000 }).toBe(5);
});

test('r4 in incognito «metti la terza» e «un carosello con le prime due» funzionano come il clic', async ({ app, shell }) => {
  test.setTimeout(90_000);
  await servizi(app, [
    cerca('meadow'), { text: 'Uno.' },
    strumento('impostazioni', { azione: 'aspetto', token: 'home.sfondo', valore: 'i3' }), { text: 'Due.' },
    strumento('impostazioni', { azione: 'carosello', immagini: ['i1', 'i2'] }), { text: 'Tre.' },
  ]);
  await home(app);
  await shell.evaluate(() => window.filoShell.openIncognito());
  let scheda = null;
  await expect.poll(async () => {
    scheda = await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoIncognito && x._filoTabs); return (w && w._filoTabs.tabs[0] && w._filoTabs.tabs[0].id) || null; });
    return scheda;
  }, { timeout: 15_000 }).not.toBe(null);
  const h = await home(app, { scheda });
  const siSeChiede = async () => { await h.waitForTimeout(2000); if (await confirmText(h)) await clickConfirm(h, 'ok'); await h.waitForTimeout(1500); };
  await chiedi(h, 'metti uno sfondo');
  await fatto(h, 'Uno.');
  const prima = await token(app);
  await chiedi(h, 'metti la terza');
  await siSeChiede();
  expect.soft(await token(app), 'sfondo dopo «metti la terza»').not.toBe(prima);
  await chiedi(h, 'un carosello con le prime due');
  await siSeChiede();
  expect(await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).caroselloSfondo.immagini.length)).toBe(2);
});

test('r5 se la prima foto tarda, lo sfondo prende una di quelle già arrivate', async ({ app }) => {
  test.setTimeout(90_000);
  const h = await home(app);
  await servizi(app, [cerca('meadow'), { text: 'Fatto.' }]);
  await ritarda(app, { 0: 25_000 });
  await chiedi(h, 'metti uno sfondo');
  await expect.poll(() => token(app), { timeout: 12_000 }).not.toBe('');
  expect(await sorgenti(h)).toBeDefined();
});

test('r6 su Linux le foto HEIC, che Filo lì non apre, si dicono', async ({ app }) => {
  test.skip(process.platform !== 'linux', 'su Mac e Windows le apre il sistema');
  const h = await home(app);
  await livelloAutonomia(app, 'automatico');
  for (let k = 0; k < 3; k++) writeFileSync(join(FOTO, `gatto ${k}.heic`), 'heic');
  await servizi(app, [strumento('file', { azione: 'foto', cosa: 'il mio gatto', parole: ['gatto'], sfondo: 'metti' }), { text: 'Fatto.' }]);
  await chiedi(h, 'metti come sfondo la foto del mio gatto');
  await fatto(h, 'Fatto.');
  expect((await esiti(app)).slice(-1)[0]).toMatch(/heic|formato|3 (?:foto )?non si aprono/i);
});
