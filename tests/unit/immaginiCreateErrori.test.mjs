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

test('il limite della settimana raggiunto si dice con la sua frase, e si può riprovare', async () => {
  const conFrase = await conErrore(errore('OpenRouter 402: limit', { status: 402, userMessage: 'hai raggiunto il limite di questa settimana. Si riparte lunedì.' }));
  assert.equal(conFrase.reason, 'hai raggiunto il limite di questa settimana. Si riparte lunedì.');
  // Senza la frase già scritta, anche il 403 della chiave al suo tetto è il limite, non una chiave sbagliata.
  for (const e of [errore('OpenRouter 402: limit', { status: 402 }), errore('OpenRouter 403: openrouter_key_limit', { status: 403, provider: 'openrouter' })]) {
    const r = await conErrore(e);
    assert.equal(r.ok, false);
    assert.equal(r.riprova, true, e.message);
    assert.match(r.reason, /^hai raggiunto il limite di questa settimana\. Si riparte /, e.message);
    assert.doesNotMatch(r.reason, /40[23]|non sono riuscito/);
  }
  const propria = await conErrore(errore('OpenRouter 402: limit', { status: 402, keySource: 'own' }));
  assert.equal(propria.riprova, true);
  assert.match(propria.reason, /^la tua chiave OpenRouter non ha più credito/);
});

test('un errore qualunque è «non sono riuscito a disegnarla», senza numeri né nomi tecnici', async () => {
  const r = await conErrore(errore('TypeError: b64_json undefined 0x4'));
  assert.equal(r.reason, 'non sono riuscito a disegnarla.');
  assert.equal(r.riprova, true);
  const tardi = await conErrore(errore('timeout', { code: 'ATTESA_IMMAGINE' }));
  assert.match(tardi.reason, /^non sono riuscito a disegnarla: .*in tempo\.$/);
});

test('una scelta che non può funzionare: il motivo e dove si cambia, senza «Riprova» che tornerebbe uguale', async () => {
  const CE = globalThis.SN_CHAT_ERRORS;
  const nessunHost = (extra) => {
    const e = errore('', { code: 'NO_ALLOWED_HOST', model: 'openai/gpt-image-2', ...extra });
    e.message = CE.fraseNessunHost({ modello: e.model, funzione: 'Immagini create in chat', motivo: CE.motivoNessunHost(e), rimedio: CE.rimedioNessunHost('opzioni', e) });
    return e;
  };
  for (const e of [
    nessunHost({ reason: 'crediti' }),
    nessunHost({ hosts: ['Google Vertex'], keySource: 'own' }),
    errore('OpenRouter 404: no allowed providers', { status: 404, provider: 'openrouter', code: 'NO_PROVIDER_ALLOWED' }),
    errore('OpenRouter 404: data policy', { status: 404, provider: 'openrouter', code: 'DATA_POLICY' }),
    errore('OpenRouter 404: gone', { status: 404, provider: 'openrouter', code: 'MODEL_UNAVAILABLE' }),
    errore('OpenRouter 401: User not found', { status: 401, provider: 'openrouter', keySource: 'own' }),
  ]) {
    const r = await conErrore(e);
    assert.equal(r.riprova, false, r.reason);
    assert.match(r.reason, /Opzioni|chiave/, r.reason);
    assert.doesNotMatch(r.reason, /non sono riuscito|qualcosa è andato storto|40\d/, r.reason);
  }
  assert.match((await conErrore(nessunHost({ reason: 'crediti' }))).reason, /«openai\/gpt-image-2» perché con la chiave di Filo questo modello non si usa/);
  // Il solo produttore che adesso non risponde, e il limite della settimana, passano da sé.
  const giu = errore('Filo non può usare «x» perché lo serve solo Black Forest Labs, e adesso non risponde.', { code: 'NO_ALLOWED_HOST', reason: 'produttore' });
  for (const e of [giu, errore('hai raggiunto il limite', { code: 'LIMIT_REACHED' }), errore('fetch failed'), errore('OpenRouter 502: x', { status: 502, provider: 'openrouter' })]) {
    assert.equal((await conErrore(e)).riprova, true, e.message);
  }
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
  assert.deepEqual(globalThis.SN_CONST.DEFAULT_SETTINGS.creaImmagini, { enabled: true, quattroProposte: false });
  const r = globalThis.SN_PREF.buildPreferencePartial('creazione di immagini', 'false');
  assert.deepEqual(r.partial, { creaImmagini: { enabled: false } });
});
