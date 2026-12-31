// L'impronta di questa macchina e dell'utente del sistema operativo: un hash, mai i valori da cui nasce (#1400). La
// chiede solo l'invio di un feedback (feedbackIngresso.js), e si calcola lì, mai all'avvio.
// Prove: tests/unit/identitaMacchina.test.mjs.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ATTESA_MS = 5000;

function esegui(file, args) {
  return new Promise((resolve) => {
    try {
      require('node:child_process').execFile(file, args, { timeout: ATTESA_MS, windowsHide: true }, (err, stdout) => resolve(err ? '' : String(stdout || '')));
    } catch (_) { resolve(''); }
  });
}

function leggi(file) {
  try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; }
}

// L'identificativo che il sistema dà alla macchina, coi nomi e i posti di ognuno dei tre. '' = non si legge.
const LETTORI = Object.freeze({
  // Il registro ha due viste: senza `/reg:64` un Filo a 32 bit ne leggerebbe un'altra.
  win32: async ({ comando, env }) => {
    const radice = env.SystemRoot || env.windir;
    const reg = radice ? path.win32.join(radice, 'System32', 'reg.exe') : require('./programmaIntero').programmaIntero('reg.exe', { env });
    if (!reg) return '';
    const out = await comando(reg, ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64']);
    return (/MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out) || [])[1] || '';
  },
  darwin: async ({ comando }) => {
    const out = await comando('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']);
    return (/"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out) || [])[1] || '';
  },
  linux: async ({ file }) => file('/etc/machine-id').trim() || file('/var/lib/dbus/machine-id').trim(),
});

function utenteOs() {
  try { return String(os.userInfo().username || ''); } catch (_) { return ''; }
}

/** 64 caratteri esadecimali, o '' se il sistema non dà un identificativo. `dip` serve alle prove. */
async function calcola({ piattaforma = process.platform, comando = esegui, file = leggi, env = process.env, utente = utenteOs() } = {}) {
  const lettore = LETTORI[piattaforma] || LETTORI.linux;
  let id = '';
  try { id = String(await lettore({ comando, file, env }) || '').trim().toLowerCase(); } catch (_) { id = ''; }
  if (!id) return '';
  return crypto.createHash('sha256').update(`filo-macchina/v1\n${id}\n${utente}`, 'utf8').digest('hex');
}

let inMemoria = null;
/** La stessa per tutta la vita del processo; un tentativo a vuoto si rifà al prossimo invio. */
function impronta() {
  if (!inMemoria) {
    inMemoria = calcola();
    inMemoria.then((h) => { if (!h) inMemoria = null; }, () => { inMemoria = null; });
  }
  return inMemoria;
}

module.exports = { impronta, calcola, PIATTAFORME: Object.freeze(Object.keys(LETTORI)) };
