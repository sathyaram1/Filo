// Gli strumenti del trasloco del database (#2825): l'interruttore della sola lettura, le date di creazione, il controllo
// dopo l'importazione. Google è un server finto in memoria; col motore vero: trasloco.motore-vero.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { conFreno } from '../../scripts/lib/freno-letture.mjs';
import { cartellaConteggi, nomeFile, FORMATO } from '../../scripts/conta-documenti.mjs';
import { leggiParole } from '../../scripts/lib/db-argomenti.mjs';
import * as interruttore from '../../scripts/db-manutenzione.mjs';
import { leggiArgomenti as argomentiDate } from '../../scripts/scrivi-date-creazione.mjs';
import * as controllo from '../../scripts/db-controlla.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const P = 'progetto=filo-prova';
const RADICE = 'projects/filo-prova/databases/(default)/documents';
const senzaAttese = async () => {};
const risposta = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });
const SENZA_DATABASE = { error: { status: 'NOT_FOUND', message: 'The database (default) does not exist for project filo-prova' } };

function uscita() {
  const righe = [];
  const avvisi = [];
  return { righe, avvisi, out: (r) => righe.push(String(r)), err: (r) => avvisi.push(String(r)) };
}

// ── L'interruttore ──────────────────────────────────────────────────────────
function mondoInterruttore({ doc = null, mancaPer = 0 } = {}) {
  const m = { doc, scritture: [], token: [], mancaPer };
  m.deps = (u, adesso = '2027-01-10T10:00:00.000Z') => ({
    ...u, attendi: senzaAttese, adesso: () => new Date(adesso),
    tokenAdmin: async () => { m.token.push('admin'); return 'admin'; },
    tokenGcloud: async () => { m.token.push('gcloud'); return 'gcloud'; },
    fetchImpl: async (url, init = {}) => {
      assert.ok(decodeURIComponent(url).endsWith(`${RADICE}/config/manutenzione`), url);
      if (m.mancaPer > 0) { m.mancaPer -= 1; return risposta(404, SENZA_DATABASE); }
      if (init.method === 'PATCH') { m.doc = JSON.parse(init.body); m.scritture.push(m.doc.fields); return risposta(200, m.doc); }
      return m.doc ? risposta(200, m.doc) : risposta(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
    },
  });
  return m;
}
const lancia = async (modulo, parole, mondo, ...altro) => {
  const u = uscita();
  return { codice: await modulo.main([...parole, P], mondo.deps(u, ...altro)), testo: u.righe.join('\n'), avvisi: u.avvisi.join('\n'), righe: u.righe };
};

test('accendi scrive attivo e da quando, spegni lo rimette a posto, col token admin', async () => {
  const m = mondoInterruttore();
  assert.match((await lancia(interruttore, ['stato'], m)).testo, /spenta/);
  assert.deepEqual(m.token, [], 'lo stato si legge senza credenziali');
  const a = await lancia(interruttore, ['accendi'], m);
  assert.equal(a.codice, 0);
  assert.match(a.testo, /ACCESA/);
  assert.match(a.testo, /i conteggi e l'esportazione si lanciano da lì/);
  assert.deepEqual(m.scritture, [{ attivo: { booleanValue: true }, dal: { timestampValue: '2027-01-10T10:00:00.000Z' } }]);
  // Riaccenderla sposterebbe l'ora da cui i trigger smettono.
  assert.match((await lancia(interruttore, ['accendi'], m, '2027-01-10T10:30:00.000Z')).testo, /Era già accesa/);
  assert.equal(m.scritture.length, 1);
  const s = await lancia(interruttore, ['spegni'], m, '2027-01-10T11:00:00.000Z');
  assert.match(s.testo, /SPENTA/);
  assert.equal(m.doc.fields.attivo.booleanValue, false);
  assert.deepEqual([...new Set(m.token)], ['admin']);
});

test('accendi-nuovo aspetta che il database nasca e scrive con gcloud, con una data che ferma subito i trigger', async () => {
  const m = mondoInterruttore({ mancaPer: 4 });
  const r = await lancia(interruttore, ['accendi-nuovo'], m);
  assert.equal(r.codice, 0, r.avvisi);
  assert.equal(m.scritture.length, 1);
  assert.equal(m.scritture[0].attivo.booleanValue, true);
  assert.equal(m.scritture[0].dal.timestampValue, '2027-01-10T09:00:00.000Z');
  assert.deepEqual(m.token, ['gcloud']);
});

test('senza database lo stato lo dice, e accendi non finge', async () => {
  const m = mondoInterruttore({ mancaPer: 2 });
  const s = await lancia(interruttore, ['stato'], m);
  assert.equal(s.codice, 0);
  assert.match(s.testo, /non c'è: per il server e per l'app è manutenzione/);
  assert.equal((await lancia(interruttore, ['accendi'], m)).codice, 1);
  assert.equal(m.scritture.length, 0);
});

test('l’interruttore scrive il documento e i soli campi che le regole conoscono, e dice le ore coi tempi del server', async () => {
  const R = globalThis.SN_MANUTENZIONE_REGOLE;
  const regole = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
  assert.match(regole, new RegExp(`match /${R.DOCUMENTO} \\{[\\s\\S]{0,200}hasOnly\\(\\['attivo', 'dal'\\]\\)`));
  const dal = '2027-01-10T10:00:00.000Z';
  const alle = (min) => new Date(Date.parse(dal) + min * 60_000).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const righe = interruttore.righeAccesa(dal);
  assert.ok(righe[1].includes(`fino alle ${alle(R.CODA_TRIGGER_MIN)}`), righe[1]);
  assert.ok(righe[2].includes(`dalle ${alle(R.FERMO_MIN)}`), righe[2]);
  assert.ok(R.FERMO_MIN >= R.CODA_TRIGGER_MIN + 9, 'dopo la coda serve il tempo di una funzione già partita');
});

test('le regole della manutenzione stanno in un modulo solo, che incorpora anche il server', () => {
  const colpevoli = [];
  const guarda = (dir) => {
    for (const v of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const f = `${dir}/${v.name}`;
      if (v.isDirectory()) { if (v.name !== 'node_modules') guarda(f); continue; }
      if (!/\.(js|mjs)$/.test(v.name) || f === 'src/shared/manutenzioneRegole.js') continue;
      const testo = readFileSync(join(ROOT, f), 'utf8');
      if (testo.includes(globalThis.SN_MANUTENZIONE_REGOLE.FRASE) || /\}does not exist|['"]config\/manutenzione['"]/.test(testo)) colpevoli.push(f);
    }
  };
  guarda('src');
  guarda('scripts');
  assert.deepEqual(colpevoli, []);
});

test('una parola sbagliata si rifiuta prima della rete', () => {
  assert.match(leggiParole(['accendo'], { parole: ['accendi'], uso: 'Uso' }).errore, /«accendo» non vale/);
  assert.match(leggiParole(['progetto=X'], {}).errore, /non è l'id di un progetto/);
  assert.match(leggiParole(['database='], {}).errore, /vuole un valore/);
  assert.match(leggiParole(['a.json'], {}).errore, /non vale/);
  assert.equal(leggiParole(['a.json', 'database=copia-1'], { file: true }).file, 'a.json');
});

// ── Le date ─────────────────────────────────────────────────────────────────
function mondoDate(docs, { rifiuta = () => null } = {}) {
  const m = { docs, scritture: [], blocchi: 0 };
  const nomi = () => Object.keys(m.docs).sort();
  m.deps = (u) => ({
    ...u, attendi: senzaAttese, token: async () => 'g', pagina: 3,
    fetchImpl: conFreno(async (url, init) => {
      const corpo = JSON.parse(init.body);
      const via = decodeURIComponent(url).split(':').pop();
      if (via === 'runQuery') {
        const q = corpo.structuredQuery;
        assert.deepEqual(q.select, { fields: [{ fieldPath: 'createdAt' }] });
        const dopo = q.startAt ? q.startAt.values[0].referenceValue.slice(RADICE.length + 1) : '';
        const suoi = nomi().filter((n) => { const p = n.split('/'); return p[p.length - 2] === q.from[0].collectionId && (q.from[0].allDescendants || p.length === 2) && n > dopo; }).slice(0, q.limit);
        return risposta(200, suoi.length ? suoi.map((n) => ({ document: { name: `${RADICE}/${n}`, fields: m.docs[n].createdAt === undefined ? {} : { createdAt: m.docs[n].createdAt }, createTime: m.docs[n].nato } })) : [{ readTime: 't' }]);
      }
      assert.equal(via, 'batchWrite');
      m.blocchi += 1;
      return risposta(200, {
        status: corpo.writes.map((w) => {
          const n = w.update.name.slice(RADICE.length + 1);
          const no = rifiuta(n);
          if (no) return no;
          m.scritture.push(w);
          m.docs[n].createdAt = w.update.fields.createdAt;
          return {};
        }),
      });
    }),
  });
  return m;
}
const NATO = '2026-10-02T09:41:12.123456Z';
const DOCUMENTI = () => ({
  'feedback/a': { nato: NATO }, 'feedback/b': { nato: NATO, createdAt: { timestampValue: '2026-01-01T00:00:00Z' } },
  'feedback/c': { nato: NATO, createdAt: { nullValue: null } }, 'feedback/d': { nato: NATO, createdAt: { stringValue: '2026-01-01' } },
  'feedback/e': { nato: NATO },
  'paths/x.com/entries/1': { nato: NATO }, 'paths/y.com/entries/2': { nato: NATO, createdAt: { timestampValue: '2026-01-01T00:00:00Z' } },
  'altro/x/entries/3': { nato: NATO },
});

test('le date: a secco conta e non scrive, poi scrive solo dove manca, e alla seconda corsa zero', async () => {
  const m = mondoDate(DOCUMENTI());
  const secco = await lancia(date, [], m);
  assert.deepEqual(secco.righe.slice(0, 2), ['feedback: 3 da toccare, su 5 documenti', 'paths/*/entries: 1 da toccare, su 2 documenti']);
  assert.match(secco.testo, /niente scritto/);
  assert.equal(m.blocchi, 0);

  const vero = await lancia(date, ['scrivi'], m);
  assert.equal(vero.codice, 0);
  assert.deepEqual(vero.righe, ['feedback: 3 toccati, su 5 documenti', 'paths/*/entries: 1 toccati, su 2 documenti']);
  assert.equal(m.docs['feedback/a'].createdAt.timestampValue, NATO, 'la data di Google, intera');
  assert.equal(m.docs['paths/x.com/entries/1'].createdAt.timestampValue, '2026-10-02T09:00:00.000Z', 'dei percorsi solo l’ora: il campo lo legge chiunque');
  assert.equal(m.docs['feedback/d'].createdAt.stringValue, '2026-01-01', 'una data in un’altra forma non si tocca');
  assert.equal(m.docs['altro/x/entries/3'].createdAt, undefined);
  for (const w of m.scritture) {
    assert.deepEqual(Object.keys(w.update.fields), ['createdAt'], 'niente updatedAt');
    assert.deepEqual(w.updateMask, { fieldPaths: ['createdAt'] });
    assert.deepEqual(w.currentDocument, { exists: true });
  }

  const due = await lancia(date, ['scrivi'], m);
  assert.deepEqual(due.righe, ['feedback: 0 toccati, su 5 documenti', 'paths/*/entries: 0 toccati, su 2 documenti']);
  assert.equal(m.scritture.length, 4);
});

test('le date: a blocchi, e un documento rifiutato si dice; uno cancellato intanto no', async () => {
  const docs = Object.fromEntries(Array.from({ length: date.BLOCCO + 5 }, (_, i) => [`feedback/f${String(i).padStart(4, '0')}`, { nato: NATO }]));
  const m = mondoDate(docs, { rifiuta: (n) => (n.endsWith('0001') ? { code: 5, message: 'non c’è' } : n.endsWith('0002') ? { code: 13, message: 'guasto finto' } : null) });
  const r = await lancia(date, ['scrivi'], m);
  assert.equal(m.blocchi, 2);
  assert.equal(r.codice, 1);
  assert.equal(r.righe[0], `feedback: ${date.BLOCCO + 3} toccati, su ${date.BLOCCO + 5} documenti`);
  assert.match(r.avvisi, /feedback\/f0002: guasto finto/);
  assert.doesNotMatch(r.avvisi, /f0001/);
});

test('nessuno usa più la data di creazione di Google come riserva: l’importazione la rifà', () => {
  const colpevoli = [];
  const gira = (dir) => {
    for (const v of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
      const f = `${dir}/${v.name}`;
      if (v.isDirectory()) gira(f);
      else if (/\.(js|mjs)$/.test(v.name) && /createTime/.test(readFileSync(join(ROOT, f), 'utf8'))) colpevoli.push(f);
    }
  };
  gira('src');
  assert.deepEqual(colpevoli, [], 'si legge `createdAt`, il campo scritto nel documento');
});

// ── Il controllo dopo l'importazione ────────────────────────────────────────
const NATA = '2027-01-10T11:00:00Z';
const REGOLE = 'rules_version = "2";\n';
const INDICI = { indexes: [
  { collectionGroup: 'feedback', queryScope: 'COLLECTION', fields: [{ fieldPath: 'clientId', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'ASCENDING' }] },
  { collectionGroup: 'entries', queryScope: 'COLLECTION', fields: [{ fieldPath: 'success', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }] },
] };
const funzione = (nome, regione = 'eur3', state = 'ACTIVE') => ({
  name: `projects/filo-prova/locations/europe-west1/functions/${nome}`, state,
  eventTrigger: { eventType: 'google.cloud.firestore.document.v1.created', triggerRegion: regione, eventFilters: [{ attribute: 'database', value: '(default)' }] },
});

function mondoControllo(cambi = {}) {
  const casa = cartellaTemporanea('db-controlla-');
  mkdirSync(cartellaConteggi(casa), { recursive: true });
  const salva = (quando, n) => writeFileSync(join(cartellaConteggi(casa), nomeFile('filo-prova', '(default)', new Date(quando))),
    JSON.stringify({ formato: FORMATO, progetto: 'filo-prova', database: '(default)', contatoIl: quando, prossimoFeedback: n, raccolte: { a: 1 } }));
  salva('2027-01-10T10:20:00.000Z', 2900);
  salva('2027-01-10T12:00:00.000Z', 1); // preso dopo l'importazione: confrontarsi con questo direbbe sempre di sì
  const m = {
    regole: REGOLE, chiusoFuori: 403, contatore: 2899, trigger: true, casa,
    indici: INDICI.indexes.map((i, k) => ({ name: `projects/filo-prova/databases/(default)/collectionGroups/${i.collectionGroup}/indexes/${k}`, queryScope: i.queryScope, state: 'READY', fields: [...i.fields, { fieldPath: '__name__', order: 'ASCENDING' }] })),
    funzioni: [funzione('onProvaDatabase'), funzione('onFeedbackCreate'), { name: 'x/pacemaker', state: 'ACTIVE' }],
    prove: new Map(), cancellate: [], ...cambi,
  };
  m.deps = (u) => ({
    ...u, attendi: senzaAttese, token: async () => 'g', casa, idProva: () => 'prova-1',
    leggi: (n) => (n === 'firestore.rules' ? REGOLE.replace(/\n/g, '\r\n') : JSON.stringify(INDICI)),
    fetchImpl: async (indirizzo, init = {}) => {
      const url = decodeURIComponent(indirizzo);
      const con = !!(init.headers && init.headers.Authorization);
      if (/\/databases\/\(default\)$/.test(url)) return risposta(200, { locationId: 'eur3', createTime: NATA });
      if (url.endsWith('/releases/cloud.firestore')) return risposta(200, { rulesetName: 'projects/filo-prova/rulesets/r1' });
      if (url.endsWith('/rulesets/r1')) return risposta(200, { source: { files: [{ name: 'firestore.rules', content: m.regole }] } });
      if (!con && url.endsWith('/config/manutenzione')) return risposta(200, {});
      if (!con && url.endsWith('/config/secrets')) return risposta(m.chiusoFuori, {});
      if (url.includes('/collectionGroups/-/indexes')) return risposta(200, { indexes: m.indici });
      if (url.includes('/functions?')) {
        // Due pagine: chi legge solo la prima perde la metà dei trigger.
        return risposta(200, url.includes('pageToken') ? { functions: m.funzioni.slice(1) } : { functions: m.funzioni.slice(0, 1), nextPageToken: 'due' });
      }
      if (url.includes('/prove-servizio/')) {
        const id = url.split('/').pop();
        if (init.method === 'PATCH') { m.prove.set(id, { ...JSON.parse(init.body).fields, ...(m.trigger ? { vista: { timestampValue: NATA } } : {}) }); return risposta(200, {}); }
        if (init.method === 'DELETE') { m.prove.delete(id); m.cancellate.push(id); return risposta(200, {}); }
        return risposta(200, { fields: m.prove.get(id) });
      }
      if (url.endsWith(':batchGet')) return risposta(200, [m.contatore === null ? { missing: 'x' } : { found: { fields: { value: { integerValue: String(m.contatore) } } } }]);
      throw new Error(`richiesta non prevista: ${url}`);
    },
  });
  return m;
}

test('controllo: tutto agganciato al database nuovo, la prova scatta e il documento di prova sparisce', async () => {
  const m = mondoControllo();
  const r = await lancia(controllo, [], m);
  assert.equal(r.codice, 0, `${r.testo}\n${r.avvisi}`);
  assert.match(r.testo, /eur3/);
  assert.match(r.testo, /ok {2}indici: 2 pronti su 2/);
  assert.match(r.testo, /ok {2}trigger: 2 su 2 ascoltano questo database/);
  assert.match(r.testo, /il prossimo feedback è #2900, era #2900/);
  assert.deepEqual(m.cancellate, ['prova-1']);
  assert.equal(r.righe.filter((x) => x.startsWith('ok ')).length, 7);
});

test('controllo: ogni pezzo fuori posto si dice per nome, e gli altri si guardano lo stesso', async () => {
  const casi = [
    [{ regole: 'altre' }, /NO {2}regole: quelle pubblicate/],
    [{ chiusoFuori: 200 }, /NO {2}regole: un documento riservato/],
    [{ funzioni: [funzione('onProvaDatabase'), funzione('onFeedbackCreate', 'nam5')] }, /onFeedbackCreate ascolta nam5, il database sta in eur3/],
    [{ funzioni: [funzione('onProvaDatabase'), funzione('onFeedbackCreate', 'eur3', 'FAILED')] }, /onFeedbackCreate è FAILED/],
    [{ funzioni: [funzione('onFeedbackCreate')] }, /NO {2}trigger: onProvaDatabase non è pubblicato/],
    [{ trigger: false }, /NO {2}trigger: la scrittura di prova non ha fatto scattare niente/],
    [{ contatore: 0 }, /NO {2}contatore: il prossimo feedback è #1, era #2900/],
    [{ contatore: null }, /NO {2}contatore: il prossimo feedback è –, era #2900/],
  ];
  for (const [cambi, atteso] of casi) {
    const m = mondoControllo(cambi);
    const r = await lancia(controllo, [], m);
    assert.equal(r.codice, 1, r.testo);
    assert.match(r.testo, atteso);
    assert.match(r.testo, /contatore:/, 'gli altri controlli si fanno lo stesso');
    assert.equal(m.prove.size, 0, 'il documento di prova non resta');
  }
  const m = mondoControllo();
  m.indici[1].state = 'CREATING';
  const r = await lancia(controllo, [], m);
  assert.match(r.testo, /NO {2}indici: 1 pronti su 2/);
  assert.match(r.testo, /entries \[COLLECTION\] success ASCENDING, createdAt DESCENDING: si sta costruendo/);
});

test('i comandi stanno in package.json e la guida li nomina', () => {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const guida = readFileSync(join(ROOT, 'docs', 'trasloco-database.md'), 'utf8');
  for (const [nome, file] of [['db:manutenzione', 'db-manutenzione'], ['db:date', 'scrivi-date-creazione'], ['db:conta', 'conta-documenti'], ['db:controlla', 'db-controlla'], ['privacy:europa', 'privacy-europa']]) {
    assert.equal(scripts[nome], `node scripts/${file}.mjs`);
    assert.match(guida, new RegExp(`npm run ${nome}`), nome);
  }
  const date = [...guida.matchAll(/`npm run (db:date\S*)(?: -- ([^`]*))?`/g)];
  assert.deepEqual(date.map((d) => d[1]), ['db:date', 'db:date'], 'un comando solo scrive le date');
  for (const [, , parole = ''] of date) assert.equal(argomentiDate(parole.split(' ').filter(Boolean)).errore, undefined, parole);
  assert.equal(argomentiDate(date[1][2].split(' ')).scrivi, true, 'le parole della guida scrivono davvero');
});
