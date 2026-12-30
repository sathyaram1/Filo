// #3072 — chi vince: partenza del codice < partenza dell'owner < scelta dell'utente. Sul vero SN_STORAGE dell'app.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { caricaCondivisi, discoFinto } from '../helpers/condivisi.mjs';

caricaCondivisi();
const S = globalThis.SN_STORAGE;
const P = globalThis.SN_PARTENZE;
const { STORAGE_KEYS, DEFAULT_SETTINGS } = globalThis.SN_CONST;
const K = STORAGE_KEYS.SETTINGS;
let disco;
const parte = (o) => P.fonte(() => o);
beforeEach(() => { disco = discoFinto(); parte({}); });

const codice = DEFAULT_SETTINGS.tts.rate;
const intere = (o = {}) => S.deepMerge(JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), o);

test('codice, poi owner, poi utente', async () => {
  assert.equal((await S.getSettings()).tts.rate, codice);
  parte({ 'tts.rate': 1.5 });
  assert.equal((await S.getSettings()).tts.rate, 1.5);
  await S.updateSettings({ tts: { rate: 0.8 } });
  assert.equal((await S.getSettings()).tts.rate, 0.8);
  parte({ 'tts.rate': 1.7 });
  assert.equal((await S.getSettings()).tts.rate, 0.8);
  assert.equal((await S.getSettings()).tts.pitch, DEFAULT_SETTINGS.tts.pitch);
});

test('la partenza dell\'owner non sporca quella del codice', async () => {
  const prima = JSON.stringify(DEFAULT_SETTINGS);
  parte({ 'tts.rate': 1.5, 'homeSistema.ora': !DEFAULT_SETTINGS.homeSistema.ora });
  await S.getSettings();
  await S.updateSettings({ tts: { pitch: 1.3 } });
  assert.equal(JSON.stringify(DEFAULT_SETTINGS), prima);
});

test('si salva solo ciò che si è toccato: il resto segue la partenza che cambia', async () => {
  parte({ 'tts.rate': 1.5 });
  await S.updateSettings({ theme: 'dark' });
  assert.deepEqual(disco[K]._toccate, ['theme']);
  assert.equal(disco[K].tts?.rate, undefined, 'la partenza dell\'owner non diventa una scelta');
  parte({ 'tts.rate': 0.7 });
  const s = await S.getSettings();
  assert.equal(s.tts.rate, 0.7);
  assert.equal(s.theme, 'dark');
  assert.equal('_toccate' in s, false, 'chi legge le impostazioni non vede i segni');
});

test('chi sceglie proprio il valore del codice, con una partenza diversa, lo tiene', async () => {
  parte({ 'tts.rate': 1.5 });
  await S.updateSettings({ tts: { rate: codice } });
  assert.equal((await S.getSettings()).tts.rate, codice);
  parte({ 'tts.rate': 1.9 });
  assert.equal((await S.getSettings()).tts.rate, codice);
});

test('chi usava già Filo: uguale al codice vale non toccata, diversa è una scelta', async () => {
  disco[K] = intere({ tts: { pitch: 1.4 } });
  parte({ 'tts.rate': 1.5, 'tts.pitch': 0.5 });
  let s = await S.getSettings();
  assert.equal(s.tts.rate, 1.5);
  assert.equal(s.tts.pitch, 1.4);
  assert.equal(await S.segnaToccate(), true);
  assert.deepEqual(disco[K]._toccate, ['tts.pitch']);
  assert.equal(await S.segnaToccate(), false, 'una volta sola');
  s = await S.getSettings();
  assert.equal(s.tts.rate, 1.5);
  assert.equal(s.tts.pitch, 1.4);
  assert.deepEqual(s.security, S.normalizza(intere()).security, 'le voci chiuse restano com\'erano');
});

test('detta per nome in chat è una scelta anche quando è già così', async () => {
  parte({ theme: 'dark' });
  await S.updateSettings({ theme: 'dark' }, { detti: P.nominate({ theme: 'dark' }) });
  parte({ theme: 'light' });
  assert.equal((await S.getSettings()).theme, 'dark');
});

test('«Torna alla partenza» segue il valore dell\'owner, e poi quello che lui mette dopo', async () => {
  parte({ 'tts.rate': 1.5 });
  await S.updateSettings({ tts: { rate: 0.8 } });
  const dopo = await S.updateSettings({}, { partenza: ['tts.rate'] });
  assert.equal(dopo.tts.rate, 1.5);
  assert.deepEqual(disco[K]._toccate, []);
  parte({ 'tts.rate': 1.2 });
  assert.equal((await S.getSettings()).tts.rate, 1.2);
});

test('una voce protetta non torna alla partenza da questa strada', async () => {
  const altro = !DEFAULT_SETTINGS.security.blockPopups;
  await S.updateSettings({ security: { blockPopups: altro } });
  const dopo = await S.updateSettings({}, { partenza: ['security.blockPopups'] });
  assert.equal(dopo.security.blockPopups, altro);
});

test('impostazioni intere al posto di quelle salvate: resta scelta solo quella diversa dalla partenza', async () => {
  parte({ 'tts.rate': 1.5 });
  await S.setSettings({ ...(await S.getSettings()), theme: 'dark' });
  assert.deepEqual(disco[K]._toccate, ['theme']);
});

test('elenchi: svuotarne uno che parte pieno è una scelta', async () => {
  parte({ blocklist: ['esempio.it'] });
  assert.deepEqual((await S.getSettings()).blocklist, ['esempio.it']);
  await S.updateSettings({ blocklist: [] });
  assert.deepEqual((await S.getSettings()).blocklist, []);
});

test('l\'annullo di una prima scelta torna a seguire la partenza, quello di una seconda alla prima', () => {
  const D = DEFAULT_SETTINGS;
  const una = P.daSalvare(null, D, P.scrivi(D, 'tts.rate', 0.8));
  const due = P.daSalvare(una, S.normalizza(una), P.scrivi(D, 'tts.rate', 0.6));
  const [c1] = P.segnaCambi([{ chiave: 'tts.rate', prima: codice, dopo: 0.8 }], null, una);
  const [c2] = P.segnaCambi([{ chiave: 'tts.rate', prima: 0.8, dopo: 0.6 }], una, due);
  assert.deepEqual(c1, { chiave: 'tts.rate', prima: codice, dopo: 0.8 }, 'nessun segno dove il valore basta');
  assert.deepEqual(P.scelteDellAnnullo([c1], { tts: { rate: codice } }), { detti: [], partenza: ['tts.rate'] });
  assert.deepEqual(P.scelteDellAnnullo([c2], { tts: { rate: 0.8 } }), { detti: ['tts.rate'], partenza: [] });
});

test('l\'annullo distingue chi seguiva la partenza dell\'owner e chi aveva scelto il valore del codice', () => {
  parte({ 'tts.rate': 1.5 });
  const D = P.sovrapponi(DEFAULT_SETTINGS);
  const scelta = P.daSalvare(null, D, P.scrivi(D, 'tts.rate', codice));
  const [c1] = P.segnaCambi([{ chiave: 'tts.rate', prima: 1.5, dopo: codice }], null, scelta);
  assert.deepEqual([c1.seguivaPrima, c1.seguivaDopo], [true, false]);
  assert.deepEqual(P.scelteDellAnnullo([c1], { tts: { rate: 1.5 } }), { detti: [], partenza: ['tts.rate'] });
  const altra = P.daSalvare(scelta, S.normalizza(scelta), P.scrivi(D, 'tts.rate', 0.6));
  const [c2] = P.segnaCambi([{ chiave: 'tts.rate', prima: codice, dopo: 0.6 }], scelta, altra);
  assert.equal(c2.seguivaPrima, false);
  assert.deepEqual(P.scelteDellAnnullo([c2], { tts: { rate: codice } }), { detti: ['tts.rate'], partenza: [] });
  // Due ritocchi fusi in uno tengono il segno del primo «prima» e dell'ultimo «dopo».
  const { cambi: [fuso] } = globalThis.SN_CAMBI.fondi({ cambi: [c1] }, { cambi: [{ chiave: 'tts.rate', prima: codice, dopo: 0.7 }], ts: 1 });
  assert.deepEqual(fuso, { chiave: 'tts.rate', prima: 1.5, dopo: 0.7, seguivaPrima: true });
});

test('leggere le impostazioni con ogni partenza cambiata non pesa sull\'avvio', () => {
  const salvate = P.compatta(intere({ theme: 'dark' }), ['theme']);
  const tutte = Object.fromEntries(globalThis.SN_ELENCO_IMPOSTAZIONI.APERTE.map((p) => [p, globalThis.SN_ELENCO_IMPOSTAZIONI.partenzaDelCodice(p)]));
  const giro = () => { const t = performance.now(); for (let i = 0; i < 200; i += 1) S.normalizza(salvate); return (performance.now() - t) / 200; };
  giro();
  parte({});
  const senza = giro();
  parte(tutte);
  const con = giro();
  console.log(`normalizza: ${senza.toFixed(3)} ms senza partenze, ${con.toFixed(3)} ms con ${Object.keys(tutte).length}`);
  assert.ok(con - senza < 3, `${con - senza} ms in più a lettura`);
});
