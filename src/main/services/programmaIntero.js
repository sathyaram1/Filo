// Il percorso intero di un programma avviato per nome. Su Windows un nome nudo si cerca prima nella cartella di
// lavoro (#2292): un git.exe o un powershell.exe arrivati con un archivio prenderebbero il posto di quelli veri.
// Fuori da Windows il nome resta com'è: lì la cartella di lavoro non entra nella ricerca. Sentinella: programmaIntero.test.mjs.

const fs = require('node:fs');
const path = require('node:path');

// I programmi di Windows e la loro cartella: si cercano prima lì, perché una cartella del PATH può scriverla l'utente.
const DI_SISTEMA = {
  'powershell.exe': ['System32', 'WindowsPowerShell', 'v1.0'],
  'cmd.exe': ['System32'],
  'net.exe': ['System32'],
  'reg.exe': ['System32'],
  'rundll32.exe': ['System32'],
  'taskkill.exe': ['System32'],
  'where.exe': ['System32'],
  'wsl.exe': ['System32'],
};

const unFile = (p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };

// Una voce vuota o relativa è di nuovo la cartella di lavoro.
function cartelleDelPath(env) {
  return String(env.PATH || env.Path || '').split(path.delimiter)
    .map((d) => d.trim().replace(/^"(.*)"$/, '$1')).filter((d) => d && path.isAbsolute(d));
}

// null se il programma non sta in nessuna cartella del PATH né fra quelle di sistema: chi chiama non lo avvia per nome.
function programmaIntero(nome, { env = process.env } = {}) {
  const n = String(nome || '');
  if (process.platform !== 'win32' || !n || /[\\/]/.test(n) || path.isAbsolute(n)) return n;
  const cartella = DI_SISTEMA[n.toLowerCase()];
  const radice = env.SystemRoot || env.windir;
  const diSistema = cartella && radice ? path.join(radice, ...cartella, n) : null;
  if (diSistema && unFile(diSistema)) return diSistema;
  // Come la ricerca di Windows: il nome com'è se ha un'estensione, poi .com e .exe.
  const nomi = /\.[^.]+$/.test(n) ? [n, `${n}.com`, `${n}.exe`] : [`${n}.com`, `${n}.exe`];
  for (const d of cartelleDelPath(env)) {
    for (const x of nomi) {
      const p = path.join(d, x);
      if (unFile(p)) return p;
    }
  }
  const sistema = DI_SISTEMA[n.toLowerCase()];
  const radice = env.SystemRoot || env.windir;
  return sistema && radice ? path.join(radice, ...sistema, n) : null;
}

// Come lo cerca cmd, che prova anche gli script (PATHEXT). null se nel PATH non c'è, o se il primo trovato non si sa
// aprire da qui (gli alias delle app dello Store): in quel caso sceglierne un altro cambierebbe il programma.
function programmaDiCmd(nome, { env = process.env } = {}) {
  const n = String(nome || '');
  if (!n || /[\\/:*?"<>|]/.test(n)) return null;
  const chiave = Object.keys(env).find((k) => k.toUpperCase() === 'PATHEXT');
  const estensioni = String((chiave && env[chiave]) || '.COM;.EXE;.BAT;.CMD').toLowerCase().split(';').map((e) => e.trim()).filter(Boolean);
  const nomi = [...(/\.[^.]+$/.test(n) ? [n] : []), ...estensioni.map((e) => n + e)];
  for (const d of cartelleDelPath(env)) {
    for (const x of nomi) {
      const p = path.join(d, x);
      if (unFile(p)) return p;
      try { if (!fs.lstatSync(p).isDirectory()) return null; } catch (_) {}
    }
  }
  return null;
}

module.exports = { programmaIntero, programmaDiCmd };
