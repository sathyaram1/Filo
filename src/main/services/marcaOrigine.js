// La marca d'origine del sistema sui file scaricati (#1510): Zone.Identifier su Windows, quarantena su Mac.
// Senza, un file aperto da Esplora risorse o dal Finder salta SmartScreen e Gatekeeper, e Office non lo apre in
// Visualizzazione protetta. Un volume che non la regge (FAT, exFAT) o un xattr che manca lasciano valido lo scaricamento.

const fs = require('node:fs');

// Solo http(s), senza credenziali né frammento: nella marca va l'indirizzo, non le chiavi per entrarci.
function indirizzoPerMarca(u) {
  try {
    const x = new URL(String(u || ''));
    if (x.protocol !== 'http:' && x.protocol !== 'https:') return '';
    x.username = ''; x.password = ''; x.hash = '';
    return x.href;
  } catch (_) { return ''; }
}

// In incognito gli indirizzi sarebbero cronologia che sopravvive alla finestra: la zona basta ad armare gli avvisi.
// Da un altro sito la pagina vale solo per la sua origine, come il Referer che i browser presentano.
function testoZoneIdentifier({ hostUrl, referrerUrl, incognito } = {}) {
  const host = incognito ? '' : indirizzoPerMarca(hostUrl);
  let ref = incognito ? '' : indirizzoPerMarca(referrerUrl);
  if (ref && host && new URL(ref).origin !== new URL(host).origin) ref = `${new URL(ref).origin}/`;
  const righe = ['[ZoneTransfer]', 'ZoneId=3'];
  if (ref) righe.push(`ReferrerUrl=${ref}`);
  righe.push(`HostUrl=${host || 'about:internet'}`);
  return righe.join('\r\n') + '\r\n';
}

// 0081: messo in quarantena da chi ha scaricato, mai aperto: Gatekeeper chiede alla prima apertura.
function valoreQuarantena(ora = Date.now()) {
  return `0081;${Math.floor(ora / 1000).toString(16)};Filo;`;
}

// `sistema` ({ platform, execFile }) esiste per provare i rami degli altri sistemi da uno solo. Risolve true se la
// marca è scritta, false altrimenti; non rigetta mai.
function marcaOrigine(file, { hostUrl, referrerUrl, incognito } = {}, sistema = {}) {
  if (!file) return Promise.resolve(false);
  const piattaforma = sistema.platform || process.platform;
  if (piattaforma === 'win32') {
    // Sincrona: «Apri file» subito dopo lo scaricamento deve già trovarla.
    try {
      fs.writeFileSync(`${file}:Zone.Identifier`, testoZoneIdentifier({ hostUrl, referrerUrl, incognito }));
      return Promise.resolve(true);
    } catch (_) { return Promise.resolve(false); }
  }
  if (piattaforma === 'darwin') {
    return new Promise((resolve) => {
      try {
        const esegui = sistema.execFile || require('node:child_process').execFile;
        esegui('/usr/bin/xattr', ['-w', 'com.apple.quarantine', valoreQuarantena(), file], { windowsHide: true }, (err) => resolve(!err));
      } catch (_) { resolve(false); }
    });
  }
  // Linux e gli altri: nessuna marca che il sistema guardi prima di aprire un file.
  return Promise.resolve(false);
}

// La marca di un archivio passa ai file che ne escono (#3496), o un programma scaricato dentro uno zip salterebbe gli
// avvisi del sistema. `file`: le copie appena estratte. Senza marca sull'archivio non fa niente.
async function propagaMarca(archivio, file, sistema = {}) {
  const piattaforma = sistema.platform || process.platform;
  if (piattaforma === 'win32') {
    let marca;
    try { marca = await fs.promises.readFile(`${archivio}:Zone.Identifier`); } catch (_) { return false; }
    for (const f of file) { try { await fs.promises.writeFile(`${f}:Zone.Identifier`, marca); } catch (_) {} }
    return true;
  }
  if (piattaforma !== 'darwin') return false;
  const esegui = sistema.execFile || require('node:child_process').execFile;
  const xattr = (argomenti) => new Promise((ok) => { esegui('/usr/bin/xattr', argomenti, { windowsHide: true }, (err, uscita) => ok(err ? null : String(uscita || ''))); });
  const marca = ((await xattr(['-p', 'com.apple.quarantine', archivio])) || '').trim();
  if (!marca) return false;
  // A gruppi: la riga di comando ha un tetto, e un archivio può avere migliaia di file.
  for (let i = 0; i < file.length; i += 200) await xattr(['-w', 'com.apple.quarantine', marca, ...file.slice(i, i + 200)]);
  return true;
}

module.exports = { propagaMarca, marcaOrigine,indirizzoPerMarca, testoZoneIdentifier, valoreQuarantena };
