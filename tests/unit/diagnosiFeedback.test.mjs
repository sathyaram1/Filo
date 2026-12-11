// #2117 — ogni feedback porta versione di Filo, di Electron e del sistema e gli ultimi errori dell'app (processo
// principale e pagina da cui parte), limitati e ripuliti dai segreti, cifrati come il testo; con le regole vecchie parte
// senza, invece di non partire.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackPublicKey.js'));
require(join(ROOT, 'src', 'shared', 'feedbackCrypto.js'));
require(join(ROOT, 'src', 'shared', 'feedback.js'));
require(join(ROOT, 'src', 'shared', 'guardianoStatico.js'));
const FB = globalThis.SN_FEEDBACK;
const C = globalThis.SN_FEEDBACK_CRYPTO;

// I segreti custoditi senza impostazioni vere: la porta delle uscite risponde con un segreto noto.
const SEGRETO = 'Zq8vLmN3pR5tW2xY7bK4';
require.cache[require.resolve(join(ROOT, 'src', 'main', 'services', 'porteUscita.js'))] = {
  exports: { segretiCustoditi: async () => [{ valore: SEGRETO, tipo: 'password', password: true }] },
};
require(join(ROOT, 'src', 'main', 'services', 'modelGate.js'));
const D = require(join(ROOT, 'src', 'main', 'services', 'diagnosiFeedback.js'));

test('gli errori passano dal filtro delle richieste ai modelli, quello che la privacy promette', async () => {
  const M = globalThis.SN_MODEL_GATE;
  const vero = M.filtro;
  const visti = [];
  M.filtro = async (testo, segreti) => { visti.push(segreti); return `filtrato dal cancello: ${testo}`; };
  try {
    D.azzera();
    D.erroreDelPrincipale('un errore');
    const d = await D.componi();
    assert.match(d.testo, /filtrato dal cancello: Errori recenti del processo principale/);
    assert.deepEqual(visti, [[{ valore: SEGRETO, tipo: 'password', password: true }]], 'col filtro vanno i segreti custoditi');
  } finally { M.filtro = vero; }
});

test('versioni in testa, errori del main e della sola pagina da cui parte', async () => {
  D.azzera();
  const pagina = {};
  const altra = {};
  D.erroreDelPrincipale('[Filo] scrittura fallita:', new Error('EACCES'));
  D.erroreDellaPagina(pagina, { message: 'Uncaught TypeError: x is undefined', sourceId: 'https://sito.example/app.js', lineNumber: 12 });
  D.erroreDellaPagina(altra, { message: 'errore di un\'altra scheda' });
  const d = await D.componi({ wc: pagina });
  const [prima] = d.testo.split('\n');
  assert.match(prima, /^Filo .+ · Electron .+ · (Windows|macOS|Linux|\S+) /);
  assert.equal(d.versioni, prima);
  assert.equal(globalThis.SN_RIGA_VERSIONI.leggi(d.testo), d.versioni, 'la riga composta ha la forma che la regola condivisa riconosce');
  assert.match(d.testo, /Errori recenti del processo principale \(1, dal più vecchio\):\n\S+Z \[Filo\] scrittura fallita: Error: EACCES/);
  assert.match(d.testo, /Errori recenti della pagina \(1, dal più vecchio\):\n\S+Z Uncaught TypeError: x is undefined \(https:\/\/sito\.example\/app\.js:12\)/);
  assert.doesNotMatch(d.testo, /un'altra scheda/);
  assert.equal(d.errori, 2);
});

test('senza pagina solo il main; senza errori lo dice', async () => {
  D.azzera();
  const d = await D.componi();
  assert.match(d.testo, /Errori recenti del processo principale: nessuno\./);
  assert.doesNotMatch(d.testo, /della pagina/);
  assert.equal(d.errori, 0);
});

test('quindici per lato, i più vecchi contati; uno lungo tagliato col suo conto; uno ripetuto è una voce sola', async () => {
  D.azzera();
  for (let i = 0; i < D.MAX_ERRORI + 4; i++) D.erroreDelPrincipale(`errore numero ${i}`);
  D.erroreDelPrincipale('x'.repeat(2000));
  D.erroreDelPrincipale('sempre lo stesso');
  D.erroreDelPrincipale('sempre lo stesso');
  D.erroreDelPrincipale('sempre lo stesso');
  const d = await D.componi();
  const righe = d.testo.split('\n').filter((r) => /^\d{4}-/.test(r));
  assert.equal(righe.length, D.MAX_ERRORI);
  assert.match(d.testo, /\(e 6 più vecchi, non allegati\)/);
  assert.doesNotMatch(d.testo, /errore numero 5\b/);
  assert.match(d.testo, /errore numero 18/);
  assert.match(d.testo, new RegExp(`x{${D.MAX_CARATTERI}}… \\[tagliato: 2000 caratteri in tutto\\]`));
  assert.match(d.testo, /\(×3\) sempre lo stesso/);
});

test('i segreti custoditi e le chiavi non partono: escono oscurati', async () => {
  D.azzera();
  D.erroreDelPrincipale(`login fallito con password ${SEGRETO}`);
  // Composta qui: scritta per intero, la protezione dei push di GitHub la prende per una chiave vera.
  const finta = ['sk', 'or', 'v1', '9f3a'.repeat(16)].join('-');
  D.erroreDelPrincipale(`richiesta rifiutata, chiave ${finta}`);
  const d = await D.componi();
  assert.doesNotMatch(d.testo, new RegExp(SEGRETO));
  assert.doesNotMatch(d.testo, /(9f3a){8}/);
  assert.match(d.testo, /login fallito con password/);
});

test('se la pulizia non riesce gli errori restano a casa, e il testo lo dice', async () => {
  D.azzera();
  D.erroreDelPrincipale('un errore qualunque');
  const d = await D.componi({}, { pulisci: async () => { throw new Error('thread fermo'); } });
  assert.doesNotMatch(d.testo, /un errore qualunque/);
  assert.match(d.testo, /Errori non allegati: non sono riuscito a toglierne i dati riservati \(thread fermo\)/);
  assert.match(d.testo, /^Filo /);
});

test('installa: console.error e le promesse rifiutate senza gestione finiscono nel registro', async () => {
  D.azzera();
  const prima = console.error;
  const scritti = [];
  console.error = (...a) => { scritti.push(a); };
  try {
    const primaDi = process.listeners('unhandledRejection').length;
    D.installa();
    console.error('[Filo] qualcosa non va', 42);
    // L'ascoltatore si chiama a mano: l'evento vero lo prende anche il runner delle prove, come errore suo.
    process.listeners('unhandledRejection').slice(primaDi).forEach((f) => f(new Error('promessa persa'), Promise.resolve()));
    const d = await D.componi();
    assert.match(d.testo, /\[Filo\] qualcosa non va 42/);
    assert.match(d.testo, /Promessa rifiutata senza gestione: Error: promessa persa/);
    assert.equal(scritti.length, 1, 'l’errore si scrive ancora dove si scriveva');
    assert.equal(globalThis.SN_FEEDBACK_DIAGNOSI, D);
  } finally { console.error = prima; }
});

// Firestore finto: `rifiuta(campi)` → true risponde 403 come le regole che non conoscono il campo.
function reteFinta(rifiuta = () => false) {
  const scritture = [];
  const prev = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('/counters/')) {
      if (opts && opts.method === 'PATCH') return { ok: true, status: 200, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ fields: { value: { integerValue: '5' } }, updateTime: '2026-11-01T00:00:00Z' }) };
    }
    const campi = JSON.parse(opts.body).writes[0].update.fields;
    scritture.push(campi);
    if (rifiuta(campi)) return { ok: false, status: 403, text: async () => 'PERMISSION_DENIED' };
    return { ok: true, status: 200, json: async () => ({ writeResults: [{}] }) };
  };
  return { scritture, restore() { globalThis.fetch = prev; } };
}

test('submit: la diagnosi parte cifrata verso l’owner; chi non la porta (chat, segnalazione automatica) parte con le sole versioni', async () => {
  const r = reteFinta();
  const cifra = C.encryptForOwner;
  const inChiaro = [];
  C.encryptForOwner = async (t, ...resto) => { inChiaro.push(String(t)); return cifra.call(C, t, ...resto); };
  try {
    await FB.submit({ text: 'non va', diagnosi: 'Filo 9.9.9 · Electron 1 · Linux', submissionId: 'diagnosi-data-aaaaaaaa' });
    const cifrata = r.scritture[0].diagnosi.stringValue;
    assert.ok(C.isEncrypted(cifrata), 'la diagnosi non parte in chiaro');
    assert.doesNotMatch(JSON.stringify(r.scritture[0]), /9\.9\.9/);

    globalThis.SN_FEEDBACK_DIAGNOSI = D;
    D.azzera();
    D.erroreDelPrincipale('[tab:abc123] did-fail-load -102 ERR_CONNECTION_REFUSED https://clinica.example/cartella?paziente=Rossi');
    inChiaro.length = 0;
    await FB.submit({ text: 'dalla chat', submissionId: 'diagnosi-chat-aaaaaaaa' });
    assert.ok(C.isEncrypted(r.scritture[1].diagnosi.stringValue), 'senza diagnosi nel payload le versioni le mette il main');
    const partita = inChiaro.find((t) => /^Filo /.test(t));
    assert.equal(partita, D.versioni(), 'parte la sola riga delle versioni');
    assert.doesNotMatch(inChiaro.join('\n'), /clinica\.example/, 'gli errori, con gli indirizzi delle pagine, restano a casa');
  } finally { r.restore(); C.encryptForOwner = cifra; }
});

test('submit: con le regole che non conoscono la diagnosi il feedback parte senza, col resto intatto', async () => {
  const r = reteFinta((campi) => 'diagnosi' in campi);
  try {
    const out = await FB.submit({ text: 'regole vecchie', name: 'titolo', diagnosi: 'Filo 1', submissionId: 'diagnosi-403-aaaaaaaa' });
    assert.ok(out.id);
    assert.equal(r.scritture.length, 2);
    const ultima = r.scritture[1];
    assert.ok(!('diagnosi' in ultima));
    assert.equal(ultima.name.stringValue, 'titolo', 'si toglie solo la diagnosi, non il titolo');
    assert.ok(ultima.seq, 'né il numero');
  } finally { r.restore(); }
});
