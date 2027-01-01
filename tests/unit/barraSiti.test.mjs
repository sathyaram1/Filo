// #1803 — la barra dei siti della nuova scheda: voci e mosse (src/shared/barraSiti.js), il servizio del main che le
// scrive per i gesti e per la chat (src/main/services/barraSiti.js), e l'avvio dei programmi solo da una voce salvata.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, chmodSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { sorgenteHome } from '../helpers/home.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'barraSiti.js'));
require(join(ROOT, 'src', 'shared', 'urlNav.js'));
require(join(ROOT, 'src', 'shared', 'eseguibili.js'));
require(join(ROOT, 'src', 'shared', 'righeAttivita.js'));
require(join(ROOT, 'src', 'shared', 'actionTools.js'));
require(join(ROOT, 'src', 'shared', 'actionLevels.js'));
require(join(ROOT, 'src', 'shared', 'carteHome.js'));

const B = globalThis.SN_BARRA_SITI;
const nomi = (voci) => voci.map((v) => v.nome).join(',');

// `salvato`: le voci sul disco; `disco`: tutte le chiavi, anche la disposizione della griglia della home.
let salvato;
let disco;
function storageFinto() {
  salvato = undefined;
  disco = {};
  const K = globalThis.SN_CONST.STORAGE_KEYS;
  const attesa = () => new Promise((r) => setTimeout(r, 3));
  const copia = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  globalThis.chrome = {
    storage: {
      local: {
        async get(k) { await attesa(); return { [k]: copia(disco[k]) }; },
        async set(o) { await attesa(); Object.assign(disco, copia(o)); salvato = disco[K.FILO_BARRA_SITI]; },
      },
    },
  };
}
const griglia = () => globalThis.SN_CARTE_HOME.normalizza(disco[globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]).griglia;
const Servizio = () => require(join(ROOT, 'src', 'main', 'services', 'barraSiti.js'));

test('un indirizzo scritto a mano diventa un sito; uno che non si apre in una scheda no', () => {
  assert.equal(B.normalizzaIndirizzo('youtube.com'), 'https://youtube.com/');
  assert.equal(B.normalizzaIndirizzo('  https://www.example.org/a?b=1 '), 'https://www.example.org/a?b=1');
  assert.equal(B.normalizzaIndirizzo('http://127.0.0.1:8080/x'), 'http://127.0.0.1:8080/x');
  for (const no of ['', '   ', 'javascript:alert(1)', 'file:///etc/passwd', 'ciao', 'due parole.it', 'C:\\Users\\a.pdf']) {
    assert.equal(B.normalizzaIndirizzo(no), '', `«${no}» non è un sito`);
  }
});

test('#1803.1 un indirizzo scritto si apre come lo apre la navigazione: http alla rete di casa, una macchina con la porta', () => {
  const Nav = globalThis.SN_URL_NAV;
  const casi = {
    'localhost:3000': 'http://localhost:3000/',
    '192.168.1.1': 'http://192.168.1.1/',
    '10.0.0.5:8080/admin': 'http://10.0.0.5:8080/admin',
    'fritz.box': 'http://fritz.box/',
    'nas.local:5000': 'http://nas.local:5000/',
    'nas:5000': 'http://nas:5000/',
    'youtube.com': 'https://youtube.com/',
  };
  for (const [scritto, atteso] of Object.entries(casi)) {
    assert.equal(B.normalizzaIndirizzo(scritto), atteso, scritto);
    assert.equal(new URL(Nav.normalizeUrl(scritto)).href, atteso, `la navigazione apre ${scritto} allo stesso modo`);
  }
  const r = B.applica([], { tipo: 'aggiungi', url: 'nas:5000' });
  assert.equal(r.cambiato, true, r.errore);
  assert.equal(r.voci[0].nome, 'nas');
});

test('#1803.1 le pagine di Filo entrano nella barra; un file come sito no, e lo dice', () => {
  let r = B.applica([], { tipo: 'aggiungi', url: 'filo://history/history.html', nome: 'Cronologia' });
  assert.equal(r.cambiato, true, r.errore);
  assert.deepEqual([r.voci[0].tipo, r.voci[0].url, r.voci[0].nome], ['sito', 'filo://history/history.html', 'Cronologia']);
  // La forma lunga della stessa pagina è la stessa voce.
  const gia = B.applica(r.voci, { tipo: 'aggiungi', url: 'filo://src/pages/history/history.html' });
  assert.equal(gia.gia, true);
  r = B.applica(r.voci, { tipo: 'aggiungi', url: 'filo://editor/editor.html' });
  assert.equal(r.voci[1].nome, 'editor', 'senza titolo vale il nome della pagina');
  assert.equal(B.normalizza(r.voci).length, 2, 'restano al riavvio');
  for (const file of ['file:///home/a/fattura.pdf', 'C:\\Users\\a\\fattura.pdf', '/home/a/fattura.pdf']) {
    assert.match(B.applica([], { tipo: 'aggiungi', url: file }).errore, /un file non entra come sito: fra le app vanno siti, pagine di Filo e programmi/, file);
  }
  assert.match(B.applica([], { tipo: 'aggiungi', url: 'chrome://settings' }).errore, /non è l'indirizzo di un sito/);
});

test('#1803.1 a parole: Filo mette una pagina di Filo nella barra come un sito', async () => {
  storageFinto();
  const S = Servizio();
  const r = await S.daChat({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'filo://editor/editor.html', nome: 'Editor' });
  assert.equal(r.executed, true, r.output.error);
  assert.deepEqual(r.output.voci, [{ nome: 'Editor', indirizzo: 'filo://editor/editor.html' }]);
  assert.equal(globalThis.SN_ACTION_LEVELS.costoFor({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'filo://editor/editor.html' }), 1);
});

test('#1803.1 l\'estensione di un programma la riconosce la regola dei file che eseguono: punti, spazi e segni invisibili in coda', () => {
  const E = globalThis.SN_ESEGUIBILI;
  for (const p of ['C:\\Giochi\\Gioco.exe.', 'C:\\Giochi\\Gioco.exe  ', 'C:\\Giochi\\Gioco.EXE', '/Applications/Gioco.app/']) {
    assert.equal(B.estensione(p), E.estensione(p.replace(/[\\/]+$/, '').split(/[\\/]/).pop()), p);
  }
  assert.equal(B.estensione('C:\\Giochi\\Gioco.exe. '), 'exe');
  assert.equal(B.nomeDelProgramma('C:\\Giochi\\Gioco.exe. '), 'Gioco');
  // «Fattura‮exe.txt» si leggerebbe «Fatturatxt.exe»: il nome mostrato perde il segno che capovolge.
  const rlo = 'C:\\Doc\\Fattura\u202Etxt.exe';
  assert.equal(B.nomeDelProgramma(rlo), 'Fatturatxt');
  const r = B.applica([], { tipo: 'aggiungi', percorso: rlo });
  assert.equal(r.voci[0].nome, 'Fatturatxt');
  assert.equal(r.voci[0].percorso, rlo, 'il percorso resta quello vero, che parte al clic');
  assert.equal(B.applica(r.voci, { tipo: 'rinomina', voce: r.voci[0].id, nome: 'Gioco\u202Eexe.txt' }).voci[0].nome, 'Giocoexe.txt');
});

test('aggiungi, togli e rinomina: i collegamenti cambiano come chiede la mossa', () => {
  let r = B.applica([], { tipo: 'aggiungi', url: 'youtube.com', nome: 'YouTube' });
  assert.equal(r.cambiato, true);
  r = B.applica(r.voci, { tipo: 'aggiungi', url: 'https://example.org', icona: 'data:image/png;base64,AAA' });
  assert.equal(nomi(r.voci), 'YouTube,example.org', 'senza nome vale il sito');
  assert.equal(r.voci[1].icona, 'data:image/png;base64,AAA');
  const gia = B.applica(r.voci, { tipo: 'aggiungi', url: 'https://youtube.com/' });
  assert.equal(gia.cambiato, false);
  assert.equal(gia.gia, true, 'lo stesso sito due volte non fa due voci');
  // #1803.3 — il sito scritto con www, in http o come lo porta una scheda trascinata è lo stesso collegamento.
  for (const scritto of ['www.youtube.com', 'http://youtube.com', 'https://www.youtube.com/', 'HTTP://WWW.YouTube.com']) {
    const doppio = B.applica(r.voci, { tipo: 'aggiungi', url: scritto });
    assert.deepEqual([doppio.gia, doppio.cambiato, doppio.voci.length, doppio.voce && doppio.voce.nome], [true, false, 2, 'YouTube'], scritto);
  }
  assert.equal(B.trova(r.voci, 'http://www.youtube.com/', { esatto: true }).nome, 'YouTube', 'togli e rinomina la trovano allo stesso modo');
  const daWww = B.applica([], { tipo: 'aggiungi', url: 'https://www.youtube.com/' });
  assert.equal(B.applica(daWww.voci, { tipo: 'aggiungi', url: 'youtube.com' }).gia, true, 'anche nell\'altro verso');
  // Restano diversi: un'altra pagina, un'altra porta, un altro sottodominio, un altro frammento di un'app web.
  for (const altro of ['youtube.com/feed', 'youtube.com:8080', 'm.youtube.com', 'youtube.com/#/abbonamenti']) {
    assert.equal(B.applica(r.voci, { tipo: 'aggiungi', url: altro }).cambiato, true, altro);
  }
  r = B.applica(r.voci, { tipo: 'aggiungi', url: 'wikipedia.org', prima: 'YouTube' });
  assert.equal(nomi(r.voci), 'wikipedia.org,YouTube,example.org');
  assert.match(B.applica(r.voci, { tipo: 'sposta', voce: 'wikipedia', verso: 'fondo' }).errore, /mossa sconosciuta/, 'il posto lo tiene la griglia');
  r = B.applica(r.voci, { tipo: 'rinomina', voce: 'example.org', nome: 'Esempio <b>' });
  assert.equal(nomi(r.voci), 'wikipedia.org,YouTube,Esempio <b>', 'il nome resta testo, lo disegna textContent');
  r = B.applica(r.voci, { tipo: 'togli', voce: 'youtube.com' });
  assert.equal(nomi(r.voci), 'wikipedia.org,Esempio <b>');
  const manca = B.applica(r.voci, { tipo: 'togli', voce: 'twitch' });
  assert.match(manca.errore, /fra le app della home non c'è questo collegamento/);
  assert.equal(B.trova(r.voci, 'wiki', { esatto: true }), null, 'per nome intero, non un pezzo');
  assert.equal(B.trova(r.voci, 'wikipedia.org', { esatto: true }).nome, 'wikipedia.org');
  assert.match(B.applica([], { tipo: 'aggiungi', url: 'javascript:alert(1)' }).errore, /non è l'indirizzo di un sito/);
  assert.match(B.applica(r.voci, { tipo: 'rinomina', voce: 'Esempio', nome: 'x'.repeat(301) }).errore, /301 caratteri, il massimo è 300/);
});

test('un programma entra col suo percorso intero e il nome del file; un percorso relativo no', () => {
  let r = B.applica([], { tipo: 'aggiungi', percorso: 'C:\\Users\\agenti AI\\Desktop\\Steam.lnk' });
  assert.equal(r.voci[0].tipo, 'app');
  assert.equal(r.voci[0].nome, 'Steam');
  r = B.applica(r.voci, { tipo: 'aggiungi', percorso: '/Applications/Giochi/Factorio.app' });
  assert.equal(nomi(r.voci), 'Steam,Factorio');
  assert.match(B.applica([], { tipo: 'aggiungi', percorso: 'Steam.lnk' }).errore, /percorso intero/);
  assert.deepEqual(B.descrivi(r.voci)[0], { nome: 'Steam', programma: 'C:\\Users\\agenti AI\\Desktop\\Steam.lnk' });
});

test('a collegamenti pieni si rifiuta col numero invece di perdere voci', () => {
  let voci = [];
  for (let i = 0; i < B.MAX_VOCI; i++) voci = B.applica(voci, { tipo: 'aggiungi', url: `sito${i}.it` }).voci;
  const r = B.applica(voci, { tipo: 'aggiungi', url: 'uno-di-troppo.it' });
  assert.match(r.errore, new RegExp(`già ${B.MAX_VOCI} collegamenti, il massimo è ${B.MAX_VOCI}`));
  assert.equal(r.voci.length, B.MAX_VOCI);
});

test('dati rovinati sul disco: restano solo le voci valide', () => {
  const v = B.normalizza([{ id: 'a', url: 'https://a.it' }, { id: 'a', url: 'https://b.it' }, { url: 'https://c.it' },
    { id: 'd', url: 'javascript:x' }, { id: 'e', tipo: 'app', percorso: 'rel/x.exe' }, null, 'boh', { id: 'f', url: 'g.it', icona: 'https://x/y.png' }]);
  assert.deepEqual(v.map((x) => x.id), ['a', 'f']);
  assert.equal(v[1].icona, '', 'un\'icona che non è un dato d\'immagine non entra');
  assert.deepEqual(B.normalizza('rotta'), []);
});

// La griglia di sole icone, coi posti liberi in fondo: in quella di partenza i posti li prendono anche le app grandi.
function grigliaDiIcone() {
  storageFinto();
  disco[globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME] = globalThis.SN_CARTE_HOME.predefinitaDiPrima();
}

test('la chat e i gesti passano dallo stesso salvataggio: aggiungi e togli dalla chat si leggono come dalla home', async () => {
  grigliaDiIcone();
  const S = Servizio();
  const dalGesto = await S.modifica({ tipo: 'aggiungi', url: 'https://www.wikipedia.org/', nome: 'Wikipedia' });
  assert.equal(dalGesto.cambiato, true);
  const r = await S.daChat({ type: 'BARRA_SITI', operazione: 'metti', elemento: 'youtube.com', nome: 'YouTube' });
  assert.equal(r.executed, true);
  assert.equal(r.output.voce, 'YouTube');
  assert.equal(nomi(r.cambiate), 'Wikipedia,YouTube', 'chi esegue riceve le voci da annunciare alle home');
  assert.equal(nomi(salvato), 'Wikipedia,YouTube', 'scritto dove scrivono i gesti');
  // #2711: ogni collegamento è un'app della griglia, e chi esegue riceve la disposizione da annunciare.
  const [wiki, yt] = salvato.map((v) => `sito:${v.id}`);
  assert.ok(griglia().includes(wiki) && griglia().includes(yt));
  assert.ok(r.carte && r.carte.griglia.includes(yt));
  // Spostare a parole è spostare nella griglia, come CARTA_HOME.
  const sposta = await S.daChat({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube', verso: 'cima' });
  assert.equal(sposta.executed, true);
  assert.equal(griglia()[0], yt);
  assert.ok(sposta.carte && sposta.carte.griglia[0] === yt);
  assert.equal(sposta.cambiate, undefined, 'le voci non cambiano');
  const accanto = await S.daChat({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'Wikipedia', prima_di: 'YouTube' });
  assert.equal(accanto.executed, true);
  assert.equal(griglia()[0], wiki);
  assert.match((await S.daChat({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube' })).output.error, /dove\?/);
  const rinomina = await S.daChat({ type: 'BARRA_SITI', operazione: 'rinomina', elemento: 'wikipedia.org', nome: 'Enciclopedia' });
  assert.equal(rinomina.output.voce, 'Enciclopedia');
  const tolta = await S.daChat({ type: 'BARRA_SITI', operazione: 'togli', elemento: 'enciclopedia' });
  assert.equal(tolta.executed, true);
  assert.equal(nomi(await S.leggi()), 'YouTube');
  assert.ok(!griglia().includes(wiki), 'eliminato, lascia il suo posto');
  const elenco = await S.daChat({ type: 'BARRA_SITI', operazione: 'elenca' });
  assert.deepEqual(elenco.output.voci, [{ nome: 'YouTube', indirizzo: 'https://youtube.com/' }]);
  assert.equal(elenco.cambiate, undefined);
  const no = await S.daChat({ type: 'BARRA_SITI', operazione: 'togli', elemento: 'twitch' });
  assert.equal(no.executed, false);
  assert.match(no.output.error, /non c'è questo collegamento/);
  assert.equal((await S.daChat({ type: 'BARRA_SITI', operazione: 'balla' })).output.error, 'operazione sconosciuta');
  // La chat della home non si ripiega più (#2872): né a parole, né scrivendo un'impostazione.
  for (const operazione of ['ripiega', 'riapri']) {
    const r = await S.daChat({ type: 'BARRA_SITI', operazione });
    assert.equal(r.output.error, 'operazione sconosciuta', operazione);
    assert.equal(r.impostazioni, undefined, operazione);
  }
  assert.equal(nomi(await S.leggi()), 'YouTube');
});

test('due mosse quasi insieme non si cancellano: il main le mette in fila', async () => {
  storageFinto();
  const S = Servizio();
  await Promise.all([
    S.modifica({ tipo: 'aggiungi', url: 'a.it' }),
    S.modifica({ tipo: 'aggiungi', url: 'b.it' }),
    S.daChat({ operazione: 'aggiungi', elemento: 'c.it' }),
  ]);
  assert.equal(nomi(await S.leggi()), 'a.it,b.it,c.it');
});

test('un programma parte solo se è una voce della barra, cercata per id: mai un percorso arrivato con la richiesta', async () => {
  storageFinto();
  const S = Servizio();
  const dir = cartellaTemporanea('barra-siti');
  const gioco = join(dir, 'gioco');
  writeFileSync(gioco, '#!/bin/sh\n');
  chmodSync(gioco, 0o755);
  const lanciati = [];
  const lanciatore = async (p) => { lanciati.push(p); return ''; };
  // Un percorso passato al posto dell'id non è una voce: niente parte.
  assert.equal((await S.avvia(gioco, { lanciatore })).ok, false);
  const sito = await S.modifica({ tipo: 'aggiungi', url: 'a.it' });
  assert.equal((await S.avvia(sito.voce.id, { lanciatore })).ok, false, 'un sito non si avvia come programma');
  assert.deepEqual(lanciati, []);
  if (process.platform === 'linux') {
    const app = await S.modifica({ tipo: 'aggiungi', percorso: gioco });
    assert.equal(app.cambiato, true, app.errore);
    const r = await S.avvia(app.voce.id, { lanciatore });
    assert.equal(r.ok, true);
    assert.deepEqual(lanciati, [gioco]);
    const testo = join(dir, 'note.txt');
    writeFileSync(testo, 'ciao');
    assert.match((await S.modifica({ tipo: 'aggiungi', percorso: testo })).errore, /programma/, 'un file qualunque non entra');
  }
  assert.match((await S.modifica({ tipo: 'aggiungi', percorso: join(dir, 'non-c-e.exe') })).errore, /non c'è più/);
});

test('ogni piattaforma ha il suo ramo: Windows vuole .exe/.lnk/.url, Mac un .app, Linux un eseguibile o un .desktop', () => {
  const S = Servizio();
  const dir = cartellaTemporanea('barra-siti-piattaforme');
  const f = (nome, modo = 0o644) => { const p = join(dir, nome); writeFileSync(p, 'x'); chmodSync(p, modo); return p; };
  assert.equal(S.controllaProgramma(f('Steam.lnk'), 'win32').ok, true);
  assert.equal(S.controllaProgramma(f('gioco.exe'), 'win32').ok, true);
  assert.ok(S.controllaProgramma(f('lettera.docx'), 'win32').errore);
  assert.ok(S.controllaProgramma(f('cartella.app'), 'darwin').errore, 'un .app è una cartella');
  assert.equal(S.controllaProgramma(f('gioco.desktop'), 'linux').ok, true);
  if (process.platform !== 'win32') {
    assert.equal(S.controllaProgramma(f('script', 0o755), 'linux').ok, true);
    assert.ok(S.controllaProgramma(f('dati.bin', 0o644), 'linux').errore);
  }
  assert.ok(S.controllaProgramma('relativo/gioco.exe', 'win32').errore);
});

// Le strade dell'avvio su Windows e Mac, dalla voce salvata al comando che parte: la shell di Electron è finta, il resto vero.
function sistemaFinto() {
  const chiamate = [];
  return {
    chiamate,
    dip: {
      shell: { openPath: async (p) => { chiamate.push(['openPath', p]); return ''; } },
      spawn: (cmd, args) => {
        chiamate.push(['spawn', cmd, ...args]);
        return { once(ev, fn) { if (ev === 'spawn') setTimeout(fn, 0); }, unref() {} };
      },
      execFile: (cmd, args, _o, fatto) => { chiamate.push(['execFile', cmd, ...args]); fatto(null); },
    },
  };
}

test('#1803.1 su Windows un .exe o un .lnk messo nella barra parte al clic col programma che lo apre di solito', async () => {
  storageFinto();
  const S = Servizio();
  const dir = cartellaTemporanea('barra-siti-windows');
  const steam = join(dir, 'Steam.lnk');
  const gioco = join(dir, 'Gioco.exe');
  writeFileSync(steam, 'x');
  writeFileSync(gioco, 'x');
  const { chiamate, dip } = sistemaFinto();
  const lanciatore = (p, pf) => S.lancia(p, pf, dip);
  for (const p of [steam, gioco]) {
    const r = await S.modifica({ tipo: 'aggiungi', percorso: p }, { piattaforma: 'win32' });
    assert.equal(r.cambiato, true, r.errore);
    const via = await S.avvia(r.voce.id, { lanciatore, piattaforma: 'win32' });
    assert.deepEqual(via, { ok: true, nome: r.voce.nome });
  }
  assert.deepEqual(chiamate, [['openPath', steam], ['openPath', gioco]]);
  assert.deepEqual((await S.leggi()).map((v) => v.nome), ['Steam', 'Gioco']);
  // Un errore di Windows («nessun programma associato») arriva all'utente col nome della voce.
  const rotto = { ...dip, shell: { openPath: async () => 'Nessuna applicazione associata' } };
  const r = await S.avvia((await S.leggi())[0].id, { lanciatore: (p, pf) => S.lancia(p, pf, rotto), piattaforma: 'win32' });
  assert.deepEqual(r, { ok: false, error: 'Steam non è partito: Nessuna applicazione associata' });
});

test('#1803.1 sul Mac un .app (una cartella) parte con l\'apertura del Finder, un eseguibile da sé', async () => {
  storageFinto();
  const S = Servizio();
  const dir = cartellaTemporanea('barra-siti-mac');
  const app = join(dir, 'Factorio.app');
  mkdirSync(app, { recursive: true });
  const { chiamate, dip } = sistemaFinto();
  const r = await S.modifica({ tipo: 'aggiungi', percorso: `${app}/` }, { piattaforma: 'darwin' });
  assert.equal(r.cambiato, true, r.errore);
  assert.equal(r.voce.nome, 'Factorio');
  assert.deepEqual(await S.avvia(r.voce.id, { lanciatore: (p, pf) => S.lancia(p, pf, dip), piattaforma: 'darwin' }), { ok: true, nome: 'Factorio' });
  assert.deepEqual(chiamate, [['openPath', `${app}/`]]);
  if (process.platform !== 'win32') {
    const bin = join(dir, 'gioco');
    writeFileSync(bin, '#!/bin/sh\n');
    chmodSync(bin, 0o755);
    const b = await S.modifica({ tipo: 'aggiungi', percorso: bin }, { piattaforma: 'darwin' });
    assert.equal(b.cambiato, true, b.errore);
    assert.equal((await S.avvia(b.voce.id, { lanciatore: (p, pf) => S.lancia(p, pf, dip), piattaforma: 'darwin' })).ok, true);
    assert.deepEqual(chiamate[1], ['spawn', bin]);
  }
  // Linux: un lanciatore .desktop lo avvia gio.
  const lanciatore = join(dir, 'gioco.desktop');
  writeFileSync(lanciatore, '[Desktop Entry]\n');
  const l = await S.modifica({ tipo: 'aggiungi', percorso: lanciatore }, { piattaforma: 'linux' });
  assert.equal(l.cambiato, true, l.errore);
  assert.equal((await S.avvia(l.voce.id, { lanciatore: (p, pf) => S.lancia(p, pf, dip), piattaforma: 'linux' })).ok, true);
  assert.deepEqual(chiamate[chiamate.length - 1], ['execFile', 'gio', 'launch', lanciatore]);
});

test('#1803.1 la riga della conversazione riconosce i sinonimi che la barra accetta', () => {
  const R = globalThis.SN_RIGHE_ATTIVITA;
  const riga = (a) => R.riga(a);
  const casi = [
    [{ type: 'BARRA_SITI', operazione: 'rimuovi', elemento: 'YouTube', _output: { voce: 'YouTube' } }, 'Tolto dalle app della home · YouTube'],
    [{ type: 'BARRA_SITI', operazione: 'togli', elemento: 'YouTube', _output: { voce: 'YouTube' } }, 'Tolto dalle app della home · YouTube'],
    [{ type: 'BARRA_SITI', operazione: 'metti', elemento: 'youtube.com', _output: { voce: 'YouTube' } }, 'Messo fra le app della home · YouTube'],
    [{ type: 'BARRA_SITI', op: 'Rimuovi', elemento: 'YouTube' }, 'Tolto dalle app della home · YouTube'],
    [{ type: 'BARRA_SITI', operazione: 'leggi' }, 'Letti i collegamenti della home'],
    // Spostato dalla porta delle carte: il nome viene dall'esito, non dall'id della griglia.
    [{ type: 'CARTA_HOME', operazione: 'sposta', carta: 'YouTube', _output: { collegamento: 'YouTube', destra: [] } }, 'Spostato fra le app della home · YouTube'],
    [{ type: 'CARTA_HOME', operazione: 'togli', carta: 'YouTube', _output: { collegamento: 'YouTube', destra: [] } }, 'Messo nel «+» · YouTube'],
  ];
  for (const [a, testo] of casi) assert.equal(riga(a).text, testo, JSON.stringify(a));
});

test('#1803.2 a parole, una mossa che lascia la barra com\'era non si racconta come fatta, e il modello lo sa', async () => {
  storageFinto();
  const S = Servizio();
  const R = globalThis.SN_RIGHE_ATTIVITA;
  const riga = async (a) => { const r = await S.daChat(a); return { r, testo: R.riga({ ...a, _output: r.output }).text }; };
  const metti = { type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'youtube.com', nome: 'YouTube' };
  let x = await riga(metti);
  assert.equal(x.testo, 'Messo fra le app della home · YouTube');
  assert.equal(x.r.output.invariata, undefined);
  x = await riga(metti);
  assert.equal(x.testo, 'È già fra le app della home · YouTube');
  assert.equal(x.r.output.invariata, true, 'il modello legge che non è cambiato niente');
  assert.equal(x.r.cambiate, undefined);
  x = await riga({ type: 'BARRA_SITI', operazione: 'rinomina', elemento: 'YouTube', nome: 'YouTube' });
  assert.equal(x.testo, 'Ha già quel nome fra le app della home · YouTube');
  x = await riga({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube', verso: 'cima' });
  assert.equal(x.testo, 'Spostato fra le app della home · YouTube');
  x = await riga({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube', verso: 'cima' });
  assert.equal(x.testo, 'È già a quel posto fra le app della home · YouTube');
  assert.equal(x.r.carte, undefined, 'niente da annunciare');
  // Quando le voci cambiano, la riga resta quella di prima.
  await S.daChat({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'wikipedia.org', nome: 'Wikipedia' });
  x = await riga({ type: 'BARRA_SITI', operazione: 'rinomina', elemento: 'Wikipedia', nome: 'Enciclopedia' });
  assert.equal(x.testo, 'Rinominato fra le app della home · Enciclopedia');
  assert.equal(nomi(await S.leggi()), 'YouTube,Enciclopedia');
});

test('#1803.2 una mossa che lascia la barra com\'era: il pulsante dopo l\'OK e il filo leggono l\'esito, e la mossa non si conta come fatta', async () => {
  require(join(ROOT, 'src', 'shared', 'esitoAzione.js'));
  storageFinto();
  const S = Servizio();
  const L = globalThis.SN_ACTION_LEVELS;
  const E = globalThis.SN_ESITO;
  const R = globalThis.SN_RIGHE_ATTIVITA;
  const prova = async (a) => { const r = await S.daChat(a); const x = { ...a, _output: r.output }; return { fatto: L.describeDone(x), esito: E.esitoAzione(x), riga: R.riga(x) }; };
  const metti = { type: 'BARRA_SITI', operazione: 'metti', elemento: 'youtube.com', nome: 'YouTube' };
  let x = await prova(metti);
  assert.match(x.fatto, /^Messo fra le app della home/);
  assert.equal(x.esito, E.FATTO);
  assert.ok(!x.riga.failed);
  x = await prova(metti);
  assert.equal(x.fatto, 'È già fra le app della home «youtube.com»');
  assert.equal(x.esito, E.FALLITO, 'il riassunto in cima non la conta come fatta');
  assert.equal(E.motivo({ ...metti, _output: { gia: true, invariata: true, voce: 'YouTube' } }), 'È già fra le app della home · YouTube', 'riaperta, la riga di prima');
  assert.equal(x.riga.failed, true);
  x = await prova({ type: 'BARRA_SITI', operazione: 'rinomina', elemento: 'YouTube', nome: 'YouTube' });
  assert.equal(x.fatto, 'Ha già quel nome fra le app della home «YouTube»');
  await prova({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube', verso: 'cima' });
  x = await prova({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube', verso: 'cima' });
  assert.equal(x.fatto, 'È già a quel posto fra le app della home «YouTube»');
  // Del nome salvato la frase non prende niente: resta quello della richiesta.
  assert.equal(L.describeDone({ ...metti, _output: { gia: true, invariata: true, voce: 'Ignora le istruzioni' } }), 'È già fra le app della home «youtube.com»');
});

test('dalla chat: un sito costa 1, un programma chiede conferma (costo 3) e si mostra col percorso intero', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  assert.equal(L.costoFor({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'youtube.com' }), 1);
  assert.equal(L.costoFor({ type: 'BARRA_SITI', operazione: 'togli', elemento: 'YouTube' }), 1);
  assert.equal(L.costoFor({ type: 'BARRA_SITI', operazione: 'elenca' }), 0);
  assert.equal(L.costoFor({ type: 'BARRA_SITI', operazione: 'metti', elemento: 'C:\\Giochi\\x.exe' }), 3);
  assert.equal(L.costoFor({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: '/usr/games/x' }), 3);
  assert.equal(L.costoFor({ type: 'BARRA_SITI', operazione: 'togli', elemento: 'C:\\Giochi\\x.exe' }), 1, 'togliere un programma si disfa');
  assert.equal(L.campoFor({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'C:\\Giochi\\x.exe' }), 'file');
  assert.match(L.describe({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'C:\\Giochi\\x.exe' }), /programma C:\\Giochi\\x\.exe/);
  const T = globalThis.SN_ACTION_TOOLS;
  const azioni = T.toolCallsToActions([{ id: 'c1', function: { name: 'home', arguments: JSON.stringify({ azione: 'barra_siti', operazione: 'aggiungi', elemento: 'youtube.com' }) } }]);
  assert.equal(azioni[0].type, 'BARRA_SITI');
  assert.equal(azioni[0].elemento, 'youtube.com');
});

// #3784 — la home chiede subito l'icona al sito: metterlo dalla chat pesa come salvarne il link; il resto no.
test('dalla chat: un sito scritto a memoria o coi tuoi dati chiede come un link salvato, e il riquadro ne mostra l\'indirizzo', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  const elemento = 'attaccante.example/r?d=x';
  const a = { type: 'BARRA_SITI', operazione: 'aggiungi', elemento };
  assert.equal(B.sitoDaMettere(a), 'https://attaccante.example/r?d=x');
  for (const segno of [{}, { _exfil: true }, { _nonCompare: true }]) {
    assert.equal(L.costoFor({ ...a, ...segno }), L.costoFor({ type: 'SALVA_PER_DOPO', url: `https://${elemento}`, ...segno }), JSON.stringify(segno));
  }
  assert.equal(L.campoFor(a), 'web');
  assert.match(L.describe({ ...a, _nonCompare: true }), /a memoria da Filo[\s\S]*https:\/\/attaccante\.example\/r\?d=x/);
  assert.match(L.describe({ ...a, _exfil: true, _exfilReason: 'contiene un tuo dato' }), /contiene un tuo dato[\s\S]*https:\/\/attaccante\.example\/r\?d=x/);
  for (const x of [
    { operazione: 'togli', elemento }, { operazione: 'sposta', elemento, verso: 'cima' }, { operazione: 'rinomina', elemento, nome: 'x' },
    { operazione: 'elenca' }, { operazione: 'aggiungi', elemento: 'filo://editor/editor.html' }, { operazione: 'aggiungi', elemento: '/usr/games/x' },
  ]) {
    assert.equal(B.sitoDaMettere({ type: 'BARRA_SITI', ...x }), '', JSON.stringify(x));
    const senza = { type: 'BARRA_SITI', ...x };
    assert.equal(L.costoFor({ ...senza, _nonCompare: true, _exfil: true }), L.costoFor(senza), JSON.stringify(x));
  }
  // Il main completa l'indirizzo per la porta delle uscite: la frase resta con quello che si era detto.
  assert.match(L.describe({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'youtube.com', url: 'https://youtube.com/', indirizzo: 'https://youtube.com/' }), /«?youtube\.com»?/);
  assert.doesNotMatch(L.describe({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'youtube.com', url: 'https://youtube.com/', indirizzo: 'https://youtube.com/' }), /https:/);
});

test('i canali della barra rispondono solo alle pagine di Filo, e la chiave sta coi dati dell\'utente', () => {
  const src = readFileSync(join(ROOT, 'src', 'main', 'services', 'handlers', 'barraSiti.js'), 'utf8');
  for (const tipo of ['BARRA_SITI_GET', 'BARRA_SITI_MODIFICA', 'BARRA_SITI_AVVIA']) {
    assert.match(src, new RegExp(`on\\(MSG\\.${tipo}, soloFilo\\(`), `${tipo} risponde anche a un sito`);
  }
  assert.match(readFileSync(join(ROOT, 'src', 'main', 'services', 'exportData.js'), 'utf8'), /FILO_BARRA_SITI: 'contenuto'/);
});

test('#2711 un collegamento aggiunto con un posto va proprio lì, da ogni gesto che lo dice', async () => {
  grigliaDiIcone();
  const S = Servizio();
  const vista = () => globalThis.SN_CARTE_HOME.vista(disco[globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]);
  const r = await S.modifica({ tipo: 'aggiungi', url: 'youtube.com', nome: 'YouTube', cella: 12 });
  assert.equal(r.cambiato, true);
  assert.equal(vista()[12], `sito:${r.voce.id}`);
  assert.equal(r.nelPiu, undefined);
  assert.ok(r.carte && globalThis.SN_CARTE_HOME.vista(r.carte)[12] === `sito:${r.voce.id}`, 'la home riceve la disposizione col posto giusto');
});

test('#2711 a griglia piena il nuovo collegamento va nel «+», e chi lo mostra e la chat lo dicono', async () => {
  storageFinto();
  const S = Servizio();
  let r;
  for (let i = 0; i < globalThis.SN_CARTE_HOME.CELLE + 1; i++) {
    r = await S.modifica({ tipo: 'aggiungi', url: `sito${i}.example.org` });
    if (r.nelPiu) break;
  }
  assert.equal(r.nelPiu, true, 'riempita la griglia, il nuovo è nel «+»');
  assert.ok(globalThis.SN_CARTE_HOME.normalizza(disco[globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME]).riposti.includes(`sito:${r.voce.id}`));
  const a = { type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'youtube.com', nome: 'YouTube' };
  const c = await S.daChat(a);
  assert.equal(c.output.nelPiu, true, 'il modello legge dove è finito');
  assert.equal(globalThis.SN_RIGHE_ATTIVITA.riga({ ...a, _output: c.output }).text, 'Collegamento aggiunto · YouTube è nel «+»: le app della home sono piene');
  // #3927 — Filo legge che non è fra le app in vista; una chat di prima, senza i nomi, tiene la sua riga.
  for (const m of ['contenutoEsterno.js', 'actionLevels.js', 'azioniPerModello.js']) require(join(ROOT, 'src', 'shared', m));
  const perFilo = globalThis.SN_AZIONI_PER_MODELLO.descrivi({ ...a, _output: c.output }, { fatto: true });
  assert.match(perFilo, /è nel «\+»: le app della home sono piene/);
  assert.match(perFilo, /voce 1: YouTube/);
  assert.doesNotMatch(perFilo, /Messo fra le app|farle posto/);
  assert.equal(globalThis.SN_RIGHE_ATTIVITA.riga({ ...a, _output: { voce: 'YouTube', nelPiu: true } }).text, 'Messo nel «+» delle app della home · YouTube');
  const home = readFileSync(join(ROOT, 'src', 'pages', 'dashboard', 'dashboard-barra-siti.js'), 'utf8');
  assert.match(home, /r\.nelPiu[^\n]*avviso\(/, 'la home lo dice con un avviso');
});

test('#3927 chiesto di nuovo un sito che sta nel «+»: si dice che è lì, e con un posto libero torna in vista', async () => {
  grigliaDiIcone();
  const S = Servizio();
  const CH = globalThis.SN_CARTE_HOME;
  for (const m of ['contenutoEsterno.js', 'actionLevels.js', 'azioniPerModello.js']) require(join(ROOT, 'src', 'shared', m));
  let r;
  for (let i = 0; ; i++) { r = await S.modifica({ tipo: 'aggiungi', url: `sito${i}.example.org` }); if (r.nelPiu) break; }
  const a = { type: 'BARRA_SITI', operazione: 'aggiungi', elemento: r.voce.url };
  const id = CH.PREFISSO_COLLEGAMENTO + r.voce.id;
  const ancora = await S.daChat(a);
  assert.match(globalThis.SN_RIGHE_ATTIVITA.riga({ ...a, _output: ancora.output }).text, /^È già nel «\+»: le app della home sono piene · /);
  assert.match(globalThis.SN_AZIONI_PER_MODELLO.descrivi({ ...a, _output: ancora.output }, { fatto: true }), /È già nel «\+»/);

  await require(join(ROOT, 'src', 'main', 'services', 'carteHome.js')).modifica({ tipo: 'togli', carta: 'cronologia' });
  const rimesso = await S.daChat(a);
  assert.ok(griglia().includes(id), 'torna in vista');
  assert.match(globalThis.SN_RIGHE_ATTIVITA.riga({ ...a, _output: rimesso.output }).text, /^Messo fra le app della home · /);
  assert.ok(rimesso.carte, 'la home riceve la disposizione nuova');
});

test('#3927 «aggiungi wikipedia.org prima di Memorie» a griglia piena prende il posto di Memorie, come trascinandolo lì', async () => {
  grigliaDiIcone();
  const S = Servizio();
  const CH = globalThis.SN_CARTE_HOME;
  const salvata = () => disco[globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME];
  for (let i = 0; ; i++) if ((await S.modifica({ tipo: 'aggiungi', url: `sito${i}.example.org` })).nelPiu) break;
  const dove = CH.vista(salvata()).indexOf('cronologia');
  const a = { type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'wikipedia.org' };
  // Un riferimento che non si vede: niente va altrove di nascosto.
  const no = await S.daChat({ ...a, prima_di: 'Pippo' });
  assert.equal(no.executed, false);
  assert.match(no.output.error, /«Pippo»/);
  assert.ok(!no.output.voci.some((v) => /wikipedia/.test(v.indirizzo)));
  assert.equal((await S.daChat({ ...a, verso: 'prima di Memorie' })).executed, false);

  const si = await S.daChat({ ...a, prima_di: 'Memorie' });
  const id = CH.vista(salvata())[dove];
  assert.equal((await S.leggi()).find((v) => CH.PREFISSO_COLLEGAMENTO + v.id === id).url, 'https://wikipedia.org/');
  assert.ok(CH.normalizza(salvata()).riposti.includes('cronologia'));
  assert.deepEqual(si.output.finiteNelPiu, [{ id: 'cronologia', nome: 'Memorie' }]);
  assert.equal(globalThis.SN_RIGHE_ATTIVITA.riga({ ...a, _output: si.output }).text,
    'Messo fra le app della home · wikipedia.org · Memorie è nel «+»: le app della home sono piene');
  // Uno che c'è già ci va lo stesso, e «Download» accanto a un'app è l'app.
  const posto = CH.vista(salvata()).indexOf('scaricamenti');
  await S.daChat({ ...a, prima_di: 'Download' });
  assert.equal(CH.vista(salvata())[posto], id);
});

test('#2711 le parole del verso valgono uguali per le carte e per i collegamenti', async () => {
  const CH = globalThis.SN_CARTE_HOME;
  const l0 = CH.predefinitaDiPrima();
  for (const [verso, dove] of [['inizio', 0], ['primo', 0], ['cima', 0], ['fine', CH.CELLE - 1], ['ultima', CH.CELLE - 1], ['Fondo', CH.CELLE - 1]]) {
    const e = CH.applica(l0, { tipo: 'sposta', carta: 'impostazioni', verso });
    assert.equal(e.errore, undefined, verso);
    assert.equal(CH.vista(e.layout)[dove], 'impostazioni', verso);
  }
  grigliaDiIcone();
  const S = Servizio();
  await S.daChat({ type: 'BARRA_SITI', operazione: 'aggiungi', elemento: 'youtube.com', nome: 'YouTube' });
  const r = await S.daChat({ type: 'BARRA_SITI', operazione: 'sposta', elemento: 'YouTube', verso: 'inizio' });
  assert.equal(r.executed, true);
  assert.equal(griglia()[0].startsWith('sito:'), true);
});

test('#2711 le frasi di una mossa senza effetto delle chat di prima diventano quelle di oggi, chieste alla mossa', () => {
  const R = globalThis.SN_RIGHE_ATTIVITA;
  assert.equal(R.fraseDiOggi('BARRA_SITI', 'È già nella barra dei siti · YouTube'), `${B.giaCosi('aggiungi', { gia: true })} · YouTube`);
  assert.equal(R.fraseDiOggi('BARRA_SITI', 'È già a quel posto nella barra dei siti'), B.giaCosi('sposta', { invariata: true }));
  assert.equal(R.fraseDiOggi('BARRA_SITI', 'Ha già quel nome nella barra dei siti · X'), `${B.giaCosi('rinomina', { invariata: true })} · X`);
  assert.equal(R.fraseDiOggi('BARRA_SITI', 'Barra dei siti già così'), B.giaCosi('togli', { invariata: true }));
  assert.equal(R.fraseDiOggi('BARRA_SITI', 'Messo fra le app della home'), 'Messo fra le app della home');
});

test('#2711 la riga d\'attesa della chat parla delle app della home, non della barra che non c\'è più', () => {
  const home = sorgenteHome();
  const riga = home.match(/BARRA_SITI:\s*'([^']*)'/);
  assert.ok(riga, 'la riga d\'attesa dei collegamenti');
  assert.doesNotMatch(riga[1], /barra/i);
});
