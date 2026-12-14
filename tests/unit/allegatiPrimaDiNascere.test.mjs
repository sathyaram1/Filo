// #3137: feedback:apri carica tutti gli allegati prima di creare il feedback; un guasto di rete si riprova, e un allegato
// che dopo i tentativi manca non fa nascere niente. Rete finta: il deposito e Firestore non si toccano.

import '../helpers/senzaSessione.mjs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const S = await import('../../scripts/claude-feedback.mjs');

let dir;
const veri = { pausa: S.caricamento.pausa, routine: S.ambiente.routine, cred: S.credenziale.ottieni, nascita: S.nascita.leggi };
before(() => {
  dir = cartellaTemporanea('allegati-3137-');
  writeFileSync(join(dir, 'spec.md'), '# la spec\n');
  writeFileSync(join(dir, 'log.txt'), 'righe del log\n');
  S.caricamento.pausa = async () => {};
  S.ambiente.routine = () => false;
  S.credenziale.ottieni = async () => ({ idToken: 'tok-finto' });
  S.nascita.leggi = async () => null;
});
after(() => {
  S.caricamento.pausa = veri.pausa;
  S.ambiente.routine = veri.routine;
  S.credenziale.ottieni = veri.cred;
  S.nascita.leggi = veri.nascita;
  togliCartella(dir);
});

/** Il deposito cade `cadute` volte per file (connessione chiusa dall'altra parte), poi risponde; Firestore accetta la create. */
async function conRete(cadute, fn) {
  const vero = globalThis.fetch;
  const tentativi = [];
  const create = [];
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    if (u.includes('firebasestorage.googleapis.com') && init.method === 'POST') {
      tentativi.push(u);
      if (tentativi.length % (cadute + 1) !== 0) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNRESET' } });
      return new Response(JSON.stringify({ downloadTokens: 'tok' }), { status: 200 });
    }
    if (/:commit\?/.test(u)) {
      create.push(JSON.parse(init.body).writes[0].update);
      return new Response(JSON.stringify({ writeResults: [{}] }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };
  const righe = { out: [], err: [] };
  const log = console.log;
  const err = console.error;
  const warn = console.warn;
  console.log = (...a) => righe.out.push(a.join(' '));
  console.error = (...a) => righe.err.push(a.join(' '));
  console.warn = () => {};
  try { return await fn({ tentativi, create, righe }); } finally {
    globalThis.fetch = vero;
    console.log = log; console.error = err; console.warn = warn;
  }
}

test('il deposito cade due volte per file e risponde alla terza: il feedback nasce con tutti gli allegati', async () => {
  await conRete(2, async ({ tentativi, create, righe }) => {
    const codice = await S.main(['Titolo', 'Testo', '--non-locale', '--allega', join(dir, 'spec.md'), '--allega', join(dir, 'log.txt')]);
    assert.equal(codice, S.EXIT.FATTO, righe.err.join('\n'));
    assert.equal(tentativi.length, 6, 'tre tentativi per ciascuno dei due file');
    assert.equal(create.length, 1, 'un feedback solo');
    const files = create[0].fields.files.arrayValue.values;
    assert.equal(files.length, 2, 'con tutti e due gli allegati');
    assert.match(righe.out.join('\n'), /Allegati caricati: 2/);
  });
});

test('il deposito cade sempre: nessun feedback creato, uscita diversa da 0, il nome del file nel messaggio', async () => {
  await conRete(Infinity, async ({ tentativi, create, righe }) => {
    const codice = await S.main(['Titolo', 'Testo', '--non-locale', '--allega', join(dir, 'spec.md')]);
    assert.notEqual(codice, S.EXIT.FATTO);
    assert.equal(codice, S.EXIT.IRRAGGIUNGIBILE, 'un guasto di rete: rilanciare ha senso');
    assert.equal(create.length, 0, 'nessun feedback nato a metà');
    assert.equal(tentativi.length, S.caricamento.tentativi);
    assert.match(righe.err.join('\n'), /spec\.md/);
    assert.match(righe.err.join('\n'), /Non ho aperto niente/);
  });
});

test('--sostituisce: controllato prima di aprire, ritirato solo dopo la nascita intera del nuovo', async () => {
  const vero = { ...S.sostituzione };
  const chiamate = [];
  S.sostituzione.prova = async (n) => { chiamate.push(`prova:${n}`); return { ok: true, id: 'idN', from: 'todo', dipendenti: [{ id: 'D', num: '12' }] }; };
  S.sostituzione.ritira = async (id, _t, nuovo) => { chiamate.push(`ritira:${id}:${nuovo.id}`); return { ok: true, nota: 'Ritirato dalla sessione che l\'ha aperto.', dipendenti: [{ id: 'D', num: '12' }] }; };
  try {
    await conRete(0, async ({ create, righe }) => {
      assert.equal(await S.main(['T', 'X', '--non-locale', '--sostituisce', '3070', '--allega', join(dir, 'spec.md')]), S.EXIT.FATTO, righe.err.join('\n'));
      assert.equal(create.length, 1);
      assert.match(righe.out.join('\n'), /#3070 ritirato/);
      assert.match(righe.out.join('\n'), /Passate al nuovo .* le attese di #12/);
    });
    assert.deepEqual(chiamate.map((c) => c.split(':')[0]), ['prova', 'ritira'], 'prima la prova, poi il ritiro');
    chiamate.length = 0;
    await conRete(Infinity, async ({ create }) => {
      assert.notEqual(await S.main(['T', 'X', '--non-locale', '--sostituisce', '3070', '--allega', join(dir, 'spec.md')]), S.EXIT.FATTO);
      assert.equal(create.length, 0);
    });
    assert.deepEqual(chiamate, ['prova:3070'], 'un nuovo nato a metà non ritira il vecchio');
    chiamate.length = 0;
    await conRete(0, async ({ create, righe }) => {
      assert.equal(await S.main(['T', 'X', '--non-locale', '--sostituisce', '3070', '--dry-run']), S.EXIT.FATTO);
      assert.equal(create.length, 0);
      assert.match(righe.out.join('\n'), /poi ritirerei #3070: todo → archived/);
      assert.match(righe.out.join('\n'), /Passerebbero al nuovo le attese di #12/);
    });
    S.sostituzione.prova = async () => ({ ok: false, motivo: 'l’ha aperto un’altra sessione: lo ritira solo quella' });
    await conRete(0, async ({ create, righe }) => {
      assert.equal(await S.main(['T', 'X', '--non-locale', '--sostituisce', '3070']), S.EXIT.RIFIUTATO);
      assert.equal(create.length, 0, 'un ritiro che non si può fare non apre il nuovo');
      assert.match(righe.err.join('\n'), /Non ho aperto niente/);
    });
  } finally { Object.assign(S.sostituzione, vero); }
});

test('un rifiuto del deposito non si riprova: un tentativo solo, e il feedback non nasce', async () => {
  const vero = globalThis.fetch;
  let caricamenti = 0;
  let creati = 0;
  globalThis.fetch = async (url, init = {}) => {
    if (String(url).includes('firebasestorage') && init.method === 'POST') { caricamenti += 1; return new Response('no', { status: 403 }); }
    if (/:commit\?/.test(String(url))) { creati += 1; return new Response('{}', { status: 200 }); }
    return new Response('{}', { status: 404 });
  };
  const warn = console.warn;
  console.warn = () => {};
  try {
    const r = await S.apri({ titolo: 'T', testo: 'X', idToken: 'tok', biglietto: { fp: 'a'.repeat(64), fiducia: 'fidato' }, allegati: [{ name: 'spec.md', type: 'text/markdown', dataUrl: 'data:text/markdown;base64,eA==' }] });
    assert.equal(r.ok, false);
    assert.equal(r.codice, S.EXIT.RIFIUTATO);
    assert.match(r.motivo, /spec\.md/);
  } finally { globalThis.fetch = vero; console.warn = warn; }
  assert.equal(caricamenti, 1);
  assert.equal(creati, 0);
});
