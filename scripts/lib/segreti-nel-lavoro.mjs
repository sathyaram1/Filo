// Riconosce un segreto in ciò che un salvataggio o una spinta porterebbe nel repo, che è pubblico: il biglietto di una
// sessione e le chiavi di accesso. Le forme stanno in src/shared/formeChiave.js; qui niente tocca git o i file.
// Sentinella: tests/unit/segretiNelSalvataggio.test.mjs.

import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { haFormaDiBigliettoVero, leggiMarcatoreBiglietto, readTicket } from './routine-ticket.mjs';
import { ENV_FILE, cartellaBiglietti, leggiFile, radiceCondivisa } from './biglietto-file.mjs';

/**
 * Il filtro (grep -E) che decide se vale la pena di accendere node: largo, prende ogni biglietto e ogni forma di chiave.
 * L'hook di salvataggio ne ha una copia, perché bash non può leggerla da qui senza node: la sentinella le confronta.
 */
export const FORSE_SEGRETI = '[A-Za-z0-9_-]{32,}|(sk-|sk_|pk_|rk_|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|glpat-|tvly-|eyJ|[0-9]{8}:AA)[A-Za-z0-9_-]{10}|(M[CEHI][A-Za-z0-9+/]{4}|b3Blbn)[A-Za-z0-9+/]{14}|PRIVATE KEY|Private-Lines';

const git = (root, args) => execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
  cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
});
const DIFF = ['-U0', '--text', '--no-color', '--no-ext-diff', '--no-textconv'];

// Solo le righe aggiunte (in una fusione i segni sono uno per genitore): un file si può correggere anche se portava già
// una chiave finta. I NUL via: un file UTF-16 (l'uscita rediretta da PowerShell 5.1) si legge come gli altri.
const aggiunte = (diff) => diff.replace(/\u0000/g, '').split('\n').filter((r) => /^ *\+/.test(r))
  .map((r) => r.replace(/^[ +]*\+/, '')).join('\n');

/** I biglietti che si conoscono da `root`: del giro in corso (cartella, clone, checkout principale) e delle sessioni locali. */
export function bigliettiNoti(root, env = process.env) {
  const t = [readTicket(root, { env })];
  for (const dove of [root, env.CLAUDE_PROJECT_DIR]) if (dove) t.push((leggiMarcatoreBiglietto(dove) || {}).ticket);
  if (env[ENV_FILE]) t.push((leggiFile(env[ENV_FILE]) || {}).ticket);
  try {
    const dir = cartellaBiglietti(radiceCondivisa(root) || root);
    for (const f of readdirSync(dir)) if (f.endsWith('.json')) t.push((leggiFile(join(dir, f)) || {}).ticket);
  } catch (_) { /* nessuna sessione locale */ }
  return [...new Set(t.filter(haFormaDiBigliettoVero))];
}

const PAROLE_FINTE = /fint[aoe]|prova|esempio|segret|chiave|fake|example|dummy|test|token|(.)\1{5}/i;
// Una chiave privata e un JWT sono lunghi: una parola corta, o una fila di A, ci capita per caso anche in uno vero.
const LUNGA = /^(?:-----|Private-Lines|M[CEHI]|b3Bl|eyJ)/;
const PAROLE_NELLA_LUNGA = /finta|prova|example/;
// Più corta di qualunque vera di quel tipo: le prove ne scrivono tante, e un segnaposto non è un segreto.
const TROPPO_CORTA = /^(?:sk-(?:or-v1-|ant-api\d\d-|proj-)?.{0,31}|AIza.{0,34})$/;
const FILE_CHIARE = ['0123456789abcdefghijklmnopqrstuvwxyz', '1234567890'];

// Caricato quando serve, non in testa: rotto a metà modifica, il biglietto si cerca lo stesso.
const elencoForme = () => {
  if (!globalThis.SN_FORME_CHIAVE) createRequire(import.meta.url)('../../src/shared/formeChiave.js');
  return globalThis.SN_FORME_CHIAVE;
};

/** Una chiave scritta per una prova: lo dicono una parola, sei caratteri in fila o la misura. Una vera ci cade 1 volta su migliaia. PURA. */
export function chiaveFinta(valore) {
  const v = String(valore);
  if (LUNGA.test(v) ? PAROLE_NELLA_LUNGA.test(v) : TROPPO_CORTA.test(v) || /^[a-z]+(-[a-z]+)+$/.test(v)) return true;
  // Il prefisso è di tutte le chiavi di quel tipo, vere comprese: il «test» di sk_test_ non dice che è finta.
  const proprio = LUNGA.test(v) ? v : v.replace(elencoForme().PREFISSO_FISSO, '');
  if (!LUNGA.test(v) && PAROLE_FINTE.test(proprio)) return true;
  const min = proprio.toLowerCase();
  for (const fila of FILE_CHIARE) for (let i = 0; i + 6 <= fila.length; i++) if (min.includes(fila.slice(i, i + 6))) return true;
  return false;
}

// L'intestazione di una chiave privata da sola è codice che la cerca: conta col corpo dietro.
const INTESTAZIONE = `-----BEGIN ${'PRIVATE'} KEY-----`;
const SENZA_CORPO = /^(?:-----|Private-Lines)(?![^]*[A-Za-z0-9+/]{40})/;
let forme = null;
/** Le forme cercate, di guardianoStatico.js e nomiDiChiave.js; un'eccezione se uno dei due non si legge. */
export function formeChiave() {
  if (!forme) {
    const G = guardiano();
    if (!globalThis.SN_NOMI_DI_CHIAVE) createRequire(import.meta.url)('../../src/shared/nomiDiChiave.js');
    const N = globalThis.SN_NOMI_DI_CHIAVE;
    forme = [...G.FORME_CHIAVE.filter((re) => !re.test(INTESTAZIONE)), N.CORPO_PEM, N.CORPO_PUTTY, N.TOKEN_TELEGRAM].map((re) => new RegExp(re.source, 'g'));
  }
  return forme;
}

/** Il controllo non ha potuto guardare tutto (un suo file rotto a metà modifica): il ramo aspetta, e il messaggio dice perché. */
export class ControlloRotto extends Error {}

/**
 * I segreti di un testo: [{ valore, cosa }]. `cosa` si può mostrare: nomina il tipo, mai il valore. Una chiave già
 * pubblica (`giaPubblica`) o scritta per una prova non conta; un biglietto conta sempre. PURA.
 */
export function segretiNelTesto(testo, { biglietti = [], giaPubblica = () => false, forme: cercate = formeChiave() } = {}) {
  const t = String(testo || '');
  const trovati = biglietti.filter((b) => t.includes(b)).map((valore) => ({ valore, cosa: 'il biglietto di una sessione' }));
  for (const re of cercate) {
    for (const [valore] of t.matchAll(re)) {
      if (SENZA_CORPO.test(valore) || chiaveFinta(valore) || trovati.some((x) => x.valore === valore) || giaPubblica(valore)) continue;
      const pem = LUNGA.test(valore) && !valore.startsWith('eyJ');
      trovati.push({ valore, cosa: pem ? 'una chiave privata' : `una chiave di accesso (comincia per ${valore.slice(0, 5)})` });
    }
  }
  return trovati;
}

function regole(root) {
  const viste = new Map();
  // Di una chiave su più righe si cerca la riga più lunga: grep leggerebbe ogni riga come una ricerca a sé.
  const giaPubblica = (valore) => {
    const riga = valore.split(/\r?\n|\\[rn]/).sort((a, b) => b.length - a.length)[0];
    if (!viste.has(riga)) {
      let c = false;
      try { git(root, ['grep', '-qF', '-e', riga, 'refs/remotes/origin/main']); c = true; } catch (_) { /* non c'è */ }
      viste.set(riga, c);
    }
    return viste.get(riga);
  };
  // Il biglietto è un testo noto: si cerca anche quando le forme delle chiavi non si leggono.
  const r = { biglietti: bigliettiNoti(root), giaPubblica, forme: [], rotto: '' };
  try { r.forme = formeChiave(); } catch (e) {
    // Di un errore di scrittura node mette file e riga in testa allo stack: può essere un modulo che quello carica.
    const [, dove] = /^(?:file:)?.*?([^/\\]+:\d+)\r?\n/.exec(String(e.stack || '')) || [];
    r.rotto = `il controllo dei segreti non legge le forme delle chiavi in src/shared/guardianoStatico.js (${String(e.message).split('\n')[0]}${dove ? `, ${dove}` : ''}). `
      + 'Rimesso a posto quel file, il ramo parte al salvataggio dopo';
  }
  return r;
}
const oRotto = (r, trovati) => {
  if (r.rotto && !trovati.length) throw new ControlloRotto(r.rotto);
  return trovati;
};

const nomi = (root, comando) => [...new Set(git(root, [...comando, '--name-only', '-z', '--diff-filter=d']).split('\0').map((f) => f.replace(/^\n+/, '')).filter(Boolean))];

// Il diff si legge intero una volta; file per file solo quando c'è qualcosa da attribuire. Il nome si guarda a parte: di un
// file vuoto il diff non ha righe aggiunte.
function nelDiff(root, comando, r) {
  const file = nomi(root, comando);
  if (!segretiNelTesto([...file, aggiunte(git(root, [...comando, ...DIFF]))].join('\n'), r).length) return [];
  return file.flatMap((f) => segretiNelTesto(`${f}\n${aggiunte(git(root, [...comando, ...DIFF, '--', `:(top,literal)${f}`]))}`, r)
    .map((s) => ({ file: f, ...s })));
}

/** I file in scena che porterebbero un segreto: [{ file, cosa, valore }]. Come le due qui sotto, può lanciare ControlloRotto. */
export function segretiInScena(root) {
  const r = regole(root);
  return oRotto(r, nelDiff(root, ['diff', '--cached'], r));
}

/** Quello che da `da` a `a` resta scritto, senza i passi di mezzo: dice se un segreto entrato nei commit è ancora nei file. */
export function segretiFra(root, da, a = 'HEAD') {
  const r = regole(root);
  return oRotto(r, nelDiff(root, ['diff', da, a], r));
}

/**
 * I segreti nei commit che spedire `rif` porterebbe su origin, dal più vecchio: [{ commit, file, cosa, valore }]. `file`
 * vuoto: sta nel messaggio del commit.
 */
export function segretiDaSpedire(root, rif = 'HEAD', { giaLa = ['--remotes=origin'] } = {}) {
  const commit = git(root, ['rev-list', '--reverse', '--topo-order', rif, '--not', ...giaLa]).split('\n').filter(Boolean);
  if (!commit.length) return [];
  const r = regole(root);
  const tutti = (args) => git(root, ['log', ...args, rif, '--not', ...giaLa]);
  const testi = [tutti(['--format=', '--cc', '--name-only', '--diff-filter=d']), aggiunte(tutti(['--format=', '--cc', ...DIFF])), tutti(['--format=%B'])];
  if (!testi.some((t) => segretiNelTesto(t, r).length)) return oRotto(r, []);
  return commit.flatMap((c) => [
    ...segretiNelTesto(git(root, ['log', '-1', '--format=%B', c]), r).map((s) => ({ commit: c, file: '', ...s })),
    ...nelDiff(root, ['log', '-1', '--format=', '--cc', c], r).map((s) => ({ commit: c, ...s })),
  ]);
}

/** Cosa fare di un segreto trovato in un file: le stesse parole da ogni strada. PURA. */
export const RIMEDIO_SEGRETO = 'Nel file metti al suo posto un valore finto (una chiave finta si riconosce da una parola come «finta» o «prova», o da una fila come 0123456789) composto a pezzi, perché scritta intera il cancello di fusione rifiuta anche una finta, o sposta il file fuori dal repo';

/** «a.mjs (il biglietto di una sessione), b.md (…)», mai il valore, nemmeno quando sta nel nome del file. PURA. */
export function elencoSegreti(trovati) {
  return [...new Set(trovati.map((s) => (s.file && s.file.includes(s.valore)
    ? `${trovati.reduce((n, x) => n.replaceAll(x.valore, '…'), s.file)} (${s.cosa}, nel nome del file)`
    : `${s.file || 'il messaggio di un commit'} (${s.cosa})`)))].join(', ');
}
