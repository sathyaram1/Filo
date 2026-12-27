// #2395 — il riquadro Bluetooth mostra solo chi è in vista, nell'ordine in cui l'utente lo vuole, con un'icona e un
// nome che si capiscono: le regole pure di dispositiviVicini.js e il loro archivio, con un modello e una sonda finti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/constants.js');
const V =require('../../src/main/services/dispositiviVicini.js');

const ORA = Date.parse('2026-12-09T18:30:00');
const MIN = 60 * 1000;
const GIORNO = 24 * 60 * MIN;
const d = (indirizzo, nome, altro = {}) => ({ indirizzo, nome, collegato: false, ...altro });

test('in vista: presente o assente dal sondaggio, e chi non è mai stato sondato vale l\'ultima volta che il sistema l\'ha visto', () => {
  const voci = {
    a: { sonda: { presente: true, quando: ORA - 2 * MIN } },
    b: { sonda: { presente: false, quando: ORA - 2 * MIN } },
  };
  assert.equal(V.presenza(d('a', 'A'), voci.a, ORA), 'presente');
  assert.equal(V.presenza(d('b', 'B'), voci.b, ORA), 'assente');
  // Collegato: c'è, qualunque cosa dica un sondaggio vecchio.
  assert.equal(V.presenza(d('b', 'B', { collegato: true }), voci.b, ORA), 'presente');
  // Mai sondato: il registro del sistema.
  assert.equal(V.presenza(d('c', 'C', { visto: new Date(ORA - 10 * MIN).toISOString() }), null, ORA), 'presente');
  assert.equal(V.presenza(d('c', 'C', { visto: new Date(ORA - 3 * GIORNO).toISOString(), collegatoIl: new Date(ORA - 5 * GIORNO).toISOString() }), null, ORA), 'assente');
  // Nessun dato: non si nasconde.
  assert.equal(V.presenza(d('e', 'E'), null, ORA), 'ignoto');
  // Bluetooth spento: nessuno è «lontano», è la radio che non vede.
  assert.equal(V.presenza(d('b', 'B'), voci.b, ORA, { radioSpenta: true }), 'ignoto');
});

test('gli assenti finiscono fra i lontani, i presenti e i mai sondati restano in vista', () => {
  const lista = [d('a', 'Cassa'), d('b', 'Auto'), d('c', 'Vecchie cuffie', { visto: new Date(ORA - 30 * GIORNO).toISOString() }), d('e', 'Mouse')];
  const voci = { a: { sonda: { presente: true, quando: ORA - MIN } }, b: { sonda: { presente: false, quando: ORA - MIN } } };
  const out = V.ordina(lista, { voci, ora: ORA });
  const gruppo = Object.fromEntries(out.map((x) => [x.indirizzo, x.gruppo]));
  assert.deepEqual(gruppo, { a: 'primi', e: 'primi', b: 'lontani', c: 'lontani' });
});

test('l\'ordine segue la storia: chi si usa a quest\'ora e di recente sta in alto, i preferiti restano in cima, oltre i 5 si va negli altri', () => {
  const ore = (h, n) => { const o = new Array(24).fill(0); o[h] = n; return o; };
  const voci = {
    sera: { volte: 30, ore: ore(18, 30), ultima: ORA - GIORNO },
    mattina: { volte: 30, ore: ore(8, 30), ultima: ORA - GIORNO },
    vecchia: { volte: 3, ore: ore(18, 3), ultima: ORA - 200 * GIORNO },
    pref: { volte: 1, ore: ore(3, 1), ultima: ORA - 90 * GIORNO },
  };
  const lista = ['mai1', 'vecchia', 'mattina', 'sera', 'mai2', 'mai3', 'pref'].map((i) => d(i, i));
  const out = V.ordina(lista, { voci, ora: ORA, preferiti: ['pref'] });
  assert.deepEqual(out.map((x) => x.indirizzo), ['pref', 'sera', 'mattina', 'vecchia', 'mai1', 'mai2', 'mai3']);
  assert.deepEqual(out.map((x) => x.gruppo), ['primi', 'primi', 'primi', 'primi', 'primi', 'altri', 'altri']);
  // Il collegato sale sopra chi ha solo la storia.
  const conCollegato = V.ordina(lista.map((x) => (x.indirizzo === 'mai3' ? { ...x, collegato: true } : x)), { voci, ora: ORA, preferiti: ['pref'] });
  assert.equal(conCollegato[1].indirizzo, 'mai3');
  // Sei preferiti in vista: tutti fra i primi, nessuno finisce negli altri.
  const sei = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
  const tutti = V.ordina([...sei, 'x'].map((i) => d(i, i)), { preferiti: sei, ora: ORA });
  assert.deepEqual(tutti.filter((x) => x.gruppo === 'primi').map((x) => x.indirizzo), sei);
});

test('l\'icona: quella del modello vince, altrimenti la classe dichiarata, altrimenti «altro»', () => {
  assert.equal(V.iconaDaClasse(0x240418), 'cuffie'); // audio, cuffie
  assert.equal(V.iconaDaClasse(0x240414), 'cassaPiccola'); // audio, altoparlante
  assert.equal(V.iconaDaClasse(0x240420), 'auto'); // audio, autoradio
  assert.equal(V.iconaDaClasse(0x5a020c), 'telefono'); // telefono, smartphone
  assert.equal(V.iconaDaClasse(0x2580), 'mouse'); // periferica, puntatore
  assert.equal(V.iconaDaClasse(0x2540), 'tastiera');
  assert.equal(V.iconaDaClasse(0x2508), 'controller'); // periferica, gamepad
  assert.equal(V.iconaDaClasse(0x0704), 'orologio');
  assert.equal(V.iconaDaClasse(0x10c), 'computer');
  assert.equal(V.iconaDaClasse(null), 'altro');
  assert.equal(V.iconaDaClasse(null, 'input-mouse'), 'mouse');
  const [x] = V.decora([d('a', 'TREVI XF 480 KB', { classe: 0x240418 })], { ora: ORA });
  assert.equal(x.icona, 'cuffie', 'senza modello vale la classe, anche se sbagliata');
  const [y] = V.decora([d('a', 'TREVI XF 480 KB', { classe: 0x240418 })], { ora: ORA, voci: { a: { modello: { icona: 'cassaGrande', nome: 'Cassa Trevi' } } } });
  assert.equal(y.icona, 'cassaGrande');
  assert.equal(y.mostrato, 'Cassa Trevi');
});

test('omonimi: chi è arrivato dopo prende la forma «nuova», senza sapere l\'ordine una lettera; il nome dell\'utente vince', () => {
  const due = [d('11', 'i17'), d('22', 'i17')];
  const modello = { icona: 'inEar', nome: 'Cuffiette', nomeNuovo: 'Cuffiette nuove' };
  const noto = V.nomiMostrati(due, { voci: { 11: { modello, primaVista: ORA - 30 * GIORNO }, 22: { modello, primaVista: ORA - GIORNO } } });
  assert.equal(noto.get('11').mostrato, 'Cuffiette');
  assert.equal(noto.get('22').mostrato, 'Cuffiette nuove');
  // Viste insieme la prima volta: l'ordine non si sa, decide l'indirizzo.
  const ignoto = V.nomiMostrati(due, { voci: { 11: { modello, primaVista: ORA }, 22: { modello, primaVista: ORA } } });
  assert.equal(ignoto.get('11').mostrato, 'Cuffiette');
  assert.equal(ignoto.get('22').mostrato, 'Cuffiette B');
  // Senza modello si distinguono lo stesso, sul nome vero.
  const senza = V.nomiMostrati(due, {});
  assert.deepEqual([senza.get('11').mostrato, senza.get('22').mostrato], ['i17', 'i17 B']);
  // L'utente chiama le altre «Cuffie di mamma»: vince lui, e l'altra torna senza lettera.
  const dato = V.nomiMostrati(due, { nomiUtente: { 22: 'Cuffie di mamma' }, voci: { 11: { modello }, 22: { modello } } });
  assert.deepEqual([dato.get('11').mostrato, dato.get('22').mostrato], ['Cuffiette', 'Cuffie di mamma']);
  assert.equal(dato.get('22').daUtente, true);
  // Un nome dato uguale a quello automatico fa distinguere l'automatico.
  const uguale = V.nomiMostrati(due, { nomiUtente: { 22: 'Cuffiette' }, voci: { 11: { modello }, 22: { modello } } });
  assert.notEqual(uguale.get('11').mostrato, uguale.get('22').mostrato);
});

test('la risposta del modello: icona solo dalla serie, nome su una riga e corto, niente markup', () => {
  assert.deepEqual(V.leggiScelta('ecco: {"icona":"hifi","nome":"Impianto LG","nomeNuovo":"Impianto LG nuovo"}'),
    { icona: 'hifi', nome: 'Impianto LG', nomeNuovo: 'Impianto LG nuovo' });
  assert.equal(V.leggiScelta('{"icona":"razzo","nome":"Cassa"}').icona, 'altro');
  const lungo = V.leggiScelta(`{"icona":"mouse","nome":"<b>${'x'.repeat(200)}</b>\\nriga"}`);
  assert.ok(lungo.nome.length <= V.NOME_MAX && !/[<>\n]/.test(lungo.nome));
  assert.equal(V.leggiScelta('non so'), null);
});

test('l\'archivio: un collegamento conta una volta sola anche se il lettore lo rivede, il modello nomina una volta per indirizzo', async () => {
  const salvato = {};
  globalThis.SN_STORAGE = {
    getRaw: async (k, def) => (k in salvato ? salvato[k] : def), setRaw: async (k, v) => { salvato[k] = v; },
    getSettings: async () => ({ bluetoothNomi: {}, bluetoothPreferiti: [] }),
  };
  V._perProve.azzera();
  const chiamate = [];
  V.usaModello(async (messages) => {
    chiamate.push(messages);
    return '{"icona":"cassaPiccola","nome":"Cassa Trevi","nomeNuovo":"Cassa Trevi nuova"}';
  });
  const lista = [d('aa', 'TREVI XF 480 KB', { collegato: true, classe: 0x240418 })];
  await V.elencoLetto(lista, { acceso: true, ora: ORA });
  await V.collegatiLetti(['TREVI XF 480 KB'], ORA + MIN);
  await V.collegatiLetti(['TREVI XF 480 KB'], ORA + 2 * MIN);
  await V._perProve.nomina();
  const a = V._perProve.archivio();
  assert.equal(a.bt.aa.volte, 1);
  assert.equal(a.bt.aa.ore[new Date(ORA).getHours()], 1);
  assert.equal(chiamate.length, 1);
  assert.match(chiamate[0][1].content, /TREVI XF 480 KB/);
  await V.elencoLetto(lista, { acceso: true, ora: ORA + 3 * MIN });
  await V._perProve.nomina();
  assert.equal(chiamate.length, 1, 'il risultato si salva per sempre col suo indirizzo');
  const [x] = await V.decoraElenco(lista, { acceso: true });
  assert.equal(x.mostrato, 'Cassa Trevi');
  assert.equal(x.icona, 'cassaPiccola');
  // Staccato e ricollegato: una volta in più.
  await V.collegatiLetti([], ORA + 4 * MIN);
  await V.collegatiLetti(['TREVI XF 480 KB'], ORA + 5 * MIN);
  assert.equal(a.bt.aa.volte, 2);
  V.usaModello(null);
});

test('il sondaggio: con la home in vista, uno alla volta, il meno recente prima; spento dall\'impostazione non parte', async () => {
  globalThis.SN_STORAGE = {
    getRaw: async (k, def) => def, setRaw: async () => {},
    getSettings: async () => ({ bluetoothSondaggio: 'normale' }),
  };
  V._perProve.azzera();
  const sondati = [];
  V.usaSonda(async (ind) => { sondati.push(ind); return { presente: ind === 'b' }; }, { homeInVista: () => true });
  await V.elencoLetto([d('a', 'A'), d('b', 'B'), d('c', 'C', { collegato: true })], { acceso: true });
  await V._perProve.giroSonda();
  await V._perProve.giroSonda();
  assert.deepEqual(sondati.slice(0, 2).sort(), ['a', 'b'], 'il collegato non si sonda');
  const out = await V.decoraElenco([d('a', 'A'), d('b', 'B')], { acceso: true });
  assert.deepEqual(out.map((x) => [x.indirizzo, x.gruppo]), [['b', 'primi'], ['a', 'lontani']]);
  globalThis.SN_STORAGE.getSettings = async () => ({ bluetoothSondaggio: 'spento' });
  const prima = sondati.length;
  await V._perProve.giroSonda();
  assert.equal(sondati.length, prima);
  V.usaSonda(null, { homeInVista: () => false });
  V._perProve.azzera();
});

// #2395.1 — le prove di prima usavano una sonda che risponde sempre: qui una non sa, una lancia.
test('il sondaggio: chi risponde «non si sa» o non risponde passa il turno, e gli altri si chiamano tutti', async () => {
  globalThis.SN_STORAGE = { getRaw: async (k, def) => def, setRaw: async () => {}, getSettings: async () => ({ bluetoothSondaggio: 'normale' }) };
  const vero = Date.now;
  let adesso = ORA;
  Date.now = () => (adesso += 1000);
  V._perProve.azzera();
  try {
    const sondati = [];
    const sonda = async (ind) => {
      sondati.push(ind);
      if (ind === 'a') return { presente: null };
      if (ind === 'b') throw new Error('tempo scaduto');
      return { presente: ind === 'd' };
    };
    const lista = [d('a', 'Muto'), d('b', 'Lento'), d('c', 'Spenta'), d('d', 'Cassa')];
    V.usaSonda(sonda, { homeInVista: () => true });
    await V.elencoLetto(lista, { acceso: true });
    for (let i = 0; i < 8; i += 1) await V._perProve.giroSonda();
    assert.deepEqual(sondati, ['a', 'b', 'c', 'd', 'a', 'b', 'c', 'd']);
    const out = await V.decoraElenco(lista, { acceso: true });
    assert.equal(out.find((x) => x.indirizzo === 'd').gruppo, 'primi', 'la cassa accesa resta sotto «Non in vista»');
    assert.equal(out.find((x) => x.indirizzo === 'c').gruppo, 'lontani');
    // «Non si sa» non diventa un sì né un no.
    assert.equal(V._perProve.archivio().bt.a && V._perProve.archivio().bt.a.sonda, undefined);

    // A home chiusa il giro interrotto dal ritorno della home riparte da chi aspetta da più tempo.
    sondati.length = 0;
    let vista = false;
    V.usaSonda(async (ind) => { const r = sonda(ind); if (sondati.length === 2) vista = true; return r; },
      { homeInVista: () => vista, fuori: { utenteCe: () => true, sveglia: async () => true, riposa: () => {} } });
    V._perProve.giroFuoriSubito();
    await V._perProve.giroSonda();
    assert.deepEqual(sondati, ['a', 'b']);
    await V._perProve.giroSonda();
    assert.deepEqual(sondati, ['a', 'b', 'c']);
  } finally {
    Date.now = vero;
    V.usaSonda(null, { homeInVista: () => false });
    V._perProve.azzera();
  }
});

// #2396.1 — il nome leggibile dei mai abbinati: chiesto al modello col nome vero, e annunciato alla home quando arriva.
test('i nuovi: il modello dà nome e icona a chi non è mai stato abbinato, una volta, e la home riceve la riga aggiornata', async () => {
  const salvato = {};
  globalThis.SN_STORAGE = { getRaw: async (k, def) => (k in salvato ? salvato[k] : def), setRaw: async (k, v) => { salvato[k] = v; }, getSettings: async () => ({}) };
  require('../../src/shared/messages.js');
  // Gli handler veri vogliono Electron: qui conta il messaggio che la home riceverebbe.
  const percorso = require.resolve('../../src/main/services/handlers.js');
  const handlersVeri = require.cache[percorso];
  const handlers = {};
  require.cache[percorso] = { id: percorso, filename: percorso, loaded: true, exports: handlers };
  const chiamate = [];
  V._perProve.azzera();
  // L'avviso parte da un timer che non tiene vivo il processo: qui lo tiene la prova.
  const vivo = setInterval(() => {}, 1000);
  try {
    const arrivato = new Promise((si) => { handlers.broadcastToFiloPages = (m) => si(m); });
    V.usaModello(async (messages) => { chiamate.push(messages); return '{"icona":"cuffie","nome":"Cuffie Sony","nomeNuovo":"Cuffie Sony nuove"}'; });
    const nuovi = [d('n1', 'WH-1000XM4', { le: false })];
    await V.nuoviLetti(nuovi);
    const msg = await arrivato;
    assert.equal(chiamate.length, 1);
    assert.match(chiamate[0][1].content, /WH-1000XM4/);
    assert.match(chiamate[0].map((m) => m.content).join('\n'), /mai abbinato/, 'il modello non sa che è un dispositivo mai abbinato');
    assert.equal(msg.type, globalThis.SN_MSG.MSG.SISTEMA_ELENCO);
    assert.equal(msg.cosa, 'bluetooth-nuovi');
    assert.deepEqual(msg.nuovi.map((x) => [x.indirizzo, x.nome, x.mostrato, x.icona, x.nuovo]), [['n1', 'WH-1000XM4', 'Cuffie Sony', 'cuffie', true]]);
    await V.nuoviLetti(nuovi);
    await V._perProve.nomina();
    assert.equal(chiamate.length, 1, 'la ricerca dopo lo richiede di nuovo');
  } finally {
    clearInterval(vivo);
    if (handlersVeri) require.cache[percorso] = handlersVeri; else delete require.cache[percorso];
    V.usaModello(null);
    V._perProve.azzera();
  }
});

// #2395.1 — quante copie della lettura di preferiti e nomi: una, in sistema.js, usata dal main e dalle pagine.
test('preferiti e nomi dati: una lettura sola, che scarta ciò che non è un indirizzo o un nome', () => {
  const S = globalThis.SN_SISTEMA;
  assert.deepEqual(S.nomiDati({ a: 'Cuffie', b: '  ', c: 3, d: null }), { a: 'Cuffie' });
  assert.deepEqual(S.nomiDati(null), {});
  assert.deepEqual(S.preferitiBluetooth(['a', '', 3, 'b']), ['a', 'b']);
  assert.deepEqual(S.preferitiBluetooth('a'), []);
  const radice = new URL('../../src/', import.meta.url);
  // Chi legge il valore dalle impostazioni (`s.bluetoothNomi`) lo passa alla regola, sulla stessa riga. `nomiDati.x` e
  // `LETTO.x` di Preferenze sono già passati di lì.
  const legge = /(?<!nomiDati|LETTO)\.(bluetoothPreferiti|bluetoothNomi|wifiNomi)\b/;
  const copie = fs.readdirSync(radice, { recursive: true }).map((f) => String(f).replace(/\\/g, '/'))
    .filter((f) => f.endsWith('.js') && f !== 'shared/sistema.js')
    .flatMap((f) => fs.readFileSync(new URL(f, radice), 'utf8').split('\n')
      .filter((r) => legge.test(r) && !/preferitiBluetooth\(|nomiDati\(/.test(r)).map((r) => `${f}: ${r.trim()}`));
  assert.deepEqual(copie, [], 'usa SN_SISTEMA.preferitiBluetooth e nomiDati');
});

// #2395.1 — fuori da Windows nessuno chiama i dispositivi abbinati: le voci che ne regolano il ritmo non si offrono.
test('le voci del sondaggio Bluetooth: la chat le vede e le cambia solo su Windows, e altrove dice che non ci sono', () => {
  for (const m of ['contenutoEsterno', 'nomiSito', 'tasti', 'preferences', 'cambi', 'vociImpostazioni']) require(`../../src/shared/${m}.js`);
  const { SN_PREF: P, SN_VOCI_IMPOSTAZIONI: Voci, SN_TASTI: T } = globalThis;
  const chiavi = ['sondaggio_bluetooth', 'sondaggio_bluetooth_fuori', 'bluetooth_acceso'];
  const vera = T.piattaforma;
  try {
    for (const p of ['win32', 'darwin', 'linux']) {
      T.piattaforma = () => p;
      const viste = Voci.voci().map((v) => v.chiave);
      for (const k of chiavi) {
        assert.equal(viste.includes(k), p === 'win32', `${p}: ${k} nell'elenco della chat`);
        const r = P.buildPreferencePartial(k, 'spento') || P.buildPreferencePartial(k, 'niente');
        assert.equal(!!(r && r.partial), p === 'win32', `${p}: ${k} si cambia`);
      }
      // Detta a parole, la richiesta non finisce su un'altra voce.
      const detta = P.buildPreferencePartial('controllo dei dispositivi bluetooth vicini', 'spento') || {};
      assert.deepEqual(detta.partial, p === 'win32' ? { bluetoothSondaggio: 'spento' } : undefined, `${p}: a parole`);
      assert.ok(viste.includes('bluetooth_preferiti'), `${p}: i preferiti valgono ovunque`);
    }
  } finally { T.piattaforma = vera; }
});

test('la chat: «le altre i17» si trova dal nome mostrato, due nomi veri uguali sono ambigui coi nomi che li distinguono', () => {
  const C = require('../../src/main/services/comandiSistema.js');
  const elenco = [
    { indirizzo: '11', nome: 'i17', mostrato: 'Cuffiette' },
    { indirizzo: '22', nome: 'i17', mostrato: 'Cuffiette nuove' },
    { indirizzo: '33', nome: 'TREVI XF 480 KB', mostrato: 'Cassa Trevi' },
  ];
  assert.equal(C.scegliDispositivo('cuffiette nuove', elenco).d.indirizzo, '22');
  assert.equal(C.scegliDispositivo('trevi xf 480', elenco).d.indirizzo, '33');
  assert.deepEqual(C.scegliDispositivo('i17', elenco).candidati, ['Cuffiette', 'Cuffiette nuove']);
  // La richiesta di rinomina: vuoto ridà il nome di Filo, troppo lungo si rifiuta col numero.
  assert.deepEqual(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'i17', rinomina: '  Cuffie di mamma ' }),
    { cosa: 'bluetooth', nome: 'i17', rinomina: 'Cuffie di mamma' });
  assert.equal(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'i17', rinomina: '' }).rinomina, '');
  assert.match(C.normalizzaRichiesta({ cosa: 'bluetooth', dispositivo: 'i17', rinomina: 'x'.repeat(C.NOME_DATO_MAX + 1) }).errore, new RegExp(String(C.NOME_DATO_MAX)));
});

// Le reti Wi-Fi (ordine, gruppi, nomi): tests/unit/retiWifi.test.mjs.

// #2395 r3 — si rallenta per l'audio, non per un mouse o una tastiera collegati.
test('il passo lento vale con cuffie o casse collegate, non con un mouse', async () => {
  const pause = [];
  const vero = globalThis.setTimeout;
  globalThis.SN_STORAGE = { getRaw: async (k, def) => def, setRaw: async () => {}, getSettings: async () => ({ bluetoothSondaggio: 'normale' }) };
  try {
    globalThis.setTimeout = (fn, ms) => { pause.push(ms); return { unref() {} }; };
    for (const [collegato, atteso] of [[d('m', 'MX Master', { collegato: true, classe: 0x2580 }), V.RITMI_MS.normale], [d('t', 'TREVI XF 480 KB', { collegato: true, classe: 0x240418 }), V.RITMI_MS.lento]]) {
      V._perProve.azzera();
      V.usaSonda(async () => ({ presente: false }), { homeInVista: () => true });
      await V.elencoLetto([collegato, d('a', 'Cuffie A')], { acceso: true, ora: ORA });
      pause.length = 0;
      await V._perProve.giroSonda();
      assert.equal(pause.at(-1), atteso, collegato.nome);
    }
  } finally {
    globalThis.setTimeout = vero;
    V.usaSonda(null, { homeInVista: () => false });
    V._perProve.azzera();
  }
});

// #2395 r6 — il lettore dice solo i nomi dei collegati: due omonimi o un senza nome non si scambiano la storia.
test('la storia: con due omonimi o un dispositivo senza nome il lettore non conta il dispositivo sbagliato', async () => {
  globalThis.SN_STORAGE = { getRaw: async (k, def) => def, setRaw: async () => {}, getSettings: async () => ({}) };
  V._perProve.azzera();
  const lista = [d('11', 'i17'), d('22', 'i17', { collegato: true }), d('33', 'Dispositivo Bluetooth 33', { collegato: true, senzaNome: true })];
  await V.elencoLetto(lista, { acceso: true, ora: ORA });
  for (let i = 1; i <= 4; i += 1) await V.collegatiLetti(['i17'], ORA + i * MIN);
  await V.elencoLetto(lista, { acceso: true, ora: ORA + 5 * MIN });
  const a = V._perProve.archivio();
  assert.equal(a.bt['22'].volte, 1, 'la seconda i17, collegata, conta una volta');
  assert.equal((a.bt['11'] || {}).volte || 0, 0, 'la prima i17 non è mai stata collegata');
  assert.equal(a.bt['33'].volte, 1, 'il senza nome resta collegato fra una lettura e l\'altra');
  // Staccata davvero: il lettore non la dice più, e la volta dopo conta di nuovo.
  await V.collegatiLetti([], ORA + 6 * MIN);
  await V.elencoLetto(lista, { acceso: true, ora: ORA + 7 * MIN });
  assert.equal(a.bt['22'].volte, 2);
  V._perProve.azzera();
});

// #2395 r10 — omonimi con la stessa regola della chat: ogni alfabeto conta, i simboli soli non fanno omonimi.
test('omonimi: nomi diversi in cirillico, cinese o di soli simboli restano diversi', () => {
  const n = V.nomiMostrati([d('1', 'Наушники'), d('2', 'Колонка'), d('3', '耳机'), d('4', '音箱'), d('5', '★★'), d('6', '♪♪')], {});
  assert.deepEqual([...n.values()].map((x) => x.mostrato), ['Наушники', 'Колонка', '耳机', '音箱', '★★', '♪♪']);
  const C = require('../../src/main/services/comandiSistema.js');
  assert.equal(C.piega, V.piega, 'una regola sola per la chat e per il riquadro');
});

// #2395 r11 — la serie fra cui il modello sceglie è la serie disegnata, e il tetto del nome dato è uno solo.
test('le icone del modello sono quelle disegnate, e il tetto del nome dato sta in un posto', () => {
  require('../../src/shared/icons.js');
  const disegnate = Object.keys(globalThis.SN_ICONS).filter((k) => /^disp[A-Z]/.test(k)).map((k) => k[4].toLowerCase() + k.slice(5));
  assert.deepEqual([...disegnate].sort(), [...V.ICONE].sort());
  const C = require('../../src/main/services/comandiSistema.js');
  assert.equal(C.NOME_DATO_MAX, globalThis.SN_CONST.NOME_DISPOSITIVO_MAX);
  const pagina = fs.readFileSync(new URL('../../src/pages/dashboard/dashboard-sistema.js', import.meta.url), 'utf8');
  assert.match(pagina, /maxLength = global\.SN_CONST\.NOME_DISPOSITIVO_MAX/);
});

// #2395 r5 — il filo dice quale dispositivo ha preso quale nome.
test('il filo racconta un nome dato: quale dispositivo e come si chiama adesso', async () => {
  globalThis.SN_STORAGE = { getRaw: async (k, def) => def, setRaw: async () => {}, getSettings: async () => ({}) };
  V._perProve.azzera();
  for (const m of ['contenutoEsterno', 'esitoAzione', 'cambi']) require(`../../src/shared/${m}.js`);
  await V.elencoLetto([d('aa:bb', 'MX Master 3')], { acceso: true, ora: ORA });
  const dato = globalThis.SN_CAMBI.fraseCambio({ chiave: 'bluetoothNomi.aa:bb', prima: undefined, dopo: 'Vecchio mouse' });
  assert.match(String(dato), /Bluetooth/);
  assert.match(String(dato), /MX Master 3/);
  assert.match(String(dato), /Vecchio mouse/);
  const tolto = globalThis.SN_CAMBI.fraseCambio({ chiave: 'bluetoothNomi.aa:bb', prima: 'Vecchio mouse', dopo: undefined });
  assert.match(String(tolto), /nome scelto da Filo/);
  assert.deepEqual(globalThis.SN_CAMBI.cambiImpostazioni({ bluetoothNomi: {} }, { bluetoothNomi: { 'aa:bb': 'Vecchio mouse' } }).map((c) => c.chiave), ['bluetoothNomi.aa:bb']);
  V._perProve.azzera();
});

test('il ritmo si cambia anche a parole: «di rado», «spento», un sì vale «spesso»; il filo lo dice con le sue parole', () => {
  for (const m of ['contenutoEsterno', 'nomiSito', 'tasti', 'preferences', 'cambi']) require(`../../src/shared/${m}.js`);
  const s = globalThis.SN_PREF.setterDi('bluetoothSondaggio');
  assert.ok(s, 'nessuna chiave scrive bluetoothSondaggio');
  assert.deepEqual(s.build('di rado').partial, { bluetoothSondaggio: 'lento' });
  assert.deepEqual(s.build('spento').partial, { bluetoothSondaggio: 'spento' });
  assert.deepEqual(s.build('sì').partial, { bluetoothSondaggio: 'normale' });
  assert.equal(s.build('boh'), null);
  assert.equal(globalThis.SN_CONST.sondaggioBluetooth('qualcosa'), 'normale');
  const frase = globalThis.SN_CAMBI.fraseCambio({ chiave: 'bluetoothSondaggio', prima: 'normale', dopo: 'lento' });
  assert.match(String(frase), /di rado/);
});

test('il ritmo: lento e normale dall\'impostazione, spento ferma, un valore ignoto vale quello di serie', () => {
  assert.equal(V.ritmo({ bluetoothSondaggio: 'lento' }), V.RITMI_MS.lento);
  assert.equal(V.ritmo({ bluetoothSondaggio: 'spento' }), null);
  assert.equal(V.ritmo({ bluetoothSondaggio: 'boh' }), V.RITMI_MS[V.RITMO_DI_SERIE]);
});
