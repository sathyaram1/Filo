// Un'immagine che non si crea (#3497): ogni causa diventa una frase che un utente capisce, con «Riprova» quando può
// passare; spenta o con una descrizione fuori misura non parte nessuna chiamata, e non si taglia niente in silenzio.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
const Chat = require(join(ROOT, 'src', 'main', 'services', 'immaginiDelleRisposte.js'));
const I = globalThis.SN_IMMAGINI_MODELLI;

const settings = { models: { image_gen: I.CATENA }, modelRegistry: I.REGISTRO, apiKeys: { openrouter: 'k' } };
const conErrore = (e) => Chat.genera('un gatto', { settings, gate: { complete: async () => { throw e; } } });
const errore = (messaggio, extra) => Object.assign(new Error(messaggio), extra);

test('i crediti finiti si dicono con la frase del limite, e si può riprovare', async () => {
  const r = await conErrore(errore('OpenRouter 402: limit', { status: 402, code: 'OUT_OF_CREDITS', userMessage: 'hai finito i crediti di questa settimana' }));
  assert.equal(r.ok, false);
  assert.equal(r.riprova, true);
  assert.match(r.reason, /limite|crediti/);
  assert.doesNotMatch(r.reason, /402|OpenRouter/);
});

test('un errore qualunque è «non sono riuscito a disegnarla», senza numeri né nomi tecnici', async () => {
  const r = await conErrore(errore('TypeError: b64_json undefined 0x4'));
  assert.equal(r.reason, 'non sono riuscito a disegnarla.');
  assert.equal(r.riprova, true);
  const tardi = await conErrore(errore('timeout', { code: 'ATTESA_IMMAGINE' }));
  assert.match(tardi.reason, /^non sono riuscito a disegnarla: .*in tempo\.$/);
});

test('una risposta senza immagini si può riprovare', async () => {
  const r = await Chat.genera('un gatto', { settings, gate: { complete: async () => ({ text: '', images: [] }) } });
  assert.deepEqual([r.ok, r.riprova, r.reason], [false, true, 'non sono riuscito a disegnarla.']);
});

test('spenta nelle Preferenze non parte, e lo dice; accesa, le proporzioni arrivano alla chiamata', async () => {
  const visti = [];
  const gate = { complete: async (o) => { visti.push(o); return { images: [] }; } };
  const r = await Chat.genera('un gatto', { settings: { ...settings, creaImmagini: { enabled: false } }, gate });
  assert.equal(r.spenta, true);
  assert.equal(visti.length, 0);
  await Chat.genera('un elefante rosa che palleggia con delle uova', { settings, gate, proporzioni: '16:9' });
  assert.equal(visti[0].proporzioni, '16:9');
  assert.equal(visti[0].messages[0].content, 'un elefante rosa che palleggia con delle uova', 'le parole dell\'utente arrivano com\'erano');
});

test('una descrizione fuori misura si rifiuta col numero, senza tagliarla', async () => {
  let chiamate = 0;
  const r = await Chat.genera('a'.repeat(20001), { settings, gate: { complete: async () => { chiamate += 1; return {}; } } });
  assert.equal(chiamate, 0);
  assert.match(r.reason, /20\.001 caratteri, e il massimo è 20\.000/);
});

test('l\'interruttore è acceso di serie e si cambia a parole', () => {
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.creaImmagini, { enabled: true });
  const r = globalThis.SN_PREF.buildPreferencePartial('creazione di immagini', 'false');
  assert.deepEqual(r.partial, { creaImmagini: { enabled: false } });
});
