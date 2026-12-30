// #1345: quando il router (o un host) rifiuta perché il modello non legge il contenuto della richiesta (immagini,
// audio, PDF), chi lo racconta dice questo, non «nessun fornitore ammesso». La porta della chat e del «Prova»:
// tests/chat-rifiuto-ingresso.spec.mjs. Gli altri rifiuti del router: openrouterTools.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/chatErrors.js');
require('../../src/shared/contatoriGiornalieri.js');
require('../../src/main/services/providers/openrouter.js');
const CE = globalThis.SN_CHAT_ERRORS;
const OR = globalThis.SN_PROVIDER_OPENROUTER;

test('il tipo di contenuto si legge dal rifiuto del router e da quello di un host', () => {
  for (const [testo, atteso] of [
    ['No endpoints found that support image input', 'immagini'],
    ['OpenRouter 404: {"error":{"message":"No endpoints found that support image input","code":404}}', 'immagini'],
    ['No endpoints found that support input audio', 'audio'],
    ['No endpoints found that support audio input.', 'audio'],
    ['No endpoints found that support file input', 'pdf'],
    ['No endpoints found that support PDF input', 'pdf'],
    ['No endpoints found that support video input', 'video'],
    ['This model does not support image input', 'immagini'],
    ["Model doesn't support images.", 'immagini'],
    ['Invalid content type. image_url is only supported by certain models.', 'immagini'],
    ['audio input is not supported by this model', 'audio'],
    ['input_audio is not supported', 'audio'],
    ['The model cannot process PDF files', 'pdf'],
  ]) assert.equal(CE.ingressoRifiutato(testo), atteso, testo);
  for (const testo of [
    'No endpoints found that support tool use.',
    'No endpoints found that can handle the requested parameters.',
    'No allowed providers are available for the selected model.',
    'No endpoints found for mistralai/mistral-small.',
    'No endpoints found matching your data policy (Zero data retention).',
    'At most 1 image(s) may be provided in one request.',
    'Image is too large: maximum 5 MB.',
    'Request payload too large',
    // Una foto che un modello che legge le immagini non riesce ad aprire: cambiare modello non è il rimedio.
    'Unable to process input image. Please retry or report in https://developers.generativeai.google/guide/troubleshooting',
    'Provider returned error: Unable to read image',
    '',
  ]) assert.equal(CE.ingressoRifiutato(testo), '', testo);
});

test('la frase dice cosa il modello non legge e dove sceglierne un altro, con il tasto per le Opzioni', () => {
  const err = (testo, extra = {}) => Object.assign(new Error(`OpenRouter 404: ${testo}`), { status: 404, provider: 'openrouter', ...extra });
  const foto = CE.sentence(err('No endpoints found that support image input', { code: 'INGRESSO_NON_LETTO', ingresso: 'immagini' }));
  assert.match(foto, /^Il modello scelto non legge le immagini/);
  assert.match(foto, /Opzioni → Modelli per azione/);
  assert.doesNotMatch(foto, /fornitor|ammess|riprova tra/i);
  assert.match(CE.sentence(err('No endpoints found that support input audio', { code: 'INGRESSO_NON_LETTO' })), /non ascolta l'audio/);
  assert.match(CE.sentence(err('x', { code: 'INGRESSO_NON_LETTO', ingresso: 'pdf' })), /non legge i PDF/);
  assert.match(CE.sentence(err('x', { code: 'INGRESSO_NON_LETTO' })), /non legge un tipo di contenuto/);
  // Senza codice (un errore ricomposto, o un host che risponde 400) la causa si legge dal testo.
  assert.match(CE.sentence(err('No endpoints found that support image input')), /non legge le immagini/);
  assert.match(CE.sentence(Object.assign(new Error('OpenRouter 400: {"error":{"message":"This model does not support image input"}}'), { status: 400, provider: 'openrouter' })), /non legge le immagini/);
  assert.doesNotMatch(CE.sentence(err('No endpoints found that support tool use')), /immagini/);
  const illeggibile = Object.assign(new Error('OpenRouter 400: {"error":{"message":"Provider returned error","metadata":{"raw":"Unable to process input image. Please retry or report"}}}'), { status: 400, provider: 'openrouter' });
  assert.doesNotMatch(CE.sentence(illeggibile), /non legge le immagini|scegline uno che le legga/);
  assert.deepEqual(CE.rimedioPagina({ code: 'INGRESSO_NON_LETTO' }).url, 'filo://options/options.html');
  // Dalla risposta dell'IPC (codice e messaggio grezzo) la frase è la stessa.
  const ipc = CE.sentence(CE.fromResponse({ error: 'OpenRouter 404: {"error":{"message":"No endpoints found that support image input","code":404}}', code: 'INGRESSO_NON_LETTO', status: 404, provider: 'openrouter' }));
  assert.equal(ipc, foto);
});

// #1682.1: il rifiuto del tipo si distingue da quello di un file preciso, che un altro modello rifiuterebbe uguale.
const DI_UN_FILE = [
  ['Cannot process image: decoding failed', 'immagini'],
  ['Unsupported content type: image/bmp', 'immagini'],
  ['Images are only supported in JPEG, PNG, GIF and WEBP formats', 'immagini'],
  ['Cannot read image file', 'immagini'],
  ['This model does not support images larger than 2048x2048', 'immagini'],
  ['Cannot read file: the PDF is encrypted', 'pdf'],
  ['This model cannot process image: decoding failed', 'immagini'],
  ['This model does not support this image format', 'immagini'],
  ['The model does not support images in BMP format', 'immagini'],
  ['This model does not support images: image/bmp', 'immagini'],
  ['Animated images are not supported', 'immagini'],
  ['HEIC images are not supported by this model', 'immagini'],
  ['The image format is not supported by this model', 'immagini'],
  ['Images are not supported if larger than 5 MB', 'immagini'],
  ['Encrypted PDFs are not supported', 'pdf'],
  ['Password-protected documents are not supported', 'pdf'],
  ['Unsupported input image format', 'immagini'],
  ['Unsupported content type: audio/ogg, cannot decode audio', 'audio'],
  ['Unable to process input image. Please retry', 'immagini'],
  ['Could not process image', 'immagini'],
  ['image exceeds 5 MB maximum: 6 MB > 5 MB', 'immagini'],
  ['The audio file could not be decoded', 'audio'],
  ['Invalid image data', 'immagini'],
  // #1682.2: la GIF Filo la manda com'è, e ogni formato che non è di tutti i modelli vale come lei.
  ['Unsupported content type: image/gif', 'immagini'],
  ['Unsupported content type: image/svg+xml', 'immagini'],
  ['Unsupported media type: image/avif', 'immagini'],
  ['Unsupported content type: image/x-icon', 'immagini'],
  ['Unsupported content type: audio/ogg', 'audio'],
  ['Unsupported content type: video/quicktime', 'video'],
  ['Invalid content type: image/gif', 'immagini'],
  ['The following MIME type is not supported: image/gif', 'immagini'],
  ['image/gif is not supported by this model', 'immagini'],
  ['This model does not support image/gif', 'immagini'],
  ['Unsupported image type: gif', 'immagini'],
  ['Unsupported image type', 'immagini'],
  ['Unsupported file type: gif', 'immagini'],
  ['Invalid file type: image/gif', 'immagini'],
  ['Animated GIF is not supported', 'immagini'],
  ['The image data you provided does not represent a valid image.', 'immagini'],
  ['Unsupported file type: docx. Supported types: pdf, png', 'pdf'],
  ['GIF images are not supported', 'immagini'],
  ['Invalid image_url', 'immagini'],
  ["Invalid 'messages[0].content[1].image_url.url'", 'immagini'],
  ['The image is not valid', 'immagini'],
  ['Invalid value: image too large', 'immagini'],
];
const DEL_TIPO = [
  ['Image input is not supported for deepseek/deepseek-v4-flash', 'immagini'],
  ['Images are not supported.', 'immagini'],
  ['This model does not support image inputs, please remove them', 'immagini'],
  ['The provider does not support image or audio input', 'immagini'],
  ['Unsupported content type: image_url', 'immagini'],
  ["Unsupported content type 'image'", 'immagini'],
  ['Unsupported content type: application/pdf', 'pdf'],
  ['Unsupported content type: image/png', 'immagini'],
  ['Cannot process images', 'immagini'],
  ['Model does not support images: acme-1', 'immagini'],
  ['Video files are not supported by this endpoint', 'video'],
  // #1682.2: il tipo rifiutato come valore di un campo. Rifare la foto non serve: il modello accetta solo testo.
  ["Invalid value: 'image_url'. Supported values are: 'text'", 'immagini'],
  ['Invalid value: "image_url". Supported values are: "text"', 'immagini'],
  ["Invalid value for 'messages[0].content[1].type': 'image_url'", 'immagini'],
  ["Unsupported value: 'input_image'", 'immagini'],
  ['Invalid message content type: image_url', 'immagini'],
  ['Invalid content type: image_url', 'immagini'],
  ['Invalid user message content type: image_url', 'immagini'],
  ['Invalid content: only text is supported, got image_url', 'immagini'],
  ["Invalid content type 'image'", 'immagini'],
  ['Invalid content part type: input_audio', 'audio'],
  ["Invalid value: 'file'. Supported values are: 'text', 'image_url'", 'pdf'],
  ['Invalid content type: image/png', 'immagini'],
  ['Failed to deserialize the JSON body into the target type: messages[0]: unknown variant `image_url`, expected `text` at line 1 column 200', 'immagini'],
  ["Input tag 'image_url' found using 'type' does not match any of the expected tags: 'text'", 'immagini'],
  ["Invalid content: expected 'text', got 'image_url'", 'immagini'],
  ["'image_url' is not a valid content type", 'immagini'],
  ["Content type 'image_url' is not supported", 'immagini'],
  ['image/png is not supported', 'immagini'],
  ['This model does not support image/jpeg', 'immagini'],
  ['This model does not support image/video input', 'immagini'],
];
// Il corpo come arriva dal router: nudo, o col messaggio del produttore in una stringa JSON dentro il JSON.
const corpi = (m) => [
  JSON.stringify({ error: { code: 400, message: m } }),
  JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { raw: JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: m } }), provider_name: 'Google' } } }),
];
const errore = (corpo, status = 400) => OR.httpError(new Response(corpo, { status }));
const allaPagina = (err) => CE.fromResponse({ ok: false, error: err.message, code: err.code || 'UNKNOWN', ...CE.dettagliDelTetto(err) });

test('un file preciso rifiutato non è «il modello non legge questo tipo»: la frase parla del file e non manda a cambiare modello', async () => {
  for (const [msg, tipo] of DI_UN_FILE) {
    assert.equal(CE.ingressoRifiutato(msg), '', msg);
    for (const corpo of corpi(msg)) {
      const err = await errore(corpo);
      assert.equal(err.code, 'FILE_NON_LETTO', msg);
      assert.equal(err.ingresso, tipo, msg);
      err.modelloScelto = true;
      for (const e of [err, allaPagina(err)]) {
        assert.match(CE.sentence(e), /^Il servizio AI non è riuscito a leggere .*rimandal[ao]/, msg);
        assert.doesNotMatch(CE.sentence(e), /modell|Opzioni/i, msg);
        assert.equal(CE.rimedioPagina(e), null, msg);
      }
    }
    // Un errore ricomposto senza codice dice la stessa cosa.
    const nudo = Object.assign(new Error(`OpenRouter 400: ${msg}`), { status: 400, provider: 'openrouter' });
    assert.match(CE.sentence(nudo), /^Il servizio AI non è riuscito a leggere/, msg);
  }
});

test('il rifiuto del tipo intero resta «il modello non legge», in ogni sua forma', async () => {
  for (const [msg, tipo] of DEL_TIPO) {
    for (const corpo of corpi(msg)) {
      const err = await errore(corpo);
      assert.equal(err.code, 'INGRESSO_NON_LETTO', msg);
      assert.equal(err.ingresso, tipo, msg);
      assert.match(CE.sentence(allaPagina(err)), /^Il modello scelto non (legge|ascolta|guarda)/, msg);
    }
  }
});

test('un rifiuto che non parla di un file non prende la sua frase', async () => {
  for (const msg of [
    'At most 1 image(s) may be provided in one request.', 'Input should be a valid list', 'Request payload too large',
    'Your credit balance is too low to process this document. Please purchase credits.',
    'Invalid schema for function leggi: file must be a string', 'Unsupported parameter: file format',
    'Invalid request: remove the image and try again', 'Unsupported media type: application/json',
  ]) for (const corpo of corpi(msg)) assert.ok(!['FILE_NON_LETTO', 'INGRESSO_NON_LETTO'].includes((await errore(corpo)).code), msg);
});

test('nei contatori un file rifiutato resta fra le richieste rifiutate, col suo status', () => {
  assert.equal(globalThis.SN_CONTATORI.tipoErroreVisto({ code: 'FILE_NON_LETTO', status: 400, provider: 'openrouter' }), 'richiesta_rifiutata:400');
});

function withFetch(impl, fn) {
  const orig = globalThis.fetch;
  globalThis.fetch = impl;
  return Promise.resolve().then(fn).finally(() => { globalThis.fetch = orig; });
}
const rifiuto = (status, msg) => new Response(JSON.stringify({ error: { code: status, message: msg } }), { status, headers: { 'content-type': 'application/json' } });
const HOSTS = { data: { endpoints: [{ provider_name: 'DeepInfra', tag: 'deepinfra', supported_parameters: ['tools'] }] } };

for (const metodo of ['complete', 'streamComplete']) {
  const foto = [{ role: 'user', content: [{ type: 'text', text: 'cosa c’è?' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAA' } }] }];
  const chiama = (extra = {}) => OR[metodo]({ apiKey: 'k', model: 'deepseek/deepseek-v4-flash', messages: foto, providerRouting: { ignore: ['DeepSeek'] }, ...extra });
  const conRouter = (status, msg, conti = { n: 0 }) => (url) => {
    if (/\/endpoints$/.test(String(url))) return new Response(JSON.stringify(HOSTS), { status: 200 });
    conti.n++;
    return rifiuto(status, msg);
  };

  test(`${metodo}: il 404 «nessun host che legga le immagini» non è più «fornitori non ammessi», e non si ritenta`, async () => {
    const conti = { n: 0 };
    const e = await withFetch(conRouter(404, 'No endpoints found that support image input', conti), () => chiama().then(() => null, (x) => x));
    assert.equal(e.code, 'INGRESSO_NON_LETTO');
    assert.equal(e.ingresso, 'immagini');
    assert.equal(conti.n, 1);
    assert.match(CE.sentence(e), /non legge le immagini/);
  });

  test(`${metodo}: con gli strumenti e il ragionamento lo stesso rifiuto non si legge come strumenti`, async () => {
    const conti = { n: 0 };
    const tools = [{ type: 'function', function: { name: 'CERCA_WEB', parameters: { type: 'object', properties: {} } } }];
    const e = await withFetch(conRouter(404, 'No endpoints found that support image input', conti), () => chiama({ tools, reasoning: 'medium' }).then(() => null, (x) => x));
    assert.equal(e.code, 'INGRESSO_NON_LETTO');
    assert.equal(conti.n, 1, 'togliere il ragionamento non fa leggere le immagini');
    assert.doesNotMatch(CE.sentence(e), /strumenti/);
  });

  test(`${metodo}: un host che risponde di non leggere l'audio porta lo stesso codice`, async () => {
    const e = await withFetch(conRouter(400, 'audio input is not supported by this model'), () => chiama().then(() => null, (x) => x));
    assert.equal(e.code, 'INGRESSO_NON_LETTO');
    assert.equal(e.ingresso, 'audio');
  });

  test(`${metodo}: «troppe immagini» resta un altro rifiuto`, async () => {
    const e = await withFetch(conRouter(400, 'At most 1 image(s) may be provided in one request.'), () => chiama().then(() => null, (x) => x));
    assert.notEqual(e.code, 'INGRESSO_NON_LETTO');
  });
}

test('coi crediti di Filo un rifiuto per le immagini non diventa «nessun host a ritenzione zero»', async () => {
  const zdr = { data: [{ provider_name: 'DeepInfra', model_id: 'deepseek/deepseek-v4-flash' }] };
  const e = await withFetch((url) => {
    const u = String(url);
    if (/\/endpoints$/.test(u)) return new Response(JSON.stringify(HOSTS), { status: 200 });
    if (/zdr/.test(u)) return new Response(JSON.stringify(zdr), { status: 200 });
    return rifiuto(404, 'No endpoints found that support image input');
  }, () => OR.complete({ apiKey: 'sk-or-v1-personale', model: 'deepseek/deepseek-v4-flash', messages: [{ role: 'user', content: 'x' }] }).then(() => null, (x) => x));
  assert.equal(e.code, 'INGRESSO_NON_LETTO');
  assert.notEqual(e.reason, 'zdr');
});
