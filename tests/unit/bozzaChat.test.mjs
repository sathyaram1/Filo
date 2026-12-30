// #3271 — la bozza nel campo della home: quando parte, quando si butta, quando vale all'invio
// (src/main/services/bozzaChat.js). I cammini nell'app vera stanno in tests/chat-non-aspetta.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
for (const m of ['constants', 'actionLevels', 'actionTools', 'corsiaVeloce', 'filoContesto', 'domandeTurno', 'livelliPrivacy', 'pavimento', 'guardianoStatico', 'wallet']) {
  require(`../../src/shared/${m}.js`);
}
const Bozza = require('../../src/main/services/bozzaChat.js');

const respira = () => new Promise((ok) => setTimeout(ok, 5));

// Una corsia finta: ogni lettura si risolve quando lo dice la prova.
function banco({ settings = {}, incognito = false, accesa = true } = {}) {
  const b = { letture: [], avviate: [], vettori: [], scritte: 0, orologio: 1000, settings, incognito };
  const corsia = {
    accesa: () => accesa,
    prepara(testo, { signal }) {
      let rispondi;
      const esito = new Promise((ok) => { rispondi = ok; });
      b.letture.push({ testo, signal, rispondi });
      return { esito, scrivi: () => { b.scritte += 1; } };
    },
    avvia: async (testo) => { b.avviate.push(testo); return { ricordi: false, nuova: true }; },
  };
  b.bozze = Bozza.crea({
    corsia, vettoreDi: async (t) => { b.vettori.push(t); return { v: [1], di: t }; },
    impostazioni: async () => b.settings, incognito: () => b.incognito, ora: () => b.orologio,
  });
  b.scheda = {};
  return b;
}

test('testo identico all\'invio: la risposta della bozza è già pronta, e si registra solo adesso', async () => {
  const b = banco();
  assert.equal(await b.bozze.prepara(b.scheda, 'tema scuro '), true);
  assert.equal(await b.bozze.prepara(b.scheda, 'tema scuro'), true);
  assert.equal(b.letture.length, 1, 'uno spazio in fondo non è una bozza nuova');
  b.letture[0].rispondi({ ricordi: false, chiamata: { id: 'x' } });
  await respira();
  assert.equal(b.scritte, 0, 'prima dell\'invio la Cronologia non la vede');
  const presa = b.bozze.prendi(b.scheda, 'tema scuro');
  assert.equal((await presa.esito).chiamata.id, 'x');
  assert.equal(b.scritte, 1);
  assert.deepEqual(b.avviate, []);
  assert.equal(b.bozze.prendi(b.scheda, 'tema scuro'), null, 'una bozza vale una volta');
});

test('una parola in più, una bozza nuova o il campo svuotato buttano la lettura di prima', async () => {
  const b = banco();
  await b.bozze.prepara(b.scheda, 'timer 10 minuti');
  assert.equal(b.bozze.prendi(b.scheda, 'timer 10 minuti, anzi 20'), null);
  assert.equal(b.letture[0].signal.aborted, true);

  await b.bozze.prepara(b.scheda, 'timer 10 minuti');
  await b.bozze.prepara(b.scheda, 'timer 20 minuti');
  assert.equal(b.letture[1].signal.aborted, true);
  b.letture[1].rispondi({ ricordi: true, vecchia: true });
  b.letture[2].rispondi({ ricordi: false, nuova: true });
  await respira();
  assert.deepEqual(b.vettori, [], 'una risposta per la bozza vecchia non muove niente');
  assert.equal((await b.bozze.prendi(b.scheda, 'timer 20 minuti').esito).nuova, true);

  await b.bozze.prepara(b.scheda, 'tema scuro');
  assert.equal(await b.bozze.prepara(b.scheda, ''), false);
  assert.equal(b.bozze.prendi(b.scheda, 'tema scuro'), null);

  // Due schede non si scambiano la bozza, e dopo dieci minuti non vale più.
  await b.bozze.prepara(b.scheda, 'tema scuro');
  assert.equal(b.bozze.prendi({}, 'tema scuro'), null);
  b.orologio += 11 * 60 * 1000;
  assert.equal(b.bozze.prendi(b.scheda, 'tema scuro'), null);
});

test('il vettore si prepara solo se la bozza vuole un ricordo, e vale solo per lo stesso testo', async () => {
  const b = banco();
  await b.bozze.prepara(b.scheda, 'che sito mi avevi consigliato?');
  assert.deepEqual(b.vettori, []);
  b.letture[0].rispondi({ ricordi: true });
  await respira();
  assert.deepEqual(b.vettori, ['che sito mi avevi consigliato?']);
  const presa = b.bozze.prendi(b.scheda, 'che sito mi avevi consigliato?');
  assert.equal((await presa.vettore()).di, 'che sito mi avevi consigliato?');
  assert.equal(b.vettori.length, 1, 'non si chiede due volte');

  await b.bozze.prepara(b.scheda, 'timer 5 minuti');
  b.letture[1].rispondi({ ricordi: false });
  await respira();
  assert.equal(b.vettori.length, 1);
});

test('una lettura caduta sulla bozza si rifà all\'invio; un invio fermato no', async () => {
  const b = banco();
  await b.bozze.prepara(b.scheda, 'tema scuro');
  b.letture[0].rispondi(null);
  await respira();
  assert.equal((await b.bozze.prendi(b.scheda, 'tema scuro').esito).nuova, true);
  assert.deepEqual(b.avviate, ['tema scuro']);

  await b.bozze.prepara(b.scheda, 'tema chiaro');
  const ctrl = new AbortController();
  const presa = b.bozze.prendi(b.scheda, 'tema chiaro', { signal: ctrl.signal });
  ctrl.abort();
  assert.equal(b.letture[1].signal.aborted, true);
  b.letture[1].rispondi(null);
  assert.equal(await presa.esito, null);
  assert.equal(b.avviate.length, 1);
});

test('il livello di privacy decide: «Chiedi sempre» non prepara, in incognito vale il suo livello', async () => {
  const con = (privacy) => ({ security: { privacy } });
  const casi = [
    [{}, false, true], [{}, true, false],
    [con({ livello: 'anticipo' }), false, true],
    [con({ livello: 'delicate' }), false, true],
    [con({ livello: 'sempre' }), false, false],
    [con({ livello: 'anticipo', incognito: 'sempre' }), true, false],
    [con({ livello: 'sempre', incognito: 'delicate' }), true, true],
  ];
  for (const [settings, incognito, atteso] of casi) {
    const b = banco({ settings, incognito });
    assert.equal(await b.bozze.prepara(b.scheda, 'tema scuro'), atteso, JSON.stringify([settings, incognito]));
    assert.equal(b.letture.length, atteso ? 1 : 0);
  }
});

test('spenta dal suo interruttore, senza classificatore o oltre la misura della corsia non parte niente', async () => {
  for (const opz of [{ settings: { corsiaVeloce: { bozza: false } } }, { accesa: false }]) {
    const b = banco(opz);
    assert.equal(await b.bozze.prepara(b.scheda, 'tema scuro'), false);
    assert.equal(b.letture.length, 0);
  }
  const b = banco();
  assert.equal(await b.bozze.prepara(b.scheda, 'parola '.repeat(100)), false);
  assert.equal(await b.bozze.prepara(b.scheda, '   '), false);
  assert.equal(await b.bozze.prepara(null, 'tema scuro'), false);
  assert.equal(b.letture.length, 0);
});

test('una bozza che sembra contenere un segreto aspetta l\'invio, anche scritta a metà', async () => {
  const segreti = [
    'la password è', 'la mia password è gatto', 'il pin della carta 4821', 'il codice è 88', 'token ghp', 'chiave api',
    // Chiavi finte composte a pezzi: intere, il controllo prima della fusione le prende per vere.
    ['sk', 'or', 'v1', '0123456789abcdef'.repeat(2)].join('-'), 'scrivi 4111 1111 1111 1111', 'chiama il 333 123 4567', 'usa Tr0ub4dor3 per entrare',
    'credenziali della banca', 'my secret is', ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join(''),
    'passwords: gatto', 'le mie passwords sono girasole e gatto', 'la combinazione della cassaforte è 4821', 'la pasword è gatto',
    'le combinazioni sono', 'i pins', 'passphrases', 'il numero segreto è 48', 'mein Passwort ist', 'mot de passe', 'Geheimzahl 48', 'iban it60',
    'api key', 'le chiavi', 'il cvv è 12', 'пароль', 'パスワード',
  ];
  const b = banco();
  for (const t of segreti) {
    assert.equal(await Bozza.sembraSegreto(t),true, t);
    assert.equal(await b.bozze.prepara(b.scheda, t), false, t);
  }
  assert.equal(b.letture.length, 0);
  for (const t of ['tema scuro', 'timer 10 minuti', 'sveglia alle 7:30', 'apri wikipedia.org', 'che sito di ricette mi avevi consigliato?', 'zoom al 150%', 'nel 2026 quando cade pasqua',
    'quanti passi ho fatto', 'passa alla scheda dopo', 'scrivi al sig. Rossi', 'la segreteria del comune', 'quanto costa il ticket sanitario',
    'apri il router', 'login al sito delle poste']) {
    assert.equal(await Bozza.sembraSegreto(t),false, t);
  }
});

test('un codice d\'invito aspetta l\'invio, una parola di otto lettere no', async () => {
  for (const t of ['ABCD-EFGH', 'abcdefgh', 'ho l\'invito abcd-efgh', 'riscatta ABCDEFGH', 'riscatta abcd efg7', 'apri filo.red/i/abcdefgh', 'cara Sara, ecco ABCD EFGH']) {
    assert.equal(await Bozza.sembraSegreto(t),true, t);
  }
  for (const t of ['devo prendere l\'ombrello?', 'ricordami di prendere il treno', 'cara Sara, come stai']) {
    assert.ok(globalThis.SN_WALLET.codesFromInput(t).length, `chi riscatta ci proverebbe: ${t}`);
    assert.equal(await Bozza.sembraSegreto(t),false, t);
  }
});

test('ogni nome che i dati riservati conoscono ferma anche la bozza', async () => {
  const P = globalThis.SN_PAVIMENTO;
  const E = globalThis.SN_ETICHETTE_SEGRETE;
  // Le parole scritte nell'elenco che da sole bastano alla sua regola: «wlan» è solo un pezzo di «chiave wlan».
  const parole = (s) => s.split(/[^\p{L}\d]+/u).filter((x) => x && new RegExp(`^(?:${s})$`, 'i' + (s.includes('\\p{') ? 'u' : '')).test(x));
  const nomi = new Set([P.NOME_DEL_TITOLO, E.NOMI_CVV, E.CVV_ALTRE_LINGUE, P.NOMI_DEL_PIN, globalThis.SN_GUARDIANO_STATICO.NOME_CODICE, globalThis.SN_URL_EXFIL.PRESENTA.codice].flatMap(parole));
  assert.ok(nomi.size > 10, [...nomi].join(' '));
  for (const n of nomi) assert.equal(await Bozza.sembraSegreto(`${n} gatto`), true, n);
});
