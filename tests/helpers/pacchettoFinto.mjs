// Pacchetti finti per le prove di after-pack e dei fusibili (#1540): l'eseguibile con il filo dei fusibili (tutti
// accesi), un app.asar vero e l'impronta dichiarata dove electron-builder la mette (exe su Windows, Info.plist su Mac).

import { mkdirSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const F = require('../../scripts/lib/fusibili-electron.js');
const P = require('../../scripts/lib/fusibili-pacchetto.js');

// Un binario finto: rumore, poi `fili` volte il filo di nove fusibili accesi.
export function binarioFinto(file, { fili = 1, coda = Buffer.alloc(0) } = {}) {
  const pezzi = [Buffer.alloc(5000, 7)];
  for (let i = 0; i < fili; i++) pezzi.push(F.SENTINELLA, Buffer.from([1, 9]), Buffer.from('111111111'), Buffer.alloc(3000, 9));
  pezzi.push(coda);
  writeFileSync(file, Buffer.concat(pezzi));
  return file;
}

// Un asar valido, scritto a mano: intestazione JSON in un pickle, come lo legge Electron.
export function asarFinto(file, contenuto = 'console.log(1)') {
  const dati = Buffer.from(contenuto);
  const testo = Buffer.from(JSON.stringify({ files: { 'main.js': { size: dati.length, offset: '0' } } }));
  const allineato = (testo.length + 3) & ~3;
  const testa = Buffer.alloc(16);
  testa.writeUInt32LE(4, 0);
  testa.writeUInt32LE(allineato + 8, 4);
  testa.writeUInt32LE(allineato + 4, 8);
  testa.writeUInt32LE(testo.length, 12);
  const imbottito = Buffer.concat([testo, Buffer.alloc(allineato - testo.length)]);
  writeFileSync(file, Buffer.concat([testa, imbottito, dati]));
  return file;
}

const infoPlist = (impronta) => `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleName</key><string>Filo</string>
${impronta === null ? '' : `<key>ElectronAsarIntegrity</key><dict><key>Resources/app.asar</key><dict><key>algorithm</key><string>SHA256</string><key>hash</key><string>${impronta}</string></dict></dict>`}
</dict></plist>`;

// La cartella di un pacchetto finto per `sistema`; `impronta`: 'giusta', 'sbagliata' o 'assente'. Dà il contesto di
// after-pack e il file che porta il filo.
export function pacchettoFinto(dir, sistema, { impronta = 'giusta' } = {}) {
  const packager = { appInfo: { productFilename: 'Filo' }, executableName: 'filo' };
  const context = { electronPlatformName: sistema, appOutDir: dir, packager };
  const valore = (asar) => (impronta === 'sbagliata' ? 'a'.repeat(64) : P.improntaAsar(asar));
  if (sistema === 'win32') {
    mkdirSync(join(dir, 'resources'), { recursive: true });
    const asar = asarFinto(join(dir, 'resources', 'app.asar'));
    const risorsa = impronta === 'assente' ? ''
      : JSON.stringify([{ file: 'resources\\app.asar', alg: 'SHA256', value: valore(asar) }]);
    return { context, filo: binarioFinto(join(dir, 'Filo.exe'), { coda: Buffer.from(risorsa) }) };
  }
  if (sistema === 'darwin') {
    const app = join(dir, 'Filo.app');
    const fw = join(app, 'Contents', 'Frameworks', 'Electron Framework.framework');
    mkdirSync(fw, { recursive: true });
    mkdirSync(join(app, 'Contents', 'Resources'), { recursive: true });
    const asar = asarFinto(join(app, 'Contents', 'Resources', 'app.asar'));
    writeFileSync(join(app, 'Contents', 'Info.plist'), infoPlist(impronta === 'assente' ? null : valore(asar)));
    return { context, filo: binarioFinto(join(fw, 'Electron Framework'), { fili: 2 }) };
  }
  mkdirSync(join(dir, 'resources'), { recursive: true });
  asarFinto(join(dir, 'resources', 'app.asar'));
  const filo = binarioFinto(join(dir, 'filo'));
  chmodSync(filo, 0o755);
  return { context, filo };
}

// Ogni filo del file come stringa di nove caratteri ('0' spento, '1' acceso).
export function filiDi(file) {
  const b = readFileSync(file);
  const out = [];
  for (let i = b.indexOf(F.SENTINELLA); i !== -1; i = b.indexOf(F.SENTINELLA, i + 1)) {
    out.push(b.subarray(i + F.SENTINELLA.length + 2, i + F.SENTINELLA.length + 11).toString());
  }
  return out;
}
