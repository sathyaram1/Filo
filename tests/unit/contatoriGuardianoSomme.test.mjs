// I quattro numeri di Gestione sul guardiano (#4508): con dati finti di due periodi, letti dal servizio vero sopra Firestore
// finto, devono essere quelli giusti, e un dato che nessuno ha mandato non è mai uno zero.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants', 'tasti', 'i18n', 'modelUsage', 'wallet', 'capabilities', 'actionLevels', 'autonomia', 'onboarding', 'cambi', 'contatoriGiornalieri', 'contatoriGuardiano']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
const Servizio = require(join(ROOT, 'src', 'main', 'services', 'contatori.js'));
const C = globalThis.SN_CONTATORI;
const G = globalThis.SN_CONTATORI_GUARDIANO;
const BASE = 'https://firestore.test/v1/projects/p/databases/(default)/documents';
const ADESSO = { dal: '2026-10-15', al: '2026-10-21' };
const volte = (n, fai) => { for (let i = 0; i < n; i++) fai(); };

function valoreFs(v) {
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'number') return { integerValue: String(v) };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(valoreFs) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valoreFs(x)])) } };
}

// Le ore di una copia, riempite con le registrazioni vere; il documento del guardiano c'è solo se ha qualcosa da dire.
function banco() {
  const per = { [C.COLLEZIONE]: [], [G.COLLEZIONE]: [] };
  let guasto = false;
  const s = Servizio.crea({
    storage: { getRaw: async (_k, d) => d, setRaw: async () => {} },
    impostazioni: async () => ({ contatori: { attivi: false } }), inIncognito: () => false, runNormale: (fn) => fn(), finestraNormale: () => true,
    adesso: () => 1, versione: () => '0.2.300', piattaforma: 'linux', esclusi: async () => [],
    rest: () => ({ FIRESTORE_BASE: BASE, API_KEY: 'K' }), idToken: async () => 't', log: () => {},
    fetch: async (_url, opt) => {
      const q = JSON.parse(opt.body).structuredQuery;
      const coll = q.from[0].collectionId;
      if (guasto && coll === G.COLLEZIONE) return { ok: false, status: 403, json: async () => [{ error: { status: 'PERMISSION_DENIED' } }] };
      const [dal, al] = q.where.compositeFilter.filters.map((f) => f.fieldFilter.value.stringValue);
      return { ok: true, status: 200, json: async () => per[coll].filter((d) => d.giorno >= dal && d.giorno <= al)
        .map((d, i) => ({ document: { name: `x/${coll}/${i}`, fields: valoreFs(d).mapValue.fields } })) };
    },
  });
  return {
    guasta: () => { guasto = true; },
    ora(i, giorno, fai, app = '0.2.300') {
      const ora = C.oraVuota();
      const info = (livello, costo) => ({ livello, costo, origine: 'chat', risposta: 'chiede' });
      fai({
        conferma: (tipo, esito, n = 1, livello = 'default', costo = '2') => volte(n, () => C.registraConferma(ora, tipo, { ...info(livello, costo), esito })),
        guardiano: (campo, tipo, voce, n = 1, costo = '2') => volte(n, () => G.registra(ora, campo, tipo, info('default', costo), voce)),
      });
      const base = { pseudonimo: `a${String(i).padStart(19, '0')}`, chiave: `${giorno}T09`, app, os: 'linux', dati: ora };
      per[C.COLLEZIONE].push(C.documento(base));
      const doc = G.documento(base);
      if (!G.senzaDati(doc)) { assert.equal(G.valida(doc).ok, true); per[G.COLLEZIONE].push(doc); }
    },
    leggi: (o = {}) => s.somme({ idToken: 't', ...ADESSO, ...o }),
  };
}
const coppia = ({ a, b }) => [a, b];

test('i quattro numeri di due periodi: domande al giorno, quante azioni chiedono, i sì e i blocchi smentiti', async () => {
  const b = banco();
  for (let i = 0; i < 6; i++) {
    // Ogni copia, due giorni: dieci azioni, quattro domande (due sì, un no, una lasciata lì), di cui una è un invio a costo 3.
    b.ora(i, '2026-10-15', (o) => {
      o.conferma('LEGGI_PAGINA', 'automatica', 6, 'default', '0');
      o.conferma('SALVA_LEZIONE', 'approvata', 1);
      o.conferma('ELIMINA_FILE', 'rifiutata', 1);
      o.conferma('ELIMINA_FILE', 'senza-risposta', 1);
      o.conferma('CLICCA', 'approvata', 1, 'default', '3');
      o.guardiano('giudizi', 'SALVA_LEZIONE', 'passa', 2);
      o.guardiano('giudizi', 'SALVA_LEZIONE', 'blocca', 2);
      o.guardiano('dopo_blocco', 'SALVA_LEZIONE', 'si');
    });
    b.ora(i, '2026-10-16', () => {});
    // Il periodo prima: una versione che il guardiano non lo mandava, due domande su quattro azioni, tutte sì.
    b.ora(i, '2026-10-10', (o) => { o.conferma('ELIMINA_FILE', 'automatica', 2); o.conferma('ELIMINA_FILE', 'approvata', 2); }, '0.2.200');
  }
  const { interruzioni: I, conferme } = await b.leggi();
  assert.deepEqual(I.periodoPrima, { dal: '2026-10-08', al: '2026-10-14' });
  assert.deepEqual(coppia(I.adesso.domande), [24, 12]);
  assert.deepEqual(coppia(I.adesso.domande.normale), [18, 12], 'a Normale, senza l’invio');
  assert.deepEqual(coppia(I.adesso.chiesto), [24, 60]);
  assert.deepEqual(coppia(I.adesso.chiesto.daDue), [24, 24]);
  assert.deepEqual(coppia(I.adesso.si), [12, 18], 'chi non risponde resta fuori');
  assert.deepEqual(coppia(I.adesso.blocchi), [6, 12]);
  assert.equal(I.adesso.blocchi.senza.sotto, true, 'nessuna copia ha detto no: la differenza lo direbbe');
  assert.deepEqual(coppia(I.prima.domande), [12, 6]);
  assert.deepEqual(coppia(I.prima.chiesto), [12, 24]);
  assert.deepEqual(coppia(I.prima.si), [12, 12]);
  assert.equal(I.prima.blocchi.vuoto, true, 'nessuno lo mandava: trattino, non zero');

  const riga = (id) => conferme.find((r) => r.id === id);
  const ricordo = riga('SALVA_LEZIONE');
  assert.equal(ricordo.etichetta, 'Salva un ricordo');
  assert.deepEqual([ricordo.celle.guardate.n, ricordo.celle.bloccate.n, ricordo.celle.smentite.n], [24, 12, 6]);
  assert.equal(riga('TIMER').celle.guardate, null, 'un timer il guardiano non lo giudica mai');
});

test('versioni mescolate, meno di cinque copie e una lettura del guardiano fallita si dicono, senza un numero inventato', async () => {
  const b = banco();
  for (let i = 0; i < 12; i++) {
    b.ora(i, '2026-10-15', (o) => { o.conferma('ELIMINA_FILE', 'approvata'); if (i < 5) o.guardiano('giudizi', 'ELIMINA_FILE', 'blocca'); if (i < 4) o.guardiano('dopo_blocco', 'ELIMINA_FILE', 'no'); },
      i < 5 ? '0.2.300' : '0.2.200');
  }
  const x = (await b.leggi()).interruzioni;
  assert.deepEqual([x.adesso.blocchi.copie.nuove.n, x.adesso.blocchi.copie.tutte.n], [5, 12]);
  assert.equal(x.adesso.blocchi.no.sotto, true);
  assert.equal(x.adesso.blocchi.sotto, true);
  assert.equal(x.prima.domande.vuoto, true);
  b.guasta();
  const g = (await b.leggi({ forza: true })).interruzioni;
  assert.match(g.guasto, /PERMISSION_DENIED/);
  assert.deepEqual(coppia(g.adesso.si), [12, 12], 'le domande si leggono lo stesso');
});
