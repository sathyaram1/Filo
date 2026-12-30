// La fila dei fusibili nel pacchetto (#1067, #1540): after-pack la scrive con @electron/fuses e la rilegge in ogni filo;
// controlla-fusibili.mjs la ricontrolla prima della pubblicazione. Cosa vale la fila: src/shared/fusibiliDelPacchetto.js.
// Prove: tests/unit/fusibiliPacchetto.test.mjs.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { FILA } = require('../../src/shared/fusibiliDelPacchetto.js');
const F = require('./fusibili-electron');

// Posti nel filo versione 1, come FuseV1Options di @electron/fuses: la prova li confronta, qui servono senza import.
const POSTI = Object.freeze({
  RunAsNode: 0, EnableCookieEncryption: 1, EnableNodeOptionsEnvironmentVariable: 2, EnableNodeCliInspectArguments: 3,
  EnableEmbeddedAsarIntegrityValidation: 4, OnlyLoadAppFromAsar: 5, LoadBrowserProcessSpecificV8Snapshot: 6,
  GrantFileProtocolExtraPrivileges: 7, WasmTrapHandlers: 8,
});
const STATI = Object.freeze({ 0x30: 'spento', 0x31: 'acceso', 0x72: 'tolto' });

// Le differenze fra la fila e OGNI filo del file (anche la seconda architettura del Mac), in frasi; vuoto se combaciano.
function difformi(eseguibile, fila = FILA) {
  const fili = F.leggiFili(eseguibile);
  const out = [];
  fili.forEach((filo, n) => {
    const dove = fili.length > 1 ? ` (filo ${n + 1} di ${fili.length})` : '';
    for (const [nome, acceso] of Object.entries(fila)) {
      const posto = POSTI[nome];
      const trovato = posto === undefined ? 'sconosciuto' : posto < filo.length ? (STATI[filo[posto]] || `byte ${filo[posto]}`) : 'assente';
      const atteso = acceso ? 'acceso' : 'spento';
      if (trovato !== atteso) out.push(`${nome}${dove}: ${trovato}, atteso ${atteso}`);
    }
  });
  return out;
}

// Scrive la fila con @electron/fuses e la rilegge a mano: un pacchetto diverso dall'attesa non esce.
async function applicaFila(eseguibile, fila = FILA) {
  const { flipFuses, FuseVersion, FuseV1Options } = await import('@electron/fuses');
  const config = { version: FuseVersion.V1 };
  for (const [nome, acceso] of Object.entries(fila)) {
    if (FuseV1Options[nome] === undefined) throw new Error(`@electron/fuses non conosce il fusibile ${nome}`);
    config[FuseV1Options[nome]] = acceso;
  }
  await flipFuses(F.fileDelFilo(eseguibile), config);
  const resto = difformi(eseguibile, fila);
  if (resto.length) throw new Error(`fusibili diversi dall'attesa in ${eseguibile}: ${resto.join('; ')}`);
}

// Lo SHA-256 dell'intestazione dell'archivio: l'impronta che Electron confronta, calcolata come electron-builder.
function improntaAsar(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const testa = Buffer.alloc(16);
    if (fs.readSync(fd, testa, 0, 16, 0) !== 16) throw new Error(`archivio troppo corto: ${file}`);
    const lunghezza = testa.readUInt32LE(12);
    const intestazione = Buffer.alloc(lunghezza);
    if (fs.readSync(fd, intestazione, 0, lunghezza, 16) !== lunghezza) throw new Error(`intestazione monca: ${file}`);
    return crypto.createHash('sha256').update(intestazione).digest('hex');
  } finally { fs.closeSync(fd); }
}

const delMac = (context) => context.electronPlatformName === 'darwin' || context.electronPlatformName === 'mas';

// Le impronte che il pacchetto dichiara, per nome dell'archivio: risorsa INTEGRITY dell'exe, ElectronAsarIntegrity di
// Info.plist. null su Linux, dove Electron non le confronta.
function impronteDichiarate(context) {
  const out = {};
  if (context.electronPlatformName === 'win32') {
    const testo = fs.readFileSync(F.eseguibileDelPacchetto(context)).toString('latin1');
    for (const m of testo.matchAll(/\{"file":"((?:[^"\\]|\\.)+?\.asar)","alg":"SHA256","value":"([0-9a-f]{64})"\}/g)) {
      out[path.basename(JSON.parse(`"${m[1]}"`).replace(/\\/g, '/'))] = m[2];
    }
    return out;
  }
  if (delMac(context)) {
    const plist = fs.readFileSync(path.join(F.eseguibileDelPacchetto(context), 'Contents', 'Info.plist'), 'utf8');
    const da = plist.indexOf('<key>ElectronAsarIntegrity</key>');
    if (da === -1) return out;
    for (const m of plist.slice(da).matchAll(/<key>Resources\/([^<]+\.asar)<\/key>\s*<dict>([\s\S]*?)<\/dict>/g)) {
      const h = m[2].match(/<key>hash<\/key>\s*<string>([0-9a-f]{64})<\/string>/);
      if (h) out[m[1]] = h[1];
    }
    return out;
  }
  return null;
}

// Perché il controllo dell'archivio fermerebbe Filo all'avvio (impronta assente o diversa), o null se regge.
function improntaChePerde(context) {
  const dichiarate = impronteDichiarate(context);
  if (dichiarate === null) return null;
  const risorse = delMac(context)
    ? path.join(F.eseguibileDelPacchetto(context), 'Contents', 'Resources')
    : path.join(context.appOutDir, 'resources');
  const archivi = fs.existsSync(risorse) ? fs.readdirSync(risorse).filter((n) => n.endsWith('.asar')) : [];
  if (!archivi.length) return `nessun archivio .asar in ${risorse}`;
  for (const a of archivi) {
    if (!dichiarate[a]) return `il pacchetto non dichiara l'impronta di ${a}`;
    if (dichiarate[a] !== improntaAsar(path.join(risorse, a))) return `l'impronta dichiarata di ${a} non è quella dell'archivio`;
  }
  return null;
}

// Per after-pack, prima della firma del Mac e del lanciatore di Linux. Del Mac universale si tocca solo il risultato
// fuso, che porta i fili delle due copie: le copie intermedie restano identiche, come la fusione pretende.
async function afterPack(context) {
  if (delMac(context) && require('../after-pack-mac').COPIA_INTERMEDIA.test(context.appOutDir)) return;
  const eseguibile = F.eseguibileDelPacchetto(context);
  if (FILA.EnableEmbeddedAsarIntegrityValidation) {
    const perde = improntaChePerde(context);
    if (perde) throw new Error(`[after-pack-fusibili] ${perde}: col controllo dell'archivio acceso Filo non partirebbe`);
  }
  await applicaFila(eseguibile);
  console.log(`[after-pack-fusibili] fila dei fusibili scritta e riletta in ${eseguibile}`);
}

module.exports = { POSTI, difformi, applicaFila, improntaAsar, impronteDichiarate, improntaChePerde, afterPack };
