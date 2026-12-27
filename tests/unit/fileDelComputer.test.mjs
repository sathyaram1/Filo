// #1905 — Un file del computer si apre in una scheda se l'utente ne ha dato il percorso: quale indirizzo è un file di
// questo computer (mai una cartella di rete), quando il percorso l'ha scritto lui, e che aprirlo non è un'uscita di dati.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import path, { join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, collegaFile, collegaCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
require('../../src/shared/urlNav.js');
require('../../src/shared/urlExfil.js');
require('../../src/shared/actionLevels.js');
const N = globalThis.SN_URL_NAV;
const F = require('../../src/main/services/fileDelComputer.js');

test('un file di questo computer, scritto come indirizzo o com\'è, diventa un indirizzo file:', () => {
  assert.equal(N.fileDiQuestoComputer('file:///C:/Users/agenti%20AI/Desktop/r.html'), 'file:///C:/Users/agenti%20AI/Desktop/r.html');
  assert.equal(N.fileDiQuestoComputer('C:\\Users\\agenti AI\\Desktop\\r.html'), 'file:///C:/Users/agenti%20AI/Desktop/r.html');
  assert.equal(N.fileDiQuestoComputer('/home/utente/r.pdf'), 'file:///home/utente/r.pdf');
  assert.equal(N.fileDiQuestoComputer('file://localhost/tmp/x.png'), 'file:///tmp/x.png');
});

test('una cartella di rete, in ogni grafia, non è un file di questo computer', () => {
  for (const u of ['file://nas/condivisa/x.html', '\\\\nas\\condivisa\\x.html', 'file:////nas/condivisa/x.html', 'file:///%5C%5Cnas/x.html',
    'https://example.com/x.html', 'data:text/html,x', '']) {
    assert.equal(N.fileDiQuestoComputer(u), '', u);
  }
});

test('il percorso sul disco: casa, disco di Windows, niente percorsi di rete', () => {
  assert.equal(F.percorsoDi('file:///~/Scaricati/foto.jpg'), join(homedir(), 'Scaricati', 'foto.jpg'));
  assert.equal(F.percorsoDi('file://nas/x'), null);
  if (process.platform !== 'win32') assert.equal(F.percorsoDi('file:///tmp/a%20b/c.html'), '/tmp/a b/c.html');
});

test('una cartella montata da un altro computer (/net/<host> del Mac) è rete, e Filo non la tocca nemmeno per vedere se c\'è', { skip: process.platform === 'win32' }, async () => {
  const fs = require('node:fs');
  const toccati = [];
  const stat = fs.promises.stat;
  fs.promises.stat = async (p) => { toccati.push(String(p)); return stat(p); };
  try {
    const g = await F.giudica('file:///net/segreto-mario-rossi/condivisa/x.html');
    assert.equal(g.ok, false);
    assert.equal(g.motivo, 'rete');
    assert.deepEqual(toccati, []);
  } finally { fs.promises.stat = stat; }
});

test('il percorso l\'ha scritto l\'utente: con le barre all\'altro verso, con gli spazi o il %20, con la «~»', () => {
  const p = join(homedir(), 'Desktop', 'Filo report', 'r.html');
  const scritto = (parole) => F.scrittoDallUtente(p, parole);
  assert.equal(scritto(`aprimi ${p}`), true);
  assert.equal(scritto(`aprimi ${p.replace(/[\\/]/g, '\\')}`), true);
  assert.equal(scritto(`apri file://${p.replace(/\\/g, '/').replace(/ /g, '%20')}`), true);
  assert.equal(scritto('apri ~/Desktop/Filo report/r.html'), true);
  assert.equal(scritto('apri il report di ieri'), false);
  assert.equal(scritto(`apri ${join(homedir(), 'Desktop', 'Filo report')}`), false, 'la cartella non è il file');
  assert.equal(scritto(''), false);
});

test('aprire un file di questo computer non manda fuori dati: niente avviso «potrebbe inviare tuoi dati»', () => {
  const X = globalThis.SN_URL_EXFIL;
  const memoria = 'Si chiama Mario Rossi, vive a Bologna.';
  const file = X.valutaUscita({ type: 'NAVIGA', url: 'file:///home/Mario%20Rossi%20Bologna/report.html' }, { memoria });
  assert.equal(file.exfil, false);
  assert.equal(file.blocca, false);
  const rete = X.valutaUscita({ type: 'NAVIGA', url: 'https://x.example/Mario-Rossi-Bologna' }, { memoria });
  assert.equal(rete.exfil, true, 'un indirizzo web con gli stessi dati resta un\'uscita');
});

test('una scheda che non carica il suo file dice se manca o se c\'è ma non si apre; il confronto dei percorsi è uno', () => {
  const dir = cartellaTemporanea('caricato-');
  const c = join(dir, 'c.html');
  writeFileSync(c, 'x');
  assert.equal(F.motivoDelFileNonCaricato(N.fileDiQuestoComputer(c)), 'illeggibile');
  assert.equal(F.motivoDelFileNonCaricato(N.fileDiQuestoComputer(join(dir, 'manca.html'))), 'assente');
  const PR = require('../../src/main/services/pageRead.js');
  const scheda = { wc: { getURL: () => N.fileDiQuestoComputer(c) }, url: N.fileDiQuestoComputer(c), file: true };
  const maiuscole = join(dir, 'C.HTML');
  const atteso = F.chiave(c) === F.chiave(maiuscole) ? scheda : null;
  assert.equal(PR.trovaScheda(N.fileDiQuestoComputer(maiuscole), [scheda]), atteso, 'la lettura ritrova la scheda come la concessione confronta i percorsi');
});

test('la trascrizione di audio e video non prende i contenuti dalla scheda di un file del computer', () => {
  const T = require('../../src/main/services/trascriviMedia.js');
  const url = 'file:///tmp/Report/video.html';
  const wc = { getURL: () => url, isDestroyed: () => false };
  assert.equal(T.schedaConIndirizzo(url, [{ wc, url, file: true }]), null);
});

test('la pagina «File non trovato» col suo file e il suo «Riprova» valgono solo nella sessione di un file', () => {
  require('../../src/shared/netError.js');
  const NE = globalThis.SN_NET_ERROR;
  const pagina = NE.buildUrl('file:///tmp/r.html', NE.FILE_CODE, 'assente');
  const riprova = `${pagina}&riprova=1`;
  assert.equal(F.fileDellErrore(pagina, {}), null, 'una scheda che non è della sessione di un file non torna al file');
  assert.equal(F.riprovaDellErrore(pagina, riprova, {}), null);
});

test('un file che non si apre dice il suo perché, non «bloccato per sicurezza»', () => {
  const { avvisoFileNonAperto } = require('../../src/main/services/indirizzoFermato.js');
  assert.equal(avvisoFileNonAperto({ motivo: 'assente', percorso: '/home/u/r.html' }).testo, 'File non trovato: /home/u/r.html');
  assert.equal(avvisoFileNonAperto({ motivo: 'tipo', percorso: '/home/u/l.docx' }).testo, 'Questo tipo di file non si mostra in una scheda: /home/u/l.docx');
  assert.equal(avvisoFileNonAperto({ motivo: 'rete', percorso: 'file://nas/x.html' }).testo, 'Percorso di rete bloccato per sicurezza: //nas/x.html');
});

// #3493 — la regola che ogni strada chiede: testo e codice al lettore, il resto dov'era.
test('testo e codice vanno al lettore, anche di un tipo ignoto; pagine, documenti e binari no', async () => {
  require('../../src/shared/linguaggiCodice.js');
  const dir = cartellaTemporanea('codice-');
  const py = join(dir, 'conta.py');
  const docx = join(dir, 'lettera.docx');
  writeFileSync(py, 'print(1)\n');
  writeFileSync(docx, 'PK');
  writeFileSync(join(dir, 'ignoto.zzz'), 'è un testo\n'.repeat(9000));
  writeFileSync(join(dir, 'binario.zzz'), Buffer.from([1, 2, 0, 3]));
  for (const n of ['a.txt', 'a.log', 'a.csv', 'a.md', 'a.json', 'LICENZA', 'p.html', 'd.svg']) writeFileSync(join(dir, n), 'x\n');
  const va = async (n) => F.perIlLettore(await F.giudica(join(dir, n)));
  for (const n of ['conta.py', 'a.txt', 'a.log', 'a.csv', 'a.md', 'a.json', 'LICENZA', 'ignoto.zzz']) assert.equal(await va(n), true, n);
  for (const n of ['lettera.docx', 'binario.zzz', 'p.html', 'd.svg', 'manca.py']) assert.equal(await va(n), false, n);
  // Dove un altro programma può servire (Scaricamenti) il contenuto non si prova.
  assert.equal(await F.nelLettore(join(dir, 'ignoto.zzz'), { prova: false }), false);
  const naviga = require('fs').readFileSync(require.resolve('../../src/main/services/azioni/naviga.js'), 'utf8');
  assert.match(naviga, /delete action\._fileCodice;/, 'il segno lo scrive solo la preparazione, mai il modello');
});

// La concessione di una scheda: cosa legge la pagina del file aperto (sessione e CSP le prova tests/file-del-computer.spec.mjs).
function conCasa(fn) {
  const radice = cartellaTemporanea('casa-');
  const casa = join(radice, 'utente');
  mkdirSync(casa, { recursive: true });
  const prima = { HOME: process.env.HOME, USERPROFILE: process.env.USERPROFILE };
  process.env.HOME = casa;
  process.env.USERPROFILE = casa;
  try { return fn(casa, radice); } finally {
    for (const [k, v] of Object.entries(prima)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  }
}

test('in una cartella qualunque la pagina legge le sue risorse e le sottocartelle, non i file nascosti né quelli senza estensione', () => conCasa((casa) => {
  const dir = join(casa, 'Scaricati', 'sito');
  const c = F.concessioneDi(join(dir, 'index.html'));
  const legge = (...p) => F.permesso(c, join(dir, ...p));
  assert.equal(legge('index.html'), true);
  assert.equal(legge('foto.png'), true);
  assert.equal(legge('index_files', 'stile.css'), true);
  assert.equal(legge('dati.xml'), true);
  assert.equal(legge('.git', 'config'), false);
  assert.equal(legge('sub', '.env'), false);
  assert.equal(legge('pagina'), false, 'un file senza estensione non si apre come pagina');
  assert.equal(legge('lettera.docx'), false);
  assert.equal(F.permesso(c, join(casa, 'Scaricati', 'altro.png')), false, 'la cartella sopra no');
  assert.equal(F.permesso(c, join(casa, '.ssh', 'id_rsa')), false);
}));

// #1905.15 — un collegamento della pagina a un Word o a una sottocartella accanto non è «bloccato per sicurezza».
test('un collegamento che la pagina non segue ha il suo perché se sta nella cartella; nascosto, fuori o in casa no', () => conCasa((casa) => {
  const dir = join(casa, 'Scaricati', 'libro');
  mkdirSync(join(dir, 'capitoli'), { recursive: true });
  mkdirSync(join(dir, '.privata'), { recursive: true });
  writeFileSync(join(dir, 'lettera.docx'), 'PK');
  writeFileSync(join(dir, '.privata', 'conti.docx'), 'PK');
  const c = F.concessioneDi(join(dir, 'indice.html'));
  const url = (...p) => require('node:url').pathToFileURL(join(...p)).href;
  assert.deepEqual(F.motivoNella(c, url(dir, 'lettera.docx')), { motivo: 'tipo', percorso: join(dir, 'lettera.docx') });
  assert.equal(F.motivoNella(c, `${url(dir, 'capitoli')}/`).motivo, 'cartella');
  assert.equal(F.motivoNella(c, url(dir, 'manca.docx')).motivo, 'assente');
  assert.equal(F.motivoNella(c, url(dir, '.privata', 'conti.docx')), null, 'una cartella nascosta resta chiusa per sicurezza');
  assert.equal(F.motivoNella(c, url(casa, 'Scaricati', 'altro.docx')), null, 'fuori dalla cartella');
  assert.equal(F.motivoNella(null, url(dir, 'lettera.docx')), null, 'senza concessione');
  writeFileSync(join(casa, 'vicino.docx'), 'PK');
  assert.equal(F.motivoNella(F.concessioneDi(join(casa, 'appunti.html')), url(casa, 'vicino.docx')), null, 'la casa non si concede intera');
  const D = require('../../src/main/services/documentiTesto.js');
  assert.equal(D.apribileColProgramma(join(dir, 'lettera.docx')), true, 'un Word si offre al suo programma');
  for (const no of ['setup.exe', 'avvia.sh', 'archivio.zip', 'collegamento.lnk']) assert.equal(D.apribileColProgramma(join(dir, no)), false, no);
}));

test('aperto un file nella cartella di casa, la pagina legge solo sé e i file che nomina', () => conCasa((casa) => {
  writeFileSync(join(casa, 'appunti.html'), `<link rel="stylesheet" href="stile.css"><img src='img/a.png'>
    <img srcset="b.png 1x, c.png 2x"><div style="background:url(&quot;d.jpg&quot;)"></div><style>i{background:url(e.webp)}</style>
    <img src=".ssh/id_rsa"><script src="chiave"></script><img src="../fuori.png"><a href="Documenti/conto.pdf">conto</a>`);
  const c = F.concessioneDi(join(casa, 'appunti.html'));
  assert.deepEqual(c.cartelle, [], 'la casa non si concede intera');
  const legge = (...p) => F.permesso(c, join(casa, ...p));
  for (const p of [['appunti.html'], ['stile.css'], ['img', 'a.png'], ['b.png'], ['c.png'], ['e.webp'], ['Documenti', 'conto.pdf']]) {
    assert.equal(legge(...p), true, p.join('/'));
  }
  for (const p of [['.ssh', 'id_rsa'], ['chiave'], ['altro.png'], ['Documenti', 'tasse.pdf'], ['img', 'z.png']]) {
    assert.equal(legge(...p), false, p.join('/'));
  }
  assert.equal(F.permesso(c, join(casa, '..', 'fuori.png')), false, 'fuori dalla casa no');
}));

test('la radice di un disco e una cartella che contiene la casa non si concedono intere', () => conCasa((casa, radice) => {
  assert.deepEqual(F.concessioneDi(join(path.parse(casa).root, 'x.html')).cartelle, []);
  assert.deepEqual(F.concessioneDi(join(radice, 'x.html')).cartelle, []);
  const sotto = F.concessioneDi(join(casa, 'Desktop', 'x.html'));
  assert.ok(sotto.cartelle.length > 0);
}));

test('un collegamento simbolico nella cartella vale per il file vero: se punta fuori non si legge', (t) => conCasa((casa) => {
  const dir = join(casa, 'Scaricati', 'sito');
  mkdirSync(join(casa, '.ssh'), { recursive: true });
  mkdirSync(join(casa, 'Immagini'), { recursive: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(casa, '.ssh', 'id_rsa'), 'CHIAVE');
  writeFileSync(join(casa, 'Immagini', 'passaporto.png'), 'PNG');
  writeFileSync(join(dir, 'vera.png'), 'PNG');
  writeFileSync(join(dir, 'index.html'), '<img src="foto.png"><img src="chiave.png">');
  const negato = collegaFile(join(casa, 'Immagini', 'passaporto.png'), join(dir, 'foto.png'));
  if (negato) { t.skip(negato); return; }
  collegaFile(join(casa, '.ssh', 'id_rsa'), join(dir, 'chiave.png'));
  collegaCartella(join(casa, 'Immagini'), join(dir, 'album'));
  collegaFile(join(dir, 'vera.png'), join(dir, 'copia.png'));
  const c = F.concessioneDi(join(dir, 'index.html'));
  assert.equal(F.permesso(c, join(dir, 'vera.png')), true);
  assert.equal(F.permesso(c, join(dir, 'copia.png')), true, 'un collegamento dentro la cartella resta');
  assert.equal(F.permesso(c, join(dir, 'foto.png')), false);
  assert.equal(F.permesso(c, join(dir, 'chiave.png')), false);
  assert.equal(F.permesso(c, join(dir, 'album', 'passaporto.png')), false, 'una cartella collegata che porta fuori');
  // Nella casa contano i file nominati, e anche lì il file vero: uno nascosto non passa.
  writeFileSync(join(casa, 'appunti.html'), '<img src="Scaricati/sito/chiave.png"><img src="Scaricati/sito/vera.png">');
  const h = F.concessioneDi(join(casa, 'appunti.html'));
  assert.equal(F.permesso(h, join(dir, 'vera.png')), true);
  assert.equal(F.permesso(h, join(dir, 'chiave.png')), false);
}));

test('la CSP dei file non lascia uscite verso la rete né letture di file come dati', () => {
  const dir = Object.fromEntries(F.CSP_DOCUMENTO.split(';').map((s) => s.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  assert.deepEqual(dir['default-src'], ["'none'"]);
  for (const d of ['script-src', 'style-src', 'img-src', 'media-src', 'font-src', 'connect-src']) {
    assert.ok(dir[d], d);
    assert.ok(!dir[d].some((v) => /^(https?|wss?):$|\*|'self'/.test(v) || /\./.test(v)), `${d}: niente rete`);
  }
  assert.ok(!dir['connect-src'].includes('file:'), 'fetch e XHR non leggono file');
  for (const d of ['worker-src', 'child-src', 'object-src']) assert.equal(dir[d], undefined, `${d} resta a 'none'`);
  // Una cornice mostra un file della concessione (#1905.13), mai il web, un data: o un blob: scritti dalla pagina.
  assert.deepEqual(dir['frame-src'], ['file:']);
  assert.deepEqual(dir['form-action'], ["'none'"]);
});

// #1905.14 — Un file senza titolo suo si chiama col suo nome, non «Nuova scheda» né l'indirizzo.
test('il titolo della scheda di un file: quello della pagina, o il nome del file', () => {
  const u = F.indirizzoDi(join(cartellaTemporanea('titolo-'), 'appunti di viaggio.txt'));
  for (const t of ['', '  ', u, decodeURI(u), F.percorsoDi(u)]) assert.equal(F.titoloDelFile(t, u), 'appunti di viaggio.txt', JSON.stringify(t));
  assert.equal(F.titoloDelFile('Referto esami', u), 'Referto esami');
  assert.equal(F.titoloDelFile('appunti di viaggio.txt', u), 'appunti di viaggio.txt');
  assert.equal(F.titoloDelFile('', 'https://a.example/'), '', 'un indirizzo che non è un file resta com\'è');
});

// #2886.2 — Cancelletto e percentuale nel nome: Chromium dà l'indirizzo codificato a metà, la linguetta il nome vero.
test('il nome di un file col cancelletto o la percentuale arriva sulla linguetta com\'è, non codificato', () => {
  const dir = cartellaTemporanea('titolo-segni-');
  for (const nome of ['Fattura #12.txt', 'sconto 50%.txt', 'a%20b #1.txt']) {
    const u = F.indirizzoDi(join(dir, nome));
    const coda = u.slice(u.lastIndexOf('/') + 1);
    const metaCodificato = coda.replace(/%20/g, ' ');
    for (const t of [u, coda, metaCodificato, decodeURI(u), decodeURI(u).replace(/^file:\/\//, '')]) {
      assert.equal(F.titoloDelFile(t, u), nome, `${nome} da ${JSON.stringify(t)}`);
    }
    assert.equal(F.titoloDelFile('Fattura di dicembre', u), 'Fattura di dicembre', 'un titolo suo resta');
  }
});

// #1905.11 — Chiuso il capitolo aperto dall'indice, riaperto riprende la cartella dell'indice; una base che non lo
// copre non allarga niente.
test('la base della concessione: il capitolo la ricorda e riaperto vede la cartella dell\'indice', () => conCasa((casa) => {
  const libro = join(casa, 'Scaricati', 'libro');
  mkdirSync(join(libro, 'capitoli'), { recursive: true });
  const indice = join(libro, 'indice.html');
  const capitolo = join(libro, 'capitoli', 'uno.html');
  const foto = join(libro, 'foto.png');
  const madre = F.concessionePer(indice);
  const figlia = F.concessionePer(capitolo, { madre });
  assert.equal(F.baseDella(madre, F.indirizzoDi(indice)), null, 'la base di sé stessa non si scrive');
  assert.equal(F.baseDella(figlia, F.indirizzoDi(capitolo)), F.indirizzoDi(indice));
  const riaperta = F.concessionePer(capitolo, { base: F.baseDella(figlia, F.indirizzoDi(capitolo)) });
  assert.equal(F.permesso(riaperta, foto), true, 'riaperto vede la foto dell\'indice');
  assert.equal(F.permesso(riaperta, indice), true, 'e Indietro torna all\'indice');
  assert.equal(F.permesso(F.concessionePer(capitolo), foto), false, 'senza base solo la sua cartella');
  const altrove = join(casa, 'Scaricati', 'altrove', 'x.html');
  const finta = F.concessionePer(capitolo, { base: F.indirizzoDi(altrove) });
  assert.equal(F.permesso(finta, altrove), false, 'una base che non copre il file non vale');
  assert.equal(F.permesso(F.concessionePer(capitolo, { base: F.indirizzoDi(join(casa, 'x.html')) }), join(casa, 'Scaricati', 'y.png')), false,
    'una base nella casa non concede la casa');
}));

// #1905.2 — Apertura in scheda e lettura dei documenti riconoscono lo stesso percorso: una pulizia, una ricerca tollerante.
test('un percorso fra virgolette o apici, come lo copia «Copia come percorso», è lo stesso file, non una ricerca', () => {
  for (const q of [['"', '"'], ['\'', '\''], ['“', '”'], ['«', '»']]) {
    assert.equal(N.fileDiQuestoComputer(`${q[0]}C:\\Users\\agenti AI\\Desktop\\r.html${q[1]}`), 'file:///C:/Users/agenti%20AI/Desktop/r.html', q[0]);
    assert.equal(N.fileDiQuestoComputer(` ${q[0]}/home/utente/r.pdf${q[1]} `), 'file:///home/utente/r.pdf', q[0]);
    assert.equal(N.normalizeUrl(`${q[0]}/home/utente/r.pdf${q[1]}`), 'file:///home/utente/r.pdf', 'non una ricerca col percorso dentro');
  }
  assert.equal(N.fileDiQuestoComputer('"file:///tmp/x.png"'), 'file:///tmp/x.png');
  assert.equal(N.normalizeUrl('"ricetta della pasta"'), `https://www.google.com/search?q=${encodeURIComponent('"ricetta della pasta"')}`, 'una ricerca fra virgolette resta com\'è');
});

test('la pulizia del percorso è una sola: comandi, documenti e schede usano quella di urlNav', () => {
  require('../../src/shared/cmdClassify.js');
  const C = globalThis.SN_CMD_CLASSIFY;
  for (const s of ['"C:\\a b\\c.txt"', '\'~/x\'', '«/tmp/y»', '  “/home/u/z.html”  ', 'nudo']) assert.equal(C.pulisciPercorso(s), N.pulisciPercorso(s), s);
  const sorgente = require('node:fs').readFileSync(new URL('../../src/shared/cmdClassify.js', import.meta.url), 'utf8');
  assert.doesNotMatch(sorgente, /replace\(\/\^\["'/, 'cmdClassify non tiene una sua copia della pulizia');
});

test('un nome quasi giusto apre l\'unico file che gli somiglia; due simili non aprono niente e si elencano', async () => {
  const dir = join(cartellaTemporanea('quasi-'), 'Documenti');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Singolarità — appunti.html'), '<p>a</p>');
  writeFileSync(join(dir, 'Città – mappa.html'), '<p>1</p>');
  writeFileSync(join(dir, 'Città — mappa.html'), '<p>2</p>');
  const vero = join(dir, 'Singolarità — appunti.html');
  const scritto = join(dir, 'Singolarita - appunti.html');
  assert.deepEqual(await F.giudica(scritto), { ok: true, percorso: vero, url: require('node:url').pathToFileURL(vero).href, richiesto: scritto });
  const { readDocument } = require('../../src/main/services/documentRead.js');
  assert.equal((await readDocument(scritto)).path, vero, 'la lettura dei documenti trova lo stesso file');
  assert.equal((await F.giudica(`"${scritto}"`)).percorso, vero, 'anche fra virgolette');
  const esatto = await F.giudica(vero);
  assert.equal(esatto.richiesto, undefined, 'col nome giusto niente «richiesto»');
  const due = await F.giudica(join(dir, 'Citta - mappa.html'));
  assert.equal(due.ok, false);
  assert.equal(due.motivo, 'assente');
  assert.deepEqual([...due.ambigui].sort(), ['Città – mappa.html', 'Città — mappa.html']);
  assert.equal((await F.giudica(join(dir, 'Niente di simile.html'))).ambigui, undefined);
});

test('il filo della home riapre una pagina del computer come una del web; un percorso tagliato o di rete no', () => {
  require('../../src/shared/filoCoda.js');
  const Q = globalThis.SN_FILO_CODA;
  assert.deepEqual(Q.daAprire({ url: 'file:///home/u/r.html' }), { url: 'file:///home/u/r.html', sito: false });
  assert.equal(Q.daAprire({ url: 'file:///home/u/r.html', urlTagliato: true }), null);
  assert.equal(Q.daAprire({ url: 'file://nas/x.html' }), null);
});

test('un file col percorso non scritto dall\'utente chiede il suo OK, e la conferma dice quale file', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  const a = { type: 'NAVIGA', url: 'file:///home/u/r.html', _fileDelComputer: '/home/u/r.html' };
  assert.equal(L.costoFor(a), 1);
  assert.equal(L.costoFor({ ...a, _fileNonScritto: true }), 2);
  const d = JSON.stringify(L.REGISTRY.NAVIGA.describe({ ...a, _fileNonScritto: true }));
  assert.match(d, /\/home\/u\/r\.html/);
  assert.match(d, /non l'hai scritto tu/);
});

test('una pagina del computer chiede come un sito, una pagina di Filo e una chiamata interna no', () => {
  const { daPaginaNonDiFilo, paginaNonDiFilo } = require('../../src/main/services/handlers/origine.js');
  const file = 'file:///home/u/report.html';
  assert.equal(daPaginaNonDiFilo({ tab: { id: 3, url: file }, url: file, interna: false }), true);
  assert.equal(daPaginaNonDiFilo({ url: file }), true, 'anche un mittente fatto a mano');
  assert.equal(daPaginaNonDiFilo({ url: 'https://blog.esempio.it/' }), true);
  assert.equal(daPaginaNonDiFilo({ url: 'about:blank', interna: false }), true);
  assert.equal(daPaginaNonDiFilo({ url: 'filo://dashboard/', interna: false }), true, 'un filo:// col preload del web');
  assert.equal(daPaginaNonDiFilo({ url: 'filo://dashboard/', interna: true }), false);
  assert.equal(daPaginaNonDiFilo({ url: 'filo://shell/shell.html', isShell: true }), false);
  assert.equal(daPaginaNonDiFilo({ url: '' }), false);
  assert.equal(daPaginaNonDiFilo(null), false);
  assert.equal(paginaNonDiFilo(file), true);
  assert.equal(paginaNonDiFilo('filo://newtab/'), false);
  assert.equal(paginaNonDiFilo(''), false);
});

// La porta che distingue un sito da Filo è una sola: un test sullo schema http di chi manda lasciava passare i file://.
test('nessun cancello del main riconosce chi manda dallo schema http', async () => {
  const { readdirSync, readFileSync, statSync } = await import('node:fs');
  const radice = path.resolve('src/main');
  const fuori = [];
  const giro = (dir) => {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) giro(p);
      else if (n.endsWith('.js') && /\/\^https\?:\/i\.test\((?:String\()?sender\b/.test(readFileSync(p, 'utf8'))) fuori.push(path.relative(radice, p));
    }
  };
  giro(radice);
  assert.deepEqual(fuori, [], 'si chiede a daPaginaNonDiFilo (src/main/services/handlers/origine.js)');
});
