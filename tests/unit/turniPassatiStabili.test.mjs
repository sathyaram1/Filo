// #1878 (#1562.1, #1562.2) — un turno già mandato resta identico byte per byte finché sta nel tratto: la richiesta del
// turno N è il prefisso esatto di quella del turno N+1. Regola: patterns/il-contesto-e-la-coda-del-filo-e-il-prefisso-non-si-muove.md.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
for (const f of ['capabilities', 'constants', 'contenutoEsterno', 'chatArchive', 'filoEventi', 'filoApp', 'filoContesto', 'filoTrattoVivo',
  'cambi', 'actionLevels', 'actionTools', 'sistema', 'filoState', 'filoAccaduti', 'urlNav', 'azioniPerModello']) require(`../../src/shared/${f}.js`);
globalThis.SN_CONST = { ...globalThis.SN_CONST, STORAGE_KEYS: { ...globalThis.SN_CONST.STORAGE_KEYS, FILO_CHATS: 'filo_chats' } };
globalThis.chrome = { storage: { local: { async get(k) { return { [k]: undefined }; }, async set() {}, async remove() {} } } };
// Nessun sito delicato: senza la regola ogni pagina varrebbe delicata e il titolo non entrerebbe mai.
globalThis.SN_DELICATE = { filtro: async () => () => false };

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const Contesto = require('../../src/main/services/contestoFilo.js');

const { PROMPTS } = globalThis.SN_CONST;
const E = globalThis.SN_FILO_EVENTI;
const FC = globalThis.SN_FILO_CONTESTO;
const TV = globalThis.SN_TRATTO_VIVO;
const Chats = globalThis.SN_FILO_CHATS;
const TETTI = { giorni: 3, token: 100000 };
const MIN = 60000;
const SEZIONI = TV.sezioniUtente({
  sistema: 'linux', capacita: '', profilo: 'Si chiama Mario.', preferenze: '', stile: '', files: '(nessuno)',
  statoSezioni: [{ chiave: 'TAB APERTE', testo: 'TAB APERTE\n1. Gmail' }],
});

const cartelle = [];
after(() => { for (const c of cartelle) togliCartella(c); });
function azzera() {
  const cartella = cartellaTemporanea('turni-stabili-');
  cartelle.push(cartella);
  globalThis.SN_IL_FILO = creaFilo({ cartella });
  Contesto.dimentica(null);
  Contesto.azzeraAncore();
  return globalThis.SN_IL_FILO;
}

const ORA = Date.now();
const iso = (t) => new Date(t).toISOString();
const json = (x) => JSON.stringify(x);
const testoDi = (m) => (typeof m.content === 'string' ? m.content : (m.content || []).map((p) => p.text || '').join(''));
const osserva = (azioni) => azioni.map((a) => `${a.type} ${a._confirmed ? 'CONFERMATA' : a._rifiutata ? 'RIFIUTATA' : a._output && a._output.dopo ? 'SPOSTATA' : 'IN ATTESA'}`).join('\n');

// Una scheda della home: la sua chat e la storia che manda a ogni turno, come dashboard → turnoChat.
const scheda = (chat) => ({ chat, storia: [] });

// Un turno come lo fa turnoChat: la domanda entra nel filo, il tratto si compone, il CONTESTO si fotografa, la coda della
// scheda va dopo il tratto, la domanda prende le sue note; a turno chiuso la coda partita si fissa. `inviata` è l'ultima
// richiesta del turno (col giro di strumenti), quella che la richiesta dopo deve continuare.
async function turno(s, { testo, t, giro = null, foto = null, risposta = `Risposta a ${testo}.`, interrotta = null, fermata = false }) {
  await Chats.append(s.chat, { role: 'user', text: testo, ts: iso(t), ...(foto ? { images: foto.length } : {}) });
  if (foto) Contesto.ricordaImmagini(s.chat, iso(t), foto);
  const ora = t + 0.2 * MIN;
  const componi = () => Contesto.componi({ chatId: s.chat, userMessage: testo, storia: s.storia, tetti: TETTI, osserva, incognito: false, ora });
  let c = await componi();
  const f = Contesto.fotografa({ incognito: false, sezioni: SEZIONI, ancora: c.ancora, durata: '1h', ora });
  if (f.epoca !== c.epoca) c = await componi();
  const resi = c.coda.map((m) => ({ m, msg: { role: m.role === 'filo' ? 'assistant' : 'user', content: String(m.text) } }));
  const domanda = c.domanda({ stato: f.cambiate, epoca: f.epoca });
  const richiesta = FC.richiesta({ sistema: PROMPTS.filoChatStatic() + f.testo, tratto: c.messaggi, scheda: resi.map((x) => x.msg), domanda });
  c.fissaCoda(resi);
  s.storia.push({ role: 'user', text: testo });
  if (interrotta != null) {
    if (fermata) await Chats.append(s.chat, { role: 'filo', text: interrotta, ts: iso(t + 0.5 * MIN) });
    s.storia.push({ role: 'filo', text: interrotta, actions: [], interrotto: true, ...(fermata ? { fermato: true } : {}) });
    return { richiesta, inviata: richiesta, domanda: testoDi(domanda) };
  }
  const dopo = await Chats.append(s.chat, { role: 'filo', text: risposta, ts: iso(t + 0.5 * MIN) });
  const r = dopo.messages[dopo.messages.length - 1];
  const azioni = giro ? giro.azioni : [];
  Contesto.ricordaEsiti(s.chat, r.ts, { azioni });
  Contesto.ricordaGiro(s.chat, r.ts, { messaggi: giro ? giro.messaggi : [], testo: risposta, reasoningDetails: [], azioni, seguiti: [] });
  s.storia.push({ role: 'filo', text: risposta, actions: azioni.map((a) => ({ ...a })) });
  return { richiesta, inviata: [...richiesta, ...(giro ? giro.messaggi : [])], domanda: testoDi(domanda) };
}

function sempreInCoda(turni) {
  for (let i = 1; i < turni.length; i++) {
    const [prima, dopo] = [turni[i - 1].inviata, turni[i].richiesta];
    const k = prima.findIndex((m, j) => json(m) !== json(dopo[j]));
    assert.equal(json(dopo[k]), json(prima[k]), `il turno ${i + 1} ha riscritto il messaggio ${k} del turno ${i}`);
  }
}

// Un comando che aspetta il sì: il giro com'è andato nel suo turno.
const giroDaConfermare = () => ({
  messaggi: [
    { role: 'assistant', content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'ESEGUI_COMANDO', arguments: '{"comando":"ls"}' } }] },
    { role: 'tool', tool_call_id: 'c1', content: 'ESEGUI_COMANDO: aspetta la conferma dell\'utente' },
  ],
  azioni: [{ type: 'ESEGUI_COMANDO', command: 'ls', _callId: 'c1', _confirm: true }],
});
const confermaNellaScheda = (s) => {
  const r = s.storia.findLast((m) => m.role === 'filo' && m.actions.length);
  r.actions = r.actions.map((a) => ({ ...a, _confirmed: true, _executed: true, _output: { stdout: 'a b' } }));
};

test('#1562.1 un sì dato dopo la risposta, poi dieci scambi: il turno del comando non cambia mai, e il sì arriva una volta in coda', async () => {
  azzera();
  const s = scheda('ab12');
  const t0 = ORA - 60 * MIN;
  const turni = [await turno(s, { testo: 'lancia ls', t: t0, giro: giroDaConfermare() })];
  confermaNellaScheda(s);
  for (let i = 1; i <= 11; i++) turni.push(await turno(s, { testo: `ok ${i}`, t: t0 + i * 3 * MIN }));
  sempreInCoda(turni);
  assert.match(turni[1].domanda, /Dopo la tua risposta \[[^\]]+chat ab12\]:\nESEGUI_COMANDO CONFERMATA/, 'il sì non arriva al modello');
  assert.equal(json(turni.at(-1).richiesta).match(/CONFERMATA/g).length, 1, 'il sì arriva più di una volta');
});

// Senza output (la rete che manca) l'esito non lascia osservazioni: l'OK finito male si dice lo stesso.
test('#1783.1 un sì finito male arriva una volta in coda, e il turno del comando non cambia mai', async () => {
  azzera();
  const s = scheda('ab12');
  const t0 = ORA - 60 * MIN;
  const turni = [await turno(s, { testo: 'lancia ls', t: t0, giro: giroDaConfermare() })];
  const r = s.storia.findLast((m) => m.role === 'filo' && m.actions.length);
  r.actions = r.actions.map(({ _confirm, ...a }) => ({ ...a, _rispostaDopo: true, _executed: false }));
  for (let i = 1; i <= 4; i++) turni.push(await turno(s, { testo: `ok ${i}`, t: t0 + i * 3 * MIN }));
  sempreInCoda(turni);
  assert.match(turni[1].domanda, /Dopo la tua risposta \[[^\]]+chat ab12\]:[\s\S]*L'utente ha dato l'OK[\s\S]*NON riuscita: /);
  assert.equal(json(turni.at(-1).richiesta).match(/L'utente ha dato l'OK/g).length, 1, 'il fallimento arriva più di una volta');
});

test('#1562.1 la ripresa dopo il sì (un turno senza domanda nel filo) legge il sì senza consumarlo: la domanda dopo lo fissa', async () => {
  azzera();
  const s = scheda('ab12');
  const t0 = ORA - 60 * MIN;
  const uno = await turno(s, { testo: 'lancia ls', t: t0, giro: giroDaConfermare() });
  confermaNellaScheda(s);
  const ripresa = await Contesto.componi({ chatId: s.chat, userMessage: null, storia: s.storia, tetti: TETTI, osserva, incognito: false, ora: t0 + MIN });
  assert.equal(ripresa.haDomanda, false);
  assert.match(ripresa.tardive, /Dopo la tua risposta[\s\S]*ESEGUI_COMANDO CONFERMATA/);
  const due = await turno(s, { testo: 'fatto?', t: t0 + 3 * MIN });
  sempreInCoda([uno, due]);
  assert.match(due.domanda, /ESEGUI_COMANDO CONFERMATA/);
});

test('#1562.1 due chat che si alternano, il sì dato in una: nessun passaggio riscrive la richiesta', async () => {
  azzera();
  const a = scheda('aa11');
  const b = scheda('bb22');
  const t0 = ORA - 60 * MIN;
  const turni = [await turno(a, { testo: 'lancia ls', t: t0, giro: giroDaConfermare() })];
  confermaNellaScheda(a);
  for (let i = 1; i <= 6; i++) turni.push(await turno(i % 2 ? b : a, { testo: `messaggio ${i}`, t: t0 + i * 3 * MIN }));
  sempreInCoda(turni);
  assert.match(json(turni.at(-1).richiesta), /ESEGUI_COMANDO CONFERMATA/);
});

test('#1562.1 una risposta interrotta da un guasto, poi due messaggi: entrata in coda, resta al suo posto', async () => {
  azzera();
  const s = scheda('ab12');
  const t0 = ORA - 60 * MIN;
  const turni = [
    await turno(s, { testo: 'ciao', t: t0 }),
    await turno(s, { testo: 'scrivimi una poesia', t: t0 + 3 * MIN, interrotta: 'Nel mezzo del cammin' }),
    await turno(s, { testo: 'continua', t: t0 + 6 * MIN }),
    await turno(s, { testo: 'grazie', t: t0 + 9 * MIN }),
    await turno(s, { testo: 'ciao ciao', t: t0 + 12 * MIN }),
  ];
  sempreInCoda(turni);
  assert.equal(json(turni.at(-1).richiesta).match(/Nel mezzo del cammin/g).length, 1, 'la risposta interrotta manca o è doppia');
});

test('#1562.1 una risposta fermata a metà, che il filo tiene anche lui: i messaggi dopo non la tolgono', async () => {
  azzera();
  const s = scheda('ab12');
  const t0 = ORA - 60 * MIN;
  const turni = [
    await turno(s, { testo: 'ciao', t: t0 }),
    await turno(s, { testo: 'raccontami tutto', t: t0 + 3 * MIN, interrotta: 'C\'era una volta', fermata: true }),
    await turno(s, { testo: 'basta così', t: t0 + 6 * MIN }),
    await turno(s, { testo: 'ok', t: t0 + 9 * MIN }),
  ];
  sempreInCoda(turni);
});

// Un cambio fatto dalle Preferenze, alla sua ora; rimesso com'era entro due minuti, si fonde nel primo e sparisce.
const cambioTema = (f, id, prima, dopo, t) => f.transazione((x) => x.scrivi([x.evento(E.TIPI.CAMBIO, {
  cambio: id, ambito: 'impostazioni', via: 'interfaccia', dove: 'preferences', cambi: prima === dopo ? [] : [{ chiave: 'theme', prima, dopo }],
  ...(prima === dopo ? { fonde: true } : {}),
}, { autore: 'utente', ts: iso(t) })]));

test('#1562.2 (a) tema cambiato, rimesso com\'era entro due minuti, poi una chat vecchia tolta: il secondo messaggio non perde il cambio', async () => {
  const f = azzera();
  const t0 = ORA - 60 * MIN;
  // Più vecchia del tratto: il modello non l'ha davanti.
  await Chats.append('zz00', { role: 'user', text: 'chat della settimana scorsa', ts: iso(t0 - 5 * 24 * 60 * MIN) });
  const s = scheda('ab12');
  const turni = [await turno(s, { testo: 'ciao', t: t0 })];
  await cambioTema(f, 'c9z8y7x6w5', 'light', 'dark', t0 + 2 * MIN);
  turni.push(await turno(s, { testo: 'ti piace?', t: t0 + 3 * MIN }));
  assert.match(turni[1].domanda, /tema: chiaro → scuro/, 'il cambio non entra davanti al secondo messaggio');
  await cambioTema(f, 'c9z8y7x6w5', 'light', 'light', t0 + 3.5 * MIN);
  assert.equal((await f.cambi()).length, 0, 'il cambio rimesso entro due minuti non si è annullato: la prova non prova niente');
  turni.push(await turno(s, { testo: 'no, meglio chiaro', t: t0 + 5 * MIN }));
  await Chats.remove('zz00');
  turni.push(await turno(s, { testo: 'e adesso?', t: t0 + 8 * MIN }));
  sempreInCoda(turni);
});

test('#1562.2 (b) un avviso nella pausa e il limite dei tre giorni che lo supera, poi una cancellazione: il primo messaggio del tratto non cambia', async () => {
  const f = azzera();
  const PASSO = FC.passoTaglio(TETTI.giorni);
  const G = Math.floor((ORA - 4 * 24 * 60 * MIN) / PASSO) * PASSO;
  await Chats.append('zz00', { role: 'user', text: 'una chat vecchia', ts: iso(G - 2 * 24 * 60 * MIN) });
  await f.importa(E.riga(E.crea(E.TIPI.NOTIFICA, { testo: 'Batteria quasi scarica' }, { ts: iso(G - 5 * MIN), dispositivo: 'd', autore: 'filo' })));
  const s = scheda('ab12');
  const primo = await turno(s, { testo: 'eccomi', t: G + 5 * MIN });
  assert.match(primo.domanda, /Batteria quasi scarica/, 'l\'avviso della pausa non entra davanti al messaggio');
  await turno(s, { testo: 'tutto bene', t: G + 30 * MIN });
  // Tre giorni dopo il taglio cade proprio fra l'avviso e il messaggio: il messaggio resta nel tratto, l'avviso no.
  const tardi = G + 3 * 24 * 60 * MIN - 60 * MIN;
  assert.equal(FC.taglio(tardi + 0.2 * MIN, TETTI.giorni), G);
  const prima = await turno(s, { testo: 'sono tornato', t: tardi });
  await Chats.remove('zz00');
  const dopo = await turno(s, { testo: 'ci sei?', t: tardi + 10 * MIN });
  sempreInCoda([prima, dopo]);
  assert.match(testoDi(dopo.richiesta[1]), /Batteria quasi scarica[\s\S]*eccomi/, 'il primo messaggio del tratto ha perso l\'avviso');
});

test('#1562.2 (c) un messaggio con diciassette immagini: parte con sedici e la nota, e torna uguale al turno dopo', async () => {
  azzera();
  const s = scheda('ab12');
  const t0 = ORA - 60 * MIN;
  const foto = Array.from({ length: 17 }, (_, i) => `data:image/png;base64,${String(i).padStart(4, '0')}`);
  const uno = await turno(s, { testo: 'guarda queste', t: t0, foto });
  const immagini = (m) => (Array.isArray(m.content) ? m.content.filter((p) => p.type === 'image_url').length : 0);
  assert.equal(immagini(uno.richiesta.at(-1)), FC.MAX_IMMAGINI_RIMANDATE);
  assert.match(testoDi(uno.richiesta.at(-1)), /altre 1|un'altra immagine/);
  const due = await turno(s, { testo: 'cosa vedi?', t: t0 + 3 * MIN });
  const tre = await turno(s, { testo: 'e poi?', t: t0 + 6 * MIN });
  sempreInCoda([uno, due, tre]);
});

// #868.1 — quello che l'utente cancella esce anche dai messaggi già mandati: solo quello, il resto del blocco resta com'era.
test('una pagina tolta esce dal blocco del messaggio già mandato, e il resto del blocco resta com\'era', async () => {
  const f = azzera();
  const t0 = ORA - 60 * MIN;
  const s = scheda('ab12');
  await turno(s, { testo: 'ciao', t: t0 });
  const url = 'https://ricette.test/tiramisu';
  await f.registraVisita({ url, titolo: 'Tiramisù della nonna', scheda: 7, ts: iso(t0 + 1 * MIN) });
  await cambioTema(f, 'c9z8y7x6w5', 'light', 'dark', t0 + 2 * MIN);
  const due = await turno(s, { testo: 'hai visto?', t: t0 + 3 * MIN });
  assert.match(due.domanda, /Tiramisù della nonna/);
  await f.cancellaVisite([{ ts: iso(t0 + 1 * MIN), sito: 'ricette.test', url }]);
  const tre = await turno(s, { testo: 'e adesso?', t: t0 + 6 * MIN });
  const resa = (r) => testoDi(r.richiesta.find((m) => m.role === 'user' && testoDi(m).includes('hai visto?')));
  assert.doesNotMatch(json(tre.richiesta), /Tiramisù/, 'la pagina cancellata torna al modello');
  assert.match(resa(tre), /tema: chiaro → scuro/, 'con la pagina è uscito anche il cambio');
  assert.equal(resa(tre).replace(/\n*Pagine aperte dal messaggio prima[\s\S]*?<<<FINE_DATI_PAGINA>>>/, ''), resa(due).replace(/\n*Pagine aperte dal messaggio prima[\s\S]*?<<<FINE_DATI_PAGINA>>>/, ''));
});
