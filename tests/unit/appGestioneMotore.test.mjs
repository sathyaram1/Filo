// Il motore delle app di Gestione (#4302): una chiamata sola per scrivere un'app, nessuna per aggiornarla, giudizi pagati
// una volta, correzioni a mano che vincono, numeri vecchi finché i nuovi non sono completi. Il recinto qui è finto.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../src/main/services/loader.js');
const { crea } = require('../../src/main/services/appGestione.js');

const fb = (n, piu = {}) => ({ _id: `f${n}`, seq: n, text: `testo ${n}`, status: 'todo', createdAt: new Date(1767000000000 + n * 3600e3).toISOString(), ...piu });
const CONTA = 'function calcola(feedback) { return { numero: { valore: feedback.length, ids: feedback.map((f) => f.id) } }; }';
const PER_CATEGORIA = 'function calcola(feedback) { return { numero: { valore: feedback.filter((f) => f.categoria === "interfaccia").length } }; }';
const GIUDIZIO = { domanda: 'Di cosa parla?', categorie: [{ nome: 'sicurezza', definizione: '' }, { nome: 'interfaccia', definizione: '' }] };

function banco({ risposte = [], giudica = () => 'interfaccia', archivio, giudizi, risultati } = {}) {
  let ora = 1767300000000;
  const tavolo = { scritte: [], giudicate: [], calcoli: [], cambi: 0, passa: (ms) => { ora += ms; } };
  let salvato = archivio || null;
  const finta = (v = null) => { return { leggi: async () => v, salva: ({ testa, righe }) => { v = { testa: { ...testa }, righe: new Map(righe) }; }, togli() { v = null; }, ora: () => v }; };
  tavolo.giudizi = finta(giudizi);
  tavolo.risultati = finta(risultati);
  tavolo.archivio = () => salvato;
  tavolo.m = crea({
    archivio: { leggi: async () => salvato, scrivi: async (s) => { salvato = s; } },
    risultati: tavolo.risultati, giudizi: tavolo.giudizi, adesso: () => ora,
    esegui: async ({ codice, righe, categorie }) => {
      tavolo.calcoli.push((salvato?.app || []).find((a) => a.versioni.some((v) => v.codice === codice))?.nome);
      const con = categorie ? righe.map((r) => ({ ...r, categoria: categorie[r.id] || categorie[''] })) : righe;
      try { return JSON.parse(JSON.stringify(new Function(`${codice}; return calcola;`)()(con, {}))); } catch (e) { throw Object.assign(new Error(e.message), { app: true, nome: e.name, riga: 1, lento: e.lento }); }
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
  const b = banco({ risposte: [rotta, rotta, { nome: 'B', capito: '', codice: 'function calcola(f) { if (f[0].id === "f1") throw new Error(f[0].testo); return { numero: { valore: 1 } }; }' }, { nome: 'B', capito: '', codice: CONTA }] });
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

test('il nome segue ciò che l’app conta e torna indietro con lei; quello scelto dall’owner si dice al modello', async () => {
  const b = banco({ risposte: [{ nome: 'Per giorno', capito: '', codice: CONTA }, { nome: 'Per settimana', capito: '', codice: CONTA }, { capito: '', codice: CONTA }] });
  await b.m.nutri([fb(1)]);
  const { id } = await b.m.scriviNuova({ frase: 'x' });
  assert.equal((await b.m.cambia({ id, frase: 'per settimana' })).nome, 'Per settimana');
  await b.m.versionePrima({ id });
  assert.equal((await una(b)).nome, 'Per giorno');
  await b.m.rinomina({ id, nome: 'Il mio' });
  await b.m.cambia({ id, frase: 'solo i miei' });
  assert.equal((await una(b)).nome, 'Il mio');
  assert.match(b.scritte[2].messages[1].content, /scelto il proprietario/);
});

test('un feedback che non si riesce a classificare non toglie il risultato, e si dice', async () => {
  let giu = false;
  const b = banco({ risposte: [{ nome: 'G', capito: '', giudizio: GIUDIZIO, codice: PER_CATEGORIA }], giudica: () => { if (giu) throw new Error('servizio giù'); return 'interfaccia'; } });
  await b.m.nutri([fb(1), fb(2)]);
  const { id } = await b.m.scriviNuova({ frase: 'x' });
  assert.equal((await una(b)).intero, undefined);
  await b.m.fermo();
  giu = true;
  await b.m.aggiorna([fb(3)]);
  await b.m.fermo();
  const a = await una(b);
  assert.deepEqual([a.intero, a.risultato.numero.valore, a.avanza.errore], [true, 2, 'servizio giù']);
  giu = false;
  await b.m.ferma({ id, si: false });
  await b.m.fermo();
  assert.deepEqual([(await una(b)).avanza, (await una(b)).risultato.numero.valore], [undefined, 3]);
});

test('un’app che non finisce in tempo non si rifà a ogni feedback: una volta al giorno, dopo le altre', async () => {
  const b = banco({ risposte: [{ nome: 'L', capito: '', codice: 'function calcola(f) { if (f.length > 3 || f[0].id === "f1") throw Object.assign(new Error("x"), { lento: true }); return { numero: { valore: 1 } }; }' }, { nome: 'Q', capito: '', codice: CONTA }] });
  await b.m.nutri([fb(1)]);
  await b.m.scriviNuova({ frase: 'lenta' });
  await b.m.scriviNuova({ frase: 'quanti' });
  b.calcoli.length = 0;
  await b.m.aggiorna([fb(2)]);
  await b.m.fermo();
  assert.deepEqual(b.calcoli, ['Q']);
  assert.equal((await una(b, 1)).risultato.numero.valore, 2);
  b.passa(86400e3);
  await b.m.aggiorna([fb(3)]);
  await b.m.fermo();
  assert.deepEqual(b.calcoli, ['Q', 'Q', 'L']);
});

test('un’app che conta una lista di Gestione dà il numero della lista, anche al riavvio a pagina chiusa', async () => {
  const perGruppo = 'function calcola(f) { const n = {}; for (const r of f) n[r.gruppo] = (n[r.gruppo] || 0) + 1; return { tabella: { colonne: ["g", "n"], righe: Object.keys(n).sort().map((g) => ({ celle: [g, n[g]] })) } }; }';
  const tutti = [
    fb(1), fb(2, { status: 'unlabeled' }), fb(3, { status: 'aligned', branch: 'worker/x' }), fb(4, { status: 'done', resolvedInVersion: '9.9.9' }),
    fb(5, { status: 'done', resolvedInVersion: '1.0.0' }), fb(6, { status: 'archived' }), fb(7), fb(8, { status: 'archived', unitoIn: 'f9' }), fb(9, { unisce: [{ id: 'f8', num: '8' }] }),
  ];
  const vuote = { pending: [], failed: [], recent: [] };
  const ambiente = { releasedVersion: '2.0.0', fusioni: { ...vuote, pending: [{ id: 'r', feedbackId: 'f7' }] }, fusioniLette: true, locali: null, lavoriServer: true };
  const b = banco({ risposte: [{ nome: 'L', capito: '', codice: perGruppo }] });
  const conti = async (x) => Object.fromEntries((await una(x)).risultato.tabella.righe.map((r) => r.celle));
  await b.m.nutri(tutti);
  await b.m.scriviNuova({ frase: 'x' });
  await b.m.ambiente(ambiente);
  const MR = globalThis.SN_MANAGE_REVIEW;
  const liste = MR.manageTabCounts(tutti, ambiente);
  const attesi = { ricevuti: liste.inbox, aspettano: liste.waiting, fila: liste.queue, risolti: liste.resolved, archiviati: liste.archived };
  const suoi = await conti(b);
  assert.equal(suoi[''], '1');
  for (const [g, n] of Object.entries(attesi)) assert.equal(Number(suoi[g] || 0), n, g);
  assert.ok(attesi.aspettano >= 2 && attesi.fila >= 2);

  const dopo = banco({ archivio: b.archivio(), risultati: b.risultati.ora() });
  await dopo.m.nutri(tutti);
  assert.deepEqual(await conti(dopo), suoi);
});

// La strada vera di «Esporta dati» e dell'importazione, sui due lati: esportazione.conIDepositi e handlers/storage.js.
test('i giudizi pagati e le correzioni a mano passano da «Esporta dati» a un altro computer senza richiamare il modello', async () => {
  const Motore = require('../../src/main/services/appGestione.js');
  const { conIDepositi } = require('../../src/main/services/esportazione.js');
  const lista = { list: async () => [] };
  process.env.FILO_USER_DATA = cartellaTemporanea('filo-giudizi-');
  Object.assign(globalThis, { SN_ARCHIVED_TABS: lista, SN_HISTORY: lista, SN_AI_CACHE: { esporta: async () => ({}) } });
  const b = banco({ risposte: [{ nome: 'G', capito: '', giudizio: GIUDIZIO, codice: PER_CATEGORIA }] });
  await b.m.nutri([fb(1), fb(2)]);
  const { id } = await b.m.scriviNuova({ frase: 'x' });
  await b.m.fermo();
  await b.m.correggiCategoria({ id, feedbackId: 'f1', categoria: 'sicurezza' });
  Motore.registra(b.m);
  const zip = JSON.parse(JSON.stringify(await conIDepositi({})));

  const altro = banco({ archivio: b.archivio() });
  await altro.m.rileggi();
  await altro.m.rimettiGiudizi(zip[Motore.CHIAVE_BACKUP]);
  await altro.m.nutri([fb(1), fb(2)]);
  await altro.m.fermo();
  assert.deepEqual(altro.giudicate, []);
  assert.deepEqual(altro.m.categorieDi({ id, ids: ['f1', 'f2'] }), { f1: { c: 'sicurezza', m: 1 }, f2: { c: 'interfaccia' } });
  assert.equal((await una(altro)).risultato.numero.valore, 1);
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
