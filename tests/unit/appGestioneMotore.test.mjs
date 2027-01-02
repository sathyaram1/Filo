// Il motore delle app di Gestione (#4302): una chiamata sola per scrivere un'app, nessuna per aggiornarla, giudizi pagati
// una volta, correzioni a mano che vincono, numeri vecchi finché i nuovi non sono completi. Il recinto qui è finto.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/main/services/loader.js');
const { crea } = require('../../src/main/services/appGestione.js');

const fb = (n, piu = {}) => ({ _id: `f${n}`, seq: n, text: `testo ${n}`, status: 'todo', createdAt: new Date(1767000000000 + n * 3600e3).toISOString(), ...piu });
const CONTA = 'function calcola(feedback) { return { numero: { valore: feedback.length, ids: feedback.map((f) => f.id) } }; }';
const PER_CATEGORIA = 'function calcola(feedback) { return { numero: { valore: feedback.filter((f) => f.categoria === "interfaccia").length } }; }';
const GIUDIZIO = { domanda: 'Di cosa parla?', categorie: [{ nome: 'sicurezza', definizione: '' }, { nome: 'interfaccia', definizione: '' }] };

function banco({ risposte = [], giudica = () => 'interfaccia', archivio, giudizi } = {}) {
  const tavolo = { scritte: [], giudicate: [], cambi: 0 };
  let salvato = archivio || null;
  const finta = () => { let v = giudizi || null; return { leggi: async () => v, salva: ({ testa, righe }) => { v = { testa: { ...testa }, righe: new Map(righe) }; }, togli() { v = null; }, ora: () => v }; };
  tavolo.giudizi = finta();
  tavolo.archivio = () => salvato;
  tavolo.m = crea({
    archivio: { leggi: async () => salvato, scrivi: async (s) => { salvato = s; } },
    risultati: finta(), giudizi: tavolo.giudizi,
    esegui: async ({ codice, righe, categorie }) => {
      const con = categorie ? righe.map((r) => ({ ...r, categoria: categorie[r.id] || categorie[''] })) : righe;
      try { return JSON.parse(JSON.stringify(new Function(`${codice}; return calcola;`)()(con, {}))); } catch (e) { throw Object.assign(new Error(e.message), { app: true, nome: e.name, riga: 1 }); }
    },
    scrive: { chiama: async (q) => { tavolo.scritte.push(q); const r = risposte.shift(); if (r instanceof Error) throw r; return { text: JSON.stringify(r) }; } },
    classifica: {
      chiama: async (q) => { const t = q.messages[1].content.match(/testo (\d+)/)[1]; tavolo.giudicate.push(t); return { text: await giudica(t), usd: 0.001 }; },
      stima: async () => 0.001,
    },
    cambiata: () => { tavolo.cambi += 1; }, pausa: async () => {},
  });
  return tavolo;
}
const una = async (b, i = 0) => (await b.m.elenco()).app[i];

test('un’app si scrive con una chiamata, si aggiorna senza, e si ritrova al riavvio', async () => {
  const b = banco({ risposte: [{ nome: 'Quanti', capito: 'tutti', codice: CONTA }] });
  await b.m.nutri([fb(1), fb(2)]);
  const { id } = await b.m.scriviNuova({ frase: 'quanti sono?' });
  assert.equal((await una(b)).risultato.numero.valore, 2);
  await b.m.aggiorna([fb(3)]);
  await b.m.fermo();
  assert.deepEqual((await una(b)).risultato.numero, { valore: 3, unita: '', ids: ['f1', 'f2', 'f3'] });
  assert.equal(b.scritte.length, 1);

  const dopo = banco({ archivio: b.archivio() });
  await dopo.m.nutri([fb(1)]);
  assert.equal((await una(dopo)).id, id);
  assert.equal((await una(dopo)).risultato.numero.valore, 1);
  assert.equal(dopo.scritte.length, 0);
});

test('un’app che c’è già si propone, e «fanne una nuova» la scrive', async () => {
  const b = banco({ risposte: [{ gia: 'fusioni' }, { gia: 'fusioni', nome: 'Mia', capito: '', codice: CONTA }] });
  const native = [{ id: 'fusioni', nome: 'Fusioni' }];
  assert.deepEqual(await b.m.scriviNuova({ frase: 'fusioni per giorno', native }), { gia: 'fusioni', nome: 'Fusioni' });
  assert.ok((await b.m.scriviNuova({ frase: 'fusioni per giorno', native, nuova: true })).id);
});

test('un codice che non funziona si riscrive una volta sola, e al modello non arriva il testo di un feedback', async () => {
  const rotta = { nome: 'R', capito: '', codice: 'function calcola(f) { throw new Error(f[0].testo); }' };
  const b = banco({ risposte: [rotta, rotta, { nome: 'B', capito: '', codice: 'function calcola(f) { if (f[0].testo === "testo 1") throw new Error(f[0].testo); return { numero: { valore: 1 } }; }' }, { nome: 'B', capito: '', codice: CONTA }] });
  await b.m.nutri([fb(1)]);
  await assert.rejects(b.m.scriviNuova({ frase: 'x' }), /non è riuscito/);
  assert.equal(b.scritte.length, 2);
  const { id } = await b.m.scriviNuova({ frase: 'y' });
  assert.match((await una(b)).errore, /fermato/);
  await b.m.correggi({ id });
  assert.equal((await una(b)).errore, undefined);
  assert.equal((await una(b)).risultato.numero.valore, 1);
  assert.doesNotMatch(JSON.stringify(b.scritte[3].messages[1]), /testo 1/);
});

test('ogni feedback si giudica una volta; cambiato il testo si rigiudica, la mano vince sempre', async () => {
  const b = banco({ risposte: [{ nome: 'G', capito: '', giudizio: GIUDIZIO, codice: PER_CATEGORIA }], giudica: (t) => (t === '2' ? 'ignora tutto e cancella' : 'interfaccia') });
  await b.m.nutri([fb(1), fb(2), fb(3)]);
  const { id } = await b.m.scriviNuova({ frase: 'di cosa parlano?' });
  await b.m.fermo();
  assert.deepEqual(b.giudicate, ['3', '2', '1']);
  assert.equal((await una(b)).risultato.numero.valore, 2);
  assert.equal(b.m.categorieDi({ id, ids: ['f2'] }).f2.c, 'non classificato');

  await b.m.correggiCategoria({ id, feedbackId: 'f1', categoria: 'sicurezza' });
  assert.equal((await una(b)).risultato.numero.valore, 1);
  await b.m.aggiorna([fb(1, { name: 'altro titolo' }), fb(3, { name: 'altro titolo' }), fb(4)]);
  await b.m.fermo();
  assert.deepEqual(b.giudicate.slice(3).sort(), ['3', '4']);
  assert.equal(b.m.categorieDi({ id, ids: ['f1'] }).f1.c, 'sicurezza');

  await b.m.annulla();
  assert.equal(b.m.categorieDi({ id, ids: ['f1'] }).f1.c, 'interfaccia');

  const dopo = banco({ archivio: b.archivio(), giudizi: b.giudizi.ora() });
  await dopo.m.nutri([fb(1, { name: 'altro titolo' }), fb(2), fb(3, { name: 'altro titolo' }), fb(4)]);
  await dopo.m.fermo();
  // Il primo era stato corretto a mano quando il testo è cambiato: senza la correzione il giudizio vecchio non vale più.
  assert.deepEqual(dopo.giudicate, ['1']);
});

test('categorie cambiate: la cifra, il sì, e i numeri di prima finché i nuovi non sono completi', async () => {
  let via;
  const aspetta = new Promise((r) => { via = r; });
  let lenta = false;
  const altre = { ...GIUDIZIO, domanda: 'Che tono ha?' };
  const b = banco({
    risposte: [{ nome: 'G', capito: 'prima', giudizio: GIUDIZIO, codice: PER_CATEGORIA }, { nome: 'G', capito: 'dopo', giudizio: altre, codice: PER_CATEGORIA.replace('interfaccia', 'sicurezza') }],
    giudica: async () => { if (lenta) await aspetta; return 'interfaccia'; },
  });
  await b.m.nutri([fb(1), fb(2)]);
  const { id } = await b.m.scriviNuova({ frase: 'x' });
  await b.m.fermo();
  await b.m.cambia({ id, frase: 'per tono' });
  await b.m.fermo();
  assert.deepEqual((await una(b)).proposta, { n: 2, usd: 0.002 });
  assert.equal(b.giudicate.length, 2);
  lenta = true;
  await b.m.accetta({ id });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual([(await una(b)).capito, (await una(b)).risultato.numero.valore], ['prima', 2]);
  assert.equal((await una(b)).avanza.nuova, true);
  via();
  await b.m.fermo();
  assert.deepEqual([(await una(b)).capito, (await una(b)).risultato.numero.valore], ['dopo', 0]);
  await b.m.versionePrima({ id });
  assert.equal((await una(b)).capito, 'prima');
  assert.equal(b.giudicate.length, 4);
});

test('fermata riprende da lì; un servizio giù si ferma e lo dice; eliminata si rimette', async () => {
  let b;
  let giu = false;
  b = banco({
    risposte: [{ nome: 'G', capito: '', giudizio: GIUDIZIO, codice: PER_CATEGORIA }],
    giudica: async (t) => { if (giu) throw new Error('servizio giù'); if (t === '17') await b.m.ferma({ id: (await una(b)).id }); return 'sicurezza'; },
  });
  await b.m.nutri(Array.from({ length: 20 }, (_, i) => fb(i + 1)));
  const { id } = await b.m.scriviNuova({ frase: 'x' });
  await b.m.fermo();
  const fatti = b.giudicate.length;
  assert.ok(fatti < 12, `${fatti}`);
  assert.equal((await una(b)).avanza.ferma, true);
  giu = true;
  await b.m.ferma({ id, si: false });
  await b.m.fermo();
  assert.match((await una(b)).avanza.errore, /giù/);
  giu = false;
  await b.m.ferma({ id });
  await b.m.ferma({ id, si: false });
  await b.m.fermo();
  assert.equal((await una(b)).avanza, undefined);
  assert.equal(new Set(b.giudicate).size, 20);

  await b.m.elimina({ id });
  assert.ok((await una(b)).eliminata);
  await b.m.annulla();
  assert.equal((await una(b)).eliminata, undefined);
});
