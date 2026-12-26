// #2825 giro 7: i comandi del trasloco lanciati nell'ordine della guida (docs/trasloco-database.md). Google è finto.

import { test, expect } from '@playwright/test';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { main as interruttore } from '../../../scripts/db-manutenzione.mjs';
import { main as conta } from '../../../scripts/conta-documenti.mjs';

const risposta = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo, text: async () => JSON.stringify(corpo) });
const SENZA_DATABASE = { error: { status: 'NOT_FOUND', message: 'The database (default) does not exist for project filo-prova' } };

test('r1 accendi-nuovo lanciato prima della cancellazione, come dice la guida, chiude il database nuovo', async () => {
  // Il database vecchio c'è ancora per qualche giro (lo si cancella «poi»), sparisce, e rinasce vuoto.
  const VECCHIO = { nato: '2025-01-01T00:00:00Z', uid: 'vecchio', doc: { fields: { attivo: { booleanValue: true }, dal: { timestampValue: '2027-01-10T10:00:00Z' } } } };
  const NUOVO = { nato: '2027-01-10T11:00:00Z', uid: 'nuovo', doc: null };
  let attese = 0;
  const database = () => (attese < 3 ? VECCHIO : attese < 6 ? null : NUOVO);
  const codice = await interruttore(['accendi-nuovo', 'progetto=filo-prova'], {
    out: () => {}, err: () => {}, tokenAdmin: async () => 'a', tokenGcloud: async () => 'g',
    attendi: async () => { attese += 1; },
    fetchImpl: async (url, init = {}) => {
      const db = database();
      if (!db) return risposta(404, SENZA_DATABASE);
      if (!decodeURIComponent(url).includes('/documents')) return risposta(200, { uid: db.uid, createTime: db.nato, locationId: db === NUOVO ? 'eur3' : 'nam5' });
      if (init.method === 'PATCH') { db.doc = JSON.parse(init.body); return risposta(200, db.doc); }
      return db.doc ? risposta(200, db.doc) : risposta(404, { error: { status: 'NOT_FOUND', message: 'Document not found.' } });
    },
  });
  expect(codice).toBe(0);
  expect(NUOVO.doc?.fields.attivo.booleanValue, 'il database appena nato resta aperto').toBe(true);
});

test('r2 un secondo confronto dopo un import a metà continua a confrontare col conteggio di prima', async () => {
  const casa = cartellaTemporanea('giro7-conta-');
  const RADICE = 'projects/filo-prova/databases/(default)/documents';
  let feedback = 3;
  let ora = Date.parse('2027-01-10T10:20:00Z');
  const gira = async (...parole) => {
    const righe = [];
    ora += 60_000;
    const codice = await conta([...parole, '--progetto', 'filo-prova'], {
      out: (r) => righe.push(r), err: { write: () => {} }, casa, token: async () => 'g', attendi: async () => {}, ora: () => new Date(ora),
      fetchImpl: async (url, init) => {
        const u = decodeURIComponent(url);
        const corpo = JSON.parse(init.body);
        if (u.endsWith(':listCollectionIds')) return risposta(200, { collectionIds: ['feedback'] });
        if (u.endsWith(':batchGet')) return risposta(200, [{ found: { fields: { value: { integerValue: '2899' } } } }]);
        if (corpo.structuredQuery.startAt) return risposta(200, []);
        return risposta(200, Array.from({ length: feedback }, (_, i) => ({ document: { name: `${RADICE}/feedback/f${i}` } })));
      },
    });
    return { codice, testo: righe.join('\n') };
  };
  expect((await gira()).codice).toBe(0);
  feedback = 2;
  expect((await gira('--confronta')).testo).toContain('DIVERSO');
  // Niente è cambiato: rilanciarlo non può dire che torna tutto.
  const ancora = await gira('--confronta');
  expect(ancora.testo).not.toContain('UGUALE');
  expect(ancora.codice).toBe(1);
});
