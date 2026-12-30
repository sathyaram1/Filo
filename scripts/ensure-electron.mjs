#!/usr/bin/env node
// ensure-electron.mjs — garantisce che il binario Electron sia presente in cloud.
//
// PERCHÉ ESISTE
//   Nell'ambiente cloud delle routine l'installer nativo di Electron
//   (@electron/get → got) ABORTISCE il download del binario attraverso il proxy.
//   Da Electron 42 `npm install` non scarica più il binario: lo scarica
//   `require('electron')` al primo uso, con quello stesso installer, e lì cade.
//   Questo script, idempotente, procura lo zip del binario da una delle sorgenti
//   qui sotto e lo estrae dove Electron lo cerca, così `require('electron')` e
//   Playwright (`_electron.launch`) funzionano senza toccare l'installer rotto.
//
//   Va lanciato DOPO `npm install`: npm install && node scripts/ensure-electron.mjs
//
// SORGENTI DEL BINARIO (provate in quest'ordine — prima quelle SENZA rete esterna,
// che sono le uniche affidabili quando la policy di egress blocca github):
//   1. Già installato (isInstalled()) → niente da fare.
//   2. `FILO_ELECTRON_ZIP=/path/…zip` — uno zip già presente sul filesystem.
//   3. Vendored nel repo: `vendor/electron/electron-v<ver>-linux-x64.zip`
//      (committato dall'owner dal suo PC; in cloud arriva col fetch git → nessun
//      download esterno). È la via consigliata quando la network policy blocca
//      github (osservato 2026-07-09: github.com/releases → 403 anche con curl).
//   4. La cache dell'ambiente cloud: `/opt/filo-cache/<zip>` (FILO_CACHE_DIR nelle prove), riempita dallo
//      script di configurazione dell'ambiente col binario della versione di main. Il nome porta la versione:
//      uno zip di un'altra versione non si usa mai (#2127).
//   5. `FILO_ELECTRON_URL=https://…` — un mirror esplicito dell'owner.
//   6. URL ufficiale su github.com (curl): nell'ambiente «filo» passa, e lo usa anche la cache.
//   7. Il mirror di `ELECTRON_MIRROR`, solo se la variabile c'è: per un ambiente che nega github.
//
//   Ogni zip, da qualunque sorgente, si estrae solo se ha l'impronta scritta nel pacchetto npm (checksums.json), che il
//   lockfile inchioda: mai una presa dal sito dello zip (#3779). Uno alterato si scarta e si prova la sorgente dopo.
//
//   Il criterio di "già installato" (dist/version == versione del package,
//   path.txt ESATTO, binario presente) sta in scripts/lib/motore-electron.mjs.
//
// AMBITO: solo Linux x64 (l'ambiente delle routine). Su altri OS non fa nulla:
// in locale (Windows/macOS) il download normale dell'installer funziona.

import { existsSync, readFileSync, writeFileSync, chmodSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import os from 'node:os';
import { statoDelMotore } from './lib/motore-electron.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const ELECTRON_DIR = join(ROOT, 'node_modules', 'electron');
const DIST = join(ELECTRON_DIR, 'dist');
const PLATFORM_PATH = 'electron'; // nome del binario su linux

const log = (m) => console.log('[ensure-electron] ' + m);

if (process.platform !== 'linux' || process.arch !== 'x64') {
  log(`piattaforma ${process.platform}/${process.arch}: nessuna azione (l'installer normale funziona).`);
  process.exit(0);
}

if (!existsSync(ELECTRON_DIR)) {
  log('node_modules/electron assente: lancia prima `npm install`. Nessuna azione.');
  process.exit(0);
}

let version;
try {
  version = JSON.parse(readFileSync(join(ELECTRON_DIR, 'package.json'), 'utf8')).version;
} catch {
  log('impossibile leggere la versione di electron da node_modules/electron/package.json. Nessuna azione.');
  process.exit(0);
}

// Un pacchetto rimasto indietro rispetto al lock non si ripara col binario: «già pronto» qui sarebbe falso. La guardia
// di chi lancia le prove (tests/helpers/motoreDelleProve.mjs) sta fuori dalla copia degli strumenti: qui non si importa.
let delLock = null;
try { delLock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8'))?.packages?.['node_modules/electron']?.version || null; } catch { /* senza lock niente da confrontare */ }
if (delLock && delLock !== version) {
  log(`node_modules ha Electron ${version} e package-lock.json chiede la ${delLock}: il binario non lo ripara.`
    + ' Reinstalla i pacchetti (`npm ci`) e rilancia questo script.');
  process.exit(1);
}

// I controlli sono gli stessi del lanciatore degli unit (#1420). Qui si rimette la cartella del pacchetto: un
// ELECTRON_OVERRIDE_DIST_PATH di chi lancia non conta.
const isInstalled = () => statoDelMotore({ cartella: ELECTRON_DIR, env: {}, platform: 'linux' }).pronto;

if (isInstalled()) {
  log(`Electron v${version} già pronto.`);
  process.exit(0);
}

const ZIP_NAME = `electron-v${version}-linux-x64.zip`;
const tmpZip = join(os.tmpdir(), ZIP_NAME);

let attesa = '';
try { attesa = String(JSON.parse(readFileSync(join(ELECTRON_DIR, 'checksums.json'), 'utf8'))[ZIP_NAME] || ''); } catch { /* lo dice il controllo qui sotto */ }
if (!/^[0-9a-f]{64}$/.test(attesa)) {
  log(`il pacchetto electron non dice l'impronta di ${ZIP_NAME} (checksums.json): senza, nessuno zip si estrae. Rifai \`npm ci\`.`);
  process.exit(1);
}

/** Lo zip in `file` se ha l'impronta attesa, altrimenti null. */
function seIntegro(file, label) {
  const vera = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (vera === attesa) return file;
  log(`SCARTATO lo zip da ${label}: l'impronta è ${vera}, quella del pacchetto npm ${attesa}.`);
  return null;
}

function curlTo(url, dest, label) {
  log(`scarico Electron v${version} da ${label} con curl…`);
  try {
    execFileSync('curl', ['-sSL', '--fail', '--max-time', '300', '-o', dest, url], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
    return seIntegro(dest, label);
  } catch (e) {
    log(`  download da ${label} fallito: ${e && e.message ? e.message : e}`);
    return null;
  }
}

// Prova le sorgenti in ordine: prima quelle locali (nessuna rete esterna, le
// uniche affidabili quando la policy blocca github), poi quelle di rete.
function resolveZip() {
  const envZip = process.env.FILO_ELECTRON_ZIP;
  if (envZip) {
    if (existsSync(envZip)) { log(`uso lo zip da FILO_ELECTRON_ZIP: ${envZip}`); return envZip; }
    log(`FILO_ELECTRON_ZIP="${envZip}" non esiste — provo le altre sorgenti.`);
  }
  const vendored = join(ROOT, 'vendor', 'electron', ZIP_NAME);
  if (existsSync(vendored)) { log(`uso lo zip vendored nel repo: ${vendored}`); return vendored; }
  const cache = join(process.env.FILO_CACHE_DIR || '/opt/filo-cache', ZIP_NAME);
  if (existsSync(cache)) { log(`uso lo zip della cache dell'ambiente: ${cache}`); return cache; }
  if (process.env.FILO_ELECTRON_URL) {
    const got = curlTo(process.env.FILO_ELECTRON_URL, tmpZip, 'FILO_ELECTRON_URL');
    if (got) return got;
  }
  const ghUrl = `https://github.com/electron/electron/releases/download/v${version}/${ZIP_NAME}`;
  const ghGot = curlTo(ghUrl, tmpZip, 'github.com');
  if (ghGot) return ghGot;
  const mirror = (process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/').replace(/\/*$/, '/');
  return curlTo(`${mirror}v${version}/${ZIP_NAME}`, tmpZip, 'npmmirror');
}

const zip = resolveZip();
if (!zip) {
  log('IMPOSSIBILE procurare il binario Electron da nessuna sorgente.');
  log("La network policy dell'ambiente blocca il download da github (403) e non");
  log('esiste uno zip locale/vendored. Opzioni per l\'owner (fuori sessione):');
  log('  a) allowlist di github.com / objects.githubusercontent.com nella network policy;');
  log(`  b) vendoring: committa lo zip in vendor/electron/${ZIP_NAME} dal tuo PC (arriva col fetch git);`);
  log('  c) esporta FILO_ELECTRON_ZIP=/path/…zip oppure FILO_ELECTRON_URL=<mirror allowlistato>.');
  log('Finché non è fatto la flotta gira SENZA Electron: verifica solo con `npm run test:unit`.');
  process.exit(1);
}

log('estraggo in node_modules/electron/dist…');
try {
  rmSync(DIST, { recursive: true, force: true });
  mkdirSync(DIST, { recursive: true });
  execFileSync('unzip', ['-q', '-o', zip, '-d', DIST], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true });
  // niente newline: isInstalled() confronta path.txt in modo esatto con 'electron'
  writeFileSync(join(ELECTRON_DIR, 'path.txt'), PLATFORM_PATH);
  chmodSync(join(DIST, PLATFORM_PATH), 0o755);
} catch (e) {
  log('estrazione fallita: ' + (e && e.message ? e.message : e));
  process.exit(1);
}

if (!isInstalled()) {
  log('estratto ma isInstalled() ancora falso — controlla manualmente node_modules/electron/dist.');
  process.exit(1);
}

log(`Electron v${version} pronto in node_modules/electron/dist. Nota: in cloud (root, senza schermo) npx playwright test, test:smoke, test:shoot, test:explore e test:prova si accendono da soli lo schermo virtuale con la sandbox spenta; un altro comando che apre Electron si lancia con node scripts/lancia-electron.mjs <comando>.`);
process.exit(0);
