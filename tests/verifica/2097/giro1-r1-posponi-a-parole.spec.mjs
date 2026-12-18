// Verifica #2097, giro 1, rilievo 1: a parole «posponi» e «rifallo partire» devono arrivare alla scadenza che suona,
// come il tasto destro sul suo avviso, e non accorciare un timer che sta ancora contando.

import { test, expect } from '../../fixtures/electron.mjs';

const MIN = 60_000;

// «Pasta» suona adesso; «Forno» conta ancora, mancano 40 minuti.
const dueTimer = (app) => app.evaluate(async () => {
  const ora = Date.now();
  const fine = new Date(ora - 1000).toISOString();
  await globalThis.SN_STORAGE.setRaw('filo_timers', [
    { id: 't-pasta', label: 'Pasta', kind: 'timer', startedAt: new Date(ora - 10 * 60000).toISOString(), endsAt: fine, paused: false, ringing: true, suonaDa: fine, durataMs: 10 * 60000 },
    { id: 't-forno', label: 'Forno', kind: 'timer', startedAt: new Date(ora).toISOString(), endsAt: new Date(ora + 40 * 60000).toISOString(), paused: false, durataMs: 40 * 60000 },
  ]);
  globalThis.SN_BROADCAST_LIVE?.();
});
const restano = (app) => app.evaluate(async () => Object.fromEntries(((await globalThis.SN_STORAGE.getRaw('filo_timers')) || [])
  .map((t) => [t.id, { suona: !!t.ringing, ms: new Date(t.endsAt).getTime() - Date.now() }])));
// Quello che il modello legge di timer e sveglie: dice quale suona, e come si chiama?
const ilModelloVedeChiSuona = (app) => app.evaluate(async () => {
  const S = globalThis.SN_FILO_STATE;
  const a = await S.assemble();
  const testo = S.renderForPrompt(a && a.time ? a : (a.state || a));
  return testo.split('\n').some((r) => r.includes('Pasta') && /suona|scadut|squill/i.test(r));
});

test('r1 «posponi di 5 minuti» detto mentre un timer suona pospone quello, e il timer che conta resta com\'era', async ({ app, shell }) => {
  test.setTimeout(60_000);
  await dueTimer(app);
  await expect(shell.locator('#ring-indicator')).toBeVisible({ timeout: 10_000 });
  // Senza nome, come lo dice l'utente: se il modello non sa chi suona non può nominarlo, e allora tocca all'azione.
  if (!(await ilModelloVedeChiSuona(app))) {
    const r = await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', posponi: 5 }));
    expect(r && r.executed, 'il modello non vede chi suona, e posponi senza nome non fa niente').toBe(true);
  }
  const t = await restano(app);
  expect(t['t-pasta'].suona).toBe(false);
  expect(t['t-pasta'].ms).toBeGreaterThan(5 * MIN - 15_000);
  expect(t['t-forno'].ms, 'il forno conta ancora i suoi 40 minuti').toBeGreaterThan(39 * MIN);
});

test('r1 «posponi il forno di 5 minuti» su un timer che conta ancora non gli toglie tempo', async ({ app }) => {
  test.setTimeout(60_000);
  await dueTimer(app);
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'MODIFICA_SVEGLIA', etichetta: 'Forno', posponi: 5 }));
  const t = await restano(app);
  expect(t['t-forno'].ms, 'posporre di 5 minuti un timer a 40 minuti non lo fa scadere fra 5').toBeGreaterThan(39 * MIN);
});
