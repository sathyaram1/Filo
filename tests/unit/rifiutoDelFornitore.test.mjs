// #3444: un rifiuto del servizio che nessun codice del router nomina non finisce più nella frase che manda a cambiare
// modello. I corpi sono quelli veri del router: il credito finito detto con un 400, un parametro rifiutato, un 404
// qualunque, un errore senza status. La strada è quella dell'app: httpError, la risposta IPC, fromResponse, la frase.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/i18n.js');
require('../../src/shared/wallet.js');
require('../../src/shared/chatErrors.js');
require('../../src/shared/contatoriGiornalieri.js');
require('../../src/main/services/providers/openrouter.js');
const Diagnosi = require('../../src/main/services/diagnosiFeedback.js');
const CE = globalThis.SN_CHAT_ERRORS;
const OR = globalThis.SN_PROVIDER_OPENROUTER;
const C = globalThis.SN_CONTATORI;

const VECCHIA = 'Il servizio AI non è riuscito a rispondere: potrebbe esserci un problema con il modello scelto nelle Impostazioni. Riprova, o prova con un altro modello.';
const NON_RIUSCITO = 'Filo non è riuscito a rispondere. Riprova tra poco.';

// Il router passa il corpo del produttore in metadata.raw, una stringa JSON dentro il JSON.
const dalProduttore = (message, status = 400) => JSON.stringify({
  error: { message: 'Provider returned error', code: status, metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message } }), provider_name: 'Anthropic' } },
  user_id: 'user_x',
});
const CORPI = {
  credito: dalProduttore('Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits.'),
  temperatura: dalProduttore('temperature: Input should be less than or equal to 1'),
  pensiero: dalProduttore('thinking.budget_tokens: Input should be greater than or equal to 1024'),
  ragionamento: JSON.stringify({ error: { message: 'Reasoning is mandatory for this endpoint and cannot be disabled.', code: 400 } }),
  nonTrovato: JSON.stringify({ error: { message: 'Not Found', code: 404 } }),
  generico: dalProduttore('Input should be a valid list'),
};

async function errore(corpo, status) {
  return OR.httpError(new Response(corpo, { status, headers: { 'content-type': 'application/json' } }));
}
// Quello che arriva al riquadro: la risposta di filo:message ricomposta dalla pagina.
function allaPagina(err) {
  const res = { ok: false, error: err.message, code: err.code || 'UNKNOWN', ...CE.dettagliDelTetto(err) };
  return CE.sentence(CE.fromResponse(res));
}

test('il credito del produttore finito, detto con un 400, è la frase del credito e non «cambia modello»', async () => {
  const err = await errore(CORPI.credito, 400);
  assert.equal(err.code, 'CREDITO_FORNITORE');
  const frase = allaPagina(err);
  assert.match(frase, /credito con cui Filo lo paga è finito/);
  assert.doesNotMatch(frase, /modello scelto nelle Impostazioni/);
});

test('un parametro rifiutato è un guasto di Filo: non dipende da te, riprova più tardi (#3445)', async () => {
  for (const corpo of [CORPI.temperatura, CORPI.pensiero, CORPI.ragionamento]) {
    const err = await errore(corpo, 400);
    assert.equal(err.code, 'PARAMETRO_RIFIUTATO', corpo);
    const frase = allaPagina(err);
    assert.match(frase, /Filo ha mandato una richiesta che il servizio non accetta\. Non dipende da te: riprova più tardi\./i);
    assert.doesNotMatch(frase, /altro modello/);
  }
});

test('un 4xx che non si riconosce: col modello predefinito non nomina la scelta, con un modello scelto sì', async () => {
  for (const [corpo, status] of [[CORPI.nonTrovato, 404], [CORPI.generico, 400]]) {
    const err = await errore(corpo, status);
    assert.equal(err.code, 'RICHIESTA_RIFIUTATA');
    assert.equal(allaPagina(err), NON_RIUSCITO);
    err.modelloScelto = true;
    assert.equal(allaPagina(err), VECCHIA, 'chi ha scelto il modello sa dove cambiarlo');
  }
});

test('un errore del servizio senza status: il credito si riconosce dal testo, il resto non manda a cambiare modello', () => {
  const credito = Object.assign(new Error('Your credit balance is too low to access the Anthropic API.'), { provider: 'openrouter' });
  assert.match(CE.sentence(credito), /credito con cui Filo lo paga è finito/);
  const ignoto = Object.assign(new Error('Provider returned error'), { provider: 'openrouter' });
  assert.equal(CE.sentence(ignoto), NON_RIUSCITO);
  assert.equal(CE.sentence(Object.assign(ignoto, { modelloScelto: true })), VECCHIA);
});

test('le frasi che c’erano restano: chiave, crediti di Filo, sovraccarico; il 408 è passeggero', async () => {
  assert.equal(CE.rifiutoDelFornitore(402, CORPI.credito), '', 'il 402 ha la sua frase');
  assert.equal(CE.rifiutoDelFornitore(401, 'credit balance'), '');
  assert.equal(CE.rifiutoDelFornitore(503, 'credit balance'), '');
  assert.equal(CE.rifiutoDelFornitore(0, 'qualcosa'), '', 'senza status e senza credito non si inventa una classe');
  const scaduto = await errore(JSON.stringify({ error: { message: 'Request timed out', code: 408 } }), 408);
  assert.ok(!scaduto.code);
  assert.match(allaPagina(scaduto), /momentaneamente sovraccarico/);
});

test('la riga del servizio entra nella diagnosi dei feedback, ripulita come le altre', async () => {
  Diagnosi.azzera();
  const prima = globalThis.SN_FEEDBACK_DIAGNOSI;
  globalThis.SN_FEEDBACK_DIAGNOSI = Diagnosi;
  try {
    const err = await errore(CORPI.credito, 400);
    assert.equal(err.inDiagnosi, true);
    const visti = [];
    const { testo } = await Diagnosi.componi({}, { pulisci: async (t) => { visti.push(t); return t; } });
    assert.match(testo, /OpenRouter 400: .*credit balance is too low/);
    assert.equal(visti.length, 1, 'passa dal filtro di sempre');
  } finally {
    globalThis.SN_FEEDBACK_DIAGNOSI = prima;
    Diagnosi.azzera();
  }
});

// Il rifiuto della moderazione ripete un pezzo della richiesta: coi dati del cerca bonus non deve finire in una segnalazione.
test('di una richiesta riservata il rifiuto non riporta il testo né nell’errore né nella diagnosi di un feedback (#3452)', async () => {
  Diagnosi.azzera();
  const prima = globalThis.SN_FEEDBACK_DIAGNOSI;
  globalThis.SN_FEEDBACK_DIAGNOSI = Diagnosi;
  try {
    const corpo = JSON.stringify({ error: { code: 403, message: 'flagged', metadata: { reasons: ['health'], flagged_input: 'mio figlio ha una disabilità grave' } } });
    for (const status of [403, 400, 404, 429, 500]) {
      const err = await OR.httpError(new Response(corpo, { status }), { model: 'deepseek/x', providerRouting: { zdr: true } });
      Diagnosi.registraErrore?.('modello', err);
      assert.doesNotMatch(`${err.message} ${JSON.stringify({ ...err })}`, /disabilit/, String(status));
      assert.match(err.message, new RegExp(`OpenRouter ${status}`));
    }
    const { testo } = await Diagnosi.componi({}, { pulisci: async (t) => t });
    assert.doesNotMatch(testo, /disabilit/);
  } finally {
    globalThis.SN_FEEDBACK_DIAGNOSI = prima;
    Diagnosi.azzera();
  }
});

test('contatore: le tre classi nuove, il rifiuto generico con lo status da elenco chiuso, mai il testo', async () => {
  const conto = async (corpo, status) => {
    const err = await errore(corpo, status);
    // La pagina manda code e status, come Popup.scriviErrore.
    const res = { ok: false, error: err.message, code: err.code, ...CE.dettagliDelTetto(err) };
    return C.erroreVisto(`modello:${C.tipoErroreVisto({ code: res.code, status: res.status })}`);
  };
  assert.equal(await conto(CORPI.credito, 400), 'modello:credito_fornitore');
  assert.equal(await conto(CORPI.temperatura, 400), 'modello:parametro_rifiutato');
  assert.equal(await conto(CORPI.nonTrovato, 404), 'modello:richiesta_rifiutata:404');
  assert.equal(await conto(CORPI.generico, 400), 'modello:richiesta_rifiutata:400');
  assert.equal(await conto(JSON.stringify({ error: { message: 'Too large', code: 413 } }), 413), 'modello:richiesta_rifiutata:413');
  assert.equal(await conto(JSON.stringify({ error: { message: 'Unprocessable', code: 422 } }), 422), 'modello:richiesta_rifiutata:422');
  assert.equal(await conto(JSON.stringify({ error: { message: 'Teapot', code: 418 } }), 418), 'modello:richiesta_rifiutata:altro');
  // La forma la tiene l'elenco: niente status fuori elenco, niente seconda chiave alle altre classi.
  for (const no of ['modello:richiesta_rifiutata:418', 'modello:credito_fornitore:400', 'chat:fornitore:404', 'modello:richiesta_rifiutata:400:x']) {
    assert.equal(C.erroreVisto(no), '', no);
  }
  assert.equal(C.erroreVisto('modello:richiesta_rifiutata'), 'modello:richiesta_rifiutata');
  // Per chiamata il credito del produttore è lo stesso guasto dei crediti.
  assert.equal(C.tipoErrore({ code: 'CREDITO_FORNITORE', status: 400 }), 'crediti');
});
