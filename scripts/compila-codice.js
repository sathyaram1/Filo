// La copia già compilata del codice del processo principale (src/main/codiceInsieme.js), da mettere nel pacchetto: senza,
// il primo avvio dopo ogni aggiornamento la rifà da capo. La scrive Filo stesso, aperto qui una volta con dati suoi.

'use strict';

const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const RADICE = path.join(__dirname, '..');

function chiudi(p) {
  try { if (process.platform === 'win32') p.kill('SIGKILL'); else process.kill(-p.pid, 'SIGKILL'); } catch (_) {}
}

/** Apre il Filo di `radice` finché non scrive la copia compilata del file unito che sta in `cartella`, e la mette lì. */
async function compila({ cartella, radice = RADICE, tetto = 120_000 }) {
  const { impronta } = JSON.parse(fs.readFileSync(path.join(cartella, 'moduli.json'), 'utf8'));
  const nome = `${impronta}.bin`;
  const dati = fs.mkdtempSync(path.join(os.tmpdir(), 'filo-compila-'));
  const qui = path.join(dati, 'codice-insieme');
  fs.mkdirSync(qui);
  for (const f of ['moduli.js', 'moduli.json']) fs.copyFileSync(path.join(cartella, f), path.join(qui, f));
  const { preparaLancioElectron } = await import('./lib/schermo-virtuale.mjs');
  // Senza rete: qui serve solo che il codice giri.
  const lancio = preparaLancioElectron(require('electron'), ['--proxy-server=127.0.0.1:9', radice]);
  if (!lancio.ok) throw new Error(lancio.motivo);
  const env = { ...(lancio.env || process.env), FILO_USER_DATA: dati, NODE_ENV: 'test' };
  const p = spawn(lancio.cmd, lancio.args, { cwd: radice, env, stdio: 'ignore', detached: process.platform !== 'win32' });
  let uscito = null;
  p.on('error', (e) => { uscito = e.message; });
  p.on('exit', (codice) => { uscito ??= `uscito con ${codice}`; });
  try {
    const fine = Date.now() + tetto;
    while (!fs.existsSync(path.join(qui, nome))) {
      if (uscito) throw new Error(`Filo non è rimasto aperto: ${uscito}`);
      if (Date.now() > fine) throw new Error(`niente copia compilata in ${tetto / 1000} s`);
      await new Promise((r) => setTimeout(r, 200));
    }
    fs.copyFileSync(path.join(qui, nome), path.join(cartella, nome));
  } finally {
    chiudi(p);
    await new Promise((r) => setTimeout(r, 500));
    try { fs.rmSync(dati, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (_) {}
  }
  return path.join(cartella, nome);
}

// Vale per il processore che l'ha scritta. Il Mac universale fonde due copie che devono coincidere: lì resta senza, e il
// primo avvio la scrive come sempre. Un guasto qui non ferma la pubblicazione: si perde la fretta, non Filo.
async function perIlPacchetto(contesto) {
  const { NEL_PACCHETTO } = require('../src/main/codiceInsieme');
  for (const f of fs.readdirSync(NEL_PACCHETTO)) if (f.endsWith('.bin')) fs.rmSync(path.join(NEL_PACCHETTO, f), { force: true });
  const { Arch } = require('builder-util');
  const per = contesto?.electronPlatformName || process.platform;
  const arch = contesto?.arch === undefined ? process.arch : Arch[contesto.arch];
  if (per === 'darwin' || per !== process.platform || arch !== process.arch) {
    console.log(`[codice compilato] niente copia per ${per} ${arch}: la scrive il primo avvio`);
    return null;
  }
  try {
    const f = await compila({ cartella: NEL_PACCHETTO });
    console.log(`[codice compilato] scritto per il pacchetto: ${(fs.statSync(f).size / 1e6).toFixed(1)} MB`);
    return f;
  } catch (e) {
    console.log(`::warning::Il pacchetto esce senza codice compilato, il primo avvio sarà più lento: ${e.message}`);
    return null;
  }
}

module.exports = { compila, perIlPacchetto };
