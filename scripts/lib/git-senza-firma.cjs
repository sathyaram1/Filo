// L'ambiente di git per le prove. Niente firma: quella della macchina passa da un servizio esterno che, giù, appendeva la
// corsa (#2990, #2996). E la bash di Git (#1326). CommonJS: la config di Playwright lo carica come tale nei lavoratori, dove
// un .mjs reimportato dagli spec perdeva i nomi. Sentinelle: tests/unit/gitSenzaFirma.test.mjs, tests/unit/bashDiGit.test.mjs.
'use strict';

const { existsSync } = require('node:fs');
const { spawnSync } = require('node:child_process');
const { win32 } = require('node:path');

const VOCI_SENZA_FIRMA = Object.freeze([['commit.gpgsign', 'false'], ['tag.gpgsign', 'false']]);

/**
 * L'ambiente con le voci in coda alle GIT_CONFIG_*: valgono sopra ogni file di configurazione, anche quello del
 * deposito, e le voci che c'erano restano. Un GIT_CONFIG_COUNT illeggibile si lascia com'è: git lo rifiuta comunque,
 * e riscriverlo nasconderebbe il guasto. PURA.
 */
function senzaFirma(base) {
  const env = { ...(base || {}) };
  const scritto = env.GIT_CONFIG_COUNT;
  const n = scritto === undefined || scritto === '' ? 0 : Number(scritto);
  if (!Number.isInteger(n) || n < 0) return env;
  // L'ultima voce di una chiave è quella che vale; le chiavi di git non distinguono maiuscole.
  const ultime = new Map();
  for (let i = 0; i < n; i++) ultime.set(String(env[`GIT_CONFIG_KEY_${i}`]).toLowerCase(), env[`GIT_CONFIG_VALUE_${i}`]);
  let conta = n;
  for (const [k, v] of VOCI_SENZA_FIRMA) {
    if (ultime.get(k) === v) continue;
    env[`GIT_CONFIG_KEY_${conta}`] = k;
    env[`GIT_CONFIG_VALUE_${conta}`] = v;
    conta++;
  }
  env.GIT_CONFIG_COUNT = String(conta);
  return env;
}

let percorsoDiGit;
function chiediAGit() {
  if (percorsoDiGit === undefined) {
    const r = spawnSync('git', ['--exec-path'], { encoding: 'utf8', windowsHide: true, timeout: 30_000 });
    percorsoDiGit = r.status === 0 ? r.stdout.trim() : '';
  }
  return percorsoDiGit;
}

/**
 * `env` con la bash di Git davanti nel PATH. L'installazione di serie di Git per Windows ci mette solo la sua cartella
 * cmd: lì «bash» è quella di WSL, e i ganci, che Claude Code lancia con la bash di Git, non partono. Dove sta lo dice git.
 */
function conBashDiGit(env, { platform = process.platform, git = chiediAGit, esiste = existsSync } = {}) {
  const base = platform === 'win32' && git();
  if (!base) return env;
  let d = win32.normalize(base);
  while (!esiste(win32.join(d, 'bin', 'bash.exe'))) {
    if (win32.dirname(d) === d) return env;
    d = win32.dirname(d);
  }
  const bin = win32.join(d, 'bin');
  // Copiato da process.env, il PATH di Windows si chiama spesso «Path»: un secondo nome lascerebbe scegliere al sistema.
  const nome = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  const voci = String(env[nome] || '').split(';').filter(Boolean);
  return voci[0] === bin ? env : { ...env, [nome]: [bin, ...voci].join(';') };
}

module.exports = { VOCI_SENZA_FIRMA, senzaFirma, conBashDiGit };
