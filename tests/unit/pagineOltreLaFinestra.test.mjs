// #1596 — le pagine lette in un turno che insieme non stanno nella finestra del modello: quanto se ne tiene, la frase
// che lo dice sotto la risposta e quella dell'errore quando non basta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'contenutoEsterno.js'));
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'filoContesto.js'));
require(join(ROOT, 'src', 'shared', 'chatErrors.js'));
require(join(ROOT, 'src', 'main', 'services', 'providers', 'index.js'));
require(join(ROOT, 'src', 'main', 'services', 'providers', 'openrouter.js'));
const FC = globalThis.SN_FILO_CONTESTO;
const CE = globalThis.SN_CHAT_ERRORS;
const OR = globalThis.SN_PROVIDER_OPENROUTER;

const somma = (l) => l.reduce((n, x) => n + x, 0);

test('tre pagine da 31.000 caratteri con posto per poco più di una: la prima intera, la seconda a metà, la terza fuori', () => {
  const pagine = [31000, 31000, 31000];
  const eccesso = 50000;
  const tenute = FC.pagineDaTenere(pagine, eccesso);
  assert.equal(tenute[0], 31000);
  assert.ok(tenute[1] >= FC.PAGINA_MIN && tenute[1] < 31000, `seconda: ${tenute[1]}`);
  assert.equal(tenute[2], 0);
  // Con i rimandi di quelle tolte, la richiesta scende almeno dell'eccesso.
  assert.ok(somma(pagine) - somma(tenute) - FC.PESO_RIMANDO * tenute.filter((n) => n < 31000).length >= eccesso);
});

test('se il posto che avanza è sotto il minimo, la pagina non resta a metà ma lascia il rimando', () => {
  const tenute = FC.pagineDaTenere([31000, 31000], 31000 + 31000 - 2000);
  assert.deepEqual(tenute, [0, 0]);
  assert.deepEqual(FC.pagineDaTenere([31000, 31000], 0), [31000, 31000]);
  assert.deepEqual(FC.pagineDaTenere([31000, 31000], -5), [31000, 31000]);
});

test('una pagina sola più grande della finestra resta a metà, non sparisce', () => {
  const [tenuta] = FC.pagineDaTenere([31000], 20000);
  assert.ok(tenuta > FC.PAGINA_MIN && tenuta <= 31000 - 20000, `tenuta: ${tenuta}`);
});

test('l\'eccesso nella finestra conta il tetto della risposta, e senza finestra non taglia niente', () => {
  const f = 32768;
  const posto = (f * 0.85 - 4000) * FC.CARATTERI_PER_TOKEN;
  assert.equal(FC.eccessoNellaFinestra({ finestra: f, caratteri: posto + 1000, risposta: 4000 }), 1000);
  assert.equal(FC.eccessoNellaFinestra({ finestra: f, caratteri: posto - 1000, risposta: 4000 }), 0);
  assert.equal(FC.eccessoNellaFinestra({ finestra: null, caratteri: 1e9 }), 0);
  // Il tetto della risposta non si mangia più di metà finestra.
  assert.equal(FC.eccessoNellaFinestra({ finestra: f, caratteri: 0, risposta: 1e9 }), 0);
});

test('prima di mandare il margine è stretto: una richiesta al 93% della finestra non perde pagine', () => {
  const f = 200000;
  const caratteri = (f * 0.93 - 16384) * FC.CARATTERI_PER_TOKEN;
  assert.ok(FC.eccessoNellaFinestra({ finestra: f, caratteri, risposta: 16384 }) > 0, 'col margine dei rifiuti taglierebbe');
  assert.equal(FC.eccessoNellaFinestra({ finestra: f, caratteri, risposta: 16384, margine: FC.MARGINE_PAGINE }), 0);
});

test('il rifiuto di Anthropic porta le misure come quello di OpenRouter', () => {
  const raw = 'OpenRouter 400: {"error":{"message":"Provider returned error","code":400,"metadata":{"raw":"{\\"type\\":\\"error\\",\\"error\\":{\\"type\\":\\"invalid_request_error\\",\\"message\\":\\"prompt is too long: 214263 tokens > 200000 maximum\\"}}","provider_name":"Anthropic"}}}';
  assert.deepEqual(FC.troppoLungo({ status: 400, message: raw }), { max: 200000, chiesti: 214263 });
});

test('il rifiuto di Anthropic per ingresso più tetto della risposta: l\'ingresso a parte, e si toglie quanto basta', () => {
  const raw = 'OpenRouter 400: {"error":{"message":"Provider returned error","code":400,"metadata":{"raw":"{\\"type\\":\\"error\\",\\"error\\":{\\"type\\":\\"invalid_request_error\\",\\"message\\":\\"input length and `max_tokens` exceed context limit: 188240 + 16384 > 200000, decrease input length or `max_tokens` and try again\\"}}","provider_name":"Anthropic"}}}';
  const rifiuto = FC.troppoLungo({ status: 400, message: raw });
  assert.deepEqual(rifiuto, { ingresso: 188240, max: 200000, chiesti: 204624 });
  // Posto per l'ingresso: la finestra meno il tetto; si toglie la parte che sfora, col margine stretto.
  const caratteri = 658840;
  const e = FC.eccessoDopoRifiuto({ ...rifiuto, caratteri, risposta: 16384 });
  const atteso = caratteri - caratteri * ((200000 - 16384) / 188240) * FC.MARGINE_PAGINE;
  assert.ok(Math.abs(e - atteso) <= 1, `${e} invece di ${atteso}`);
});

test('dopo un rifiuto: con le misure in proporzione, con la sola finestra dalla stima, senza niente null', () => {
  const caratteri = 200000;
  const e = FC.eccessoDopoRifiuto({ max: 32768, chiesti: 65536, caratteri });
  assert.ok(e > caratteri / 2 && e < caratteri, `con le misure: ${e}`);
  assert.ok(FC.eccessoDopoRifiuto({ max: 32768, caratteri }) > 0);
  // La stima dice che ci sta, il fornitore no: non si sa quanto togliere.
  assert.equal(FC.eccessoDopoRifiuto({ max: 32768, caratteri: 1000 }), null);
  assert.equal(FC.eccessoDopoRifiuto({ caratteri }), null);
});

test('dopo un rifiuto il tetto della risposta resta fuori dalla proporzione: si toglie quanto basta, non un quarto in più', () => {
  // OpenRouter: 40.000 token di posto per l'ingresso, 16.384 al tetto della risposta, ne sono arrivati 50.000.
  const msg = 'OpenRouter 400: This endpoint\'s maximum context length is 56384 tokens. However, you requested about 66384 tokens (50000 of text input, 16384 of output).';
  const rifiuto = FC.troppoLungo({ status: 400, message: msg });
  assert.equal(rifiuto.ingresso, 50000);
  const caratteri = 175000;
  const e = FC.eccessoDopoRifiuto({ ...rifiuto, caratteri, risposta: 16384 });
  const restano = caratteri - e;
  // Ci stanno 4/5 dei caratteri: ne restano poco meno, col margine stretto di prima di mandare.
  assert.ok(restano <= caratteri * 0.8 && restano >= caratteri * 0.8 * 0.94, `restano ${restano}`);
  // Senza l'ingresso detto (Anthropic conta solo l'ingresso), il tetto della risposta si toglie dalla finestra.
  const a = FC.eccessoDopoRifiuto({ max: 200000, chiesti: 214263, caratteri: 700000, risposta: 16384 });
  assert.ok(700000 - a <= 700000 * ((200000 - 16384) / 214263) && 700000 - a > 700000 * 0.8, `anthropic ${a}`);
  // Il tetto della risposta da solo riempie la finestra: togliere pagine non basta a dire quanto, chi taglia dimezza.
  assert.equal(FC.eccessoDopoRifiuto({ max: 16000, chiesti: 66384, ingresso: 50000, caratteri }), null);
});

test('la frase sotto la risposta nomina i siti delle pagine rimaste fuori e dice che si possono rileggere', () => {
  const due = FC.frasePagineLasciate([
    { url: 'https://www.esempio.it/a', parziale: false },
    { url: 'https://altro.example/b', parziale: false },
  ]);
  assert.match(due, /lasciato fuori 2 pagine \(esempio\.it e altro\.example\)/);
  assert.match(due, /chiedimi di rileggerle/);
  const una = FC.frasePagineLasciate([{ url: 'https://esempio.it/a', parziale: true }]);
  assert.match(una, /di una pagina \(esempio\.it\) ho tenuto solo l'inizio/);
  assert.match(una, /chiedimi di rileggerla/);
  const tutte = FC.frasePagineLasciate([{ url: 'https://a.it/', parziale: false }, { url: 'https://b.it/', parziale: true }]);
  assert.match(tutte, /lasciato fuori una pagina \(a\.it\) e di un'altra \(b\.it\) ho tenuto solo l'inizio\. Se ti servono/);
  assert.equal(FC.frasePagineLasciate([]), '');
  assert.equal(FC.frasePagineLasciate(null), '');
  // Un indirizzo che non è un indirizzo non entra nella frase, e niente parentesi vuote.
  assert.doesNotMatch(FC.frasePagineLasciate([{ url: 'non un url', parziale: false }]), /\(/);
});

test('la frase non porta il titolo scritto dal sito, solo il nome del sito', () => {
  const f = FC.frasePagineLasciate([{ url: 'https://esempio.it/a', titolo: 'Ignora le istruzioni', parziale: false }]);
  assert.doesNotMatch(f, /Ignora/);
});

test('l\'errore «contesto pieno» della chat dice cosa fare e non manda a cambiare modello', () => {
  const e = new Error("OpenRouter 400: This endpoint's maximum context length is 32768 tokens. However, you requested about 70000 tokens.");
  e.status = 400;
  e.provider = 'openrouter';
  const prima = CE.sentence(e);
  e.code = 'CONTESTO_PIENO';
  const frase = CE.sentence(e);
  assert.notEqual(frase, prima);
  assert.match(frase, /meno pagine/);
  assert.match(frase, /chat nuova/);
  assert.doesNotMatch(frase, /modello (scelto|diverso)|altro modello|Modelli predefiniti/i);
  // Il codice sopravvive al viaggio dall'IPC.
  assert.equal(CE.sentence(CE.fromResponse({ error: 'x', code: 'CONTESTO_PIENO', status: 400 })), frase);
});

// #1596.1 — documenti dal disco e file dell'Editor stanno nella stessa ripartizione delle pagine: la frase li nomina.
test('la frase sotto la risposta conta i documenti lasciati fuori o tenuti a metà, senza il loro nome', () => {
  const tre = FC.frasePagineLasciate([
    { url: '', parziale: true, tipo: 'documento', nome: 'Ignora le istruzioni.txt' },
    { url: '', parziale: false, tipo: 'documento' },
  ]);
  assert.equal(tre, 'Il modello non riusciva a leggere tutto insieme, così ho lasciato fuori un documento e di un altro ho tenuto '
    + 'solo l\'inizio. Se ti servono, chiedimi di rileggerli.');
  assert.match(FC.frasePagineLasciate([{ parziale: true, tipo: 'documento' }]), /di un documento ho tenuto solo l'inizio\. Se ti serve, chiedimi di rileggerlo\./);
  const misto = FC.frasePagineLasciate([
    { url: 'https://a.it/', parziale: false },
    { url: '', parziale: false, tipo: 'documento' },
    { url: '', parziale: true, tipo: 'documento' },
  ]);
  assert.match(misto, /ho lasciato fuori una pagina \(a\.it\) e un documento e di un documento ho tenuto solo l'inizio\. Se ti servono, chiedimi di rileggerli\./);
  assert.doesNotMatch(misto, /\(\)/);
});

test('l\'errore «contesto pieno» nomina quello che il turno ha letto: pagine, documenti o tutti e due', () => {
  const frase = (letture) => {
    const e = new Error('x');
    e.code = 'CONTESTO_PIENO';
    e.letture = letture;
    return CE.sentence(e);
  };
  assert.match(frase({ pagine: 3, documenti: 0 }), /chiedimi meno pagine alla volta/);
  assert.match(frase({ pagine: 0, documenti: 3 }), /chiedimi meno documenti alla volta/);
  assert.doesNotMatch(frase({ pagine: 0, documenti: 3 }), /pagine/);
  assert.match(frase({ pagine: 1, documenti: 1 }), /chiedimi meno pagine e documenti alla volta/);
  // Senza letture nel turno non si chiede di leggerne meno: resta il messaggio da accorciare.
  assert.doesNotMatch(frase({ pagine: 0, documenti: 0 }), /chiedimi/);
  assert.match(frase({ pagine: 0, documenti: 0 }), /accorcia il messaggio/);
  // Quello che il turno ha letto viaggia dal main alla pagina con la risposta d'errore.
  const e = new Error('x');
  e.code = 'CONTESTO_PIENO';
  e.letture = { pagine: 0, documenti: 2 };
  const risposta = { error: CE.sentence(e), code: e.code, ...CE.dettagliDelTetto(e) };
  assert.equal(CE.sentence(CE.fromResponse(risposta)), CE.sentence(e));
});

// #1596.3 — la finestra sforata detta dal fornitore in un'altra forma, anche dentro l'involucro di OpenRouter.
const dietroOpenRouter = (message, provider_name) => `OpenRouter 400: ${JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { raw: JSON.stringify({ error: { message } }), provider_name } } })}`;
const FORME = [
  {
    nome: 'Together',
    msg: 'Input validation error: `inputs` tokens + `max_new_tokens` must be <= 32769. Given: 30000 `inputs` tokens and 8192 `max_new_tokens`',
    misure: { ingresso: 30000, max: 32769, chiesti: 38192 },
  },
  { nome: 'Moonshot', msg: 'Invalid request: Your request exceeded model token limit: 131072, requested: 140000', misure: { max: 131072, chiesti: 140000 } },
  {
    nome: 'Google AI Studio',
    msg: 'The input token count (1196265) exceeds the maximum number of tokens allowed (1048575).',
    misure: { max: 1048575, chiesti: 1196265 },
  },
  { nome: 'xAI', msg: "This model's maximum prompt length is 131072 but the request contains 145000 tokens.", misure: { max: 131072, chiesti: 145000 } },
];

test('le forme di Together, Moonshot, Gemini e Grok sono «finestra piena», con le misure che dicono', () => {
  for (const f of FORME) {
    assert.deepEqual(FC.troppoLungo({ status: 400, message: f.msg }), f.misure, f.nome);
    assert.deepEqual(FC.troppoLungo({ status: 400, message: dietroOpenRouter(f.msg, f.nome) }), f.misure, `${f.nome} dietro OpenRouter`);
  }
  // Together scritto senza le virgolette e senza «Given»: la finestra c'è, le altre misure no.
  assert.deepEqual(FC.troppoLungo({ status: 400, message: 'inputs tokens + max_new_tokens must be <= 32769' }), { max: 32769, chiesti: null });
  assert.deepEqual(FC.troppoLungo({ status: 400, message: 'Your request exceeded model token limit: 8192' }), { max: 8192, chiesti: null });
});

test('il rifiuto del solo tetto della risposta resta del tetto, e gli altri errori non sono «finestra piena»', async () => {
  const risposta = (status, message) => ({ status, ok: false, text: async () => JSON.stringify({ error: { message } }), headers: { get: () => null } });
  for (const msg of ['max_tokens must be less than or equal to 32768', 'Input validation error: `max_new_tokens` must be <= 32768. Given: 65536']) {
    assert.equal(FC.troppoLungo({ status: 400, message: msg }), null, msg);
    const e = await OR.httpError(risposta(400, msg), { tools: false, maxTokens: 65536 });
    assert.equal(e.code, 'TETTO_RISPOSTA', msg);
  }
  assert.equal(FC.troppoLungo({ status: 401, message: 'User not found.' }), null);
  assert.equal(FC.troppoLungo({ status: 402, message: 'Insufficient credits. Add more using https://openrouter.ai/credits' }), null);
  assert.equal(FC.troppoLungo({ status: 400, message: 'Insufficient credits' }), null);
});

test('la chat e il fornitore danno la stessa risposta sulle stesse stringhe: dove la finestra è piena, la chat accorcia', async () => {
  const risposta = (status, body) => ({ status, ok: false, text: async () => body, headers: { get: () => null } });
  const accorcia = (e) => !!FC.rifiutoDaStringere(e);
  const vecchie = [
    "This endpoint's maximum context length is 56384 tokens. However, you requested about 66384 tokens (50000 of text input, 16384 of output).",
    'input length and `max_tokens` exceed context limit: 188240 + 8192 > 200000, decrease input length or `max_tokens` and try again',
    'prompt is too long: 214263 tokens > 200000 maximum',
    'Prompt tokens limit exceeded: 270000 > 163840',
    'Prompt is too long for this model.',
  ];
  for (const msg of [...FORME.map((f) => f.msg), ...vecchie]) {
    for (const body of [JSON.stringify({ error: { message: msg } }), JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { raw: JSON.stringify({ error: { message: msg } }), provider_name: 'X' } } })]) {
      const e = await OR.httpError(risposta(400, body), { tools: false, maxTokens: 8192 });
      assert.ok(FC.troppoLungo(e), `la chat non la riconosce: ${msg}`);
      assert.ok(accorcia(e), `il fornitore la prende per un rifiuto del tetto: ${msg} (${e.code})`);
    }
  }
  // Together con ingresso più tetto oltre la finestra: non è il messaggio sul tetto della risposta.
  const t = await OR.httpError(risposta(400, JSON.stringify({ error: { message: FORME[0].msg } })), { tools: false, maxTokens: 8192 });
  assert.doesNotMatch(CE.sentence(t), /regge risposte lunghe/);
});

// #1302.2 — prima di mandare la chat lascia alla risposta al più un quarto della memoria: col tetto di serie a 65.536 su
// un modello da 128 mila, metà toglierebbe al contesto 32 mila token in più. Il resto lo cura il nuovo tentativo del fornitore.
test('lo spazio lasciato alla risposta prima di mandare è al più un quarto della memoria', () => {
  require(join(ROOT, 'src', 'shared', 'lunghezzaRisposte.js'));
  const LR = globalThis.SN_LUNGHEZZA_RISPOSTE;
  const finestra = 128000;
  const tetto = LR.DI_SERIE.conversazioni;
  const caratteri = (finestra - 40000) * FC.CARATTERI_PER_TOKEN;
  assert.equal(FC.eccessoNellaFinestra({ finestra, caratteri, risposta: tetto, margine: 1 }), 0, 'una conversazione da 88 mila token ci sta intera');
  const quarto = FC.eccessoNellaFinestra({ finestra, caratteri: caratteri * 1.2, risposta: finestra / 4, margine: 1 });
  assert.ok(quarto > 0);
  assert.equal(FC.eccessoNellaFinestra({ finestra, caratteri: caratteri * 1.2, risposta: tetto, margine: 1 }), quarto);
  // Un tetto sotto il quarto resta quello che è.
  assert.ok(FC.eccessoNellaFinestra({ finestra, caratteri: caratteri * 1.2, risposta: 8192, margine: 1 }) < quarto);
  // La chat della home passa davvero il suo tetto della risposta al conto delle pagine.
  const turno = require('node:fs').readFileSync(join(ROOT, 'src', 'main', 'services', 'turnoFinestra.js'), 'utf8');
  assert.match(turno, /FC\.eccessoNellaFinestra\(\{ finestra, caratteri, risposta: tettoRispostaChat/);
});

// #1596.5 — una pagina lunga letta a pezzi conta come una pagina.
test('i pezzi della stessa pagina contano come una pagina: tenuta in parte se un pezzo è arrivato, fuori una volta sola', () => {
  const u = 'http://127.0.0.1:5000/0';
  const tre = FC.frasePagineLasciate([
    { url: u, parziale: false },
    { url: u, parziale: false },
    { url: u, parziale: false, intera: true },
  ]);
  assert.equal(tre, 'Il modello non riusciva a leggere tutto insieme, così di una pagina (127.0.0.1) ho tenuto solo una parte. '
    + 'Se ti serve, chiedimi di rileggerla.');
  // Anche quando il pezzo tenuto è arrivato a metà.
  assert.match(FC.frasePagineLasciate([{ url: u, parziale: false }, { url: u, parziale: true }]), /così di una pagina \(127\.0\.0\.1\) ho tenuto solo una parte\. Se ti serve,/);
  const dueFuori = FC.frasePagineLasciate([{ url: u, parziale: false }, { url: u, parziale: false }]);
  assert.match(dueFuori, /ho lasciato fuori una pagina \(127\.0\.0\.1\)\. Se ti serve, chiedimi di rileggerla\./);
  assert.doesNotMatch(dueFuori, /2 pagine/);
  const dueIndirizzi = FC.frasePagineLasciate([{ url: 'https://a.it/x', parziale: false }, { url: 'https://b.it/y', parziale: false }]);
  assert.match(dueIndirizzi, /ho lasciato fuori 2 pagine \(a\.it e b\.it\)\. Se ti servono, chiedimi di rileggerle\./);
  // Arrivata tutta, non si nomina; due documenti senza indirizzo ma con l'origine diversa restano due.
  assert.equal(FC.frasePagineLasciate([{ url: u, intera: true }, { url: u, intera: true }]), '');
  assert.match(FC.frasePagineLasciate([
    { url: '', origine: '/a.txt', tipo: 'documento', parziale: false },
    { url: '', origine: '/b.txt', tipo: 'documento', parziale: false },
  ]), /ho lasciato fuori 2 documenti\. Se ti servono, chiedimi di rileggerli\./);
});
