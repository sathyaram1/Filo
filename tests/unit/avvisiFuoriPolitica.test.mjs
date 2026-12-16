// #1478.1: l'avviso di un host escluso resta in coda finché arriva davanti agli occhi (la barra della finestra davanti,
// #1509), e la pausa di dieci minuti per quell'host parte da lì, non dalla risposta. Il giro: tests/fornitore-escluso-avviso.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { sorgenteHandlers } from '../helpers/sorgenteHandlers.mjs';

const require = createRequire(import.meta.url);
const { crea, PAUSA_MS } = require('../../src/main/services/avvisiFuoriPolitica.js');

function banco() {
  let t = 1_000_000;
  let n = 0;
  const mandati = [];
  const visti = [];
  const a = crea({ manda: (m) => mandati.push(m), ora: () => t, nuovoId: () => `id${++n}` });
  const componi = (host) => () => ({ messaggio: { type: 'show_toast', text: `da ${host}` }, alMostrare: () => visti.push(host) });
  return { a, mandati, visti, componi, avanti: (ms) => { t += ms; } };
}

test('nessuno lo prende: resta in coda e la pausa non parte, anche dopo dieci minuti', () => {
  const { a, mandati, componi, avanti } = banco();
  const m = a.avvisa('excluded|deepseek', componi('DeepSeek'));
  assert.equal(m.avviso, 'id1');
  assert.equal(mandati.length, 1);
  assert.deepEqual(a.inAttesa().map((x) => x.text), ['da DeepSeek']);
  avanti(PAUSA_MS + 1);
  const di = a.avvisa('excluded|deepseek', componi('DeepSeek'));
  assert.equal(di, m, 'lo stesso avviso, offerto di nuovo');
  assert.equal(mandati.length, 2);
  assert.equal(mandati[0], mandati[1], 'lo stesso oggetto: nel filo entra una volta');
  assert.equal(a.inAttesa().length, 1, 'uno per host e motivo, non uno per risposta');
});

test('lo prende chi lo mostra: da lì dieci minuti di pausa per quell’host, poi riparte', () => {
  const { a, mandati, visti, componi, avanti } = banco();
  a.avvisa('excluded|deepseek', componi('DeepSeek'));
  avanti(60_000);
  assert.deepEqual(a.prendi('id1').map((x) => x.text), ['da DeepSeek']);
  assert.deepEqual(visti, ['DeepSeek'], 'contato quando si vede');
  assert.deepEqual(a.prendi('id1'), [], 'una volta sola');
  assert.equal(a.inAttesa().length, 0);
  avanti(PAUSA_MS - 1);
  assert.equal(a.avvisa('excluded|deepseek', componi('DeepSeek')), null);
  assert.equal(mandati.length, 1);
  avanti(1);
  assert.ok(a.avvisa('excluded|deepseek', componi('DeepSeek')));
  assert.equal(mandati.length, 2);
});

test('la pausa di un host non zittisce un altro host né lo stesso host per un altro motivo', () => {
  const { a, componi } = banco();
  a.avvisa('excluded|deepseek', componi('DeepSeek'));
  a.prendi('id1');
  assert.ok(a.avvisa('excluded|google', componi('Google')));
  assert.ok(a.avvisa('not-producer|deepseek', componi('DeepSeek')));
});

test('senza id si prendono tutti quelli in coda; un id che non c’è non prende niente', () => {
  const { a, componi } = banco();
  a.avvisa('excluded|deepseek', componi('DeepSeek'));
  a.avvisa('excluded|google', componi('Google'));
  assert.deepEqual(a.prendi('altro'), []);
  assert.deepEqual(a.prendi('').map((x) => x.text).sort(), ['da DeepSeek', 'da Google']);
  assert.deepEqual(a.prendi(''), []);
});

// #1509: chi lo mostra è la barra della finestra davanti; senza finestra davanti resta in coda, e nessuna pagina lo prende.
test('mostrato dalla barra della finestra davanti: preso lì, con la pausa; senza finestra davanti resta in coda', () => {
  let t = 1_000_000;
  let davanti = false;
  const mandati = [];
  const visti = [];
  const a = crea({ manda: (m) => { mandati.push(m); return davanti; }, ora: () => t, nuovoId: () => 'id1' });
  const componi = () => ({ messaggio: { type: 'show_toast', text: 'da DeepSeek' }, alMostrare: () => visti.push('DeepSeek') });
  a.avvisa('excluded|deepseek', componi);
  assert.equal(a.inAttesa().length, 1, 'nessuna finestra davanti: resta');
  assert.deepEqual(visti, []);
  davanti = true;
  a.riproponi();
  assert.equal(mandati.length, 2);
  assert.deepEqual(visti, ['DeepSeek'], 'mostrato nella barra: contato');
  assert.equal(a.inAttesa().length, 0);
  a.riproponi();
  assert.equal(mandati.length, 2, 'preso: non si ripropone');
  t += PAUSA_MS - 1;
  assert.equal(a.avvisa('excluded|deepseek', componi), null, 'la pausa parte da quando si è visto');
});

test('la coda mostra nella barra della finestra davanti, e la pagina non prende più avvisi in coda', () => {
  const content = readFileSync(new URL('../../src/content/content.js', import.meta.url), 'utf8');
  assert.doesNotMatch(content, /prendiAvvisiInCoda|AVVISI_IN_CODA|msg\.avviso/);
  const eff = readFileSync(new URL('../../src/main/services/impostazioniEffettive.js', import.meta.url), 'utf8');
  assert.match(eff, /creaAvvisiFuoriPolitica\(\{ manda: \(m\) => avvisoDiFilo\(m, \{ soloDavanti: true \}\) \}\)/);
  const handlers = sorgenteHandlers();
  const avvisa = /function avvisaFuoriPolitica\([^)]*\) \{([\s\S]*?)\n\}/.exec(handlers)[1];
  assert.match(avvisa, /AvvisiFuoriPolitica\.avvisa\(/);
  assert.doesNotMatch(avvisa, /broadcastToTabs/, 'nessuna spinta che salti la coda');
});

test('ritirato (detto altrove, o non più vero): esce dalla coda senza contare come visto, e la sua pausa si scorda', () => {
  const { a, mandati, visti, componi } = banco();
  a.avvisa('ripiego', componi('ripiego'));
  a.avvisa('excluded|google', componi('Google'));
  a.ritira('ripiego');
  assert.deepEqual(a.inAttesa().map((x) => x.text), ['da Google'], 'gli altri restano');
  assert.deepEqual(a.prendi('id1'), []);
  assert.deepEqual(visti, []);
  a.prendi('id2');
  a.ritira('excluded|google');
  mandati.length = 0;
  assert.ok(a.avvisa('excluded|google', componi('Google')), 'chi ritira tiene la pausa: qui non ce n’è più');
  assert.equal(mandati.length, 1);
});

// #662.1: l'avviso del ripiego sui crediti di Filo vale come detto quando una pagina in vista lo prende, come quello
// dell'host escluso; «Traduci la pagina» non ne mostra uno suo, che si vedrebbe anche a Filo dietro un'altra app.
test('il ripiego sui crediti di Filo passa dalla coda: nessuna spinta che la salti, contato quando si mostra', () => {
  const wallet = readFileSync(new URL('../../src/main/services/handlers/wallet.js', import.meta.url), 'utf8');
  const manda = /function mandaAvvisoSospeso\(\) \{([\s\S]*?)\n {2}\}/.exec(wallet)[1];
  assert.match(manda, /CODA\.avvisa\(AVVISO_RIPIEGO, \(\) => \(\{ messaggio, alMostrare: ripiegoMostrato, dettoAltrove: rigaDavanti \}\)\)/);
  assert.doesNotMatch(manda, /broadcastToTabs|ultimoAvvisoRipiego =/, 'spedito non vuol dire visto');
  const mostrato = /function ripiegoMostrato\(\) \{([\s\S]*?)\n {2}\}/.exec(wallet)[1];
  assert.match(mostrato, /CODA\.ritira\(AVVISO_RIPIEGO\)/, 'detto dalla riga, l’avviso in coda non lo ripete');
  const traduci = readFileSync(new URL('../../src/content/translatePage.js', import.meta.url), 'utf8');
  assert.doesNotMatch(traduci, /keyFallback|ripiegoMostrato|diceRipiego/);
});

// #662.2: la riga del ripiego arrivata in una scheda dietro conta quando quella scheda torna davanti. La coda chiede a
// chi l'ha composto prima di offrirlo e prima di darlo: detto altrove, esce senza partire e senza contare come visto.
test('detto altrove dalla scheda davanti: non si offre, non si dà, esce dalla coda; detto da nessuno resta', () => {
  const { a, mandati, visti } = banco();
  let righe = new Set(['home']);
  const davanti = { adesso: null };
  const chiesto = [];
  const componi = () => ({
    messaggio: { type: 'show_toast', text: 'ripiego' },
    alMostrare: () => visti.push('ripiego'),
    dettoAltrove: ({ scheda } = {}) => { const s = scheda || davanti.adesso; chiesto.push(s); return righe.has(s); },
  });
  assert.ok(a.avvisa('ripiego', componi), 'davanti c’è un’altra scheda: parte');
  assert.equal(mandati.length, 1);
  assert.deepEqual(visti, [], 'spedito non vuol dire visto');
  a.riproponi();
  assert.equal(mandati.length, 2, 'nessuna riga davanti: si ripropone');
  davanti.adesso = 'home';
  a.riproponi();
  assert.equal(mandati.length, 2, 'la home con la riga è tornata davanti: non si ripropone');
  assert.deepEqual(a.inAttesa(), [], 'e non è più in coda');
  assert.deepEqual(a.prendi('', { scheda: 'sito' }), []);
  assert.deepEqual(visti, [], 'detto dalla riga, non dall’avviso');
  davanti.adesso = null;
  righe = new Set();
  assert.ok(a.avvisa('ripiego', componi), 'la pausa la tiene chi l’ha detto: la coda non ne mette una sua');
  righe = new Set(['sito']);
  assert.deepEqual(a.prendi('id2', { scheda: 'sito' }), [], 'la scheda che lo chiede ha la riga: non lo mostra due volte');
  assert.deepEqual(chiesto.slice(-1), ['sito'], 'chiede con la scheda che lo prende');
  assert.deepEqual(a.inAttesa(), []);
  righe = new Set();
  a.avvisa('ripiego', componi);
  assert.deepEqual(a.prendi('id3', { scheda: 'sito' }).map((m) => m.text), ['ripiego'], 'senza riga lo prende e lo mostra');
  assert.deepEqual(visti, ['ripiego']);
});

// #1461.4: si contava fra gli errori visti solo l'avviso dei pesi aperti; ora ogni variante mostrata, con la sua chiave.
test('ogni avviso fuori politica mostrato si conta fra gli errori visti, con la chiave della variante', () => {
  require('../../src/shared/i18n.js');
  require('../../src/shared/contatoriGiornalieri.js');
  const { componiFuoriPolitica } = require('../../src/main/services/avvisiFuoriPolitica.js');
  const t = (...a) => globalThis.SN_I18N.t(...a);
  const casi = [
    ['excluded', false, 'fornitore_escluso', 'toast_served_excluded'],
    ['excluded', true, 'pesi_aperti_violati', 'toast_open_weights_violated'],
    ['not-producer', false, 'non_dal_produttore', 'toast_served_not_producer'],
    ['not-producer', true, 'non_dal_produttore', 'toast_served_not_producer'],
  ];
  for (const [why, openWeightsOnly, chiave, testo] of casi) {
    const { a, visti } = banco();
    const contati = [];
    const componi = () => componiFuoriPolitica({
      why, openWeightsOnly, servedBy: 'Amazon Bedrock', model: 'anthropic/claude-x', azione: 'Chat', produttore: 'Anthropic',
      tipo: 'show_toast', t, conta: (k) => contati.push(globalThis.SN_CONTATORI.erroreVisto(k)),
    });
    const m = a.avvisa(`${why}|bedrock`, componi);
    const atteso = why === 'not-producer' ? t(testo, 'Amazon Bedrock', 'Anthropic') : t(testo, 'Amazon Bedrock');
    assert.equal(m.text, atteso, `${why}/${openWeightsOnly}: il testo della variante`);
    assert.deepEqual(contati, [], 'spedito non vuol dire visto');
    a.prendi('');
    // Il freno dei dieci minuti vale anche per il conto: si conta l'avviso mostrato, non ogni risposta.
    assert.equal(a.avvisa(`${why}|bedrock`, componi), null);
    a.prendi('');
    assert.deepEqual(contati, [`avviso:${chiave}`], `${why}/${openWeightsOnly}: contato una volta, con la chiave ammessa`);
    assert.deepEqual(visti, []);
  }
  // L'app lo compone da qui, e conta ogni variante.
  const eff = readFileSync(new URL('../../src/main/services/impostazioniEffettive.js', import.meta.url), 'utf8');
  assert.match(eff, /return componiFuoriPolitica\(\{[\s\S]*?conta: \(k\) => globalThis\.SN_CONTATORI_MAIN\?\.erroreVisto\(k\)/);
  assert.doesNotMatch(eff, /toast_open_weights_violated|toast_served_excluded|avviso:pesi_aperti_violati/);
});

test('tornati su Filo dalla barra delle schede: quelli in coda si offrono di nuovo, quelli presi no', () => {
  const { a, mandati, componi } = banco();
  a.avvisa('excluded|deepseek', componi('DeepSeek'));
  a.avvisa('excluded|google', componi('Google'));
  a.prendi('id2');
  mandati.length = 0;
  a.riproponi();
  assert.deepEqual(mandati.map((m) => m.text), ['da DeepSeek']);
  a.prendi('');
  a.riproponi();
  assert.equal(mandati.length, 1);
});
