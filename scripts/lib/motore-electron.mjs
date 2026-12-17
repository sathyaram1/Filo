// Il binario di Electron è pronto? I controlli dell'installatore di Electron più il binario presente, in un posto solo:
// li usano ensure-electron (che lo rimette) e il lanciatore degli unit, che non lo installa mai (#1420). Nessun effetto
// all'import. Sentinella: tests/unit/motoreMancante.test.mjs.

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

// Dove Electron mette il binario dentro `dist`, per piattaforma: lo scrive in path.txt (node_modules/electron/install.js).
const BINARIO = {
  darwin: 'Electron.app/Contents/MacOS/Electron', mas: 'Electron.app/Contents/MacOS/Electron',
  linux: 'electron', freebsd: 'electron', openbsd: 'electron', win32: 'electron.exe',
};

/** Il percorso del binario dentro `dist` su `platform`. PURA. */
export const binarioPer = (platform = process.platform) => BINARIO[platform] || 'electron';

const leggi = (f) => { try { return readFileSync(f, 'utf8'); } catch (_) { return null; } };

/** La cartella del pacchetto electron che trova chi gira in `radice`, o null. */
export function cartellaDiElectron(radice) {
  try { return dirname(createRequire(join(radice, 'package.json')).resolve('electron/package.json')); } catch (_) { return null; }
}

/**
 * `{ pronto, motivo, dist, versione }` del pacchetto in `cartella`. Senza ELECTRON_OVERRIDE_DIST_PATH: versione in
 * dist uguale al pacchetto, path.txt esatto, binario presente, come ensure-electron. Con: il binario dove lo cerca
 * `require('electron')`, la versione la sceglie chi lancia. PURA salvo le letture.
 */
export function statoDelMotore({ cartella, env = process.env, platform = process.platform } = {}) {
  const versione = cartella ? (() => { try { return JSON.parse(leggi(join(cartella, 'package.json'))).version || null; } catch (_) { return null; } })() : null;
  if (!versione) return { pronto: false, motivo: 'il pacchetto electron non è installato', dist: null, versione: null };
  const percorso = leggi(join(cartella, 'path.txt'));
  const override = String(env.ELECTRON_OVERRIDE_DIST_PATH || '').trim();
  if (override) {
    const bin = join(override, percorso || 'electron');
    return existsSync(bin)
      ? { pronto: true, motivo: '', dist: override, versione }
      : { pronto: false, motivo: `ELECTRON_OVERRIDE_DIST_PATH porta a ${override}, e lì il binario non c'è`, dist: override, versione };
  }
  const dist = join(cartella, 'dist');
  const no = (motivo) => ({ pronto: false, motivo, dist, versione });
  const inDist = leggi(join(dist, 'version'));
  if (inDist === null) return no(`il binario di Electron ${versione} non è scaricato`);
  if (inDist.replace(/^v/, '') !== versione) return no(`in node_modules/electron/dist c'è Electron ${inDist.trim()}, il pacchetto è il ${versione}`);
  if (percorso !== binarioPer(platform)) return no('lo scaricamento non è finito (path.txt manca o è sbagliato)');
  if (!existsSync(join(dist, binarioPer(platform)))) return no('lo scaricamento non è finito (manca il binario)');
  return { pronto: true, motivo: '', dist, versione };
}

/** Il comando che rimette il motore; `versione` null: manca il pacchetto stesso. PURA. */
export function comandoPerIlMotore({ versione, platform = process.platform, arch = process.arch } = {}) {
  if (versione === null) return 'npm ci';
  return platform === 'linux' && arch === 'x64' ? 'node scripts/ensure-electron.mjs' : 'node node_modules/electron/install.js';
}

/** L'avviso in testa alla corsa e l'errore di una prova che apre il motore, col comando per rimetterlo. PURA. */
export function testiDelMotore(stato, opzioni = {}) {
  const comando = comandoPerIlMotore({ versione: stato.versione, ...opzioni });
  return {
    avviso: `Electron non è pronto: ${stato.motivo}. Le prove che lo aprono escono rosse con questo motivo, le altre girano;`
      + ` nessuna prova lo scarica. Rimettilo con \`${comando}\` e rilancia.`,
    perLaProva: `Questa prova apre Electron, che non è pronto: ${stato.motivo}. Rimettilo con \`${comando}\` e rilancia.`,
  };
}
