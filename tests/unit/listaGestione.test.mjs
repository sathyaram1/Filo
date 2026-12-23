// #2470: la Gestione all'apertura chiede i cambiati e il conto, non tutti i feedback; le schede pubbliche a delta.
// Le letture si contano su un Firestore finto. Regole in src/main/services/listaGestione.js. Senza rete.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { discoRighe } from '../helpers/discoRighe.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const LG = require(join(ROOT, 'src', 'main', 'services', 'listaGestione.js'));

const iso = (ms) => new Date(ms).toISOString();
const CAMPI = ['name', 'status', 'updatedAt'];

function mondo(n = 2000) {
  let ora = Date.parse('2026-11-14T08:00:00Z');
  const docs = new Map();
  for (let i = 0; i < n; i += 1) docs.set(`d${i}`, { _id: `d${i}`, name: `n${i}`, _updateTime: iso(ora - 86400e3), updatedAt: iso(ora - 86400e3) });
  const letture = { tutti: 0, documenti: 0, cambiati: 0, conti: 0 };
  const file = discoRighe(LG.daVecchio);
  const deps = {
    adesso: () => ora,
    leggiTutti: async ({ fields }) => {
      assert.deepEqual(fields, CAMPI);
      letture.tutti += 1; letture.documenti += docs.size;
      return { rows: [...docs.values()].map((d) => ({ ...d })), complete: true, readTime: iso(ora) };
    },
    leggiCambiati: async ({ since }) => {
      letture.cambiati += 1;
      const rows = [...docs.values()].filter((d) => d.updatedAt > since).map((d) => ({ ...d }));
      letture.documenti += Math.max(1, rows.length);
      return { rows, complete: true, readTime: iso(ora) };
    },
    conta: async () => { letture.conti += 1; letture.documenti += Math.ceil(docs.size / 1000); return docs.size; },
    get disco() { return file.disco; },
  };
  // Il riallineamento a versioni: id e `_updateTime` di tutti, poi i soli documenti diversi.
  const conVersioni = {
    ...deps,
    get disco() { return file.disco; },
    leggiVersioni: async () => {
      letture.versioni += 1;
      return { versions: [...docs.values()].map((d) => ({ _id: d._id, _updateTime: d._updateTime })), complete: true, readTime: iso(ora) };
    },
    leggiRighe: async (ids, { fields }) => {
      assert.deepEqual(fields, CAMPI);
      letture.righe += ids.length;
      return ids.filter((id) => docs.has(id)).map((id) => ({ ...docs.get(id) }));
    },
  };
  letture.versioni = 0;
  letture.righe = 0;
  return {
    deps, conVersioni, letture, docs,
    file,
    disco: () => file.testo(),
    scritture: () => file.scritture(),
    avanza: (ms) => { ora += ms; },
    scrivi: (id, extra = {}) => { ora += 1; docs.set(id, { ...(docs.get(id) || { _id: id }), ...extra, _updateTime: iso(ora), updatedAt: iso(ora) }); },
  };
}


test('la seconda apertura, anche dopo un riavvio, legge i soli cambiati più il conto', async () => {
  const m = mondo();
  const lista = LG.creaLista(m.deps);
  const prima = await lista.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(prima.rows.length, 2000);
  assert.equal(m.letture.tutti, 1);
  await m.file.scritto();
  assert.ok(m.disco(), 'la copia resta sul disco');

  m.avanza(3600e3);
  m.scrivi('d5', { name: 'cambiato' });
  m.scrivi('nuovo', { name: 'arrivato' });
  const prima2 = m.letture.documenti;
  // Un main nuovo (Filo riavviato) con lo stesso disco.
  const dopo = await LG.creaLista(m.deps).carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 1, 'nessuna lettura intera');
  assert.equal(dopo.rows.length, 2001);
  assert.equal(dopo.rows.find((r) => r._id === 'd5').name, 'cambiato');
  assert.ok(dopo.daCopia);
  assert.equal(dopo.pienoAt, prima.pienoAt, 'il riallineamento si conta dall\'ultima lettura intera');
  assert.ok(m.letture.documenti - prima2 <= 5, `letture all'apertura: ${m.letture.documenti - prima2}`);
});

test('senza le letture per versione: un conto che non torna, un\'altra persona, sei ore o un conto non letto rileggono tutto', async () => {
  const m = mondo(50);
  const lista = LG.creaLista(m.deps);
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  m.docs.delete('d7');
  const r = await lista.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 2);
  assert.ok(!r.rows.some((x) => x._id === 'd7'));

  await lista.carica({ chi: 'altro@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 3, 'la copia è di chi l\'ha letta');

  m.avanza(LG.PIENO_MS + 1);
  await lista.carica({ chi: 'altro@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 4);

  const rotto = LG.creaLista({ ...m.deps, conta: async () => { throw new Error('rete'); } });
  await rotto.carica({ chi: 'altro@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 5);
});

test('#3129: passate sei ore, o con un conto che non torna, si confrontano le versioni e si rileggono le sole righe diverse', async () => {
  const m = mondo(1500);
  const lista = LG.creaLista(m.conVersioni);
  const prima = await lista.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 1);

  m.avanza(LG.PIENO_MS + 1);
  m.scrivi('d10', { name: 'cambiato' });
  m.docs.delete('d20');
  m.scrivi('nuovo', { name: 'arrivato' });
  const r = await lista.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 1, 'niente lettura intera');
  assert.equal(m.letture.versioni, 1);
  assert.equal(m.letture.righe, 2, 'solo la cambiata e la nuova');
  assert.equal(r.rows.length, 1500);
  assert.equal(r.rows.find((x) => x._id === 'd10').name, 'cambiato');
  assert.ok(!r.rows.some((x) => x._id === 'd20'), 'la sparita esce');
  assert.ok(r.pienoAt > prima.pienoAt, 'il prossimo riallineamento si conta da qui');

  m.docs.delete('d30');
  const dopo = await lista.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 1, 'un conto che non torna non rilegge tutto');
  assert.equal(m.letture.versioni, 2);
  assert.ok(!dopo.rows.some((x) => x._id === 'd30'));

  const rotta = LG.creaLista({ ...m.conVersioni, leggiVersioni: async () => ({ versions: [], complete: false, readTime: '' }) });
  m.avanza(LG.PIENO_MS + 1);
  await rotta.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 2, 'versioni non lette per intero: si rilegge tutto');
});

test('#3129: un\'apertura senza cambi non riscrive il file della copia', async () => {
  const m = mondo(30);
  const lista = LG.creaLista(m.deps);
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  assert.equal(m.scritture(), 1);
  m.avanza(60e3);
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  assert.equal(m.scritture(), 1, 'niente di cambiato, niente scrittura');
  m.scrivi('d4', { name: 'nuovo nome' });
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  assert.equal(m.scritture(), 2);
});

test('#3413: un cambio aggiunge al file la sua riga, non riscrive le altre; una cancellazione resta dopo il riavvio', async () => {
  const m = mondo(1500);
  const lista = LG.creaLista(m.conVersioni);
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  const intero = m.file.byte();
  m.scrivi('d4', { name: 'nuovo nome' });
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  assert.ok(m.file.byte() - intero < 1000, `una riga cambiata ha scritto ${m.file.byte() - intero} byte su ${intero}`);
  m.docs.delete('d9');
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  assert.ok(m.file.byte() - intero < 2000);
  const { righe } = await m.file.riletto();
  assert.equal(righe.size, 1499);
  assert.equal(righe.get('d4').name, 'nuovo nome');
  assert.ok(!righe.has('d9'));
});

test('#3413: la copia di una versione prima si legge e si converte, senza rileggere i feedback', async () => {
  const m = mondo(20);
  const readTime = new Date(m.deps.adesso()).toISOString();
  writeFileSync(m.file.file, JSON.stringify({
    v: 1, chi: 'owner@x', campi: LG.firma(CAMPI), readTime, pienoAt: m.deps.adesso(), rows: [...m.docs.values()],
  }));
  const r = await LG.creaLista(m.deps).carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 0);
  assert.equal(r.rows.length, 20);
  await m.file.scritto();
  assert.equal(m.file.testo().split('\n').filter(Boolean).length, 21, 'una testa e una riga per feedback');
});

test('all\'uscita dall\'account la copia sparisce dal disco', async () => {
  const m = mondo(5);
  const lista = LG.creaLista(m.deps);
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  await m.file.scritto();
  assert.ok(m.disco());
  lista.dimentica();
  assert.equal(m.disco(), null);
  await lista.carica({ chi: 'owner@x', campi: CAMPI });
  assert.equal(m.letture.tutti, 2);
});

test('due aperture insieme pagano una lettura', async () => {
  const m = mondo(10);
  const lista = LG.creaLista(m.deps);
  await Promise.all([lista.carica({ chi: 'o', campi: CAMPI }), lista.carica({ chi: 'o', campi: CAMPI })]);
  assert.equal(m.letture.tutti, 1);
});

function schede(n = 1200) {
  let ora = Date.parse('2026-11-14T08:00:00Z');
  const carte = new Map();
  for (let i = 0; i < n; i += 1) carte.set(`c${i}`, { _id: `c${i}`, votes: {}, publishedAt: iso(ora - 86400e3 + i) });
  const letture = { tutte: 0, cambiate: 0, documenti: 0 };
  const deps = {
    adesso: () => ora,
    leggiTutte: async () => { letture.tutte += 1; letture.documenti += carte.size; return [...carte.values()].map((c) => ({ ...c })); },
    leggiCambiate: async ({ since }) => {
      letture.cambiate += 1;
      const rows = [...carte.values()].filter((c) => c.publishedAt > since).map((c) => ({ ...c }));
      letture.documenti += Math.max(1, rows.length);
      return { rows, complete: true };
    },
  };
  return { deps, letture, carte, avanza: (ms) => { ora += ms; }, pubblica: (id) => { ora += 1; carte.set(id, { _id: id, votes: { u: 1 }, publishedAt: iso(ora) }); } };
}

test('le schede: tutte una volta, poi le sole cambiate; le scritture del main aggiornano la copia', async () => {
  const s = schede();
  const file = discoRighe(LG.daVecchio);
  const S = LG.creaSchede({ ...s.deps, disco: file.disco });
  assert.equal((await S.tutte()).length, 1200);
  await file.scritto();
  const intero = file.byte();
  assert.equal((await S.tutte()).length, 1200);
  assert.equal(s.letture.tutte, 1, 'la seconda domanda di fila risponde con quello che c\'è');
  s.avanza(60e3);
  s.pubblica('c3');
  const dopo = await S.tutte();
  assert.equal(s.letture.tutte, 1);
  assert.deepEqual(dopo.find((c) => c._id === 'c3').votes, { u: 1 });
  S.tolta('c9');
  S.scritta('c10', { name: 'riscritta' });
  const ora = await S.tutte();
  assert.ok(!ora.some((c) => c._id === 'c9'));
  assert.equal(ora.find((c) => c._id === 'c10').name, 'riscritta');
  assert.ok(s.letture.documenti < 1210, `letture: ${s.letture.documenti}`);
  // #3413: ogni cartellino pubblicato riscriveva il file intero, e con migliaia in fila il main moriva di memoria.
  await file.scritto();
  assert.ok(file.byte() - intero < 1000, `tre cartellini toccati hanno scritto ${file.byte() - intero} byte`);
  const riavviata = LG.creaSchede({ ...s.deps, disco: file.disco });
  assert.equal((await riavviata.tutte()).length, 1199);
  assert.equal(s.letture.tutte, 1, 'dopo un riavvio bastano le cambiate');
  s.avanza(LG.PIENO_MS + 1);
  await S.tutte();
  assert.equal(s.letture.tutte, 2, 'ogni sei ore tutte di nuovo');
  S.dimentica();
  await S.tutte({});
  assert.equal(s.letture.tutte, 3, 'dopo una scrittura dall\'esito incerto si rilegge tutto');
});

test('la lista partita con la pagina si dà una volta sola, a chi la chiede con lo stesso account e gli stessi campi', async () => {
  const { creaAnticipo } = LG;
  let giri = 0;
  let ora = 1;
  const lascia = [];
  const passi = [];
  const A = creaAnticipo({ adesso: () => ora, prepara: ({ progresso }) => { giri += 1; progresso({ fatte: 1, di: 2 }); return new Promise((r) => lascia.push(() => r({ rows: [giri] }))); } });
  A.parti('io', ['a']);
  A.parti('io', ['a']);
  await new Promise((r) => setImmediate(r));
  assert.equal(giri, 1, 'due navigazioni di fila preparano due liste');
  assert.equal(A.prendi('altro', ['a']), null);
  assert.equal(A.prendi('io', ['a', 'b']), null);
  const presa = A.prendi('io', ['a'], (p) => passi.push(p));
  assert.deepEqual(passi, [{ fatte: 1, di: 2 }], 'chi arriva a metà non vede a che punto è');
  lascia[0]();
  assert.deepEqual(await presa, { rows: [1] });
  assert.equal(A.prendi('io', ['a']), null, 'un ricaricamento deve rileggere');
  // Pronta da troppo: chi arriva la rilegge.
  A.parti('io', ['a']);
  await new Promise((r) => setImmediate(r));
  lascia[1]();
  await new Promise((r) => setImmediate(r));
  ora = 16000;
  assert.equal(A.prendi('io', ['a']), null);
});

test('una lista anticipata che non riesce non resta in mano a nessuno', async () => {
  const { creaAnticipo } = LG;
  const A = creaAnticipo({ prepara: async () => { throw new Error('rete'); } });
  A.parti('io', null);
  await new Promise((r) => setImmediate(r));
  assert.equal(A.prendi('io', null), null);
});
