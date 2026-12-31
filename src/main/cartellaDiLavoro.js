// I file passati a Filo fra gli argomenti, e la cartella da cui Filo gira. Aperto da un documento, Windows lo fa partire
// nella cartella di quel documento, dove cerca anche i programmi (e i loro pezzi) prima che altrove (#3781).
// Prove: tests/unit/programmaIntero.test.mjs.
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Il percorso intero di un argomento che è un file, o '': gli altri sono opzioni di Chromium e indirizzi.
function fileDi(argomento, cartella) {
  const s = String(argomento || '');
  if (!s || s.startsWith('-') || /^[a-z][\w+.-]*:\/\//i.test(s)) return '';
  const p = path.resolve(cartella || process.cwd(), s);
  try { return fs.statSync(p).isFile() ? p : ''; } catch (_) { return ''; }
}

// In sviluppo il secondo argomento è il punto d'ingresso di Filo stesso.
function fileDaArgv(argv, { sviluppo = !!process.defaultApp, cartella = '' } = {}) {
  return (Array.isArray(argv) ? argv : []).slice(sviluppo ? 2 : 1).map((a) => fileDi(a, cartella)).filter(Boolean);
}

// Sposta Filo nella cartella dell'utente, dopo aver reso interi i percorsi in `argv`. Solo nell'app installata: in
// sviluppo il riavvio rilegge «.» dalla cartella di lavoro.
function lascia({ impacchettato, argv = process.argv, piattaforma = process.platform, vai = (d) => process.chdir(d), casa = os.homedir() } = {}) {
  if (piattaforma !== 'win32' || !impacchettato) return false;
  for (let i = 1; i < argv.length; i += 1) argv[i] = fileDi(argv[i]) || argv[i];
  for (const d of [casa, path.dirname(process.execPath)]) {
    try { vai(d); return true; } catch (_) {}
  }
  return false;
}

module.exports = { fileDaArgv, lascia };
