// #3115: la lettura delle fotografie del giorno per le Statistiche feedback. Una query sola sulla raccolta del server,
// col gettone dell'owner, che alla pagina passa i soli campi noti; le regole la lasciano leggere solo all'owner e
// scrivere a nessun client.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'feedbackAndamento.js'));
const { crea } = require(join(ROOT, 'src', 'main', 'services', 'statisticheGiorni.js'));

const REST = () => ({ FIRESTORE_BASE: 'https://fs.example/documents', API_KEY: 'k' });
const fs = (v) => {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (v === null) return { nullValue: null };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fs(x)])) } };
};
const riga = (doc) => ({ document: { name: `x/${doc.giorno}`, fields: fs(doc).mapValue.fields } });

test('una query sola sulla raccolta del giorno, fra le due date, col gettone dell\'owner', async () => {
  const chiamate = [];
  const servizio = crea({
    rest: REST,
    fetch: async (url, opt) => {
      chiamate.push({ url, opt });
      return { ok: true, json: async () => [
        riga({ giorno: '2026-12-09', presoIl: 1, aperti: { perPriorita: { p3: 2, p0: 1 }, illeggibili: 0 }, fila: { accesa: false, inFila: null }, intruso: 'x' }),
        riga({ giorno: '2026-12-10', presoIl: 2, fermi: { domande: { n: 1, medianaOre: 2.5, massimaOre: 2.5 } } }),
        { readTime: 'x' },
      ] };
    },
  });
  const r = await servizio.leggi({ idToken: 'tok', dal: '2026-11-11', al: '2026-12-10' });
  assert.equal(chiamate.length, 1);
  assert.equal(chiamate[0].url, 'https://fs.example/documents:runQuery?key=k');
  assert.equal(chiamate[0].opt.headers.Authorization, 'Bearer tok');
  const q = JSON.parse(chiamate[0].opt.body).structuredQuery;
  assert.deepEqual(q.from, [{ collectionId: 'statistiche-giorni' }]);
  assert.deepEqual(q.where.compositeFilter.filters.map((f) => [f.fieldFilter.op, f.fieldFilter.value.stringValue]),
    [['GREATER_THAN_OR_EQUAL', '2026-11-11'], ['LESS_THAN_OR_EQUAL', '2026-12-10']]);
  assert.equal(q.limit, 30);
  assert.equal(r.letti, 2);
  assert.deepEqual(r.giorni.map((g) => g.giorno), ['2026-12-09', '2026-12-10']);
  assert.equal('intruso' in r.giorni[0], false, 'alla pagina solo i campi noti');
  assert.deepEqual(r.giorni[0].aperti.perPriorita, { p3: 2, p2: 0, p1: 0, p0: 1 });
  assert.equal(r.giorni[1].fermi.domande.medianaOre, 2.5);
});

test('un intervallo storto o oltre il tetto si rifiuta, e un errore del database arriva con il suo stato', async () => {
  let chiamate = 0;
  const servizio = crea({ rest: REST, fetch: async () => { chiamate += 1; return { ok: false, status: 403, json: async () => [{ error: { status: 'PERMISSION_DENIED' } }] }; } });
  await assert.rejects(servizio.leggi({ idToken: 't', dal: '2026-12-10', al: '2026-12-01' }), /non valido/);
  await assert.rejects(servizio.leggi({ idToken: 't', dal: '2020-01-01', al: '2026-12-10' }), /al più 1100/);
  await assert.rejects(servizio.leggi({ idToken: '', dal: '2026-12-01', al: '2026-12-10' }), /Sessione scaduta/);
  assert.equal(chiamate, 0);
  await assert.rejects(servizio.leggi({ idToken: 't', dal: '2026-12-01', al: '2026-12-10' }), /fotografie 403 PERMISSION_DENIED/);
});

test('le regole: la raccolta del giorno la legge solo l\'owner e non la scrive nessun client', () => {
  const rules = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
  const m = rules.match(/match \/statistiche-giorni\/\{giorno\} \{([\s\S]*?)\n {4}\}/);
  assert.ok(m, 'blocco della raccolta');
  const corpo = m[1].replace(/\/\/[^\n]*/g, '');
  assert.match(corpo, /allow read: if isAdmin\(\);/);
  assert.match(corpo, /allow write: if false;/);
  assert.equal((corpo.match(/allow /g) || []).length, 2);
});

test('il main la registra, solo per l\'owner, e carica la forma condivisa', () => {
  const indice = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'index.js'), 'utf8');
  assert.ok(indice.includes("require('./statistiche')"));
  const h = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'statistiche.js'), 'utf8');
  assert.match(h, /on\(MSG\.STATISTICHE_GIORNI_GET, soloFilo\(/);
  assert.match(h, /if \(!ctx\.isAdmin\(\)\) return \{ ok: false/);
  assert.ok(readFileSync(join(ROOT, 'src', 'main', 'services', 'loader.js'), 'utf8').includes("'feedbackAndamento.js'"));
});
