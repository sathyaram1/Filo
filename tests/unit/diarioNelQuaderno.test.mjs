// Il diario della compattazione nel quaderno delle memorie (#1563.2): l'utente lo legge com'è davanti al modello, corregge
// e toglie una riga, e il riassunto del giorno che la conteneva non la dice più. Il modulo del main sul filo vero.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'chatArchive', 'filoEventi', 'filoApp', 'filoContesto', 'filoTrattoVivo',
  'filoCompattazione', 'cambi', 'actionLevels', 'autonomia', 'quaderno', 'filoAccaduti']) require(`../../src/shared/${f}.js`);
globalThis.SN_CONST = { ...globalThis.SN_CONST, STORAGE_KEYS: { ...globalThis.SN_CONST.STORAGE_KEYS, FILO_CHATS: 'filo_chats' } };
globalThis.chrome = { storage: { local: { async get(k) { return { [k]: undefined }; }, async set() {}, async remove() {} } } };

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const Contesto = require('../../src/main/services/contestoFilo.js');
const Comp = require('../../src/main/services/compattazioneFilo.js');
const Disco = require('../../src/main/shim/storage.js');
const L = globalThis.SN_FILO_COMPATTAZIONE;
const Chats = globalThis.SN_FILO_CHATS;

const TETTI = { giorni: 30, token: 100000, soglia: 70000, cache: '1h' };
const cartelle = [];
after(() => { for (const c of cartelle) togliCartella(c); });

const alle = (giorniFa, h, m = 0) => { const d = new Date(); d.setDate(d.getDate() - giorniFa); d.setHours(h, m, 0, 0); return d.getTime(); };
const iso = (t) => new Date(t).toISOString();
const COSE = { relatore: '10:00 scritta la mail al relatore', Lisbona: '15:00 prenotato il volo per Lisbona', Pepe: '09:00 portato Pepe dal veterinario' };

// Un modello finto: una riga per ogni cosa che il tratto nomina, e il giorno le mette in fila com'erano scritte.
// Le ore di un giorno corretto le riscrive con le parole dell'utente (`riscritte`), se `correzione` non dice altro.
const riscritte = (t) => {
  const sua = t.split('RIGA DELL\'UTENTE:')[1].split('ORE:')[0];
  const ora = (r) => (/segreteria/.test(sua) ? r.replace('al relatore', 'alla segreteria') : r).replace('Lisbona', /Porto/.test(sua) ? 'Porto' : 'Lisbona');
  return JSON.stringify({ ore: [...t.matchAll(/^\[(\d+)\] (.*)$/gm)].map(([, n, r]) => ({ n: Number(n), testo: /volo/.test(r) && !/volo/.test(sua) ? '' : ora(r) })) });
};
function azzera({ giorno = null, correzione = riscritte, sulTratto = null } = {}) {
  const cartella = cartellaTemporanea('diario-');
  cartelle.push(cartella);
  globalThis.SN_IL_FILO = creaFilo({ cartella });
  Contesto.dimentica(null);
  Comp.azzera();
  const giorni = [];
  const correzioni = [];
  Comp.imposta({
    cartella: () => join(cartella, 'filo'),
    livello: async () => ({ livello: 'default' }),
    applicaMemoria: async () => true,
    chiama: async ({ messages, motivo }) => {
      const t = messages[1].content;
      if (motivo === 'giorni') {
        giorni.push(t);
        if (giorno) await giorno(t);
        return `giorno: ${t.split('\n').filter((r) => r.startsWith('- ')).map((r) => r.slice(2)).join(', ')}`;
      }
      if (motivo === 'correzione') { correzioni.push(t); return correzione(t); }
      if (sulTratto) await sulTratto();
      const ore = [];
      for (const pezzo of t.split(/^(?=\[\d+\])/m)) {
        const n = Number((pezzo.match(/^\[(\d+)\]/) || [])[1]);
        for (const [k, testo] of Object.entries(COSE)) if (n && pezzo.includes(k)) ore.push({ testo, righe: [n] });
      }
      return JSON.stringify({ ore, memorie: [] });
    },
  });
  return { giorni, correzioni, disco: () => readFileSync(join(cartella, 'filo', 'livelli.json'), 'utf8'), cartella };
}
async function dice(chat, testo, t) {
  await Chats.append(chat, { role: 'user', text: testo, ts: iso(t) });
  await Chats.append(chat, { role: 'filo', text: 'Fatto.', ts: iso(t + 5000) });
}
const compatta = (ora, incognito = false) => Comp.compatta({ incognito, ora, tetti: TETTI, forza: true });
// L'altro ieri due cose (il giorno riassunto), ieri una ancora fra le ore.
async function dueGiorni(opz) {
  const x = azzera(opz);
  await dice('ab12', 'scrivo la mail al relatore', alle(2, 10));
  await dice(opz && opz.volo ? opz.volo : 'ab12', 'prenota il volo per Lisbona', alle(2, 15));
  await dice('cd34', 'porto Pepe dal veterinario', alle(1, 9));
  assert.equal((await compatta(alle(1, 20))).fatto, true);
  assert.equal(await Comp.riassumiGiorni({ ora: alle(1, 21) }), 1);
  return x;
}
const quiete = async () => { await new Promise((r) => setImmediate(r)); await Comp.riassumiGiorni({ ora: alle(1, 21) }); };

test('il quaderno mostra le stesse righe che il modello ha davanti, col messaggio da cui nascono', async () => {
  await dueGiorni();
  const d = await Comp.diario();
  assert.deepEqual(d.ore.map((r) => r.testo), [COSE.Pepe], 'le ore già in un giorno non si ripetono');
  assert.deepEqual(d.giorni.map((r) => r.testo), [`giorno: ${COSE.relatore}, ${COSE.Lisbona}`]);
  const sez = await Comp.sezione(false);
  for (const r of [...d.ore, ...d.giorni]) assert.ok(sez.includes(r.testo));
  assert.equal(d.ore[0].fonti.length, 1);
  assert.equal(d.ore[0].fonti[0].chat, 'cd34');
  assert.equal(d.ore[0].fonti[0].role, 'user');
  assert.equal((await globalThis.SN_IL_FILO.dove(d.ore[0].fonti[0].id)).chat, 'cd34', 'il salto porta a quel messaggio');
  assert.deepEqual(d.giorni[0].fonti.map((f) => f.ts), [iso(alle(2, 10)), iso(alle(2, 15))], 'un giorno porta a tutti i suoi punti, dal primo');
});

test('una riga corretta vale dal messaggio dopo, tiene la sua ora e resta sul disco', async () => {
  const { disco } = await dueGiorni();
  const [r] = (await Comp.diario()).ore;
  assert.equal(await Comp.correggiRiga(r.id, 'portato Pepe a fare il vaccino'), '09:00 portato Pepe a fare il vaccino');
  const sez = await Comp.sezione(false);
  assert.match(sez, /09:00 portato Pepe a fare il vaccino/);
  assert.doesNotMatch(sez, /dal veterinario/);
  assert.match(disco(), /fare il vaccino/);
  Comp.azzera();
  assert.ok((await Comp.diario()).ore[0].corretta, 'anche riaprendo Filo');
  assert.equal(await Comp.correggiRiga('non-c-e', 'x'), null);
});

test('la testa di una riga corretta: l\'ora e il giorno restano, una nuova scritta dall\'utente vince', () => {
  assert.equal(L.conTesta('20:24 parlato di gatti', 'parlato di cani'), '20:24 parlato di cani');
  assert.equal(L.conTesta('20:24 parlato di gatti', '21:00 parlato di cani'), '21:00 parlato di cani');
  assert.equal(L.conTesta('9/10: tesi, ricette', 'solo la tesi'), '9/10: solo la tesi');
  assert.equal(L.conTesta('9/10: tesi', '10/10: tesi'), '10/10: tesi');
  assert.equal(L.conTesta('9/10: tesi', '9/10 tesi e film'), '9/10 tesi e film');
  assert.equal(L.conTesta('parlato di gatti', 'di cani'), 'di cani');
  assert.equal(L.conTesta('20:24 gatti', '  '), '');
});

test('un numero che somiglia a un\'ora o a una data non prende il posto di quella della riga', () => {
  assert.equal(L.conTesta('9/10: tesi, volo', '10:30 mail al relatore'), '9/10: 10:30 mail al relatore');
  assert.equal(L.conTesta('9/10: tesi, volo', '3/4 della tesi'), '9/10: 3/4 della tesi');
  assert.equal(L.conTesta('00:00 Pepe', '12.50 euro spesi dal veterinario'), '00:00 12.50 euro spesi dal veterinario');
  assert.equal(L.conTesta('20:24 Pepe', '9/10: Pepe'), '20:24 9/10: Pepe');
});

test('le parole dell\'utente le tiene il codice: il modello aggiunge in coda, qualunque cosa risponda', () => {
  const sua = '9/10: la segreteria, non il relatore';
  assert.equal(L.conAggiunta([sua], '9/10: visto un film'), `${sua}, visto un film`);
  assert.equal(L.conAggiunta([sua], `${sua}\n- visto un film`), `${sua}, visto un film`, 'ricopiata, non compare due volte');
  assert.equal(L.conAggiunta([sua], '-'), sua);
  assert.equal(L.conAggiunta([sua], ''), '', 'senza risposta si riprova');
  assert.equal(L.conAggiunta([sua, '9/10: cena'], 'film'), `${sua}, cena, film`);
  const lunga = `9/10: ${'parola '.repeat(280)}fine`;
  const unita = L.conAggiunta([lunga], 'x'.repeat(5000));
  assert.ok(unita.startsWith(`${lunga}, x`) && unita.endsWith('…'), 'a cedere spazio è l\'aggiunta, e si vede');
  assert.ok(unita.length <= L.RIGA_MAX + 210);
  assert.equal(L.leggiGiorno('y'.repeat(1900)).length, 1900, 'la misura di una riga è una sola');
});

test('tolto un giorno, se ne va con le sue ore e non torna; rimesso, torna intero', async () => {
  const { giorni } = await dueGiorni();
  const [g] = (await Comp.diario()).giorni;
  assert.equal(await Comp.togliRiga(g.id), g.id);
  await quiete();
  assert.doesNotMatch(await Comp.sezione(false), /relatore|Lisbona/, 'nemmeno dalle ore che riassumeva');
  assert.equal(giorni.length, 1, 'e nessuno lo riscrive');
  let d = await Comp.diario();
  assert.deepEqual(d.giorni, []);
  assert.deepEqual(d.nascoste.map((n) => [n.id, n.testo]), [[g.id, g.testo]]);
  assert.equal(await Comp.rimettiRiga(g.id), true);
  d = await Comp.diario();
  assert.deepEqual([d.giorni.length, d.ore.length, d.nascoste.length], [1, 1, 0]);
  assert.match(await Comp.sezione(false), /Lisbona/);
});

test('tolta o corretta un\'ora già riassunta, il giorno che la diceva si rifà senza di lei', async () => {
  const { giorni } = await dueGiorni();
  const [, lisbona] = (await Comp.righe(false)).ore;
  assert.match(lisbona.testo, /Lisbona/);
  await Comp.togliRiga(lisbona.id);
  assert.doesNotMatch(await Comp.sezione(false), /Lisbona/, 'subito, prima che il modello risponda');
  await quiete();
  assert.equal(giorni.filter((t) => t.includes('relatore')).length, 2);
  // Il rifacimento parte da sé, all'ora vera: può riassumere anche ieri, che qui è la riga dopo.
  assert.equal((await Comp.diario()).giorni[0].testo, `giorno: ${COSE.relatore}`);
  await Comp.rimettiRiga(lisbona.id);
  await quiete();
  assert.match((await Comp.diario()).giorni[0].testo, /relatore.*Lisbona/, 'rimessa, torna anche nel giorno');
  await Comp.correggiRiga(lisbona.id, 'prenotato il volo per Porto');
  assert.doesNotMatch(await Comp.sezione(false), /Lisbona/);
  await quiete();
  assert.match((await Comp.diario()).giorni[0].testo, /relatore.*15:00 prenotato il volo per Porto/);
});

test('un giorno corretto dall\'utente si aggiorna dalle sue parole, non dalle ore sbagliate', async () => {
  const { giorni } = await dueGiorni();
  const [g] = (await Comp.diario()).giorni;
  const sua = `giorno: scritta la mail alla segreteria ${'e altro '.repeat(200)}`.trim();
  await Comp.correggiRiga(g.id, sua);
  await quiete();
  assert.equal(giorni.length, 1, 'senza ore nuove resta com\'è');
  // Una riga che arriva dopo per lo stesso giorno (la sera, compattata il giorno dopo).
  const s = await Comp.carica();
  s.ore.push({ id: 'sera', testo: '23:00 visto un film', da: iso(alle(2, 23)), a: iso(alle(2, 23)), fonti: s.giorni[0].fonti.slice(0, 1) });
  // Un modello che non sta alle istruzioni e riscrive tutto a modo suo.
  Comp.imposta({ chiama: async ({ messages }) => { giorni.push(messages[1].content); return 'giorno: mail al relatore, visto un film'; } });
  await quiete();
  assert.ok(giorni.at(-1).endsWith(`\n- ${sua}\nRIGHE NUOVE:\n- 23:00 visto un film`));
  assert.doesNotMatch(giorni.at(-1), /relatore/, 'l\'errore corretto non rientra dalle ore di prima');
  const d = await Comp.diario();
  assert.equal(d.giorni.length, 1);
  assert.ok(d.giorni[0].testo.startsWith(`${sua}, `) && d.giorni[0].testo.endsWith('visto un film'), 'le sue parole restano intere, anche lunghe');
  assert.equal(d.giorni[0].id, g.id, 'l\'id resta: chi la sta correggendo la ritrova');
  assert.ok(d.giorni[0].corretta);
});

test('un\'ora tolta mentre il modello riassume il suo giorno non torna dal riassunto', async () => {
  let ora = null;
  let tolta = false;
  const x = azzera({ giorno: async () => { if (!tolta) { tolta = true; await Comp.togliRiga(ora); } } });
  await dice('ab12', 'scrivo la mail al relatore', alle(2, 10));
  await dice('ab12', 'prenota il volo per Lisbona', alle(2, 15));
  await compatta(alle(1, 20));
  ora = (await Comp.diario()).ore.find((r) => /Lisbona/.test(r.testo)).id;
  await Comp.riassumiGiorni({ ora: alle(1, 21) });
  assert.doesNotMatch(await Comp.sezione(false), /Lisbona/);
  await quiete();
  assert.equal(x.giorni.length, 2);
  assert.deepEqual((await Comp.diario()).giorni.map((g) => g.testo), [`giorno: ${COSE.relatore}`]);
});

test('un giorno rimesso quando ne è nato un altro dalle ore dopo: ne resta uno, con tutte', async () => {
  await dueGiorni();
  const [g] = (await Comp.diario()).giorni;
  await Comp.togliRiga(g.id);
  const s = await Comp.carica();
  s.ore.push({ id: 'sera', testo: '23:00 visto un film', da: iso(alle(2, 23)), a: iso(alle(2, 23)), fonti: s.nascoste[0].fonti.slice(0, 1) });
  await quiete();
  assert.deepEqual((await Comp.diario()).giorni.map((r) => r.testo), ['giorno: 23:00 visto un film']);
  await Comp.rimettiRiga(g.id);
  await quiete();
  const suoi = (await Comp.diario()).giorni.filter((r) => /relatore|film/.test(r.testo));
  assert.equal(suoi.length, 1);
  assert.match(suoi[0].testo, /relatore.*Lisbona.*film/);
});

test('cancellata per sempre se ne va dal disco con le sue ore; cancellata la conversazione, anche dalle nascoste', async () => {
  const { disco } = await dueGiorni();
  const d = await Comp.diario();
  await Comp.togliRiga(d.giorni[0].id);
  await Comp.togliRiga(d.ore[0].id);
  assert.match(disco(), /Lisbona/);
  assert.deepEqual(await Comp.cancellaRiga(d.giorni[0].id), [d.giorni[0].testo, COSE.relatore, COSE.Lisbona]);
  assert.doesNotMatch(disco(), /Lisbona|relatore/);
  assert.equal(await Comp.cancellaRiga(d.giorni[0].id), null);
  assert.match(disco(), /Pepe/);
  await Chats.remove('cd34');
  assert.doesNotMatch(disco(), /Pepe/, 'una riga nascosta è una copia della conversazione');
  assert.deepEqual((await Comp.diario()).nascoste, []);
});

test('una conversazione nascosta nasconde anche le sue righe nel quaderno, e tornano con lei', async () => {
  await dueGiorni();
  await Chats.nascondi('cd34', true);
  assert.deepEqual((await Comp.diario()).ore, []);
  await Chats.nascondi('cd34', false);
  assert.equal((await Comp.diario()).ore.length, 1);
});

test('le copie di una riga del diario cancellata per sempre se ne vanno dalla Cronologia AI', async () => {
  azzera();
  let voci = [{ input: { parteUtente: `il diario:\n- ${COSE.Lisbona}\n- ${COSE.Pepe}` }, output: JSON.stringify({ ore: [{ testo: COSE.Lisbona }] }) }];
  const [H, C] = [globalThis.SN_HISTORY, globalThis.SN_AI_CACHE];
  globalThis.SN_HISTORY = { redigi: async (fn) => { voci = voci.map(fn); } };
  globalThis.SN_AI_CACHE = undefined;
  try {
    await Chats.dimenticaMemoria([], { diario: [COSE.Lisbona] });
    await Chats.copieDimenticate();
  } finally { globalThis.SN_HISTORY = H; globalThis.SN_AI_CACHE = C; }
  assert.doesNotMatch(JSON.stringify(voci), /Lisbona/);
  assert.match(JSON.stringify(voci), /Pepe/);
});

test('cancellata per sempre, una riga porta via dalle copie anche i testi che aveva prima, e così la sua conversazione', async () => {
  await dueGiorni();
  const [g] = (await Comp.diario()).giorni;
  const [relatore] = (await Comp.righe(false)).ore;
  await Comp.correggiRiga(relatore.id, 'scritta la mail alla segreteria');
  await Comp.togliRiga(relatore.id);
  assert.deepEqual((await Comp.cancellaRiga(relatore.id)).sort(), ['10:00 scritta la mail alla segreteria', COSE.relatore, g.testo].sort());
  const via = [];
  const vero = Contesto.dimenticaRicordi;
  globalThis.SN_CONTESTO_FILO.dimenticaRicordi = (l) => { via.push(...l); };
  try {
    const [pepe] = (await Comp.righe(false)).ore.filter((r) => /Pepe/.test(r.testo));
    await Comp.correggiRiga(pepe.id, 'portato Pepe a fare il vaccino');
    await Chats.remove('cd34');
  } finally { globalThis.SN_CONTESTO_FILO.dimenticaRicordi = vero; }
  for (const t of ['09:00 portato Pepe a fare il vaccino', 'portato Pepe a fare il vaccino', COSE.Pepe]) assert.ok(via.includes(t), t);
});

test('a parole un giorno riassunto si guarda anche ora per ora, uno corretto dall\'utente solo intero', async () => {
  await dueGiorni();
  const [g] = (await Comp.diario()).giorni;
  assert.deepEqual((await Comp.aParole()).map((r) => [r.testo, r.ore ?? r.giorno ?? null]),
    [[g.testo, 2], [COSE.Pepe, null], [COSE.relatore, g.id], [COSE.Lisbona, g.id]]);
  await Comp.correggiRiga(g.id, 'giorno: solo la tesi');
  assert.deepEqual((await Comp.aParole()).map((r) => r.testo), ['giorno: solo la tesi', COSE.Pepe]);
});

test('se il disco non tiene la modifica il diario resta com\'era, e chi l\'ha chiesta lo sa', async () => {
  const { cartella } = await dueGiorni();
  const [r] = (await Comp.diario()).ore;
  const muro = join(cartella, 'muro');
  writeFileSync(muro, 'x');
  Comp.imposta({ cartella: () => join(muro, 'filo') });
  await assert.rejects(Comp.togliRiga(r.id));
  await assert.rejects(Comp.correggiRiga(r.id, 'altro'));
  Comp.imposta({ cartella: () => join(cartella, 'filo') });
  const d = await Comp.diario();
  assert.deepEqual(d.ore.map((x) => x.testo), [COSE.Pepe]);
  assert.deepEqual(d.nascoste, []);
});

const SUA = 'giorno: mail alla segreteria, volo per Porto';
const correggiIlGiorno = async (testo = SUA) => Comp.correggiRiga((await Comp.diario()).giorni[0].id, testo);
const inVista = async () => { const d = await Comp.diario(); return [...d.giorni, ...d.ore].map((r) => r.testo); };

test('corretto un giorno, cancellata una sua conversazione resta il resto corretto, e l\'errore non torna', async () => {
  const { correzioni, giorni } = await dueGiorni({ volo: 'vo01' });
  await correggiIlGiorno();
  await quiete();
  assert.equal(correzioni.length, 1);
  assert.match(correzioni[0], /RIGA DI PRIMA:\n- giorno: .*Lisbona[^]*RIGA DELL'UTENTE:\n- giorno: .*Porto[^]*\[1\] 10:00.*\n\[2\] 15:00/);
  assert.deepEqual(await inVista(), [SUA, COSE.Pepe], 'la riga dell\'utente resta com\'è');
  await Chats.remove('ab12');
  assert.match(await Comp.sezione(false), /15:00 prenotato il volo per Porto/);
  await quiete();
  assert.deepEqual((await Comp.diario()).giorni.map((g) => g.testo), ['giorno: 15:00 prenotato il volo per Porto']);
  assert.doesNotMatch(await Comp.sezione(false) + giorni.slice(1).join(), /Lisbona|relatore|segreteria/);
  await quiete();
  assert.equal(correzioni.length, 1, 'riscritte le ore, il modello non si richiama');
});

test('corretto un giorno e nascosta una sua conversazione: del resto si vede la versione corretta, e rimessa torna tutto', async () => {
  await dueGiorni({ volo: 'vo01' });
  await correggiIlGiorno();
  await quiete();
  await Chats.nascondi('ab12', true);
  assert.deepEqual(await inVista(), ['15:00 prenotato il volo per Porto', COSE.Pepe]);
  await Chats.nascondi('ab12', false);
  assert.deepEqual(await inVista(), [SUA, COSE.Pepe]);
});

test('una cosa che l\'utente ha tolto da un giorno non torna quando il giorno cade', async () => {
  const { giorni } = await dueGiorni({ volo: 'vo01' });
  await correggiIlGiorno('giorno: solo la mail alla segreteria');
  await quiete();
  await Chats.nascondi('vo01', true);
  assert.deepEqual(await inVista(), ['10:00 scritta la mail alla segreteria', COSE.Pepe]);
  await Chats.nascondi('vo01', false);
  await Chats.remove('ab12');
  await quiete();
  assert.doesNotMatch(await Comp.sezione(false) + giorni.slice(1).join(), /Lisbona/);
});

test('se il modello non riscrive le ore, l\'errore corretto resta fuori lo stesso e il resto si ritrova fra le nascoste', async () => {
  const giu = async () => { throw new Error('rete'); };
  const { correzioni } = await dueGiorni({ volo: 'vo01', correzione: giu });
  await correggiIlGiorno();
  await quiete();
  await Chats.nascondi('ab12', true);
  assert.deepEqual(await inVista(), [COSE.Pepe]);
  await Chats.nascondi('ab12', false);
  assert.deepEqual(await inVista(), [SUA, COSE.Pepe], 'nascondere non consuma niente');
  assert.ok(correzioni.length >= 2, 'a ogni giro riprova');
  await Chats.remove('ab12');
  assert.doesNotMatch(await Comp.sezione(false), /Lisbona/);
  const { nascoste } = await Comp.diario();
  assert.deepEqual(nascoste.map((n) => n.testo), [COSE.Lisbona]);
  assert.equal(await Comp.rimettiRiga(nascoste[0].id), true);
  assert.match(await Comp.sezione(false), /Lisbona/, 'la rimette solo l\'utente');
});

test('una risposta senza tutte le ore non cambia niente, e dopo tre prove il modello non si richiama', async () => {
  const { correzioni } = await dueGiorni({ volo: 'vo01', correzione: async () => '{"ore":[{"n":1,"testo":"10:00 mail"}]}' });
  await correggiIlGiorno();
  for (let i = 0; i < 5; i++) await quiete();
  assert.equal(correzioni.length, 3);
  assert.deepEqual((await Comp.righe(false)).ore.slice(0, 2).map((r) => r.testo), [COSE.relatore, COSE.Lisbona]);
  await correggiIlGiorno('giorno: mail alla segreteria, volo per Oporto');
  await quiete();
  assert.equal(correzioni.length, 4, 'corretto di nuovo, si riprova');
  assert.match(correzioni[3], /RIGA DI PRIMA:\n- giorno: .*Lisbona/, 'col testo da cui le ore sono nate');
});

test('svuotato, il diario non c\'è più da nessuna parte e il riassunto dopo non lo riscrive', async () => {
  const { disco } = await dueGiorni();
  await Comp.togliRiga((await Comp.diario()).ore[0].id);
  (await Comp.carica()).inAttesa.push({ id: 'p1', testo: 'Ama i gatti', fonti: [], origine: [] });
  // Non ancora riassunto: è il grezzo che il modello ha davanti, e il giro dopo lo riscriverebbe.
  await dice('ef56', 'prenota il volo per Lisbona, di nuovo', alle(1, 21));
  await dice('ef56', 'cancella tutto quello che sai di me', alle(1, 22));
  const via = await Comp.svuota({ chat: 'ef56' });
  for (const t of [COSE.relatore, COSE.Lisbona, COSE.Pepe, 'Ama i gatti']) assert.ok(via.includes(t), t);
  assert.doesNotMatch(disco(), /relatore|Lisbona|Pepe|gatti/);
  assert.deepEqual(await Comp.diario(), { ore: [], giorni: [], nascoste: [] });
  assert.equal(String(await Comp.sezione(false) || '').includes('Lisbona'), false);
  await dice('ef56', 'porto Pepe dal veterinario', alle(0, 0, 1));
  await compatta(alle(0, 0, 2));
  assert.deepEqual(await inVista(), [COSE.Pepe], 'il diario ricomincia da quello che viene dopo');
});

test('svuotato mentre una compattazione aspetta il modello, quella non riscrive niente', async () => {
  let ferma = false;
  const { disco } = await dueGiorni({ sulTratto: async () => { if (ferma) await Comp.svuota({}); } });
  await dice('ef56', 'prenota il volo per Lisbona', alle(0, 0, 1));
  ferma = true;
  const r = await compatta(alle(0, 0, 2));
  assert.deepEqual([r.fatto, r.motivo], [false, 'svuotato']);
  assert.deepEqual(await inVista(), []);
  assert.doesNotMatch(disco(), /Lisbona/);
});

test('se il disco non tiene lo svuotamento il diario resta, e chi l\'ha chiesto lo sa', async () => {
  const { cartella } = await dueGiorni();
  const prima = await inVista();
  const muro = join(cartella, 'muro');
  writeFileSync(muro, 'x');
  Comp.imposta({ cartella: () => join(muro, 'filo') });
  await assert.rejects(Comp.svuota({}));
  assert.deepEqual(await inVista(), prima);
});

test('corretta e tolta una riga mentre la compattazione sta salvando e il disco cede: escono solo le righe appena scritte', async () => {
  const { cartella } = await dueGiorni();
  await dice('ef56', 'prenota il volo per Lisbona', alle(0, 0, 1));
  const [pepe] = (await Comp.diario()).ore;
  const [giorno] = (await Comp.diario()).giorni;
  const muro = join(cartella, 'muro');
  writeFileSync(muro, 'x');
  const buona = join(cartella, 'filo');
  // Il salvataggio della compattazione chiede la cartella: lì l'utente corregge e toglie, e solo quello fallisce.
  let gesti = null;
  let volte = 0;
  Comp.imposta({
    cartella: () => {
      if (++volte > 1) return buona;
      gesti = Promise.all([Comp.correggiRiga(pepe.id, 'portato Pepe a fare il vaccino'), Comp.togliRiga(giorno.id)]);
      return join(muro, 'filo');
    },
  });
  const r = await compatta(alle(0, 0, 2));
  assert.deepEqual([r.fatto, r.motivo], [false, 'disco']);
  assert.deepEqual(await gesti, ['09:00 portato Pepe a fare il vaccino', giorno.id]);
  assert.deepEqual(await inVista(), ['09:00 portato Pepe a fare il vaccino'], 'le righe nuove sono uscite, i gesti restano');
  assert.deepEqual((await Comp.diario()).nascoste.map((n) => n.testo), [giorno.testo]);
  assert.equal((await compatta(alle(0, 0, 3))).fatto, true);
  assert.equal((await inVista()).filter((t) => /Lisbona/.test(t)).length, 1, 'e il tratto si riassume al giro dopo, una volta');
});

test('un testo cancellato per sempre che un\'altra riga del diario dice ancora resta nei turni passati', async () => {
  await dueGiorni();
  const s = await Comp.carica();
  const [pepe] = (await Comp.diario()).ore;
  s.ore.push({ ...s.ore.find((r) => r.id === pepe.id), id: 'gemella' });
  const via = [];
  const vero = globalThis.SN_CONTESTO_FILO.dimenticaRicordi;
  globalThis.SN_CONTESTO_FILO.dimenticaRicordi = (l) => { via.push(...l); };
  try {
    await Comp.togliRiga(pepe.id);
    await Chats.dimenticaMemoria([], { diario: await Comp.cancellaRiga(pepe.id) });
    assert.equal(via.includes(COSE.Pepe), false, 'la gemella lo dice ancora');
    await Comp.togliRiga('gemella');
    await Chats.dimenticaMemoria([], { diario: await Comp.cancellaRiga('gemella') });
    assert.ok(via.includes(COSE.Pepe), 'andata anche lei, il testo esce');
  } finally { globalThis.SN_CONTESTO_FILO.dimenticaRicordi = vero; }
});

test('chi mostra il diario sa quando cambia, e quello dell\'incognito non entra nel quaderno di sempre', async () => {
  await dueGiorni();
  let avvisi = 0;
  const via = Comp.suDiario(() => { avvisi += 1; });
  const [r] = (await Comp.diario()).ore;
  await Comp.togliRiga(r.id);
  assert.equal(avvisi, 1);
  await Comp.togliRiga(r.id);
  assert.equal(avvisi, 1, 'una riga che non c\'è non cambia niente');
  via();
  await Disco.runIncognito(() => dice('in01', 'porto Pepe dal veterinario', alle(1, 9)));
  assert.equal((await compatta(alle(1, 20), true)).fatto, true);
  assert.deepEqual((await Comp.diario(false)).ore, []);
  const [inc] = (await Comp.diario(true)).ore;
  assert.equal(await Comp.togliRiga(inc.id), null, 'dalla finestra normale non si tocca');
  assert.equal(await Comp.togliRiga(inc.id, true), inc.id);
});

test('un gesto sul diario è un accaduto del filo, senza il testo tolto', () => {
  const { gestoComeAzione } = globalThis.SN_FILO_ACCADUTI;
  const g = (msg, res) => gestoComeAzione('filo_diario_riga', msg, res);
  assert.deepEqual(g({ id: 'c1', cosa: 'togli' }, { ok: true, tolta: true }), { action: { type: 'DIMENTICA', id: 'c1' }, res: { executed: true } });
  assert.equal(g({ id: 'c1', cosa: 'correggi', testo: 'x' }, { ok: true, corretta: true }).action.type, 'CORREGGI_MEMORIA');
  assert.equal(g({ id: 'c1', cosa: 'per_sempre' }, { ok: true, cancellata: true }).action.per_sempre, true);
  assert.equal(g({ id: 'c1', cosa: 'rimetti' }, { ok: true, rimessa: true }), null);
});
