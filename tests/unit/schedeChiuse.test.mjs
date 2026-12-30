// #1476: Ctrl/Cmd+Shift+T riapre la scheda chiusa più di recente, poi quella prima, e finita la pila scende
// nell'archivio senza riproporre quelle già riaperte né quelle cancellate. Il tasto è descritto come tale.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SchedeChiuse = require('../../src/main/tabs/schedeChiuse.js');
require('../../src/shared/tasti.js');
const T = globalThis.SN_TASTI;

const voce = (url, extra = {}) => ({ url, indice: 0, storia: null, ...extra });
const arch = (id, url, closedAt, extra = {}) => ({ id, url, closedAt, ...extra });

test('la pila ridà le schede dalla più recente, una volta sola', () => {
  const p = SchedeChiuse.crea();
  p.ricorda(voce('https://a.example/'));
  p.ricorda(voce('https://b.example/'));
  assert.equal(p.quante, 2);
  assert.equal(p.prendi().url, 'https://b.example/');
  assert.equal(p.prendi().url, 'https://a.example/');
  assert.equal(p.prendi(), null);
});

test('finita la pila si scende nell\'archivio, dalla più recente, senza ripetere quelle già riaperte', () => {
  const p = SchedeChiuse.crea();
  const v = p.ricorda(voce('https://oggi.example/'));
  p.archiviata(v, 'id-oggi');
  const archivio = [
    arch('id-ieri', 'https://ieri.example/', '2026-10-21T10:00:00Z'),
    arch('id-oggi', 'https://oggi.example/', '2026-10-22T10:00:00Z'),
    arch('id-lunedi', 'https://lunedi.example/', '2026-10-19T10:00:00Z'),
  ];
  assert.equal(p.prendi().url, 'https://oggi.example/');
  // Quella appena ridata dalla pila sta anche nell'archivio: non torna una seconda volta.
  const e1 = p.dallArchivio(archivio);
  assert.equal(e1.id, 'id-ieri');
  p.segnaRiaperta(e1.id);
  assert.equal(p.dallArchivio(archivio).id, 'id-lunedi');
  p.segnaRiaperta('id-lunedi');
  assert.equal(p.dallArchivio(archivio), null);
});

test('una scheda ripresa dalla pila prima che l\'archivio risponda non torna dall\'archivio', () => {
  const p = SchedeChiuse.crea();
  const v = p.ricorda(voce('https://lenta.example/'));
  p.prendi();
  p.archiviata(v, 'id-lenta');
  assert.equal(p.dallArchivio([arch('id-lenta', 'https://lenta.example/', '2026-10-22T10:00:00Z')]), null);
});

// Chi conta le riaperte ha bisogno della voce d'archivio: con la scheda ripresa, o dopo, se l'archivio è lento.
test('la pila ridà la voce d\'archivio con la scheda, e dice se l\'archivio ha risposto a scheda già ripresa', () => {
  const p = SchedeChiuse.crea();
  const e = arch('id-b', 'https://b.example/', '2026-10-22T10:00:00Z');
  const b = p.ricorda(voce('https://b.example/'));
  assert.equal(p.archiviata(b, e), false);
  assert.equal(p.prendi().voceArchivio, e);
  const lenta = p.ricorda(voce('https://lenta.example/'));
  p.prendi();
  assert.equal(p.archiviata(lenta, arch('id-l', 'https://lenta.example/', '2026-10-22T11:00:00Z')), true);
});

test('l\'archivio non ripropone indirizzi tagliati né pagine che non sono siti', () => {
  const p = SchedeChiuse.crea();
  const archivio = [
    arch('t', 'https://tagliato.example/', '2026-10-22T12:00:00Z', { urlTagliato: true }),
    arch('f', 'filo://options/options.html', '2026-10-22T11:00:00Z'),
    arch('ok', 'https://buona.example/', '2026-10-22T09:00:00Z'),
  ];
  assert.equal(p.dallArchivio(archivio).id, 'ok');
  assert.equal(p.dallArchivio([]), null);
  assert.equal(p.dallArchivio(null), null);
});

test('una scheda cancellata dall\'archivio (o mai entrata) non torna nemmeno dalla pila', () => {
  const p = SchedeChiuse.crea();
  const a = p.ricorda(voce('https://a.example/'));
  const b = p.ricorda(voce('https://b.example/'));
  const c = p.ricorda(voce('https://c.example/'));
  p.archiviata(a, 'id-a');
  p.archiviata(b, 'id-b');
  // Le sue pagine erano state tolte dal filo: l'archivio l'ha rifiutata.
  p.archiviata(c, null);
  p.dimentica(['id-b']);
  assert.equal(p.prendi().url, 'https://a.example/');
  assert.equal(p.prendi(), null);

  const q = SchedeChiuse.crea();
  q.ricorda(voce('filo://options/options.html'));
  q.dimentica(null);
  assert.equal(q.quante, 0, 'archivio svuotato: la pila si svuota con lui');
});

test('riaperta da un\'altra porta (la ricerca del filo), la scheda esce anche dalla pila', () => {
  const p = SchedeChiuse.crea();
  const a = p.ricorda(voce('https://a.example/'));
  p.archiviata(a, 'id-a');
  p.segnaRiaperta('id-a');
  assert.equal(p.prendi(), null);
});

test('oltre il tetto se ne vanno le più vecchie, le recenti restano in ordine', () => {
  const p = SchedeChiuse.crea({ tetto: 3 });
  for (const n of [1, 2, 3, 4, 5]) p.ricorda(voce(`https://${n}.example/`));
  assert.equal(p.quante, 3);
  assert.deepEqual([p.prendi(), p.prendi(), p.prendi()].map((v) => v.url),
    ['https://5.example/', 'https://4.example/', 'https://3.example/']);
  assert.ok(SchedeChiuse.TETTO >= 100, 'il tetto vero è abbondante');
});

test('una voce ripresa per nome (il «Riapri» della pulizia, #349) esce dalla pila e dall\'archivio, e non torna due volte', () => {
  const p = SchedeChiuse.crea();
  const prima = p.ricorda(voce('https://prima.example/'));
  p.archiviata(prima, 'id-prima');
  const pulita = p.ricorda(voce('https://pulita.example/'));
  assert.equal(p.riprendi(pulita), pulita);
  // L'archivio risponde dopo il «Riapri»: la scheda è già tornata, e chi conta la conta adesso.
  assert.equal(p.archiviata(pulita, 'id-pulita'), true);
  assert.equal(p.riprendi(pulita), null);
  assert.equal(p.prendi().url, 'https://prima.example/');
  assert.equal(p.prendi(), null);
  const archivio = [arch('id-pulita', 'https://pulita.example/', '2026-10-22T10:00:00Z'), arch('id-prima', 'https://prima.example/', '2026-10-21T10:00:00Z')];
  assert.equal(p.dallArchivio(archivio), null);
});

test('una home vuota non si ricorda; una home con cronologia, una pagina di Filo o un sito sì', () => {
  const vuota = { prima: [], dopo: [] };
  assert.equal(SchedeChiuse.daRicordare('filo://newtab/', vuota), false);
  assert.equal(SchedeChiuse.daRicordare('filo://newtab/', null), false);
  assert.equal(SchedeChiuse.daRicordare('', null), false);
  assert.equal(SchedeChiuse.daRicordare('about:blank', null), false);
  assert.equal(SchedeChiuse.daRicordare('filo://newtab/', { prima: [{ url: 'https://a.example/' }], dopo: [] }), true);
  assert.equal(SchedeChiuse.daRicordare('filo://newtab/?chat=x', vuota), true);
  assert.equal(SchedeChiuse.daRicordare('filo://options/options.html', vuota), true);
  assert.equal(SchedeChiuse.daRicordare('https://a.example/', vuota), true);
});

test('una voce d\'archivio diventa una voce da riaprire con scroll, paese, colore, titolo e icona', () => {
  const v = SchedeChiuse.daArchivio(arch('x', 'https://a.example/', '2026-10-22T10:00:00Z', {
    scrollPosition: 40, proxy: { country: 'us', tier: 'residential' }, identityColor: 'rgb(1,2,3)',
    title: 'Pagina A', favicon: 'data:image/png;base64,AAAA',
  }));
  assert.deepEqual(v, {
    url: 'https://a.example/', scroll: 40, proxy: { country: 'us', tier: 'residential' }, colore: 'rgb(1,2,3)',
    titolo: 'Pagina A', icona: 'data:image/png;base64,AAAA',
  });
  assert.deepEqual(SchedeChiuse.daArchivio({ url: 'https://b.example/' }), { url: 'https://b.example/', scroll: null, proxy: null, colore: null, titolo: '' });
  // Un titolo tagliato non si spaccia per intero, e un'icona che non è un'immagine in linea non passa.
  const t = SchedeChiuse.daArchivio({ url: 'https://c.example/', title: 'Lungo…', titleTagliato: true, favicon: 'filo://icone/x' });
  assert.equal(t.titolo, '');
  assert.equal('icona' in t, false);
});

// #2886.3 — riaperta dall'archivio (chat, pagine di Filo, dopo un riavvio) la scheda ha Indietro come con la pila.
test('una voce d\'archivio porta con sé la cronologia di Indietro e Avanti, ripulita', () => {
  const storia = { prima: [{ url: 'https://a.example/1', titolo: 'Uno' }, { url: 'javascript:alert(1)', titolo: 'no' }], dopo: [{ url: 'https://a.example/3' }] };
  const v = SchedeChiuse.daArchivio(arch('x', 'https://a.example/2', '2026-10-22T10:00:00Z', { storia }));
  assert.deepEqual(v.storia, { prima: [{ url: 'https://a.example/1', titolo: 'Uno' }], dopo: [{ url: 'https://a.example/3', titolo: '' }] });
  for (const rotta of [null, 'x', { prima: 'a', dopo: [] }, { prima: [], dopo: [] }, { prima: [{ url: 'chrome://settings' }], dopo: [] }]) {
    assert.equal('storia' in SchedeChiuse.daArchivio({ url: 'https://b.example/', storia: rotta }), false, JSON.stringify(rotta));
  }
});

test('#1686: la musica chiusa si sceglie con la regola di Ctrl+Shift+T, dalla più recente a suonare', () => {
  const p = SchedeChiuse.crea();
  const voci = [
    arch('muta', 'https://muta.example/', '2026-10-22T12:00:00Z'),
    arch('prima', 'https://radio.example/', '2026-10-22T11:00:00Z', { audioAt: '2026-10-22T10:59:00Z' }),
    arch('dopo', 'https://musica.example/', '2026-10-22T10:00:00Z', { audioAt: '2026-10-22T11:30:00Z' }),
    arch('tagliata', 'https://lunga.example/', '2026-10-22T10:00:00Z', { audioAt: '2026-10-22T11:40:00Z', urlTagliato: true }),
    arch('pagina', 'about:blank', '2026-10-22T10:00:00Z', { audioAt: '2026-10-22T11:55:00Z' }),
    arch('file', 'file:///musica.mp3', '2026-10-22T10:00:00Z', { audioAt: '2026-10-22T11:50:00Z' }),
  ];
  assert.equal(p.dallArchivio(voci).id, 'muta');
  assert.equal(p.dallArchivio(voci, { suonata: true }).id, 'file', 'un file del computer che suonava si riapre (#1905.1)');
  p.segnaRiaperta('file');
  assert.equal(p.dallArchivio(voci, { suonata: true }).id, 'dopo');
  p.segnaRiaperta('dopo');
  assert.equal(p.dallArchivio(voci, { suonata: true }).id, 'prima');
});

test('#1905.1: finita la pila, l\'archivio ridà anche la scheda di un file del computer, e non una pagina interna', () => {
  const p = SchedeChiuse.crea();
  const voci = [
    arch('interna', 'filo://history/', '2026-10-22T12:00:00Z'),
    arch('report', 'file:///home/u/Scaricati/report.html', '2026-10-22T11:00:00Z'),
    arch('sito', 'https://a.example/', '2026-10-22T10:00:00Z'),
  ];
  assert.equal(p.dallArchivio(voci).id, 'report');
  p.segnaRiaperta('report');
  assert.equal(p.dallArchivio(voci).id, 'sito');
});

// #1905.11 — il capitolo riaperto dall'archivio riprende la cartella dell'indice da cui l'aveva.
test('#1905.11: la voce d\'archivio di un file porta la base della sua concessione', () => {
  const base = 'file:///home/u/libro/indice.html';
  assert.equal(SchedeChiuse.daArchivio(arch('c', 'file:///home/u/libro/capitoli/uno.html', '2026-10-22T11:00:00Z', { fileBase: base })).fileBase, base);
  assert.equal('fileBase' in SchedeChiuse.daArchivio(arch('s', 'https://a.example/', '2026-10-22T11:00:00Z')), false);
});

// #1905.9 — quali indirizzi tornano è scritto in un posto: la scelta di Ctrl+Shift+T e REOPEN_ARCHIVED_TAB lo chiedono qui.
test('#1905.9: una regola sola per le schede riapribili, anche per la riapertura chiesta dalle pagine di Filo', () => {
  for (const u of ['https://a.example/', 'http://a.example/x', 'file:///home/u/r.html']) assert.equal(SchedeChiuse.riapribile(u), true, u);
  for (const u of ['filo://history/', 'about:blank', 'data:text/html,x', 'javascript:alert(1)', '', null]) assert.equal(SchedeChiuse.riapribile(u), false, String(u));
  const fs = require('node:fs');
  const handler = fs.readFileSync(require.resolve('../../src/main/services/handlers/tabs.js'), 'utf8');
  const porta = handler.slice(handler.indexOf('MSG.REOPEN_ARCHIVED_TAB'));
  assert.match(porta.slice(0, 2000), /riapribile\(url\)/, 'REOPEN_ARCHIVED_TAB chiede a riapribile');
  assert.doesNotMatch(porta.slice(0, 2000), /https\?\|file|file\|https/, 'nessuna copia dell\'elenco degli schemi');
});

test('#1686: una riapertura segnata e non riuscita rende la voce di nuovo riapribile, da ogni porta', () => {
  const p = SchedeChiuse.crea();
  const voci = [arch('a', 'https://a.example/', '2026-10-22T10:00:00Z', { audioAt: '2026-10-22T09:59:00Z' })];
  p.segnaRiaperta('a');
  assert.equal(p.dallArchivio(voci), null);
  assert.equal(p.dallArchivio(voci, { suonata: true }), null);
  p.annullaRiaperta('a');
  assert.equal(p.dallArchivio(voci).id, 'a');
  assert.equal(p.dallArchivio(voci, { suonata: true }).id, 'a');
  assert.equal(p.eRiaperta('a'), false);
});

test('#1476.3: una voce d\'archivio col segno di tornata non torna, anche da una pila nuova (dopo un riavvio)', () => {
  const segno = SchedeChiuse.segnoTornata(Date.parse('2026-10-22T11:00:00Z'));
  assert.equal(segno.riapertaAt, '2026-10-22T11:00:00.000Z');
  const voci = [
    arch('a', 'https://a.example/', '2026-10-22T10:00:00Z'),
    arch('b', 'https://b.example/', '2026-10-22T10:01:00Z', { ...segno, audioAt: '2026-10-22T10:00:30Z' }),
  ];
  const dopoIlRiavvio = SchedeChiuse.crea();
  assert.equal(dopoIlRiavvio.dallArchivio(voci).id, 'a');
  assert.equal(dopoIlRiavvio.dallArchivio(voci, { suonata: true }), null);
  // Un segno illeggibile non nasconde la voce.
  assert.equal(dopoIlRiavvio.dallArchivio([arch('c', 'https://c.example/', '2026-10-22T10:00:00Z', { riapertaAt: 'x' })]).id, 'c');
});

// Chiude in blocco `via` (nell'ordine della fila) e le riapre a ritroso come fa tabs.js: in fondo, poi al posto
// ricordato, entro la fila. Una home vuota (`H…`) esce senza voce, come in daRicordare.
function chiudiERiapri(fila, via, { nuova = null } = {}) {
  const uscita = new Set();
  const pila = [];
  for (const s of fila) {
    if (!via.includes(s)) continue;
    const indice = SchedeChiuse.posto(fila, s, (t) => uscita.has(t));
    uscita.add(s);
    if (!s.startsWith('H')) pila.push({ s, indice });
  }
  const resta = fila.filter((s) => !uscita.has(s));
  if (!resta.length && nuova) resta.push(nuova);
  while (pila.length) {
    const { s, indice } = pila.pop();
    resta.push(s);
    const to = Math.max(0, Math.min(resta.length - 1, indice));
    resta.splice(resta.length - 1, 1);
    resta.splice(to, 0, s);
  }
  return resta;
}

test('#1476.4: dopo una chiusura in blocco, le riaperture a ritroso rimettono le schede nel loro ordine', () => {
  // «Chiudi tutte» con la home in testa: tornano X, Y, Z (prima del fix X, Z, Y).
  assert.deepEqual(chiudiERiapri(['H', 'X', 'Y', 'Z'], ['H', 'X', 'Y', 'Z'], { nuova: 'H2' }), ['X', 'Y', 'Z', 'H2']);
  assert.deepEqual(chiudiERiapri(['X', 'Y', 'Z', 'H'], ['X', 'Y', 'Z', 'H'], { nuova: 'H2' }), ['X', 'Y', 'Z', 'H2']);
  // In blocco ma non tutte (la chat, le bloccate che restano): ognuna fra le sue vicine.
  assert.deepEqual(chiudiERiapri(['A', 'X', 'B', 'Y', 'C'], ['X', 'Y']), ['A', 'X', 'B', 'Y', 'C']);
  assert.deepEqual(chiudiERiapri(['P', 'X', 'Y', 'Z'], ['X', 'Y', 'Z']), ['P', 'X', 'Y', 'Z']);
});

test('#1476.4: chiusa da sola, il posto è quello nella fila intera, come prima', () => {
  const fila = ['A', 'B', 'C'];
  assert.equal(SchedeChiuse.posto(fila, 'B', () => false), 1);
  assert.equal(SchedeChiuse.posto(fila, 'D', () => false), -1);
});

test('#2376: un gruppo chiuso con un gesto solo esce dalla pila intero, le chiusure singole una per volta', () => {
  const p = SchedeChiuse.crea();
  p.ricorda(voce('https://prima.example/'));
  const g = (n, seq) => ({ gruppo: { id: 'g1', n, posto: 0, seq } });
  p.ricorda(voce('https://x.example/', g(0, 3)));
  p.ricorda(voce('https://y.example/', g(1, 7)));
  p.ricorda(voce('https://z.example/', g(2, 5)));
  p.ricorda(voce('https://sola.example/'));
  assert.deepEqual(p.prendiGruppo().map((v) => v.url), ['https://sola.example/']);
  const gruppo = p.prendiGruppo();
  assert.deepEqual(gruppo.map((v) => v.url), ['https://z.example/', 'https://y.example/', 'https://x.example/']);
  assert.ok(gruppo.every((v) => v.riaperta));
  // Davanti torna quella guardata per ultima.
  assert.equal(SchedeChiuse.davantiFra(gruppo).url, 'https://y.example/');
  assert.deepEqual(p.prendiGruppo().map((v) => v.url), ['https://prima.example/']);
  assert.deepEqual(p.prendiGruppo(), []);
});

test('#2371.1: guardare le prossime dice le stesse voci che poi si prendono, e non toglie niente', () => {
  const p = SchedeChiuse.crea();
  assert.deepEqual(p.guardaGruppo(), []);
  const g = (n) => ({ gruppo: { id: 'g1', n, posto: 0, seq: n } });
  p.ricorda(voce('https://sola.example/'));
  p.ricorda(voce('https://x.example/', g(0)));
  p.ricorda(voce('https://y.example/', g(1)));
  const chiavi = (voci) => voci.map((v) => v.chiave);
  const viste = chiavi(p.guardaGruppo());
  assert.equal(viste.length, 2);
  assert.equal(p.quante, 3);
  assert.deepEqual(chiavi(p.prendiGruppo()), viste);
  const ultima = chiavi(p.guardaGruppo());
  assert.ok(ultima[0] && !viste.includes(ultima[0]), 'ogni chiusa ha una chiave sua');
  assert.deepEqual(chiavi(p.prendiGruppo()), ultima);
});

test('#2376: due gruppi di fila restano due pressioni, e un gruppo senza l\'id non lega niente', () => {
  const p = SchedeChiuse.crea();
  p.ricorda(voce('https://a.example/', { gruppo: { id: 'g1', n: 0 } }));
  p.ricorda(voce('https://b.example/', { gruppo: { id: 'g1', n: 1 } }));
  p.ricorda(voce('https://c.example/', { gruppo: { id: 'g2', n: 0 } }));
  p.ricorda(voce('https://d.example/', { gruppo: { id: 'g2', n: 1 } }));
  p.ricorda(voce('https://e.example/', { gruppo: { n: 0 } }));
  p.ricorda(voce('https://f.example/', { gruppo: { n: 1 } }));
  assert.equal(p.prendiGruppo().length, 1);
  assert.equal(p.prendiGruppo().length, 1);
  assert.deepEqual(p.prendiGruppo().map((v) => v.url), ['https://d.example/', 'https://c.example/']);
  assert.deepEqual(p.prendiGruppo().map((v) => v.url), ['https://b.example/', 'https://a.example/']);
});

test('#2376: dopo un riavvio la discesa nell\'archivio ridà il gruppo intero, nei suoi posti, senza quelle già tornate', () => {
  const p = SchedeChiuse.crea();
  const g = (n, posto, seq) => ({ gruppo: { id: 'g9', n, posto, seq } });
  const voci = [
    arch('vecchia', 'https://vecchia.example/', '2026-10-21T10:00:00Z'),
    arch('x', 'https://x.example/', '2026-10-22T10:00:00.001Z', g(0, 0, 4)),
    arch('y', 'https://y.example/', '2026-10-22T10:00:00.002Z', g(1, 0, 9)),
    arch('z', 'https://z.example/', '2026-10-22T10:00:00.002Z', g(2, 0, 2)),
    arch('tornata', 'https://t.example/', '2026-10-22T10:00:00.002Z', { ...g(3, 0, 1), riapertaAt: '2026-10-22T11:00:00Z' }),
    arch('pagina', 'filo://history/', '2026-10-22T10:00:00.002Z', g(4, 0, 1)),
  ];
  const scelta = p.dallArchivio(voci);
  const gruppo = p.gruppoDallArchivio(voci, scelta);
  assert.deepEqual(gruppo.map((v) => v.id), ['z', 'y', 'x']);
  assert.equal(SchedeChiuse.davantiFra(gruppo).id, 'y');
  assert.equal(SchedeChiuse.daArchivio(gruppo[0]).indice, 0);
  // Una voce senza gruppo torna da sola, e non porta un posto inventato.
  assert.deepEqual(p.gruppoDallArchivio(voci, voci[0]).map((v) => v.id), ['vecchia']);
  assert.equal('indice' in SchedeChiuse.daArchivio(voci[0]), false);
  assert.deepEqual(p.gruppoDallArchivio(voci, null), []);
});

test('#2376: il gruppo si legge solo se ben fatto', () => {
  assert.equal(SchedeChiuse.gruppoDi({ gruppo: { id: '' } }), null);
  assert.equal(SchedeChiuse.gruppoDi({ gruppo: { id: 'x'.repeat(65) } }), null);
  assert.equal(SchedeChiuse.gruppoDi({}), null);
  assert.deepEqual(SchedeChiuse.gruppoDi({ gruppo: { id: 'g', n: 'a', posto: -3, seq: 2.5, altro: 1 } }), { id: 'g', n: -1, posto: -1, seq: 0 });
});

test('Ctrl+Shift+T è descritto come «riapre l\'ultima scheda chiusa» su ogni sistema', () => {
  for (const [scritta, s] of [['Ctrl+Shift+T', 'win32'], ['Ctrl+Shift+T', 'linux'], ['Cmd+Shift+T', 'darwin']]) {
    assert.match(T.chiLaPrende(scritta, s), /riapre l'ultima scheda chiusa/, `${scritta} su ${s}`);
  }
  assert.match(T.chiLaPrende('Ctrl+T', 'win32'), /apre una scheda nuova/);
});
