// #2394.2 — su Windows accendere e spegnere le radio, collegare un dispositivo e cambiare il volume li esegue il
// PowerShell già acceso della home (src/main/services/comandiNelLettore.js). I primi casi passano dalla porta vera,
// comanda(), con un PowerShell finto; l'ultimo accende quello vero, dove c'è.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { simula } from '../helpers/statoSistemaFinto.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const require = createRequire(import.meta.url);
const SERVIZI = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'main', 'services');
const L = require(join(SERVIZI, 'statoSistema.js'));
const C = require(join(SERVIZI, 'comandiSistema.js'));

// Un Windows finto: `processi` sono i PowerShell avviati (il lettore ha stdin aperto e «$genitore», gli altri sono gli
// script a parte), `avvio` quanto ci mette il lettore a nascere, `esegue` cosa risponde a un comando.
const WINDOWS = `
Object.defineProperty(process, 'platform', { value: 'win32' });
delete process.env.NODE_ENV;
const cp = require('node:child_process');
const { PassThrough } = require('node:stream');
const processi = [];
let avvio = 50;
let durata = 100;
let esegue = () => 'FILO:acceso=0';
cp.spawn = (file, args) => {
  const f = new EventEmitter();
  f.stdout = new PassThrough(); f.stderr = new PassThrough(); f.stdin = new PassThrough();
  f.pid = undefined;
  f.kill = () => { if (!f.morto) { f.morto = true; setImmediate(() => { f.emit('exit', null, 'SIGTERM'); f.emit('close', null, 'SIGTERM'); }); } return true; };
  f.lettore = String(args[args.length - 1]).includes('$genitore');
  f.nato = Date.now();
  f.comandi = [];
  processi.push(f);
  const riga = (o) => { if (!f.morto) f.stdout.write(JSON.stringify(o) + '\\n'); };
  if (!f.lettore) {
    setTimeout(() => { if (f.morto) return; f.stdout.write('FILO:acceso=0\\nFILO:volume=30\\nFILO:muto=0\\n'); setTimeout(() => { f.emit('exit', 0, null); f.emit('close', 0, null); }, 10); }, avvio);
    return f;
  }
  let vivo = false;
  const attesaRighe = [];
  const prendi = (testo) => {
    if (testo === 'bluetooth') { riga({ elenco: { cosa: 'bluetooth', acceso: true, dispositivi: [{ indirizzo: '001122aabbcc', nome: 'Cuffie', collegato: false, le: false, contenitore: 'c1' }] } }); return; }
    if (!testo.startsWith('comando ')) return;
    const c = JSON.parse(testo.slice(8));
    f.comandi.push(c);
    if (globalThis.ignora) return;
    riga({ elenco: { cosa: 'comando', id: c.id, fase: 'parte' } });
    setTimeout(() => { const u = esegue(c); if (u !== null) riga({ elenco: { cosa: 'comando', id: c.id, fase: 'fine', uscita: u } }); }, durata);
  };
  f.stdin.setEncoding('utf8');
  f.stdin.on('data', (d) => { for (const r of String(d).split('\\n').filter(Boolean)) if (vivo) prendi(r); else attesaRighe.push(r); });
  setTimeout(() => { vivo = true; riga({ volume: { livello: 40, muto: false }, bluetooth: { acceso: true, dispositivi: [] }, wifi: { acceso: true } }); attesaRighe.splice(0).forEach(prendi); }, avvio);
  return f;
};
require(MODULO.replace('statoSistema.js', 'programmaIntero.js')).programmaIntero = (f) => f;
const S = require(MODULO);
const C = require(MODULO.replace('statoSistema.js', 'comandiSistema.js'));
const aParte = () => processi.filter((f) => !f.lettore).length;
const lettori = () => processi.filter((f) => f.lettore);
// Il comando con quanto ha aspettato l'utente.
const comanda = async (q, tetto = 200000) => {
  const da = Date.now();
  let r = null;
  C.comanda(q).then((x) => { r = x; });
  while (!r && Date.now() - da < tetto) await attesa(50);
  return { ok: r && r.ok, errore: r && r.errore, ms: Date.now() - da, r };
};
`;

test('radio, volume e collegamento passano dal PowerShell già acceso: nessun processo nuovo, e il clic non aspetta l\'avvio', () => {
  const x = simula(`${WINDOWS}
avvio = 45000;
esegue = (c) => {
  if (c.ambiente.FILO_SIS_LIVELLO) return 'FILO:prima=40\\nFILO:volume=' + c.ambiente.FILO_SIS_LIVELLO + '\\nFILO:muto=0';
  if (c.ambiente.FILO_SIS_RADIO) return 'FILO:stato=x\\nFILO:acceso=' + c.ambiente.FILO_SIS_ACCESO;
  if (c.ambiente.FILO_SIS_COLLEGA) return 'FILO:collegato=' + c.ambiente.FILO_SIS_COLLEGA;
  return 'FILO:errore=nessuna-uscita';
};
(async () => {
  S.richiedi();
  await attesa(46000);
  const esiti = [];
  for (const q of [{ cosa: 'bluetooth', acceso: false }, { cosa: 'bluetooth', acceso: true }, { cosa: 'wifi', acceso: false }, { cosa: 'volume', livello: 30 }, { cosa: 'bluetooth', nome: 'Cuffie', collega: true }]) {
    const e = await comanda(q);
    esiti.push([e.ok, e.ms < 1000, e.r.acceso ?? e.r.volume ?? e.r.collegato]);
  }
  const testi = lettori()[0].comandi.map((c) => c.script);
  console.log(JSON.stringify({ esiti, processi: processi.length, parametriNelTesto: testi.some((t) => /001122aabbcc/.test(t)) }));
  process.exit(0);
})();`);
  assert.deepEqual(x.esiti, [[true, true, false], [true, true, true], [true, true, false], [true, true, 30], [true, true, true]]);
  assert.equal(x.processi, 1, 'il solo PowerShell è quello della home');
  assert.equal(x.parametriNelTesto, false, 'l\'indirizzo sta nell\'ambiente, non nello script');
});

test('un clic mentre la home sta ancora accendendo il suo PowerShell lo aspetta e riesce, anche con 45 secondi di avvio', () => {
  const x = simula(`${WINDOWS}
avvio = 45000;
(async () => {
  const e = await comanda({ cosa: 'bluetooth', acceso: false });
  console.log(JSON.stringify({ ok: e.ok, errore: e.errore, ms: e.ms, processi: processi.length }));
  process.exit(0);
})();`);
  assert.equal(x.ok, true, `il comando non è riuscito: ${x.errore}`);
  assert.equal(x.processi, 1);
  assert.ok(x.ms < 47000, `ha aspettato ${x.ms} ms`);
});

test('senza il PowerShell della home il comando va a parte, e l\'avvio lento non consuma il suo tempo', () => {
  const x = simula(`${WINDOWS}
// Il lettore si è arreso: muore tre volte appena nato.
(async () => {
  avvio = 1e9;
  for (let i = 0; i < 3; i++) { S.richiedi(); S.leggiAdesso(); await attesa(3200); const f = processi.at(-1); if (!f.morto) { f.morto = true; f.emit('exit', 1, null); } await attesa(100); }
  avvio = 45000;
  const prima = aParte();
  const e = await comanda({ cosa: 'bluetooth', acceso: false });
  console.log(JSON.stringify({ ok: e.ok, errore: e.errore, aParte: aParte() - prima }));
  process.exit(0);
})();`);
  assert.deepEqual(x, { ok: true, aParte: 1 });
});

test('un comando già partito non si ripete: se il PowerShell muore a metà si dice, se muore prima va a parte', () => {
  const x = simula(`${WINDOWS}
(async () => {
  S.richiedi();
  await attesa(100);
  // Partito, poi il processo cade: «alza» ripetuto altrove varrebbe doppio.
  esegue = () => { const f = lettori().at(-1); f.morto = true; f.emit('exit', 1, null); return null; };
  const dopo = await comanda({ cosa: 'volume', verso: 'su' });
  const aParteDopo = aParte();
  // Mai preso: il lettore tace e lo script a parte lo fa, una volta sola.
  esegue = () => 'FILO:volume=50\\nFILO:muto=0';
  await attesa(4000);
  globalThis.ignora = true;
  const muto = await comanda({ cosa: 'volume', verso: 'su' });
  const scade = lettori().at(-1).comandi.at(-1).scade;
  console.log(JSON.stringify({ dopo: dopo.errore, aParteDopo, muto: muto.ok, aParteMuto: aParte(), partitoDopoScade: processi.at(-1).nato > scade }));
  process.exit(0);
})();`);
  assert.equal(x.dopo, 'tempo-comando');
  assert.equal(x.aParteDopo, 0);
  assert.equal(x.muto, true);
  assert.equal(x.aParteMuto, 1);
  assert.equal(x.partitoDopoScade, true, 'lo script a parte parte quando il lettore non può più eseguirlo');
});

test('un comando che non finisce si ferma al suo tempo, e il PowerShell della home riparte da sé', () => {
  const x = simula(`${WINDOWS}
(async () => {
  S.richiedi();
  await attesa(100);
  esegue = () => null;
  const e = await comanda({ cosa: 'bluetooth', acceso: false });
  const fermato = lettori()[0].morto === true;
  esegue = () => 'FILO:acceso=0';
  await attesa(3100);
  const poi = await comanda({ cosa: 'bluetooth', acceso: false });
  console.log(JSON.stringify({ errore: e.errore, ms: e.ms, fermato, poi: poi.ok, aParte: aParte() }));
  process.exit(0);
})();`);
  assert.equal(x.errore, 'tempo-comando');
  assert.ok(x.ms >= 30000 && x.ms < 32000, `fermato dopo ${x.ms} ms`);
  assert.equal(x.fermato, true, 'lo script non resta a girare');
  assert.equal(x.poi, true);
  assert.equal(x.aParte, 0);
});

test('il PowerShell della home non si spegne sotto un comando: né con l\'utente lontano, né allo schermo bloccato', () => {
  const x = simula(`${WINDOWS}
(async () => {
  S._perProve.inattivita('idle');
  durata = 10000;
  const lontano = await comanda({ cosa: 'bluetooth', acceso: false });
  await attesa(4000);
  const spentoDopo = lettori().every((f) => f.morto);
  S._perProve.inattivita('active');
  S.richiedi();
  await attesa(200);
  setTimeout(() => pm.emit('lock-screen'), 500);
  const bloccato = await comanda({ cosa: 'bluetooth', acceso: false });
  console.log(JSON.stringify({ lontano: lontano.ok, spentoDopo, bloccato: bloccato.ok, aParte: aParte() }));
  process.exit(0);
})();`);
  assert.deepEqual(x, { lontano: true, spentoDopo: true, bloccato: true, aParte: 0 });
});

// Il PowerShell di Windows, o PowerShell 7 dove c'è (GitHub): lo script del lettore vero con dentro comandi innocui.
const PROGRAMMA = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
const MANCA = spawnSync(PROGRAMMA, ['-NoProfile', '-Command', 'exit 0'], { stdio: 'ignore' }).status !== 0 && 'qui non c\'è PowerShell';

test('PowerShell vero: il comando gira mentre il lettore legge, coi parametri interi e solo per la sua durata', { skip: MANCA }, async () => {
  const w = L.lettoreWindows({ avvia: (_f, args, o) => spawn(PROGRAMMA, args, o) });
  const manda = (corpo, ambiente = {}, ms = TETTO_ATTESA_MS, tempi) => w.comanda(C._interni.PS_INIZIO + corpo, ambiente, ms, tempi);
  const letto = (e) => C.leggiUscita(e.uscita);
  try {
    w.assicura();
    const nome = 'Caffè "☕"\\ $(x) `n';
    // `exit 0` è come gli script finiscono: non deve portarsi via il lettore, e la risposta arriva lo stesso.
    const a = letto(await manda("Dice 'rete' $env:FILO_SIS_RETE\nexit 0\nDice 'mai' '1'", { FILO_SIS_RETE: nome }));
    assert.equal(a.primo('rete'), nome);
    assert.equal(a.primo('mai'), null);
    assert.equal(letto(await manda("Dice 'rete' ('[' + $env:FILO_SIS_RETE + ']')")).primo('rete'), '[]', 'il parametro resta nell\'ambiente');
    assert.equal(letto(await manda("throw 'x'")).primo('errore'), 'eccezione');
    // Lo stesso C# due volte: la seconda non lo ricompila e non inciampa nel nome già preso.
    const classe = C._interni.psCompila('namespace FiloProva {\n  public class Uno { public static int Vale() { return 7; } }\n}\n');
    for (let i = 0; i < 2; i++) assert.equal(letto(await manda(`${classe}Dice 'vale' ([FiloProva.Uno]::Vale())`)).primo('vale'), '7');
    // Mentre un comando dura, il lettore risponde agli elenchi.
    let finito = false;
    const lungo = manda("Start-Sleep -Seconds 4\nDice 'fatto' '1'").then((e) => { finito = true; return e; });
    const elenco = await w.chiedi('wifi', TETTO_ATTESA_MS);
    assert.equal(elenco && elenco.cosa, 'wifi');
    if (process.platform !== 'win32') assert.equal(finito, false, 'l\'elenco ha aspettato il comando');
    assert.equal(letto(await lungo).primo('fatto'), '1');
    assert.equal(await manda("Dice 'fatto' '1'", {}, TETTO_ATTESA_MS, { partenzaMs: -900 }), null, 'arrivato oltre la scadenza, non si esegue');
    assert.deepEqual(await manda('Start-Sleep -Seconds 60', {}, 500), { tempo: true });
    assert.equal(w.attivo(), false, 'uno script che non finisce si ferma col suo processo');
  } finally { w.ferma({ subito: true }); }
});
