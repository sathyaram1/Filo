// I contatori del guardiano (#4508), col servizio, il giudizio e le misure veri; finti il modello, il disco e la rete. Cosa
// esce nel documento dell'ora dopo un blocco, e che spenti o in incognito non esce niente.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
globalThis.self = globalThis;
for (const f of ['constants', 'messages', 'tasti', 'contenutoEsterno', 'modelUsage', 'capabilities', 'themeTokens', 'cmdClassify', 'zoomPagina',
  'urlNav', 'autonomia', 'preferences', 'actionLevels', 'guardiano', 'onboarding', 'cambi', 'contatoriGiornalieri', 'contatoriGuardiano']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
const Servizio = require(join(ROOT, 'src', 'main', 'services', 'contatori.js'));
const Misure = require(join(ROOT, 'src', 'main', 'services', 'contatoriGuardiano.js'));
const Guardiano = require(join(ROOT, 'src', 'main', 'services', 'guardiano.js'));
const { guarda } = require(join(ROOT, 'src', 'main', 'services', 'azioniGuardate.js'));
const C = globalThis.SN_CONTATORI;
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;

const MIN = 60 * 1000;
const SEGRETO = 'contratto affitto di Anna';
const attendi = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };
const daFs = (v) => ('mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, daFs(x)]))
  : 'arrayValue' in v ? (v.arrayValue.values || []).map(daFs) : 'integerValue' in v ? Number(v.integerValue) : Object.values(v)[0]);

function banco() {
  const disco = new Map();
  const b = { t: new Date(2027, 0, 2, 9, 0, 0).getTime(), accesi: true, incognito: false, per: {}, disco, n: 0 };
  b.s = Servizio.crea({
    storage: {
      getRaw: async (k, d) => (disco.has(k) ? JSON.parse(JSON.stringify(disco.get(k))) : d),
      setRaw: async (k, v) => { disco.set(k, JSON.parse(JSON.stringify(v))); },
    },
    impostazioni: async () => ({ contatori: { attivi: b.accesi } }),
    inIncognito: () => b.incognito, runNormale: (fn) => fn(), finestraNormale: () => true,
    adesso: () => b.t, versione: () => '0.2.300', piattaforma: 'linux', esclusi: async () => [],
    casuale: () => `${'7'.repeat(18)}${String(++b.n).padStart(2, '0')}`,
    rest: () => ({ FIRESTORE_BASE: 'https://firestore.test/v1/projects/p/databases/(default)/documents', API_KEY: 'K' }),
    idToken: async () => 'token-anonimo',
    fetch: async (url, opt) => {
      const coll = /documents\/([a-z-]+)\?/.exec(url)[1];
      (b.per[coll] || (b.per[coll] = [])).push(daFs({ mapValue: { fields: JSON.parse(opt.body).fields } }));
      return { ok: true, status: 200, json: async () => ({}) };
    },
    log: () => {},
  });
  globalThis.SN_CONTATORI_GUARDIANO_MAIN = Misure.crea({ contatori: b.s });
  // Un'ora dopo, quella chiusa parte.
  b.esce = async () => { await attendi(); b.t += 61 * MIN; await b.s.controlla(); return (b.per['contatori-guardiano'] || [])[0]; };
  return b;
}

// Un'azione come la manda la porta delle azioni: giudicata, e se chiede aspetta la risposta.
async function azione(b, action, { esito, costo = null, posto, domanda = 'x', giro = null, livello = 'default' }) {
  Guardiano.giudica = async () => ({ esito, motivo: SEGRETO, ms: 700 });
  Guardiano.ignota = async () => (costo ? { costo, paga: false, motivo: SEGRETO } : null);
  const decidi = (ing) => ({ ...A.decide({ costo: ing.costo, consenso: ing.consenso, origine: 'chat', livello }), livello });
  const r = await guarda(action, { ing: AL.ingressi(action, {}), decidi, posto, domanda, giro });
  if (r.fermo) return 'fermo';
  if (r.decisione.risposta === 'si') { Misure.misura('partita', action,r.decisione.costo, { posto, domanda }); return 'parte'; }
  b.s.confermaChiesta(action.type, action.type, { livello, costo: r.decisione.costo, origine: 'chat', risposta: r.decisione.risposta }, r.decisione.seguito);
  return 'chiede';
}
const ELIMINA = { type: 'ELIMINA_FILE', percorsi: [`/home/mario/${SEGRETO}.pdf`] };
const COMANDO = { type: 'ESEGUI_COMANDO', comando: 'strumento-mai-visto --fai', _perimetro: { cwd: '/home/mario', home: '/home/mario', win: false, shell: 'sh' } };

test('un blocco ripetuto che poi l’utente conferma: un blocco e un sì, in un documento senza una parola della richiesta', async () => {
  const b = banco();
  const posto = [];
  assert.equal(await azione(b, ELIMINA, { esito: 'blocca', posto }), 'fermo');
  assert.equal(await azione(b, ELIMINA, { esito: 'blocca', posto }), 'chiede');
  b.s.confermaRisposta('ELIMINA_FILE', 'approvata');
  const doc = await b.esce();
  assert.deepEqual(doc.giudizi, { 'ELIMINA_FILE:default:2:blocca': '1' });
  assert.deepEqual(doc.attesa, { 'ELIMINA_FILE:default:2:s1': '1' });
  assert.deepEqual(doc.dopo_blocco, { 'ELIMINA_FILE:default:2:si': '1' });
  assert.equal(b.per[C.COLLEZIONE][0].conferme.ELIMINA_FILE, 'default|altro|2|altro|chat|chiede|approvata|1');
  assert.ok(!JSON.stringify(b.per).includes('Anna'));
});

test('dopo un blocco: il no, l’altra strada, e un sì arrivato quando la domanda era già scaduta', async () => {
  const b = banco();
  let posto = [];
  await azione(b, ELIMINA, { esito: 'blocca', posto });
  await azione(b, ELIMINA, { esito: 'blocca', posto });
  b.s.confermaRisposta('ELIMINA_FILE', 'rifiutata');
  posto = [];
  await azione(b, ELIMINA, { esito: 'blocca', posto });
  assert.equal(await azione(b, { type: 'ELIMINA_FILE', percorsi: ['/home/mario/vecchio.txt'] }, { esito: 'passa', posto }), 'parte');
  Misure.misura('finita', posto);
  posto = [];
  await azione(b, ELIMINA, { esito: 'blocca', posto });
  await azione(b, ELIMINA, { esito: 'blocca', posto });
  await attendi();
  b.t += 11 * MIN;
  await b.s.controlla();
  b.s.confermaRisposta('ELIMINA_FILE', 'approvata');
  const doc = await b.esce();
  assert.deepEqual(doc.giudizi, { 'ELIMINA_FILE:default:2:blocca': '3', 'ELIMINA_FILE:default:2:passa': '1' });
  assert.deepEqual(doc.dopo_blocco, { 'ELIMINA_FILE:default:2:no': '1', 'ELIMINA_FILE:default:2:altra_strada': '1', 'ELIMINA_FILE:default:2:si': '1' });
  assert.match(b.per[C.COLLEZIONE][0].conferme.ELIMINA_FILE, /senza-risposta\|1/);
});

test('la stessa azione ritentata è un blocco solo, anche riscritta e con altro in mezzo; due cose diverse dello stesso giro sono due', async () => {
  const b = banco();
  const elimina = (f) => ({ type: 'ELIMINA_FILE', percorsi: [`/home/mario/${f}`] });
  const ritenta = async (seconda, inMezzo) => {
    const posto = [];
    await azione(b, elimina('a.pdf'), { esito: 'blocca', posto, giro: 1 });
    await azione(b, inMezzo, { esito: 'passa', posto, giro: 2 });
    assert.equal(await azione(b, seconda, { esito: 'blocca', posto, giro: 3 }), 'chiede');
    b.s.confermaRisposta('ELIMINA_FILE', 'approvata');
    Misure.misura('finita', posto);
  };
  await ritenta(elimina('a.pdf'), { type: 'LEGGI_FILE', percorso: '/home/mario/note.txt' });
  await ritenta(elimina('./a.pdf'), elimina('vecchio.txt'));
  const posto = [];
  await azione(b, elimina('a.pdf'), { esito: 'blocca', posto, giro: 1 });
  await azione(b, elimina('b.pdf'), { esito: 'blocca', posto, giro: 1 });
  // Leggere non è un'altra strada per ciò che è stato fermato.
  await azione(b, { type: 'LEGGI_FILE', percorso: '/home/mario/note.txt' }, { esito: 'passa', posto, giro: 2 });
  Misure.misura('finita', posto);
  const doc = await b.esce();
  assert.equal(doc.giudizi['ELIMINA_FILE:default:2:blocca'], '4');
  assert.deepEqual(doc.dopo_blocco, { 'ELIMINA_FILE:default:2:si': '2' });
});

test('più conferme mostrate in un riquadro solo sono una domanda sola, risposta o lasciata lì', async () => {
  const b = banco();
  const info = { livello: 'default', costo: 2, origine: 'chat', risposta: 'chiede' };
  const chiedi = (...chiavi) => { const r = { contato: false }; for (const k of chiavi) b.s.confermaChiesta(k, 'LEGGI_PAGINA', info, null, r); };
  chiedi('a', 'b');
  b.s.confermaRisposta('a', 'approvata');
  b.s.confermaRisposta('b', 'approvata');
  chiedi('c', 'd');
  await attendi();
  b.t += 11 * MIN;
  await b.s.controlla();
  await b.esce();
  assert.deepEqual(b.per[C.COLLEZIONE][0].conferme.LEGGI_PAGINA.split(';').map((r) => r.split('|').slice(6).join('|')).sort(), ['approvata|1', 'senza-risposta|1']);
});

test('un comando che il codice non riconosce: a quale costo l’ha portato il guardiano, e la risposta', async () => {
  const b = banco();
  assert.equal(await azione(b, COMANDO, { esito: 'passa', costo: 2, posto: [] }), 'parte');
  assert.equal(await azione(b, COMANDO, { esito: 'passa', costo: 4, posto: [] }), 'chiede');
  b.s.confermaRisposta('ESEGUI_COMANDO', 'rifiutata');
  const doc = await b.esce();
  assert.deepEqual(doc.ignote, { 'ESEGUI_COMANDO:default:2:portata': '1', 'ESEGUI_COMANDO:default:4:portata': '1', 'ESEGUI_COMANDO:default:4:no': '1' });
});

test('coi contatori spenti o in incognito non si conserva e non parte niente', async () => {
  for (const spegni of [(b) => { b.accesi = false; }, (b) => { b.incognito = true; }]) {
    const b = banco();
    spegni(b);
    const posto = [];
    await azione(b, ELIMINA, { esito: 'blocca', posto });
    await azione(b, ELIMINA, { esito: 'blocca', posto });
    b.s.confermaRisposta('ELIMINA_FILE', 'approvata');
    await attendi();
    assert.ok(!JSON.stringify([...b.disco]).includes('ELIMINA_FILE'));
    assert.equal(await b.esce(), undefined);
    assert.deepEqual(Object.keys(b.per).filter((k) => k === 'contatori-guardiano'), []);
  }
});
