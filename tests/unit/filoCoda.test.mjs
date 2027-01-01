// Sentinella della home come coda del filo (#869): quali righe, in che ordine, a pezzi senza salti; quale conversazione
// una scheda nuova continua; quando Filo saluta la giornata; due suoi messaggi di fila sono uno; la ricerca nel filo;
// il messaggio di Filo resta una lettura per il modello (#592.4). Niente Electron: il filo scrive in una cartella temporanea.

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';
import '../../src/shared/contenutoEsterno.js';
import '../../src/shared/chatArchive.js';
import '../../src/shared/filoEventi.js';
import '../../src/shared/filoApp.js';
import '../../src/shared/filoCoda.js';
import '../../src/shared/filoContesto.js';
import '../../src/shared/constants.js';

const require = createRequire(import.meta.url);
globalThis.SN_CONST = { ...(globalThis.SN_CONST || {}), STORAGE_KEYS: { ...((globalThis.SN_CONST || {}).STORAGE_KEYS || {}), FILO_CHATS: 'filo_chats' } };
globalThis.chrome = globalThis.chrome || { storage: { local: { async get(k) { return { [k]: undefined }; }, async set() {}, async remove() {} } } };

const { creaFilo } = require('../../src/main/services/ilFilo.js');
require('../../src/main/services/filoChats.js');
const Parla = require('../../src/main/services/filoParla.js');
const C = globalThis.SN_FILO_CODA;
const E = globalThis.SN_FILO_EVENTI;
const CA = globalThis.SN_CHAT_ARCHIVE;
const FC = globalThis.SN_FILO_CONTESTO;

const cartelle = [];
after(() => { for (const c of cartelle) togliCartella(c); });
function azzera() {
  const cartella = cartellaTemporanea('filo-coda-');
  cartelle.push(cartella);
  globalThis.SN_IL_FILO = creaFilo({ cartella });
  return globalThis.SN_IL_FILO;
}

const ORA = new Date(2026, 9, 18, 15, 0, 0).getTime();
const fa = (minuti) => new Date(ORA - minuti * 60000).toISOString();
const chat = (id, msgs, extra = {}) => ({ id, updatedAt: msgs[msgs.length - 1].ts, messages: msgs, ...extra });
const m = (role, text, ts, extra = {}) => ({ role, text, ts, ...extra });

test('le righe stanno in ordine di tempo: messaggi di più chat, una riga per chat di app, cambi fuori dalla chat, pagine ripiegate', () => {
  const chats = [
    chat('a', [m('user', 'tema scuro', fa(50)), m('filo', 'Fatto.', fa(49), { cambi: ['c1'] })]),
    chat('b', [m('user', 'orche?', fa(20)), m('filo', 'Cacciano in branco.', fa(19))], { dispositivi: ['qui', 'telefono'] }),
    chat('e', [m('user', 'riassumi', fa(30)), m('filo', 'Ecco.', fa(29))], { app: 'editor', rif: 'f1', soggetto: 'tesi', startedAt: fa(30) }),
  ];
  const pagine = [
    { id: 'p1', ts: fa(48), url: 'https://www.youtube.com/watch?v=1', titolo: 'orche - YouTube', dispositivo: 'qui' },
    { id: 'p2', ts: fa(40), url: 'https://example.org/', titolo: '', dispositivo: 'qui' },
    { id: 'p3', ts: fa(10), url: 'https://wiki.org/orca', titolo: 'Orca', dispositivo: 'telefono' },
  ];
  const cambi = [
    { id: 'c1', ts: fa(49), via: 'chat', frase: 'tema: scuro' },
    { id: 'c2', ts: fa(35), via: 'interfaccia', frase: 'zoom 125%', provenienza: 'dalle Preferenze', annullabile: true, tipo: 'impostazioni' },
  ];
  const el = C.elementi({ chats, pagine, cambi, qui: 'qui' });
  assert.deepEqual(el.map((x) => x.key), ['m:a:0', 'm:a:1', 'p:p1', 'c:c2', 'a:e', 'm:b:0', 'm:b:1', 'p:p3']);
  const gruppo = el[2];
  assert.equal(gruppo.k, 'pagine');
  assert.deepEqual(gruppo.pagine.map((p) => p.id), ['p1', 'p2']);
  assert.equal(C.nomeDelGruppo(gruppo), 'orche - YouTube');
  assert.equal(el[6].altrove, true, 'il messaggio arrivato dal telefono lo dice');
  assert.ok(!el[5].altrove);
  assert.equal(el[7].pagine[0].altrove, true);
  assert.ok(!el.some((x) => x.key === 'c:c1'), 'un cambio chiesto in chat ha il segno sulla bolla, non una riga');
});

test('#1705.1: la richiesta di un suggerimento riletta dal filo dice ancora che è del modello', () => {
  const el = C.elementi({ chats: [chat('a', [m('user', 'leggi le notizie', fa(5), { daModello: true }), m('user', 'grazie', fa(4))])] });
  assert.deepEqual(el.map((x) => x.daModello), [true, undefined]);
});

test('#1490: un cambio ritoccato resta all’ora del primo ritocco, e chi allinea dopo l’ultimo lo riceve riscritto', () => {
  const cambi = [{ id: 'z', ts: fa(30), agg: fa(29), via: 'interfaccia', tipo: 'zoom', frase: 'zoom di youtube.com: 125% → 100%', provenienza: 'con un gesto sulla pagina', annullabile: true }];
  const pagine = [{ id: 'p', ts: fa(29.5), url: 'https://www.youtube.com/watch?v=2', titolo: 'jazz' }];
  const el = C.elementi({ pagine, cambi });
  assert.deepEqual(el.map((x) => x.key), ['c:z', 'p:p']);
  assert.equal(el[0].ts, fa(30));
  assert.equal(el[0].fine, fa(29));
  assert.deepEqual(C.pezzo(el, { dopo: fa(29.5) }).elementi.map((x) => x.key), ['c:z'], 'il ritocco dopo l’ultima lettura riscrive la riga');
  assert.equal(C.siFonde({ chats: [chat('h', [m('filo', 'Buongiorno.', fa(29.7), { spontaneo: true })])], cambi }, 'h', { ora: ORA }), false, 'il ritocco è venuto dopo il messaggio di Filo');
});

test('un gruppo di pagine non sta a cavallo di due giorni', () => {
  const ieri = new Date(2026, 9, 17, 23, 50).toISOString();
  const oggi = new Date(2026, 9, 18, 0, 10).toISOString();
  const el = C.elementi({ pagine: [{ id: 'x', ts: ieri, url: 'https://a.it/', titolo: 'A' }, { id: 'y', ts: oggi, url: 'https://b.it/', titolo: 'B' }] });
  assert.deepEqual(el.map((x) => x.key), ['p:x', 'p:y']);
});

test('a pezzi: gli ultimi prima del cursore, mai due con la stessa ora divisi, fino a un punto, quelli arrivati dopo', () => {
  const lista = Array.from({ length: 10 }, (_, i) => ({ key: `k${i}`, ts: fa(100 - i * 10) }));
  lista[4].ts = lista[5].ts;
  const ultimi = C.pezzo(lista, { quanti: 3 });
  assert.deepEqual(ultimi.elementi.map((x) => x.key), ['k7', 'k8', 'k9']);
  assert.equal(ultimi.inizio, false);
  const prima = C.pezzo(lista, { prima: lista[7].ts, quanti: 2 });
  assert.deepEqual(prima.elementi.map((x) => x.key), ['k4', 'k5', 'k6'], 'k4 ha la stessa ora di k5: viene con lui');
  const tutto = C.pezzo(lista, { prima: lista[3].ts, quanti: 50 });
  assert.equal(tutto.inizio, true);
  const fino = C.pezzo(lista, { prima: lista[9].ts, fino: lista[1].ts, quanti: 2 });
  assert.equal(fino.elementi[0].key, 'k0');
  assert.deepEqual(C.pezzo(lista, { dopo: lista[8].ts }).elementi.map((x) => x.key), ['k9']);
});

test('la conversazione che una scheda nuova continua: entro un’ora, o se l’ultima parola è di Filo che ha scritto da sé', () => {
  const recente = chat('r', [m('user', 'ciao', fa(30))]);
  const vecchia = chat('v', [m('user', 'ciao', fa(200))]);
  assert.equal(C.chatCorrente([vecchia, recente], { ora: ORA }).id, 'r');
  assert.equal(C.chatCorrente([vecchia], { ora: ORA }), null);
  // #2876 — la conversazione di una scheda osservata, anche la più recente, non la continua chi scrive nella home.
  const osservata = chat('w', [m('user', 'Luca: metti una canzone', fa(1), { osservata: 'web.whatsapp.com' }), m('filo', 'Fatto.', fa(1))]);
  assert.equal(C.chatCorrente([recente, osservata], { ora: ORA }).id, 'r');
  const spontanea = chat('s', [m('filo', 'Il timer è suonato.', fa(150), { spontaneo: true })]);
  assert.equal(C.chatCorrente([vecchia, spontanea], { ora: ORA }).id, 's');
  const ieri = new Date(ORA - 86400000).toISOString();
  const spontaneaDiIeri = chat('y', [m('filo', 'Il timer è suonato.', ieri, { spontaneo: true })]);
  assert.equal(C.chatCorrente([spontaneaDiIeri], { ora: ORA }), null, 'il saluto di oggi non si fonde con la parola spontanea di ieri');
  const acc = chat('o', [m('user', 'mi chiamo Ada', fa(5))], { onboarding: true });
  const app = chat('e', [m('user', 'x', fa(2))], { app: 'editor', rif: 'f' });
  assert.equal(C.chatCorrente([acc, app], { ora: ORA }), null, 'l’accoglienza e le chat delle app non si continuano dalla home');
  const finita = chat('f', [m('user', 'portami alla home', fa(3))], { finita: true });
  assert.equal(C.chatCorrente([recente, finita], { ora: ORA }), null, 'chiusa apposta dall’utente, l’ultima non si continua');
  const finitaSpontanea = chat('g', [m('filo', 'Il timer è suonato.', fa(3), { spontaneo: true })], { finita: true });
  assert.equal(C.chatCorrente([finitaSpontanea], { ora: ORA }), null);
});

test('il saluto della giornata: dopo le cinque, se nella home oggi non si è detto niente', () => {
  const ieri = chat('i', [m('user', 'buonanotte', new Date(2026, 9, 17, 23, 0).toISOString())]);
  assert.equal(C.serveGiornata([ieri], { ora: ORA }), true);
  assert.equal(C.serveGiornata([ieri], { ora: new Date(2026, 9, 18, 3, 0).getTime() }), false);
  const oggi = chat('o', [m('filo', 'Buongiorno.', new Date(2026, 9, 18, 8, 0).toISOString(), { spontaneo: true })]);
  assert.equal(C.serveGiornata([ieri, oggi], { ora: ORA }), false);
});

test('cercare nel filo: tutte le parole, senza accenti né maiuscole, nei messaggi, nelle pagine e nel contenuto delle schede chiuse', () => {
  const chats = [
    chat('a', [m('user', 'Le ORCHE cacciano in branco?', fa(30)), m('filo', 'Sì, perché collaborano.', fa(29))]),
    chat('e', [m('user', 'orche nel documento', fa(5))], { app: 'editor', rif: 'f' }),
  ];
  const pagine = [
    { id: 'p1', ts: fa(40), url: 'https://youtube.com/watch?v=1', titolo: 'Orche a caccia' },
    { id: 'p2', ts: fa(20), url: 'https://youtube.com/watch?v=1', titolo: 'Orche a caccia' },
  ];
  const schede = [{ url: 'https://natura.it/cetacei', title: 'Cetacei', summary: 'Le orche vivono in gruppi familiari.', closedAt: fa(60) }];
  const r = C.cerca({ chats, pagine, schede }, 'orche');
  assert.deepEqual(r.messaggi.map((x) => x.chat), ['e', 'a']);
  assert.equal(r.messaggi[0].app, 'editor');
  assert.deepEqual(r.pagine.map((x) => x.url), ['https://youtube.com/watch?v=1', 'https://natura.it/cetacei'], 'una pagina vista due volte è una');
  assert.equal(r.pagine[0].id, 'p2');
  assert.match(r.pagine[1].estratto, /orche vivono/);
  assert.equal(C.cerca({ chats }, 'perche').messaggi.length, 1);
  assert.equal(C.cerca({ chats }, 'orche delfini').messaggi.length, 0);
  assert.equal(C.cerca({ chats }, ' ').messaggi.length, 0);
});

test('#869.2 un messaggio trovato porta l\'estratto per la riga e il testo intero per «Copia il testo»', () => {
  const lungo = `Le orche vivono in gruppi. ${'Parole di mezzo sul branco. '.repeat(20)}Alla fine cacciano come in un balletto.`;
  const [r] = C.cerca({ chats: [chat('a', [m('filo', lungo, fa(3))])] }, 'balletto').messaggi;
  assert.match(r.testo, /^…/);
  assert.equal(r.intero, lungo);
});

test('#2388.1 una risposta con parole spiegate si trova, si mostra e si copia come si legge: senza graffe', () => {
  const risposta = 'Il {{DNS|Traduce il nome di un sito nel suo {{indirizzo IP|Il numero del computer.}}.}} risponde subito.';
  const chats = [chat('a', [m('user', 'come funziona?', fa(4)), m('filo', risposta, fa(3))])];
  const [r] = C.cerca({ chats }, 'risponde').messaggi;
  assert.equal(r.testo, 'Il DNS risponde subito.');
  assert.equal(r.intero, 'Il DNS risponde subito.');
  assert.equal(C.cerca({ chats }, 'Traduce').messaggi.length, 0, 'la spiegazione nascosta non è il testo letto');
  // Il titolo di ripiego e l'anteprima di una conversazione che comincia con Filo.
  const A = globalThis.SN_CHAT_ARCHIVE;
  assert.equal(A.fallbackTitle([m('filo', risposta, fa(3))]), 'Il DNS risponde subito.');
  assert.equal(A.excerptOf([m('filo', risposta, fa(3))], 'Altro titolo'), 'Il DNS risponde subito.');
});

test('nei passi allargati una parola corta vale da inizio parola (#1295)', () => {
  const chats = [
    chat('z', [m('user', 'Parliamo di Zen e del respiro', fa(30))]),
    chat('x', [m('user', 'Quando arrivano i pacchi?', fa(20))]),
  ];
  assert.deepEqual(C.cerca({ chats }, 'iva', { largo: true }).messaggi, []);
  assert.equal(C.cerca({ chats }, 'iva').messaggi.length, 1, 'la ricerca stretta resta com’era');
  assert.deepEqual(C.cerca({ chats }, 'zen', { largo: true }).messaggi.map((x) => x.chat), ['z']);
});

test('cercare nel filo mette prima la chat che ne parla davvero: «Mac» intero prima di «macchina», come la ricerca a parole (#1295.1)', () => {
  const chats = [
    chat('mac', [m('user', 'Il mio Mac non si accende', fa(300))], { title: 'Il mio Mac non si accende' }),
    chat('carb', [m('user', 'Aiutami con la carbonara: prendo la macchina e compro lo zenzero', fa(10))], { title: 'Carbonara' }),
    chat('zen', [m('user', 'Parliamo di Zen e del respiro', fa(200))]),
    chat('ai', [m('user', 'Cosa pensi dell’AI generativa?', fa(250))]),
  ];
  const primo = (q, o) => C.cerca({ chats }, q, o).messaggi[0].chat;
  assert.equal(primo('mac'), 'mac');
  assert.equal(primo('la chat sul Mac', { largo: true }), 'mac');
  assert.equal(primo('zen'), 'zen');
  assert.equal(primo('la chat sullo Zen', { largo: true }), 'zen');
  assert.equal(primo('la chat sull’AI', { largo: true }), 'ai');
  // L'ultimo passo, una parola che distingue basta: prima chi ne parla di più.
  assert.equal(primo('Mac carbonara', { largo: true, una: true }), 'carb');
  // La stessa chat in cima nelle due strade: la ricerca a parole (Filo) e il campo del filo.
  for (const q of ['la chat sul Mac', 'la chat sullo Zen', 'la chat sull’AI']) {
    assert.equal(CA.searchWide(chats, q).results[0].id, primo(q, { largo: true }), q);
  }
  // L'estratto sta sulla parola intera.
  assert.match(C.cerca({ chats }, 'mac').messaggi[0].testo, /Mac/);
});

test('cercare nel filo un nome corto con la maiuscola trova il nome, non l’avverbio (#1295.1)', () => {
  const chats = [
    chat('ben', [m('user', 'Stasera esco a cena con Ben', fa(300))]),
    chat('avv', [m('user', 'Ho dormito ben poco, sto bene però', fa(10))]),
    chat('c', [m('user', 'Come funzionano i puntatori in C?', fa(200))]),
  ];
  assert.deepEqual(C.cerca({ chats }, 'Ben').messaggi.map((x) => x.chat), ['ben']);
  assert.deepEqual(C.cerca({ chats }, 'linguaggio C', { largo: true, una: true }).messaggi.map((x) => x.chat), ['c']);
});

test('il campo «Cerca nel filo» usa la regola dei nomi e il testo della chat della ricerca a parole, non una copia (#1711.1)', () => {
  const chats = [
    chat('ben', [m('user', 'Stasera esco a cena con Ben', fa(300))], { title: 'Cena' }),
    chat('avv', [m('user', 'Ho dormito ben poco, sto bene però', fa(10))]),
  ];
  assert.deepEqual(CA.searchWide(chats, 'la chat su Ben').results.map((x) => x.id), ['ben']);
  assert.deepEqual(C.cerca({ chats }, 'la chat su Ben', { largo: true }).messaggi.map((x) => x.chat), ['ben']);
  // Chi domani cambia la regola la cambia per tutte e due le strade: il campo segue quella della ricerca a parole.
  const regola = CA.combaciaStretta;
  const testo = CA.testoDellaChat;
  const letti = [];
  try {
    CA.combaciaStretta = (forti) => { const r = regola(forti); return (p, t) => (t === 'ben' ? p.basso.includes(t) : r(p, t)); };
    CA.testoDellaChat = (c) => { letti.push(c.id); return testo(c); };
    assert.deepEqual(C.cerca({ chats }, 'Ben').messaggi.map((x) => x.chat).sort(), ['avv', 'ben']);
    C.cerca({ chats }, 'cena Ben');
    assert.deepEqual(letti.sort(), ['avv', 'ben'], 'il peso delle parole si misura sul testo della chat della ricerca a parole');
  } finally {
    CA.combaciaStretta = regola;
    CA.testoDellaChat = testo;
  }
  assert.deepEqual(C.cerca({ chats }, 'Ben').messaggi.map((x) => x.chat), ['ben']);
});

test('«cerca nel filo …» apre la ricerca solo con parole da cercare; una frase che chiede altro è di Filo (#2372.2)', () => {
  const parole = {
    'cerca nel filo orche': 'orche',
    'Trova nel filo: ricetta della pasta al forno': 'ricetta della pasta al forno',
    'cerca pane e cipolla nel filo.': 'pane e cipolla',
    'cerca nel filo pane e porta blindata': 'pane e porta blindata',
    'cerca nel filo Italia e USA, consigli di viaggio': 'Italia e USA, consigli di viaggio',
    'cerca nel filo il messaggio di Marco sulle orche': 'il messaggio di Marco sulle orche',
    'cerca nel filo mostra di Monet e copia del biglietto': 'mostra di Monet e copia del biglietto',
    'cerca nel filo filosofia': 'filosofia',
    'cerca nel filo «cosa mi aveva detto Marco?»': 'cosa mi aveva detto Marco?',
    'cerca nel filo "come cacciano le orche"': 'come cacciano le orche',
    'cerca nel filo': '',
    'cerca nel filo:  ': '',
    'cerca nel filo?': '',
  };
  for (const [frase, x] of Object.entries(parole)) assert.equal(C.paroleDaCercare(frase), x, frase);
  const diFilo = [
    'cerca nel filo cosa mi aveva detto Marco sulle orche e fammi un riassunto',
    'cerca nel filo le orche e riassumi',
    'cerca nel filo le orche, poi scrivi una mail a Marco',
    'cerca nel filo la ricetta e mandala a Marco',
    'cerca nel filo la ricetta e poi stampa la lista',
    'cerca nel filo la ricetta e copiala',
    'trova nel filo quando è partito Marco',
    'trova nel filo perché le orche cacciano in branco',
    'cerca nel filo cos’era quel sito di scarpe',
    'cerca nel filo se Marco ha risposto',
    'cerca nel filo Marco e dimmi quando torna',
    'cerca nel filo quello che avevamo deciso',
    'cerca nel filo le orche per farmi un riassunto',
    'cerca nel filo Marco è partito?',
    'trova cosa mi ha detto Marco nel filo',
    'cerca nel filo le orche\nfammi un riassunto',
    'cerca le orche nel filo e fammi un riassunto',
    'cerca nel filosofo',
    'cerca un volo per Roma',
    'cosa c’è nel filo',
    '', null,
  ];
  for (const frase of diFilo) assert.equal(C.paroleDaCercare(frase), null, String(frase));
  // Un testo lunghissimo non blocca la home.
  const lunghi = [
    `cerca nel filo ${'e poi anche '.repeat(20000)}`, `cerca ${'per aaa '.repeat(20000)}`,
    `cerca nel filo per ${'a'.repeat(20000)}`, `cerca a${' '.repeat(20000)}x`, `cerca${' \t'.repeat(20000)}x`,
  ];
  const TETTO = 50;
  const c = costoInUnita(() => { for (const t of lunghi) C.paroleDaCercare(t); }, { tetto: TETTO });
  assert.ok(c.entro, c.come);
});

test('un messaggio di Filo che si fonde riscrive il suo di prima; senza il segno, o con l’utente in mezzo, restano due', () => {
  const st = E.nuovoStato();
  const scrivi = (msg, ts) => E.applica(st, E.crea(E.TIPI.MESSAGGIO, { chat: 'h', msg }, { ts, dispositivo: 'qui', autore: msg.role === 'user' ? 'utente' : 'filo' }));
  scrivi({ role: 'filo', text: 'Il timer è suonato.', spontaneo: true }, fa(10));
  scrivi({ role: 'filo', text: 'Il timer è suonato e il download è finito.', spontaneo: true, fonde: true }, fa(9));
  let c = E.copiaChat(st.chat.get('h'), { dispositivi: true });
  assert.deepEqual(c.messages.map((x) => x.text), ['Il timer è suonato e il download è finito.']);
  assert.equal(c.messages[0].ts, fa(10), 'il messaggio resta dov’era nel filo');
  assert.deepEqual(c.dispositivi, ['qui']);
  assert.equal(c.messages[0].fonde, undefined);
  scrivi({ role: 'user', text: 'grazie' }, fa(8));
  scrivi({ role: 'filo', text: 'Buongiorno.', spontaneo: true, fonde: true }, fa(7));
  c = E.copiaChat(st.chat.get('h'));
  assert.equal(c.messages.length, 3);
  assert.equal(c.dispositivi, undefined);
  scrivi({ role: 'filo', text: 'Il download è finito.', spontaneo: true }, fa(1));
  c = E.copiaChat(st.chat.get('h'));
  assert.deepEqual(c.messages.slice(-2).map((x) => [x.text, x.ts]), [['Buongiorno.', fa(7)], ['Il download è finito.', fa(1)]], 'senza il segno è un messaggio nuovo, alla sua ora');
});

test('si fonde solo un messaggio di Filo recente, di oggi, con niente in mezzo nel filo', () => {
  const saluto = chat('h', [m('filo', 'Buongiorno.', fa(10), { spontaneo: true })]);
  assert.equal(C.siFonde({ chats: [saluto] }, 'h', { ora: ORA }), true);
  assert.equal(C.siFonde({ chats: [chat('h', [m('filo', 'Buongiorno.', fa(5 * 60), { spontaneo: true })])] }, 'h', { ora: ORA }), false, 'ore dopo è un messaggio nuovo');
  const mezzanotte = new Date(2026, 9, 19, 0, 5).getTime();
  assert.equal(C.siFonde({ chats: [chat('h', [m('filo', 'x', new Date(2026, 9, 18, 23, 55).toISOString(), { spontaneo: true })])] }, 'h', { ora: mezzanotte }), false, 'mai fra un giorno e l’altro');
  assert.equal(C.siFonde({ chats: [saluto], pagine: [{ id: 'p', ts: fa(5), url: 'https://a.it/' }] }, 'h', { ora: ORA }), false, 'una pagina visitata in mezzo');
  assert.equal(C.siFonde({ chats: [saluto], cambi: [{ id: 'c', ts: fa(5), via: 'interfaccia' }] }, 'h', { ora: ORA }), false, 'un cambio fatto in mezzo');
  assert.equal(C.siFonde({ chats: [saluto, chat('e', [m('user', 'riassumi', fa(4))], { app: 'editor' })] }, 'h', { ora: ORA }), false, 'un messaggio altrove in mezzo');
  assert.equal(C.siFonde({ chats: [saluto], pagine: [{ id: 'p', ts: fa(20), url: 'https://a.it/' }] }, 'h', { ora: ORA }), true, 'quello che è venuto prima non conta');
  assert.equal(C.siFonde({ chats: [chat('h', [m('filo', 'Fatto.', fa(2))])] }, 'h', { ora: ORA }), false, 'una risposta non si riscrive');
});

test('Filo parla per primo: il secondo evento finisce nello stesso messaggio, e per il modello resta una lettura (#592.4)', async () => {
  const f = azzera();
  const chiesti = [];
  const annunci = [];
  Parla.collega({
    puoParlare: async () => true,
    genera: async ({ eventi, fondi, precedente }) => {
      chiesti.push({ eventi: eventi.map((e) => e.tipo), fondi, precedente });
      return { message: eventi.map((e) => `${e.tipo}: ${e.testo}`).join(' · '), suggestions: [] };
    },
    annuncia: (a) => annunci.push(a),
  });
  await Parla.giro({ subito: [{ tipo: 'timer', testo: 'timer «pasta»' }] });
  await Parla.giro({ subito: [{ tipo: 'download', testo: 'fattura.pdf' }] });
  const [c] = await f.chats();
  assert.equal(c.messages.length, 1);
  assert.equal(c.messages[0].text, 'timer: timer «pasta» · download: fattura.pdf');
  assert.deepEqual(chiesti[1], { eventi: ['timer', 'download'], fondi: true, precedente: 'timer: timer «pasta»' });
  assert.equal(annunci[1].fuso, true);
  assert.equal(annunci[1].i, 0);
  const lettura = FC.letturaDaFuori(c.messages[0]);
  assert.equal(lettura && lettura.type, 'TESTO_DI_FUORI', 'i nomi di file e sveglie dentro il messaggio non diventano parole di Filo');
  assert.equal(CA.toStoredMessage({ role: 'filo', text: 'x', spontaneo: true, motivi: [{ tipo: 'timer', testo: 't' }] }).spontaneo, true);
});

test('il prompt del messaggio dice perché Filo scrive, e quando sostituisce il suo messaggio di prima', () => {
  const P = globalThis.SN_CONST.PROMPTS;
  const eventi = globalThis.SN_ESTERNO.imbusta({ tipo: 'TESTO_SALVATO', conIntestazione: true, testo: '- è suonato timer «pasta»' });
  const p = P.filoDashboard({ eventi, fondi: true, ultimoMessaggio: 'Il timer è suonato.' });
  assert.match(p, /PERCHÉ SCRIVI ADESSO:[\s\S]*pasta/);
  assert.match(p, /scrivine UNO che lo sostituisca/);
  assert.match(p, /preparare la dashboard/);
  assert.match(P.filoDashboard({}), /message resta vuoto/);
});

// Misurato a 2,5 unità da solo (2.000 chat e 20.000 pagine), quasi 5 con la suite unit in parallelo: alloca molto, e il
// riferimento no. Un costo quadratico costerebbe centinaia di volte tanto: il tetto prende quello, non il carico.
const TETTO = 12;
test('con migliaia di eventi le righe e il pezzo da mostrare si fanno senza attesa', () => {
  const chats = [];
  for (let i = 0; i < 2000; i++) {
    const t0 = ORA - (2000 - i) * 3600000;
    chats.push(chat(`c${i}`, [m('user', `domanda ${i}`, new Date(t0).toISOString()), m('filo', `risposta ${i}`, new Date(t0 + 1000).toISOString())]));
  }
  const pagine = Array.from({ length: 20000 }, (_, i) => ({ id: `p${i}`, ts: new Date(ORA - (20000 - i) * 360000).toISOString(), url: `https://s${i % 50}.it/${i}`, titolo: `Pagina ${i}` }));
  let r = null;
  const c = costoInUnita(() => { r = C.pezzo(C.elementi({ chats, pagine, cambi: [], qui: 'qui' })); }, { tetto: TETTO });
  assert.ok(r.elementi.length > 0 && r.elementi.length <= C.PEZZO + 2);
  assert.ok(c.entro, c.come);
});

// #872 — la Cronologia non c'è più: una scheda chiusa ritrovata nel filo porta la sua voce d'archivio, così si riapre
// com'era (scroll, paese), anche quando la ricerca l'ha trovata fra le visite per il titolo.
test('una scheda chiusa ritrovata nel filo porta la sua voce d’archivio', () => {
  const C = globalThis.SN_FILO_CODA;
  const pagine = [{ id: 'v1', ts: '2026-09-01T10:00:00.000Z', url: 'https://a.test/orche', titolo: 'Orche' }];
  const schede = [
    { id: 'arch-vecchia', url: 'https://a.test/orche', title: 'Orche', closedAt: '2026-08-01T10:00:00.000Z' },
    { id: 'arch-nuova', url: 'https://a.test/orche', title: 'Orche', closedAt: '2026-09-01T11:00:00.000Z' },
    { id: 'arch-contenuto', url: 'https://b.test/', title: 'Altro', summary: 'branchi di orche nel nord', closedAt: '2026-08-02T10:00:00.000Z' },
  ];
  const r = C.cerca({ chats: [], pagine, schede }, 'orche');
  const titolo = r.pagine.find((p) => p.url === 'https://a.test/orche');
  assert.equal(titolo.archivio, 'arch-nuova');
  assert.equal(titolo.id, 'v1');
  const contenuto = r.pagine.find((p) => p.url === 'https://b.test/');
  assert.equal(contenuto.archivio, 'arch-contenuto');
  assert.ok(contenuto.estratto.includes('orche'));
  // Una visita entrata dall'archivio (le schede di prima del filo) lo dice da sé.
  const migrata = C.cerca({ chats: [], pagine: [{ id: 'v9', ts: '2026-01-01T00:00:00.000Z', url: 'https://c.test/', titolo: 'Delfini', archivio: 'arch-9' }], schede: [] }, 'delfini');
  assert.equal(migrata.pagine[0].archivio, 'arch-9');
});

test('una riga tardiva si posa subito dopo la sua chat, e chi chiede le novità la riceve lo stesso (#1295)', () => {
  const t = (s) => `2026-10-20T07:01:${s}.000Z`;
  const kant = { id: 'k', messages: [
    { role: 'user', text: 'Parlami di Kant', ts: t('01') },
    { role: 'user', text: '/sleep 4', ts: t('02') },
    { role: 'filo', text: 'ESITO', ts: t('10'), tardiva: true },
    { role: 'filo', text: 'ESITO 2', ts: t('11'), tardiva: true },
  ] };
  const carbonara = { id: 'c', messages: [{ role: 'user', text: 'Carbonara?', ts: t('05') }, { role: 'filo', text: 'Così.', ts: t('06') }] };
  const el = C.elementi({ chats: [kant, carbonara] });
  assert.deepEqual(el.map((e) => e.text), ['Parlami di Kant', '/sleep 4', 'ESITO', 'ESITO 2', 'Carbonara?', 'Così.']);
  const novita = C.pezzo(el, { dopo: t('06') }).elementi.map((e) => e.text);
  assert.deepEqual(novita, ['ESITO', 'ESITO 2']);
  // Senza il segno conta l'ora d'arrivo, come sempre.
  const senza = C.elementi({ chats: [{ ...kant, messages: kant.messages.map(({ tardiva, ...m }) => m) }, carbonara] });
  assert.deepEqual(senza.map((e) => e.text).slice(-2), ['ESITO', 'ESITO 2']);
  assert.equal(CA.toStoredMessage({ role: 'filo', text: 'x', tardiva: true }).tardiva, true);
  assert.equal(CA.toStoredMessage({ role: 'user', text: 'x', tardiva: true }).tardiva, undefined);
});

// #3031 — filo(vai) e ?evento= con l'id di una conversazione: il posto è la chiave che elementi() dà a schermo.
test('il posto di una conversazione è la chiave e l\'ora che la home le dà: il primo messaggio visibile, o la riga dell\'app', () => {
  const casa = chat('h', [{ role: 'user', text: '', ts: fa(30) }, { role: 'user', text: 'Pane?', ts: fa(29) }, { role: 'filo', text: 'Sì.', ts: fa(28) }]);
  const aiuto = chat('a', [{ role: 'user', text: 'Iscriviti?', ts: fa(20) }], { app: 'aiuto', soggetto: 'YouTube' });
  const el = C.elementi({ chats: [casa, aiuto] });
  const p = C.postoDellaChat(casa);
  assert.deepEqual(p, { tipo: 'chat', chat: 'h', i: 1, ts: fa(29), app: null });
  assert.ok(el.some((e) => e.key === `m:h:${p.i}` && e.ts === p.ts), 'il messaggio vuoto non si vede: il posto è il primo che si vede');
  const q = C.postoDellaChat(aiuto);
  assert.deepEqual(q, { tipo: 'chat', chat: 'a', app: 'aiuto', ts: el.find((e) => e.key === 'a:a').ts });
  assert.equal(C.postoDellaChat({ ...casa, nascosta: true }).nascosta, true);
  assert.equal(C.postoDellaChat(chat('v', [{ role: 'user', text: '', ts: fa(5) }])), null);
  assert.equal(C.postoDellaChat(null), null);
});

test('il filo dice dove sta una conversazione per id, e un evento resta un evento', async () => {
  const F = azzera();
  await F.transazione(async (t) => {
    await t.scrivi([
      t.evento(E.TIPI.CHAT_APERTA, { chat: 'k1' }, { autore: 'utente', ts: fa(10) }),
      t.evento(E.TIPI.MESSAGGIO, { chat: 'k1', msg: { role: 'user', text: 'Parlami di Kant' } }, { autore: 'utente', ts: fa(10) }),
      t.evento(E.TIPI.MESSAGGIO, { chat: 'k1', msg: { role: 'filo', text: 'Volentieri.' } }, { autore: 'filo', ts: fa(9) }),
    ]);
  });
  const d = await F.dove('k1');
  assert.deepEqual({ tipo: d.tipo, chat: d.chat, i: d.i, ts: d.ts }, { tipo: 'chat', chat: 'k1', i: 0, ts: fa(10) });
  const conIds = await F.chat('k1', { ids: true });
  assert.equal((await F.dove(conIds.eids[1])).tipo, 'messaggio');
  assert.equal(await F.dove('non-esiste'), null);
  assert.equal(await F.dove(''), null);
});

test('la riflessione è una riga per giornata, coi suoi cambi dentro e senza dire alla pagina l’azione che aspetta un sì (#3450)', () => {
  const cambio = (o) => ({ via: 'riflessione', annullabile: true, frase: `cambio ${o.id}`, ...o });
  const ev = (o) => ({ giorno: '2026-12-22', da: fa(600), ts: fa(60), ...o });
  const voci = [
    { id: 'v1', k: 'fatta', testo: 'cambio c1', cambi: ['c1'] },
    { id: 'v2', k: 'proposta', stato: 'attesa', testo: 'una proposta', azione: { type: 'IMPOSTA_PREFERENZA', valore: 'segreto' }, firma: 'segreto' },
  ];
  const el = (cambi, riflessioni) => C.elementi({ cambi, riflessioni });
  const dueVersioni = [ev({ titolo: 'prima', voci: [voci[0]] }), ev({ titolo: 'dopo', voci })];

  let r = el([cambio({ id: 'c1', ts: fa(60) })], dueVersioni);
  assert.equal(r.length, 1, 'il cambio sta nella riga, non per conto suo, e la giornata non si ripete');
  assert.equal(r[0].titolo, 'dopo');
  assert.deepEqual(r[0].voci[0].daAnnullare, ['c1']);
  assert.ok(!JSON.stringify(r).includes('segreto'));

  const annullo = cambio({ id: 'c2', annulla: 'c1', via: 'interfaccia', ts: fa(5) });
  r = el([cambio({ id: 'c1', ts: fa(60), annullatoDa: 'c2' }), annullo], dueVersioni);
  assert.equal(r.length, 1, 'annullare non aggiunge una riga');
  assert.deepEqual([r[0].voci[0].daAnnullare, r[0].voci[0].daRifare], [[], ['c2']]);
  assert.equal(r[0].fine, annullo.ts, 'chi chiede le novità la riceve di nuovo');

  assert.deepEqual(el([], [ev({ titolo: '', voci: [] })]), [], 'niente fatto, nessuna riga');
  assert.equal(el([], [ev({ titolo: 'i crediti sono finiti', voci: [], crediti: true })])[0].crediti, true);
});
