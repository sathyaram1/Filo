// I compiti delle routine (#1196): le regole pure della scheda e dello script (src/shared/compiti.js), la porta del
// main verso ownerCompiti (handlers/auth.js) e le regole Firestore che li chiudono ai client. Harness della porta come
// routineCrediti.test.mjs: handler vero, server HTTP locale.

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
// L'ordine del loader del main: gli ambiti prima dei compiti, che ne prendono quelli attivi.
require(join(ROOT, 'src', 'shared', 'ambiti.js'));
require(join(ROOT, 'src', 'shared', 'ricorrenti.js'));
require(join(ROOT, 'src', 'shared', 'compiti.js'));
const K = globalThis.SN_COMPITI;
const A = globalThis.SN_AMBITI;

const fase = (extra) => Object.assign({ id: 'C-3', tipo: 'fase', feedbackNum: '#1196', fase: 'verifica', stato: 'aperto', aperto: true, urgenza: 38, priorita: 2, fiducia: 'fidato', figlio: false, biglietti: [] }, extra);

test('etichetta: «#N · fase» per un compito di un feedback, «C-n · titolo» per uno scritto a mano', () => {
  assert.equal(K.etichetta(fase()), '#1196 · verifica');
  assert.equal(K.etichetta(fase({ fase: 'controllo', feedbackNum: '#7.2' })), '#7.2 · controllo cieco');
  assert.equal(K.etichetta(fase({ fase: 'primo' })), '#1196 · primo lavoro');
  assert.equal(K.etichetta({ id: 'C-12', tipo: 'manuale', titolo: '  Guarda i log  ' }), 'C-12 · Guarda i log');
  assert.equal(K.etichetta({ id: 'C-12', tipo: 'manuale', titolo: '' }), 'C-12');
  assert.equal(K.etichetta(null), '');
});

test('etichetta: l\'istanza di un ricorrente col suo nome, un\'unione coi numeri dei feedback', () => {
  assert.equal(K.etichetta({ id: 'C-12', tipo: 'ricorrente', titolo: 'Revisione delle domande', ricorrenteId: 'r1' }), 'C-12 · Revisione delle domande');
  assert.equal(K.etichetta({ id: 'C-13', tipo: 'unione', titolo: 'Unione di #12, #15', feedbackNums: ['#12', '#15'] }), 'C-13 · Unione di #12, #15');
  assert.equal(K.etichetta({ id: 'C-13', tipo: 'unione', titolo: '', feedbackNums: ['#12', '#15'] }), 'C-13 · Unione di #12, #15', 'senza titolo lo dicono i numeri');
  assert.match(K.urgenzaTesto({ tipo: 'ricorrente', urgenza: 30 }), /ricorrente/);
  assert.match(K.urgenzaTesto({ tipo: 'unione', urgenza: 20 }), /unioni/);
  for (const tipo of ['smistamento', 'risposta']) {
    assert.equal(K.urgenzaTesto({ tipo, urgenza: 66 }), 'Urgenza 66, sopra ogni feedback perché lavora su una tua domanda', tipo);
  }
});

test('perché aspetta: la frase del server, o «non prima di» in ora italiana, solo per chi è in attesa', () => {
  const adesso = Date.UTC(2026, 9, 25, 10, 0);
  const domani = Date.UTC(2026, 9, 26, 5, 0); // le 06:00 a Roma, ora solare
  assert.equal(K.attesaTesto({ stato: 'aperto', aperto: true, attesa: 'aspetta l’ambiente dei riservati.' }, adesso), 'aspetta l’ambiente dei riservati');
  assert.equal(K.attesaTesto({ stato: 'aperto', aperto: true, attesa: 'l’ambito posta non è ancora attivo', nonPrimaDi: domani }, adesso), 'l’ambito posta non è ancora attivo', 'la frase del server vince');
  assert.equal(K.attesaTesto({ stato: 'aperto', aperto: true, attesa: '', nonPrimaDi: domani }, adesso), 'non prima di lun 26/10 06:00');
  assert.equal(K.attesaTesto({ stato: 'aperto', aperto: true, nonPrimaDi: adesso - 1 }, adesso), '', 'un «non prima» passato non ferma niente');
  assert.equal(K.attesaTesto({ stato: 'in_corso', aperto: true, attesa: 'x' }, adesso), '');
  assert.equal(K.attesaTesto({ stato: 'fatto', aperto: false, attesa: 'x' }, adesso), '');
  assert.equal(K.attesaTesto(null), '');
});

test('«non prima di» (#2014): ritardi, date in ora italiana, ISO con la zona; storte, passate e lontane rifiutate', () => {
  const adesso = Date.UTC(2026, 11, 17, 21, 0); // le 22:00 a Roma, ora solare
  const H = 60 * 60 * 1000;
  const ms = (v) => { const r = K.leggiNonPrimaDi(v, adesso); assert.equal(r.ok, true, `${v}: ${r.testo}`); return r.ms; };
  assert.equal(ms('+2h'), adesso + 2 * H);
  assert.equal(ms('+1d'), adesso + 24 * H);
  assert.equal(ms(' +36H '), adesso + 36 * H);
  assert.equal(ms('2026-12-20 09:00'), Date.UTC(2026, 11, 20, 8, 0), 'senza zona è ora italiana');
  assert.equal(ms('2026-12-20T09:00'), Date.UTC(2026, 11, 20, 8, 0));
  assert.equal(ms('2026-12-20'), Date.UTC(2026, 11, 19, 23, 0), 'solo il giorno: la mezzanotte italiana');
  assert.equal(ms('2027-07-01 09:00'), Date.UTC(2027, 6, 1, 7, 0), 'd’estate Roma sta a +2');
  assert.equal(ms('20/12/2026 09:30'), Date.UTC(2026, 11, 20, 8, 30));
  assert.equal(ms('2026-12-20T09:00:00Z'), Date.UTC(2026, 11, 20, 9, 0));
  assert.equal(ms('2026-12-20T09:00:00.000+01:00'), Date.UTC(2026, 11, 20, 8, 0));
  for (const [v, attesa] of [
    ['', /vuole una data e ora/], ['   ', /vuole una data e ora/], ['domani', /non è una data e ora/], ['+2w', /non è una data e ora/],
    ['+0h', /non è un giorno o un'ora che esiste/], ['2026-02-30 10:00', /non è un giorno/], ['2026-12-20 25:00', /non è un giorno/],
    ['31/04/2027', /non è un giorno/], ['2026-12-17 21:00', /già passato \(gio 17\/12 21:00\)/], ['2020-01-01T00:00Z', /già passato/],
    ['2028-01-01', /più di 366 giorni.*controlla l'anno/], ['+400d', /più di 366 giorni/], ['<b>x</b>', /non è una data e ora/],
  ]) {
    const r = K.leggiNonPrimaDi(v, adesso);
    assert.equal(r.ok, false, v);
    assert.match(r.testo, attesa, v);
  }
  assert.equal(K.leggiNonPrimaDi(undefined, adesso).ok, false);
  assert.equal(ms(adesso + H), adesso + H, 'in ms, come la manda la pagina al main');
  assert.match(K.leggiNonPrimaDi(adesso - H, adesso).testo, /già passato/);
  assert.match(K.leggiNonPrimaDi(Number.NaN, adesso).testo, /non è un giorno/);
});

test('un compito nuovo porta «non prima di» in ms; vuoto parte al suo turno; storto non passa', () => {
  const adesso = Date.UTC(2026, 11, 17, 21, 0);
  const base = { titolo: 'Revisione di sicurezza', istruzioni: 'Leggi i canali.', urgenza: 45 };
  assert.equal(K.validaNuovo(Object.assign({ nonPrimaDi: '+2h' }, base), undefined, adesso).compito.nonPrimaDi, adesso + 2 * 60 * 60 * 1000);
  for (const vuoto of [undefined, null, '', '   ']) {
    const v = K.validaNuovo(Object.assign({ nonPrimaDi: vuoto }, base), undefined, adesso);
    assert.equal(v.ok, true);
    assert.equal('nonPrimaDi' in v.compito, false, String(vuoto));
  }
  assert.match(K.validaNuovo(Object.assign({ nonPrimaDi: 'dopodomani' }, base), undefined, adesso).testo, /non è una data e ora/);
});

test('ambiti di un compito: quelli attivi del server; senza, quelli attivi del codice', () => {
  assert.deepEqual([...K.AMBITI], A.attivi(), 'gli ambiti iniziali attivi, non più solo lavoro e server');
  const r = { ambiti: A.elenco({ notizie: { operazioni: ['feedback.apri'], nonPuo: 'altro' } }) };
  assert.deepEqual(K.ambitiAttivi(r), A.attivi({ notizie: { operazioni: ['feedback.apri'], nonPuo: 'altro' } }));
  assert.ok(K.ambitiAttivi(r).includes('notizie'), 'un ambito approvato dall’owner si sceglie');
  assert.equal(K.ambitiAttivi(r).includes('posta'), false, 'uno non ancora attivo no');
  assert.deepEqual(K.ambitiAttivi({ ambiti: [] }), [...K.AMBITI]);
  assert.deepEqual(K.ambitiAttivi(null), [...K.AMBITI]);
});

test('scelte di un compito: con l\'elenco del server vale l\'elenco; senza, il main non chiude fuori un ambito approvato', () => {
  const base = { urgenza: 30, modello: 'opus', sforzo: 'high' };
  assert.deepEqual(K.validaScelte({ ...base, ambito: 'domande' }), { ok: true, scelte: { urgenza: 30, modello: 'opus', sforzo: 'high', ambito: 'domande' } });
  assert.equal(K.validaScelte({ ...base, ambito: 'notizie' }).ok, true, 'un nome che il codice non conosce lo decide il server');
  assert.equal(K.validaScelte({ ...base, ambito: 'posta' }).ok, false, 'uno iniziale non ancora attivo no');
  assert.equal(K.validaScelte({ ...base, ambito: 'posta' }, undefined, { spenti: true }).ok, true, 'un ricorrente può aspettarlo');
  assert.equal(K.validaScelte({ ...base, ambito: 'Non Valido!' }, undefined, { spenti: true }).ok, false);
  assert.equal(K.validaScelte({ ...base, ambito: 'notizie' }, ['lavoro', 'server']).testo, 'Ambito fra lavoro, server.');
  assert.equal(K.validaScelte({ ...base, ambito: 'coda' }, ['coda']).ok, true);
  assert.equal(K.validaScelte({ ...base, urgenza: 100, ambito: 'coda' }).ok, false);
  assert.equal(K.validaNuovo({ titolo: 'x', urgenza: 5, ambito: 'domande' }).ok, true, 'un compito a mano prende ogni ambito attivo');
  assert.equal(K.validaNuovo({ titolo: 'x', urgenza: 5, ambito: 'domande' }, ['lavoro']).ok, false);
  assert.equal(K.frase('il ricorrente vuole un nome'), 'Il ricorrente vuole un nome.');
  assert.equal(K.frase('Già detto.'), 'Già detto.');
  assert.equal(K.frase(''), '');
});

test('costo: la somma delle chiamate che ne dichiarano uno; nessuna = non si sa, non zero', () => {
  assert.equal(K.costoTotale(fase({ biglietti: [{ costo: 1.2 }, { costo: null }, { costo: 0.35 }] })), 1.55);
  assert.equal(K.costoTotale(fase({ biglietti: [{ costo: null }] })), null);
  assert.equal(K.costoTotale(fase({ biglietti: [{ costo: 0 }] })), 0);
  assert.equal(K.costoTesto(1.5), '1,50 $');
  assert.equal(K.costoTesto(null), '');
  assert.equal(K.costoTesto(0.004), 'meno di 0,01 $', 'un costo vero non si scrive zero');
  assert.equal(K.costoTesto(1.5, true), 'almeno 1,50 $');
  assert.equal(K.costoTesto(1234.5), '1.234,50 $', 'il punto delle migliaia anche sopra i mille (#1261)');
  assert.equal(K.costoParziale(fase({ biglietti: [{ costo: 1 }, { costo: null }] })), true);
  assert.equal(K.costoParziale(fase({ biglietti: [{ costo: 1 }], bigliettiTolti: 3 })), true, 'le chiamate non tenute non hanno un costo qui');
  assert.equal(K.costoParziale(fase({ biglietti: [{ costo: 1 }] })), false);
});

test('modelli e sforzi sono quelli di Automazioni: una scelta nuova arriva anche qui', () => {
  require(join(ROOT, 'src', 'shared', 'routineModelli.js'));
  const RM = globalThis.SN_ROUTINE_MODELLI;
  assert.deepEqual([...K.MODELLI], RM.SCELTE.model.map((s) => s.id));
  assert.deepEqual([...K.SFORZI], RM.SCELTE.effort.map((s) => s.id));
});

test('durate, modello e urgenza detti per l\'owner', () => {
  assert.equal(K.durataTesto(40e3), '40 s');
  assert.equal(K.durataTesto(12 * 60e3), '12 min');
  assert.equal(K.durataTesto(185 * 60e3), '3 h 05');
  assert.equal(K.durataTesto(-1), '');
  assert.equal(K.modelloTesto('opus', 'high'), 'opus · high');
  assert.match(K.modelloTesto('', ''), /agente/);
  assert.equal(K.urgenzaTesto(fase({ figlio: true, fiducia: 'non_fidato' })), 'Urgenza 38: priorità 2, verifica, non fidato, figlio di un altro feedback');
  assert.match(K.urgenzaTesto({ tipo: 'manuale', urgenza: 45 }), /chi l'ha creato/);
});

test('dividi: in corso a parte, gli aperti restano nell\'ordine del server', () => {
  const d = K.dividi({ aperti: [fase({ id: 'a' }), fase({ id: 'b', stato: 'in_corso' }), fase({ id: 'c' })], storico: [fase({ id: 'z', stato: 'fatto' })] });
  assert.deepEqual([d.inAttesa.map((c) => c.id), d.inCorso.map((c) => c.id), d.storico.map((c) => c.id)], [['a', 'c'], ['b'], ['z']]);
  assert.deepEqual(K.dividi(null), { inAttesa: [], inCorso: [], storico: [] });
});

test('un compito scritto a mano: le stesse regole del server, rifiutate col numero', () => {
  assert.deepEqual(K.validaNuovo({ titolo: ' Esplora ', istruzioni: ' x ', urgenza: '45', modello: 'sonnet', sforzo: '' }),
    { ok: true, compito: { titolo: 'Esplora', istruzioni: 'x', urgenza: 45, modello: 'sonnet', sforzo: '', ambito: 'lavoro' } });
  assert.match(K.validaNuovo({ titolo: '   ', urgenza: 5 }).testo, /titolo/);
  assert.match(K.validaNuovo({ titolo: 'x'.repeat(301), urgenza: 5 }).testo, /301.*300/);
  assert.match(K.validaNuovo({ titolo: 'x', istruzioni: 'y'.repeat(40001), urgenza: 5 }).testo, /40001.*40000/);
  for (const u of ['', '4.5', 'tanto', 100, -1, null]) assert.equal(K.validaNuovo({ titolo: 'x', urgenza: u }).ok, false, String(u));
  assert.equal(K.validaNuovo({ titolo: 'x', urgenza: 0 }).ok, true);
  assert.equal(K.validaNuovo({ titolo: 'x', urgenza: 5, modello: 'gpt-5' }).ok, false);
  assert.equal(K.validaNuovo({ titolo: 'x', urgenza: 5, sforzo: 'altissimo' }).ok, false);
  assert.equal(K.validaNuovo({ titolo: 'x', urgenza: 5, ambito: 'posta' }).ok, false);
  assert.equal(K.validaNuovo({ titolo: '<img src=x onerror=alert(1)>', urgenza: 5 }).ok, true, 'il testo è testo: chi lo mostra usa textContent');
});

test('le regole Firestore chiudono compiti e indice a ogni client, owner compreso', () => {
  const RULES = readFileSync(join(ROOT, 'firestore.rules'), 'utf8');
  for (const p of ['/compiti/{id}', '/compiti-indice/{id}']) {
    const i = RULES.indexOf(`match ${p} {`);
    assert.ok(i >= 0, `manca il blocco ${p}`);
    const apre = i + `match ${p} {`.length;
    const corpo = RULES.slice(apre, RULES.indexOf('}', apre)).replace(/\/\/[^\n]*/g, '').trim();
    assert.equal(corpo, 'allow read, write: if false;', p);
  }
  assert.equal([...RULES.matchAll(/match\s+\/compiti\//g)].length, 1, 'un solo blocco apre i compiti');
});

// ── La porta del main ────────────────────────────────────────────────────────

let server;
let rispondi = () => ({ status: 200, body: { result: { ok: true } } });
let ricevute = [];
let handlers;
let MSG;
let admin = true;

before(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      let data = {};
      try { data = JSON.parse(raw).data || {}; } catch (_) {}
      ricevute.push({ path: req.url, data });
      const r = rispondi(data);
      res.writeHead(r.status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r.body));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.FILO_FUNCTIONS_BASE = `http://127.0.0.1:${server.address().port}`;
  const authPath = require.resolve(join(ROOT, 'src', 'main', 'auth', 'google-auth.js'));
  require.cache[authPath] = {
    id: authPath, filename: authPath, loaded: true,
    exports: {
      isSignedIn: () => true, isAdmin: () => admin, getIdToken: async () => 'token-di-prova',
      getProfile: () => ({ email: 'owner@esempio' }), getUid: async () => 'uid-owner', getAccessToken: async () => '',
      onChange: () => () => {},
    },
  };
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  require(join(ROOT, 'src', 'shared', 'messages.js'));
  MSG = globalThis.SN_MSG.MSG;
  const register = require(join(ROOT, 'src', 'main', 'services', 'handlers', 'auth.js'));
  handlers = new Map();
  register((type, fn) => handlers.set(type, fn), { MSG, broadcastToTabs() {}, broadcastToFiloPages() {}, broadcastLiveUpdate() {} });
});

after(async () => {
  delete process.env.FILO_FUNCTIONS_BASE;
  await new Promise((r) => server.close(r));
});

function chiama(msg, origine = 'filo://manage/manage.html', mittente = { isShell: true }) {
  const h = handlers.get(msg.type);
  assert.ok(h, `il main non registra ${msg.type}`);
  ricevute = [];
  return h(msg, mittente, origine);
}

test('elenco: va a ownerCompiti con la pagina chiesta e torna con aperti, storico, «altri» e ambiti', async () => {
  const ambiti = A.elenco();
  rispondi = () => ({ status: 200, body: { result: { ok: true, aperti: [fase()], storico: [], altri: true, adesso: 5, ambiti } } });
  const r = await chiama({ type: MSG.COMPITI_ELENCO, storico: 100, prima: 1234 });
  assert.deepEqual(ricevute.map((x) => [x.path, x.data]), [['/ownerCompiti', { op: 'elenco', storico: 100, prima: 1234 }]]);
  assert.deepEqual([r.ok, r.aperti.length, r.storico.length, r.altri, r.adesso], [true, 1, 0, true, 5]);
  assert.deepEqual(r.ambiti, ambiti);
});

test('elenco a delta (#2468): dopo la prima lettura il main chiede solo i cambiati e dà alla pagina l’elenco intero, fuso', async () => {
  const manuale = (id, extra = {}) => Object.assign({ id, numero: Number(id.slice(2)), tipo: 'manuale', stato: 'aperto', aperto: true, urgenza: 30, creatoIl: 10, biglietti: [] }, extra);
  rispondi = (data) => {
    if (!(Number(data.dopo) > 0)) {
      return { status: 200, body: { result: { ok: true, aperti: [manuale('C-1'), manuale('C-2'), manuale('C-3')], storico: [manuale('C-8', { aperto: false, stato: 'fatto', chiusoIl: 50 })], altri: false, adesso: 1000, ambiti: [] } } };
    }
    // Cambiati dopo `dopo`: C-2 sale di urgenza, C-3 è chiuso.
    return { status: 200, body: { result: { ok: true, delta: true, aperti: [manuale('C-2', { urgenza: 90 })], storico: [manuale('C-3', { aperto: false, stato: 'annullato', chiusoIl: 900 })], adesso: 2000, ambiti: [] } } };
  };
  const prima = await chiama({ type: MSG.COMPITI_ELENCO, storico: 77 });
  assert.deepEqual(ricevute.map((x) => x.data), [{ op: 'elenco', storico: 77 }]);
  assert.deepEqual(prima.aperti.map((c) => c.id), ['C-1', 'C-2', 'C-3']);

  const seconda = await chiama({ type: MSG.COMPITI_ELENCO, storico: 77 });
  assert.deepEqual(ricevute.map((x) => x.data), [{ op: 'elenco', storico: 77, dopo: 1000 }]);
  assert.deepEqual(seconda.aperti.map((c) => [c.id, c.urgenza]), [['C-2', 90], ['C-1', 30]], 'il cambiato aggiornato e in ordine, il chiuso esce, il non toccato resta');
  assert.deepEqual(seconda.storico.map((c) => c.id), ['C-3', 'C-8']);
  assert.equal(seconda.adesso, 2000);

  const terza = await chiama({ type: MSG.COMPITI_ELENCO, storico: 77 });
  assert.equal(ricevute[0].data.dopo, 2000, 'il delta riparte dall’ora del server dell’ultima risposta');
  assert.deepEqual(terza.aperti.map((c) => c.id), ['C-2', 'C-1']);

  // I più vecchi dello storico sono un'altra vista: si chiedono sempre interi.
  await chiama({ type: MSG.COMPITI_ELENCO, storico: 77, prima: 50 });
  assert.equal('dopo' in ricevute[0].data, false);
});

const SCALA = { priorita3: { da: 50, a: 63 }, risposta: 65, smistamento: 66 };

test('la scala dell’urgenza arriva dal server alla pagina, anche quando il main risponde a delta (#2702.3)', async () => {
  rispondi = (data) => ({ status: 200, body: { result: Number(data.dopo) > 0
    ? { ok: true, delta: true, aperti: [], storico: [], adesso: 3000 }
    : { ok: true, aperti: [], storico: [], altri: false, adesso: 2500, ambiti: [], scala: SCALA } } });
  assert.deepEqual((await chiama({ type: MSG.COMPITI_ELENCO, storico: 31 })).scala, SCALA);
  const delta = await chiama({ type: MSG.COMPITI_ELENCO, storico: 31 });
  assert.equal(ricevute[0].data.dopo, 2500, 'la seconda è a delta');
  assert.deepEqual(delta.scala, SCALA, 'il delta senza scala tiene quella della lettura intera');
});

test('l’aiuto del campo Urgenza scrive i numeri del server, e senza numeri non ne inventa (#2702.3)', () => {
  assert.equal(K.urgenzaAiuto(SCALA), 'Più alta passa prima. I feedback a priorità 3 stanno da 50 a 63, «Gestisci la risposta» a 65 e «Gestisci la domanda» a 66.');
  assert.equal(K.urgenzaAiuto({ priorita3: { da: 52, a: 70 }, risposta: 75, smistamento: 76 }),
    'Più alta passa prima. I feedback a priorità 3 stanno da 52 a 70, «Gestisci la risposta» a 75 e «Gestisci la domanda» a 76.', 'una tabella cambiata sul server cambia la frase');
  for (const v of [null, undefined, {}, 'x', [], { priorita3: { da: '50', a: 63 }, risposta: 4.5, smistamento: 120 }]) {
    assert.equal(K.urgenzaAiuto(v), 'Più alta passa prima', JSON.stringify(v));
  }
  assert.equal(K.urgenzaAiuto({ risposta: 65 }), 'Più alta passa prima. «Gestisci la risposta» a 65.');
});

test('nessuna pagina copia i numeri della tabella dell’urgenza: li chiede al server (#2702.3)', () => {
  for (const f of ['manage.html', 'manageRicorrenti.js', 'manageCompiti.js']) {
    const s = readFileSync(join(ROOT, 'src', 'pages', 'manage', f), 'utf8');
    assert.doesNotMatch(s, /priorità 3 stanno da \d|«Gestisci la (risposta|domanda)» a \d/, f);
  }
});

test('crea: il main rifiuta prima del server quello che il server rifiuterebbe; il resto passa ripulito', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, id: 'C-9', numero: 9 } } });
  const no = await chiama({ type: MSG.COMPITO_CREA, compito: { titolo: '', urgenza: 5 } });
  assert.equal(no.ok, false);
  assert.equal(ricevute.length, 0, 'niente chiamata per un compito storto');
  const r = await chiama({ type: MSG.COMPITO_CREA, compito: { titolo: ' Esplora ', urgenza: '30', modello: 'haiku', extra: 'x' } });
  assert.deepEqual(r, { ok: true, id: 'C-9' });
  assert.deepEqual(ricevute[0].data, { op: 'crea', compito: { titolo: 'Esplora', istruzioni: '', urgenza: 30, modello: 'haiku', sforzo: '', ambito: 'lavoro' } });
  assert.equal('sessione' in ricevute[0].data, false, 'dalla finestra scrive l’owner');
});

test('crea dalla Gestione (#2014): «non prima di» arriva al server in ms; se non torna confermato la pagina lo sa', async () => {
  const quando = Date.now() + 2 * 60 * 60 * 1000;
  rispondi = (data) => ({ status: 200, body: { result: { ok: true, id: 'C-10', numero: 10, nonPrimaDi: data.compito.nonPrimaDi } } });
  const r = await chiama({ type: MSG.COMPITO_CREA, compito: { titolo: 'Revisione di sicurezza', urgenza: 45, nonPrimaDi: quando } });
  assert.deepEqual(r, { ok: true, id: 'C-10' });
  assert.equal(ricevute[0].data.compito.nonPrimaDi, quando);
  rispondi = () => ({ status: 200, body: { result: { ok: true, id: 'C-11', numero: 11 } } });
  const muto = await chiama({ type: MSG.COMPITO_CREA, compito: { titolo: 'Revisione di sicurezza', urgenza: 45, nonPrimaDi: quando } });
  assert.match(muto.avviso, /^Il server non ha confermato «non prima di .*»: il compito parte al suo turno\.$/);
  const passato = await chiama({ type: MSG.COMPITO_CREA, compito: { titolo: 'x', urgenza: 45, nonPrimaDi: Date.now() - 1000 } });
  assert.equal(passato.ok, false);
  assert.match(passato.error, /già passato/);
  assert.equal(ricevute.length, 0, 'un istante passato non parte');
});

test('annulla e gli errori del server detti per l\'owner', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, id: 'C-3' } } });
  assert.deepEqual(await chiama({ type: MSG.COMPITO_ANNULLA, id: 'C-3' }), { ok: true, id: 'C-3' });
  assert.equal((await chiama({ type: MSG.COMPITO_ANNULLA, id: 'tutti' })).ok, false);
  rispondi = () => ({ status: 400, body: { error: { status: 'FAILED_PRECONDITION', message: 'C-3 ha un agente al lavoro: finisce il suo tentativo' } } });
  assert.deepEqual(await chiama({ type: MSG.COMPITO_ANNULLA, id: 'C-3' }), { ok: false, error: 'C-3 ha un agente al lavoro: finisce il suo tentativo' });
  rispondi = () => ({ status: 404, body: {} });
  assert.match((await chiama({ type: MSG.COMPITI_ELENCO })).error, /non sono ancora pubblicati/);
});

test('sblocca arriva al server con l\'id, e un server più vecchio dell\'app lo dice (#2705)', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, compito: 'C-3', sbloccato: 'guasto' } } });
  assert.deepEqual(await chiama({ type: MSG.COMPITO_SBLOCCA, id: 'C-3' }), { ok: true, id: 'C-3' });
  assert.deepEqual(ricevute[0].data, { op: 'sblocca', id: 'C-3' });
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'op fra elenco, crea, annulla', details: { reason: 'op_sconosciuta' } } } });
  assert.match((await chiama({ type: MSG.COMPITO_SBLOCCA, id: 'C-3' })).error, /non è ancora sul server/);
});

const RICORRENTE = { nome: ' Revisione delle domande ', testo: ' Leggi le domande. ', giorni: [3, 1, 1], ora: '06:00', ambito: 'domande', urgenza: '30', modello: 'opus', sforzo: 'high', tettoUsd: '90,5', attivo: true, domandaFineTurno: '', extra: 'x' };
const PULITO = { nome: 'Revisione delle domande', testo: 'Leggi le domande.', giorni: [1, 3], ora: '06:00', ambito: 'domande', urgenza: 30, modello: 'opus', sforzo: 'high', tettoUsd: 90.5, attivo: true, domandaFineTurno: '' };

test('ricorrenti: l\'elenco va a ownerCompiti e torna coi ricorrenti, gli ambiti e l\'ora del server', async () => {
  const ambiti = A.elenco();
  rispondi = () => ({ status: 200, body: { result: { ok: true, adesso: 7, ricorrenti: [{ id: 'r1', nome: 'x' }], ambiti, scala: SCALA } } });
  const r = await chiama({ type: MSG.RICORRENTI_ELENCO });
  assert.deepEqual(ricevute.map((x) => [x.path, x.data]), [['/ownerCompiti', { op: 'ricorrenti' }]]);
  assert.deepEqual(r, { ok: true, adesso: 7, ricorrenti: [{ id: 'r1', nome: 'x' }], ambiti, scala: SCALA });
  rispondi = () => ({ status: 200, body: { result: { ok: true } } });
  assert.deepEqual(await chiama({ type: MSG.RICORRENTI_ELENCO }), { ok: true, adesso: 0, ricorrenti: [], ambiti: [], scala: null }, 'una risposta monca non diventa un errore della pagina');
});

test('ricorrenti: il salvataggio rifiuta prima del server quello che il server rifiuterebbe; il resto passa ripulito', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, id: 'r9' } } });
  for (const [storto, attesa] of [
    [{ ...RICORRENTE, nome: '  ' }, /^Il ricorrente vuole un nome\.$/],
    [{ ...RICORRENTE, testo: 'x'.repeat(40001) }, /40001.*40000/],
    [{ ...RICORRENTE, giorni: [] }, /almeno un giorno/],
    [{ ...RICORRENTE, ora: '6:7' }, /06:30/],
    [{ ...RICORRENTE, ora: '06:00, 25:00' }, /06:30/],
    [{ ...RICORRENTE, urgenza: 100 }, /da 0 a 99/],
    [{ ...RICORRENTE, modello: 'gpt-5' }, /Modello fra/],
    [{ ...RICORRENTE, tettoUsd: 'tanti' }, /tetto di costo è un numero di dollari/],
    [{ ...RICORRENTE, ambito: 'Non Valido!' }, /non è fra quelli/],
    [{ ...RICORRENTE, id: '../tutti' }, /identificativo/],
    [null, /oggetto/],
  ]) {
    const r = await chiama({ type: MSG.RICORRENTE_SALVA, ricorrente: storto });
    assert.equal(r.ok, false, JSON.stringify(storto).slice(0, 80));
    assert.match(r.error, attesa);
    assert.equal(ricevute.length, 0, 'niente chiamata per un ricorrente storto');
  }
  assert.deepEqual(await chiama({ type: MSG.RICORRENTE_SALVA, ricorrente: RICORRENTE }), { ok: true, id: 'r9' });
  assert.deepEqual(ricevute[0].data, { op: 'ricorrente_salva', ricorrente: PULITO }, 'un ricorrente nuovo va senza id');
  rispondi = () => ({ status: 200, body: { result: { ok: true } } });
  assert.deepEqual(await chiama({ type: MSG.RICORRENTE_SALVA, ricorrente: { ...RICORRENTE, id: 'r1', ambito: 'posta', attivo: false } }), { ok: true, id: 'r1' });
  assert.deepEqual(ricevute[0].data, { op: 'ricorrente_salva', ricorrente: { ...PULITO, id: 'r1', ambito: 'posta', attivo: false } }, 'un ambito non ancora attivo vale: il ricorrente lo aspetta');
});

test('ricorrenti: togli e avvia portano l\'id; gli errori del server arrivano con la sua frase', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true } } });
  assert.deepEqual(await chiama({ type: MSG.RICORRENTE_TOGLI, id: 'r1' }), { ok: true, id: 'r1' });
  assert.deepEqual(ricevute[0].data, { op: 'ricorrente_togli', id: 'r1' });
  rispondi = () => ({ status: 200, body: { result: { ok: true, compitoId: 'C-14' } } });
  assert.deepEqual(await chiama({ type: MSG.RICORRENTE_AVVIA, id: 'r1' }), { ok: true, id: 'r1', compitoId: 'C-14' });
  assert.deepEqual(ricevute[0].data, { op: 'ricorrente_avvia', id: 'r1' });
  for (const t of [MSG.RICORRENTE_TOGLI, MSG.RICORRENTE_AVVIA]) {
    assert.equal((await chiama({ type: t, id: '' })).ok, false, t);
    assert.equal((await chiama({ type: t, id: 'a/b' })).ok, false, t);
    assert.equal(ricevute.length, 0);
  }
  rispondi = () => ({ status: 400, body: { error: { status: 'FAILED_PRECONDITION', message: 'r1 ha già un’istanza al lavoro', details: { reason: 'in_corso' } } } });
  assert.deepEqual(await chiama({ type: MSG.RICORRENTE_AVVIA, id: 'r1' }), { ok: false, error: 'r1 ha già un’istanza al lavoro' });
  rispondi = () => ({ status: 200, body: { result: { ok: false, errore: 'ricorrente_inesistente', dettaglio: 'il ricorrente r1 non c’è più' } } });
  assert.deepEqual(await chiama({ type: MSG.RICORRENTE_TOGLI, id: 'r1' }), { ok: false, error: 'il ricorrente r1 non c’è più' });
  // Un server più vecchio dell'app non conosce le op dei ricorrenti: lo si dice, non «op fra elenco, crea, annulla».
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'op fra elenco, crea, annulla', details: { reason: 'op_sconosciuta' } } } });
  assert.match((await chiama({ type: MSG.RICORRENTI_ELENCO })).error, /ricorrenti non sono ancora sul server/);
  assert.match((await chiama({ type: MSG.RICORRENTE_SALVA, ricorrente: RICORRENTE })).error, /ricorrenti non sono ancora sul server/);
  rispondi = () => ({ status: 403, body: { error: { status: 'PERMISSION_DENIED', message: 'Riservato al proprietario.' } } });
  assert.match((await chiama({ type: MSG.RICORRENTI_ELENCO })).error, /serve quello del proprietario/);
});

test('ambiti: si toglie per nome uno approvato; un nome storto non parte; il rifiuto del server arriva con la sua frase', async () => {
  rispondi = () => ({ status: 200, body: { result: { ok: true, nome: 'notizie' } } });
  assert.deepEqual(await chiama({ type: MSG.AMBITO_TOGLI, nome: ' notizie ' }), { ok: true, nome: 'notizie' });
  assert.deepEqual(ricevute.map((x) => [x.path, x.data]), [['/ownerCompiti', { op: 'ambito_togli', nome: 'notizie' }]]);
  for (const nome of ['', 'No', 'Notizie', '1abc', 'a/b', 'x'.repeat(32), null, 7]) {
    assert.equal((await chiama({ type: MSG.AMBITO_TOGLI, nome })).ok, false, String(nome));
    assert.equal(ricevute.length, 0, 'niente chiamata per un nome storto');
  }
  rispondi = () => ({ status: 400, body: { error: { status: 'FAILED_PRECONDITION', message: 'l’ambito notizie lo usa Rassegna: cambia prima il suo ambito', details: { reason: 'ambito_in_uso' } } } });
  assert.deepEqual(await chiama({ type: MSG.AMBITO_TOGLI, nome: 'notizie' }), { ok: false, error: 'l’ambito notizie lo usa Rassegna: cambia prima il suo ambito' });
  rispondi = () => ({ status: 200, body: { result: { ok: false, errore: 'ambito_iniziale', dettaglio: 'gli ambiti iniziali non si tolgono' } } });
  assert.deepEqual(await chiama({ type: MSG.AMBITO_TOGLI, nome: 'lavoro' }), { ok: false, error: 'gli ambiti iniziali non si tolgono' });
  rispondi = () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT', message: 'op fra elenco, crea, annulla', details: { reason: 'op_sconosciuta' } } } });
  assert.match((await chiama({ type: MSG.AMBITO_TOGLI, nome: 'notizie' })).error, /non è ancora sul server/);
});

test('le porte dei compiti e dei ricorrenti rispondono solo alle pagine di Filo, e solo all\'owner', async () => {
  const porte = [{ type: MSG.COMPITI_ELENCO }, { type: MSG.COMPITO_CREA, compito: { titolo: 'x', urgenza: 5 } }, { type: MSG.COMPITO_ANNULLA, id: 'C-1' }, { type: MSG.COMPITO_SBLOCCA, id: 'C-1' },
    { type: MSG.RICORRENTI_ELENCO }, { type: MSG.RICORRENTE_SALVA, ricorrente: RICORRENTE }, { type: MSG.RICORRENTE_TOGLI, id: 'r1' }, { type: MSG.RICORRENTE_AVVIA, id: 'r1' },
    { type: MSG.AMBITO_TOGLI, nome: 'notizie' }];
  for (const msg of porte) {
    const r = await chiama(msg, 'https://esempio.it/', {});
    assert.equal(r.ok, false, msg.type);
  }
  assert.equal(ricevute.length, 0);
  admin = false;
  try {
    for (const msg of porte) assert.equal((await chiama(msg)).code, 'not_admin', msg.type);
  } finally {
    admin = true;
  }
  assert.equal(ricevute.length, 0);
});

// ── Lo script della sessione locale ──────────────────────────────────────────

test('compito.mjs: la sessione si dichiara col suo biglietto, rifiuta prima di chiamare, e si sporca leggendo titoli non fidati', async () => {
  const { esegui, leggiArgomenti } = await import('../../scripts/compito.mjs');
  assert.deepEqual(leggiArgomenti(['crea', '--titolo', 'Esplora', '--urgenza=30', '--ambito', 'server']), { cmd: 'crea', compito: { urgenza: '30', titolo: 'Esplora', ambito: 'server' } });
  assert.ok(leggiArgomenti(['crea']).errore, 'senza titolo');
  assert.ok(leggiArgomenti(['annulla', 'D-3']).errore);
  const chiamate = [];
  const out = [];
  const io = (risposta, biglietto = 'segreto') => ({
    chiama: async (d) => { chiamate.push(d); return risposta; },
    bigliettoLocale: async () => biglietto,
    sporca: async (cosa, motivi) => `SPORCA ${cosa}: ${motivi.join(';')}`,
    stdin: async () => 'dallo stdin',
    scrivi: (s) => out.push(s), errore: (s) => out.push(`E:${s}`),
  });
  assert.equal(await esegui(['crea', '--titolo', 'Esplora', '--istruzioni', '-', '--modello', 'haiku'], io({ ok: true, id: 'C-4', fiducia: 'fidato' })), 0);
  assert.deepEqual(chiamate.pop(), { op: 'crea', compito: { titolo: 'Esplora', istruzioni: 'dallo stdin', urgenza: 45, modello: 'haiku', sforzo: '', ambito: 'lavoro' }, sessione: true, biglietto: 'segreto' });
  assert.match(out.pop(), /C-4 creato \(fidato\)/);
  assert.equal(await esegui(['crea', '--titolo', 'x', '--urgenza', '500'], io({})), 1);
  assert.equal(chiamate.length, 0, 'un’urgenza fuori scala non parte');
  assert.equal(await esegui(['annulla', 'C-4'], io({ ok: true }, '')), 0);
  assert.deepEqual(chiamate.pop(), { op: 'annulla', id: 'C-4', sessione: true }, 'anche senza biglietto la sessione non scrive come owner');
  const elenco = { aperti: [fase(), { id: 'C-9', tipo: 'manuale', titolo: 'testo\u001b[31m esterno', fiducia: 'non_fidato', stato: 'aperto', aperto: true, urgenza: 30, biglietti: [] }], storico: [] };
  assert.equal(await esegui(['elenco'], io(elenco)), 0);
  assert.ok(out.some((s) => s.startsWith('E:SPORCA elenco dei compiti') && s.includes('C-9')), out.join('\n'));
  const stampa = out[out.length - 1];
  assert.match(stampa, /#1196 · verifica/);
  assert.doesNotMatch(stampa, /\u001b/, 'i caratteri di controllo si vedono, non agiscono');
});

test('compito.mjs (#2014): crea --non-prima-di manda l’istante, conferma l’ora o avvisa; elenco la mostra', async () => {
  const { esegui, leggiArgomenti, formattaElenco } = await import('../../scripts/compito.mjs');
  const ADESSO = Date.UTC(2026, 11, 17, 21, 0);
  const H = 60 * 60 * 1000;
  assert.deepEqual(leggiArgomenti(['crea', '--titolo', 'Rev', '--non-prima-di', '+2h']).compito, { urgenza: 45, titolo: 'Rev', nonPrimaDi: '+2h' });
  assert.equal(leggiArgomenti(['crea', '--titolo', 'Rev', '--non-prima-di=20/12/2026 09:00']).compito.nonPrimaDi, '20/12/2026 09:00');
  const chiamate = [];
  const out = [];
  const io = (risposta) => ({
    chiama: async (d) => { chiamate.push(d); return risposta; }, bigliettoLocale: async () => 'segreto', stdin: async () => '',
    scrivi: (s) => out.push(s), errore: (s) => out.push(`E:${s}`), adesso: () => ADESSO,
  });
  assert.equal(await esegui(['crea', '--titolo', 'Revisione di sicurezza', '--non-prima-di', '+2h'], io({ ok: true, id: 'C-5', fiducia: 'fidato', nonPrimaDi: ADESSO + 2 * H })), 0);
  assert.equal(chiamate.pop().compito.nonPrimaDi, ADESSO + 2 * H);
  assert.equal(out.pop(), 'OK: compito C-5 creato (fidato), non prima di ven 18/12 00:00.');
  // Un server che non lo registra non resta muto.
  assert.equal(await esegui(['crea', '--titolo', 'Rev', '--non-prima-di', '+1d'], io({ ok: true, id: 'C-6', fiducia: 'fidato' })), 0);
  assert.match(out.pop(), /^E:ATTENZIONE: il server non ha confermato «non prima di ven 18\/12 22:00»: il compito parte al suo turno\. .*annulla C-6/);
  // Una data storta non parte.
  const n = chiamate.length;
  for (const storta of ['2026-02-30 10:00', 'ieri', '2026-12-01 09:00']) {
    assert.equal(await esegui(['crea', '--titolo', 'Rev', '--non-prima-di', storta], io({})), 1, storta);
    assert.match(out.pop(), /^E:RIFIUTATO: «.*» (non è|è già passato).*Non ho mandato niente\./, storta);
  }
  assert.equal(chiamate.length, n);
  // Senza, il corpo resta quello di prima.
  await esegui(['crea', '--titolo', 'Rev'], io({ ok: true, id: 'C-7', fiducia: 'fidato' }));
  assert.equal('nonPrimaDi' in chiamate.pop().compito, false);
  assert.equal(out.pop(), 'OK: compito C-7 creato (fidato).');
  const stampa = formattaElenco({ aperti: [{ id: 'C-5', tipo: 'manuale', titolo: 'Rev', fiducia: 'fidato', stato: 'aperto', aperto: true, urgenza: 45, nonPrimaDi: ADESSO + 2 * H, biglietti: [] }], storico: [] }, ADESSO);
  assert.match(stampa, /C-5 · Rev  \[u 45 · modello dell’agente · in attesa, non prima di ven 18\/12 00:00\]/);
});
