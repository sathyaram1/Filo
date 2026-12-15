// Smoke test: avvia Filo con FILO_SMOKE puntato a un file sentinel,
// l'app scrive lo stato e si chiude; lo script verifica il contenuto.
//
// Uso: node tests/smoke.mjs
//
// Niente Playwright per ora: il bootstrap CDP soffre con configurazioni
// custom di webPreferences. Il sentinel è deterministico e abbastanza.

import { spawn } from 'node:child_process';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { assicuraMotore } from './helpers/motoreDelleProve.mjs';
import { SCALA } from './helpers/scala.mjs';
import { createRequire } from 'node:module';
import { schermoPerLoScript } from '../scripts/lib/schermo-virtuale.mjs';

const { problemaDelMenu } = createRequire(import.meta.url)('../src/main/provaAFumo.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
// Cartella di output stabile dentro tests/ così posso ispezionare gli
// screenshot. Pulisce e ricrea ogni run.
const outDir = path.join(__dirname, '.smoke');
try { (await import('node:fs')).rmSync(outDir, { recursive: true, force: true }); } catch (_) {}
(await import('node:fs')).mkdirSync(outDir, { recursive: true });
const sentinel = path.join(outDir, 'sentinel.json');

// Usa il binario nativo (no .cmd shim) per evitare problemi di quoting su
// percorsi con spazi su Windows. Lo chiede al pacchetto: da Electron 42 il
// binario arriva al primo `require('electron')`, non con `npm install`.
assicuraMotore({ radice: ROOT });
const electronExe = createRequire(path.join(ROOT, 'package.json'))('electron');

// Chromium si rifiuta di partire come root senza --no-sandbox (crbug.com/638180),
// cosa che rompe questo smoke in ogni container/routine cloud che gira come root.
// Playwright (`_electron.launch`) passa già --no-sandbox in automatico: allineiamoci.
// Lo smoke è solo un harness di boot (scrive un sentinel e chiude), quindi il
// sandbox non serve mai: lo passiamo sempre, così gira identico in locale e in cloud.
const electronArgs = ['--no-sandbox', '.'];
// Niente FILO_TEST_SCALE qui di proposito (questa prova guarda l'avvio, non l'impaginazione), ma mai in silenzio (#1323).
if (SCALA) console.log(`[smoke] FILO_TEST_SCALE=${SCALA} non vale qui: la prova d'avvio gira al 100%, perché prova l'avvio e non l'impaginazione.`);

// Profilo ISOLATO, come per ogni spec Playwright (fixtures/electron.mjs).
// Prima lo smoke partiva sui dati veri dell'utente, e lì non provava più il
// boot: provava la sessione di quella macchina. Con dieci schede da ripristinare
// l'avvio ci mette molto di più — e il controllo qui sotto ("una scheda sola,
// la newtab") era comunque falso per costruzione. Peggio: la stessa cartella
// dove Filo tiene le schede aperte veniva scritta da un processo che poi
// riceve un SIGTERM a metà. Isolato, lo smoke prova il boot e basta, uguale
// ovunque, e non tocca niente di chi lo lancia.
const userData = cartellaTemporanea('filo-smoke-');

// Su Linux senza schermo se lo accende da sé, come il globalSetup (#739.1); i figli ereditano DISPLAY.
await schermoPerLoScript({ root: ROOT });

const proc = spawn(electronExe, electronArgs, {
  cwd: ROOT,
  env: {
    ...process.env,
    FILO_SMOKE: sentinel,
    FILO_USER_DATA: userData,
    FILO_DOWNLOAD_DIR: path.join(userData, 'downloads'),
    NODE_ENV: 'test',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const stderrChunks = [];
const stdoutChunks = [];
proc.stderr.on('data', (d) => stderrChunks.push(d));
proc.stdout.on('data', (d) => stdoutChunks.push(d));

let uscito = null;
proc.on('exit', (code, signal) => { uscito = { code, signal }; });

const startedAt = Date.now();
// Largo di proposito. Prima di scrivere il sentinel il main apre la finestra,
// carica la newtab, apre due finestre di cattura e ci aspetta sopra: sono
// secondi di lavoro vero anche a macchina scarica, e la stessa macchina spesso
// sta girando altro. Un tetto stretto qui non protegge da niente — se l'app non
// parte lo si vede lo stesso — e in cambio produce un rosso che dice "20 secondi"
// invece di "non parte". Novanta secondi sono il caso peggiore con margine; il
// caso normale esce in pochi secondi e non li aspetta.
const TIMEOUT = 90_000;
const POLL = 250;

let result = null;
while (Date.now() - startedAt < TIMEOUT) {
  if (existsSync(sentinel)) {
    try {
      result = JSON.parse(readFileSync(sentinel, 'utf8'));
      break;
    } catch (_) { /* il main potrebbe star ancora scrivendo */ }
  }
  // L'app è morta: aspettare il resto del tetto non cambia l'esito, e in cambio
  // nasconde il motivo vero dietro un "scaduto il tempo".
  if (uscito) break;
  await new Promise((r) => setTimeout(r, POLL));
}

// Il sentinel è il verdetto, ma gli screenshot arrivano DOPO (vedi il blocco
// FILO_SMOKE in src/main/main.js): l'app li scrive e poi si chiude da sé.
// Ucciderla appena letto il sentinel li porterebbe via tutti, e sono la sola
// diagnostica che questo test lascia. Quindi le si dà tempo di finire — con un
// tetto, che è il punto di tutto il resto di questo file.
if (result) {
  const graziaFinoA = Date.now() + 60_000;
  while (!uscito && Date.now() < graziaFinoA) await new Promise((r) => setTimeout(r, POLL));
}

try { proc.kill('SIGTERM'); } catch (_) {}
// Un attimo prima di cancellare: su Windows una cartella con un file ancora
// aperto dal processo che sta chiudendo non si rimuove.
await new Promise((r) => setTimeout(r, 800));
try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}

if (!result) {
  if (uscito) {
    console.error('[smoke] FAIL: Filo si è chiuso senza scrivere il sentinel',
      `(uscita ${uscito.code}${uscito.signal ? `, segnale ${uscito.signal}` : ''})`);
  } else {
    console.error('[smoke] FAIL: sentinel non scritto entro', TIMEOUT, 'ms');
  }
  console.error('[smoke] stderr:', Buffer.concat(stderrChunks).toString().slice(-2000));
  process.exit(1);
}

const { tabs } = result;
const ok = tabs && tabs.tabs && tabs.tabs.length === 1
  && tabs.tabs[0].url === 'filo://newtab/'
  && tabs.tabs[0].isInternal
  && !tabs.tabs[0].loading;

if (!ok) {
  console.error('[smoke] FAIL: stato tabs inatteso', JSON.stringify(tabs, null, 2));
  process.exit(1);
}

// Il tasto destro arriva dopo le catture: l'app lo riscrive nel sentinel prima di chiudersi (#1052.3).
let finale = result;
try { finale = JSON.parse(readFileSync(sentinel, 'utf8')); } catch (_) {}
const problemaMenu = problemaDelMenu(finale);
if (problemaMenu) {
  console.error(`[smoke] FAIL: ${problemaMenu}`);
  console.error('[smoke] stderr:', Buffer.concat(stderrChunks).toString().slice(-2000));
  process.exit(1);
}

console.log('[smoke] OK ✓');
console.log('  └─ tab url:', tabs.tabs[0].url);
console.log('  └─ tab title:', tabs.tabs[0].title);
console.log('  └─ favicon:', tabs.tabs[0].favicon);
console.log('  └─ menu del tasto destro:', `${finale.menu.dove}, ${finale.menu.voci} voci`);
console.log('  └─ screenshots in:', outDir);
const stdout = Buffer.concat(stdoutChunks).toString();
// Dump tutto lo stdout in un file per ispezione e mostra le righe rilevanti.
const logFile = path.join(outDir, 'main.log');
const fs = await import('node:fs');
fs.writeFileSync(logFile, stdout);
console.log('  └─ main log:', logFile);
const interesting = stdout.split('\n').filter((l) =>
  /\[(smoke|layout|tab:|main|filo)\]/i.test(l) || /Error|Uncaught|fail/i.test(l)
);
if (interesting.length) {
  console.log('--- main process log (filtered) ---');
  for (const l of interesting) console.log('  ' + l);
}
