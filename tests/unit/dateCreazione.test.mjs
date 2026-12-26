// Le date di creazione prima del trasloco del database (#1764): un import riscrive la createTime di Google, quindi la
// data sta in un campo, lo script la scrive dove manca, e nessun lettore torna a chiederla a Google.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { conFreno } from '../../scripts/lib/freno-letture.mjs';
import { dataDaScrivere, leggiArgomenti, main, statoData } from '../../scripts/scrivi-date-creazione.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RADICE = 'projects/filo-prova/databases/(default)/documents';
const BASE_ARG = ['--progetto', 'filo-prova'];
const ts = (iso) => ({ timestampValue: iso });

function database(voci) {
  const docs = new Map(voci.map(([nome, nato, fields]) => [`${RADICE}/${nome}`, { name: `${RADICE}/${nome}`, createTime: nato, updateTime: nato, fields }]));
  const scritture = [];
  const db = {
    docs,
    scritture,
    campo: (nome) => docs.get(`${RADICE}/${nome}`).fields.createdAt,
    primaDiScrivere: () => {},
    fetchImpl: conFreno(async (url, init) => {
      const risposta = (x) => ({ ok: true, status: 200, json: async () => x, text: async () => JSON.stringify(x) });
      const corpo = JSON.parse(init.body);
      if (/:batchWrite$/.test(decodeURIComponent(String(url)))) {
        db.primaDiScrivere();
        return risposta({
          writeResults: corpo.writes.map(() => ({})),
          status: corpo.writes.map((w) => {
            const d = docs.get(w.update.name);
            if (!d || d.updateTime !== w.currentDocument.updateTime) return { code: 9, message: 'the stored version does not match' };
            scritture.push(w);
            for (const k of w.updateMask.fieldPaths) d.fields[k] = w.update.fields[k];
            for (const t of w.updateTransforms || []) d.fields[t.fieldPath] = ts('2026-12-24T00:00:00Z');
            d.updateTime = `scritto-${scritture.length}`;
            return {};
          }),
        });
      }
      const sq = corpo.structuredQuery;
      const da = sq.where.compositeFilter.filters[0].fieldFilter.value.referenceValue.replace(/[^/]+$/, '');
      const dopo = sq.startAt ? sq.startAt.values[0].referenceValue : '';
      const righe = [...docs.values()].filter((d) => d.name.startsWith(da) && d.name > dopo)
        .sort((a, b) => (a.name < b.name ? -1 : 1)).slice(0, sq.limit)
        .map((d) => ({ document: { ...d, fields: Object.fromEntries(sq.select.fields.map((f) => [f.fieldPath, d.fields[f.fieldPath]]).filter(([, v]) => v)) } }));
      return risposta(righe.length ? righe : [{ readTime: 't' }]);
    }),
  };
  return db;
}

async function lancia(db, argv = [], altro = {}) {
  const righe = [];
  const code = await main([...BASE_ARG, ...argv], { out: (r) => righe.push(r), env: {}, fetchImpl: db.fetchImpl, token: async () => 't', attendi: async () => {}, quanti: 2, ...altro });
  return { code, testo: righe.join('\n') };
}

const NATO = '2026-06-01T10:11:12.123456Z';
const diProva = () => database([
  ['feedback/a', NATO, { seq: { integerValue: '7' } }],
  ['feedback/b', NATO, { createdAt: { nullValue: null } }],
  ['feedback/c', NATO, { createdAt: { stringValue: '' } }],
  ['feedback/d', NATO, { createdAt: ts('2026-06-01T10:11:12Z') }],
  ['feedback/e', NATO, { createdAt: { stringValue: '2026-06-01T10:11:12.000Z' } }],
  ['feedback/f', NATO, { createdAt: ts('2026-06-01T10:11:12Z') }],
  ['feedback/a/note/1', NATO, {}],
  ['paths/x.it/entries/1', NATO, {}],
  ['paths/x.it/entries/2', NATO, { createdAt: ts('2026-06-01T00:00:00Z') }],
]);

test('a secco mostra e non scrive; con --scrivi la data va dove manca, e il secondo giro non trova niente', async () => {
  const db = diProva();
  const secco = await lancia(db);
  assert.equal(secco.code, 0);
  assert.match(secco.testo, /4 senza data di creazione/);
  assert.ok(secco.testo.includes(`#7 (feedback/a) → ${NATO}`), secco.testo);
  assert.equal(db.scritture.length, 0);
  assert.equal((await lancia(db, ['--scrivi', '--dry-run'])).code, 0);
  assert.equal(db.scritture.length, 0, '--dry-run vince su --scrivi');

  const vero = await lancia(db, ['--scrivi']);
  assert.equal(vero.code, 0, vero.testo);
  assert.match(vero.testo, /Scritte 4 date su 4/);
  for (const id of ['a', 'b', 'c']) {
    assert.deepEqual(db.campo(`feedback/${id}`), ts(NATO), 'la data di un feedback è quella esatta');
  }
  for (const w of db.scritture) {
    assert.deepEqual(w.updateMask, { fieldPaths: ['createdAt'] });
    assert.equal(w.updateTransforms, undefined, 'la data di nascita non è una modifica: niente firma su updatedAt (#2825)');
  }
  assert.deepEqual(db.campo('paths/x.it/entries/1'), ts('2026-06-01T00:00:00Z'), 'quella di un percorso è solo il giorno');
  assert.deepEqual(db.campo('feedback/e'), { stringValue: '2026-06-01T10:11:12.000Z' }, 'una data che c\'è non si tocca');
  assert.equal(db.campo('feedback/a/note/1'), undefined);

  const dopo = await lancia(db, ['--scrivi']);
  assert.equal(dopo.code, 0);
  assert.match(dopo.testo, /Niente da scrivere/);
  assert.equal(db.scritture.length, 4);
});

test('dice i documenti di ogni raccolta: da toccare a secco, toccati quando scrive, zero alla seconda corsa', async () => {
  const db = diProva();
  assert.match((await lancia(db)).testo, /^feedback: 3 da toccare, su 6 documenti\npaths: 1 da toccare, su 2 documenti$/m);
  db.primaDiScrivere = () => { db.docs.get(`${RADICE}/feedback/a`).updateTime = 'altro'; };
  assert.match((await lancia(db, ['--scrivi'])).testo, /^feedback: 2 toccati, su 6 documenti\npaths: 1 toccati, su 2 documenti$/m, 'una scrittura rifiutata non conta');
  db.primaDiScrivere = () => {};
  assert.match((await lancia(db, ['--scrivi'])).testo, /^feedback: 1 toccati, su 6 documenti\npaths: 0 toccati, su 2 documenti$/m);
  assert.match((await lancia(db, ['--scrivi'])).testo, /^feedback: 0 toccati, su 6 documenti\npaths: 0 toccati, su 2 documenti$/m);
});

test('scrive a blocchi, e nessun documento resta fuori', async () => {
  const db = database([
    ...Array.from({ length: 450 }, (_, i) => [`feedback/f${String(i).padStart(4, '0')}`, NATO, {}]),
    ['feedback/z', NATO, { createdAt: ts(NATO) }],
  ]);
  let blocchi = 0;
  db.primaDiScrivere = () => { blocchi += 1; };
  const r = await lancia(db, ['--scrivi'], { quanti: 100 });
  assert.equal(r.code, 0, r.testo);
  assert.ok(blocchi > 1, 'Google rifiuta un blocco troppo grosso');
  assert.match(r.testo, /^feedback: 450 toccati, su 451 documenti$/m);
  assert.deepEqual([...db.docs.values()].filter((d) => !d.fields.createdAt), []);
});

test('dopo un import si rifiuta: la data di Google è quella dell\'import', async () => {
  const importato = '2027-01-10T03:00:00Z';
  const db = diProva();
  for (const d of db.docs.values()) d.createTime = importato;
  const r = await lancia(db, ['--scrivi']);
  assert.equal(r.code, 1);
  assert.match(r.testo, /RIFIUTATO, non ho scritto niente: .*import/);
  assert.equal(db.scritture.length, 0);
  const senza = database([['feedback/a', NATO, {}]]);
  assert.equal((await lancia(senza, ['--scrivi'])).code, 1, 'senza una data di confronto non si sa');
  assert.equal(senza.scritture.length, 0);
});

test('una data illeggibile si dice e non si tocca, e un documento cambiato nel frattempo non si riscrive', async () => {
  const db = diProva();
  db.docs.get(`${RADICE}/feedback/b`).fields.createdAt = { stringValue: 'ieri' };
  db.primaDiScrivere = () => { db.docs.get(`${RADICE}/feedback/a`).updateTime = 'altro'; };
  const r = await lancia(db, ['--scrivi']);
  assert.equal(r.code, 1, 'qualcosa resta senza data: non è un verde');
  assert.match(r.testo, /feedback\/b: .*ieri.* non è una data/);
  assert.match(r.testo, /#7 \(feedback\/a\): non scritta/);
  assert.deepEqual(db.campo('feedback/b'), { stringValue: 'ieri' });
  assert.equal(db.campo('feedback/a'), undefined);
  assert.deepEqual(db.campo('feedback/c'), ts(NATO), 'gli altri dello stesso blocco si scrivono lo stesso');
});

test('la riga di comando: un\'opzione sbagliata o rimasta a npm non cambia il database in silenzio', () => {
  assert.match(leggiArgomenti(['--scirvi']).errore, /sconosciuta/);
  assert.match(leggiArgomenti(['scrivi']).errore, /senza i trattini/);
  assert.match(leggiArgomenti(['--progetto', 'X']).errore, /non è l'id di un progetto/);
  assert.match(leggiArgomenti(['copia-1'], { npm_config_database: 'true' }).errore, /--database/);
  assert.equal(leggiArgomenti(['--database=copia-1']).database, 'copia-1');
  const daNpm = leggiArgomenti([], { npm_config_scrivi: 'true', npm_config_database: 'copia-1' });
  assert.equal(daNpm.scrivi, true);
  assert.equal(daNpm.database, 'copia-1');
});

test('ogni forma di data scritta finora si riconosce', () => {
  const con = (createdAt) => statoData({ fields: createdAt ? { createdAt } : {} });
  assert.equal(con(null), 'manca');
  assert.equal(con({ integerValue: '0' }), 'manca');
  assert.equal(con({ integerValue: '1780000000000' }), 'ha');
  assert.equal(con({ mapValue: {} }), 'illeggibile');
  assert.equal(dataDaScrivere('paths', '2026-06-01T23:59:59.999999Z'), '2026-06-01T00:00:00Z');
});

test('la conversazione prende la data dal campo, mai dai metadati di Google', () => {
  const require = createRequire(import.meta.url);
  require(join(ROOT, 'src', 'shared', 'feedbackThread.js'));
  const TH = globalThis.SN_FEEDBACK_THREAD;
  assert.equal(TH.parse({ text: 'x', createdAt: NATO, _createTime: '2027-01-10T03:00:00Z' })[0].ts, NATO);
  assert.equal(TH.parse({ text: 'x', _createTime: '2027-01-10T03:00:00Z' })[0].ts, null);
});

// La gemella del server: functions/test/create-time.test.js.
const AMMESSI = new Set([
  'scripts/scrivi-date-creazione.mjs', // la legge dai documenti, e solo prima del trasloco
  'scripts/db-controlla.mjs', // legge quando è nato il database, non un documento: sceglie il conteggio preso prima del trasloco
]);
const CREATE_TIME = /create_?time/i;

function sorgenti(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return n === 'node_modules' ? [] : sorgenti(p);
    return /\.(?:js|mjs|cjs|html)$/.test(n) ? [p] : [];
  });
}

test('nessun lettore usa la createTime di Firestore: la data di creazione è il campo createdAt', () => {
  const file = ['src', 'scripts', 'site'].flatMap((d) => sorgenti(join(ROOT, d)));
  assert.ok(file.length > 200, 'la ricerca deve guardare i sorgenti veri');
  const fuori = file.map((f) => relative(ROOT, f).split('\\').join('/'))
    .filter((f) => !AMMESSI.has(f) && CREATE_TIME.test(readFileSync(join(ROOT, f), 'utf8')));
  assert.deepEqual(fuori, [], 'un import la riscrive con la sua ora (#1764): scrivi e leggi `createdAt`');
});
