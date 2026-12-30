// Il gancio che avvisa chi guarda un file dalla shell che, per Edit e Write, Claude Code vuole Read (#3054, #2188):
// ricorda subito, una volta per file e per agente, invece di lasciare il rifiuto che costa un turno. Non blocca mai e
// non decide niente. Prove: tests/unit/lettureShell.test.mjs.

import { appendFileSync, mkdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// I comandi che mostrano il contenuto di un file: dopo uno di questi viene da modificare quello che si è visto.
const VERBI_VISTA = new Set(['sed', 'head', 'tail', 'cat', 'nl', 'less', 'more', 'bat', 'grep', 'egrep', 'fgrep', 'rg', 'awk',
  'get-content', 'gc', 'type', 'select-string', 'sls']);
const GIT_VISTA = new Set(['show', 'diff', 'blame', 'log']);
// Davanti al comando vero, senza cambiarlo.
const PREFISSI = new Set(['sudo', 'command', 'exec', 'nice', 'env', 'xargs', 'time']);
const STRUMENTI_LETTURA = new Set(['Read', 'Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
// Uscite di comandi e registri: si guardano, non si modificano.
const MAI_DA_MODIFICARE = /(^|\/)(node_modules|\.git)\/|\.(log|output)$/i;
export const MAX_FILE_NEL_MESSAGGIO = 8;

/**
 * Le parole di un comando della shell, a gruppi separati da `&&`, `||`, `;`, `|`, `&` e a capo; apici rispettati.
 * In PowerShell la barra rovescia è un separatore di percorso e l'escape è l'accento grave. PURA.
 */
export function segmenti(comando, { powershell = false } = {}) {
  const escape = powershell ? '`' : '\\';
  const gruppi = [];
  let parole = [];
  let parola = '';
  let inParola = false;
  let apice = '';
  const chiudiParola = () => { if (inParola) parole.push(parola); parola = ''; inParola = false; };
  const chiudiGruppo = () => { chiudiParola(); if (parole.length) gruppi.push(parole); parole = []; };
  const s = String(comando || '');
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (apice) {
      if (c === apice) apice = '';
      // Fra doppi apici bash toglie la barra rovescia solo davanti a $ ` " \ e a capo: `cd "C:\Users\…"` di Git Bash la tiene.
      else if (c === escape && apice === '"' && i + 1 < s.length && (powershell || '$`"\\\n'.includes(s[i + 1]))) {
        if (s[i + 1] !== '\n') parola += s[i + 1];
        i += 1;
      }
      else parola += c;
      continue;
    }
    if (c === "'" || c === '"') { apice = c; inParola = true; continue; }
    if (c === escape && i + 1 < s.length) {
      if (s[i + 1] !== '\n') { parola += s[i + 1]; inParola = true; }
      i += 1;
      continue;
    }
    if (c === ' ' || c === '\t') { chiudiParola(); continue; }
    if (c === '\n' || c === ';' || c === '|' || c === '&' || c === '(' || c === ')') {
      // `2>&1` e `&>` sono una redirezione, non un separatore.
      if (c === '&' && (s[i - 1] === '>' || s[i + 1] === '>')) { parola += c; inParola = true; continue; }
      chiudiGruppo();
      continue;
    }
    parola += c;
    inParola = true;
  }
  chiudiGruppo();
  return gruppi;
}

const reale = (p) => { try { return realpathSync(p); } catch (_) { return path.resolve(p); } };
const eFile = (p) => { try { return statSync(p).isFile(); } catch (_) { return false; } };
const espandi = (p) => (p === '~' ? homedir() : p.startsWith('~/') ? path.join(homedir(), p.slice(2)) : p);

/** L'intervallo che uno script di sed o un head mostrano, { offset, limit } o null. PURA. */
export function intervallo(verbo, parole) {
  if (verbo === 'sed') {
    for (const p of parole) {
      const m = /^(\d+)(?:,(\d+))?p$/.exec(p);
      if (m) {
        const a = Number(m[1]);
        const b = m[2] ? Number(m[2]) : a;
        return b >= a && a > 0 ? { offset: a, limit: b - a + 1 } : null;
      }
    }
    return null;
  }
  if (verbo === 'head') {
    if (parole.some((p) => /^-c|^--bytes/.test(p))) return null;
    for (let i = 0; i < parole.length; i += 1) {
      const m = /^-(?:n)?(\d+)$/.exec(parole[i]) || /^--lines=(\d+)$/.exec(parole[i]);
      if (m) return { offset: 1, limit: Number(m[1]) };
      if ((parole[i] === '-n' || parole[i] === '--lines') && /^\d+$/.test(parole[i + 1] || '')) return { offset: 1, limit: Number(parole[i + 1]) };
    }
    return { offset: 1, limit: 10 };
  }
  return null;
}

/**
 * I file che il comando mostra, risolti dalla cartella `cwd` e dai `cd` del comando stesso:
 * [{ file, intervallo }], senza doppioni. Legge il disco solo per sapere se un argomento è un file.
 */
export function fileVisti(comando, cwd, { powershell = false } = {}) {
  let dove = cwd || process.cwd();
  const visti = new Map();
  for (const gruppo of segmenti(comando, { powershell })) {
    let parole = gruppo.filter((p) => !/^\d*[<>]/.test(p));
    while (parole.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(parole[0]) || PREFISSI.has(parole[0]))) parole = parole.slice(1);
    if (parole[0] === 'timeout') parole = parole.slice(1).filter((p, i) => !(i === 0 && /^\d/.test(p)));
    if (!parole.length) continue;
    const verbo = path.basename(parole[0]).toLowerCase().replace(/\.exe$/, '');
    if (verbo === 'cd' || verbo === 'pushd' || verbo === 'set-location') {
      const meta = parole.slice(1).find((p) => !p.startsWith('-'));
      dove = path.resolve(dove, espandi(meta || homedir()));
      continue;
    }
    let argomenti = parole.slice(1);
    if (verbo === 'git') {
      const c = argomenti.indexOf('-C');
      if (c >= 0 && argomenti[c + 1]) dove = path.resolve(dove, espandi(argomenti[c + 1]));
      const sotto = argomenti.find((p, i) => !p.startsWith('-') && argomenti[i - 1] !== '-C');
      if (!GIT_VISTA.has(sotto)) continue;
      // `git show <rev>:<percorso>`: la copia di un'altra versione, ma l'Edit che segue cade sul file della cartella.
      argomenti = argomenti.map((p) => (/^(?![A-Za-z]:[\\/])[^:\s-][^:\s]*:./.test(p) ? p.slice(p.indexOf(':') + 1) : p));
    } else if (!VERBI_VISTA.has(verbo)) continue;
    if (verbo === 'sed' && argomenti.some((p) => /^-i|^--in-place/.test(p))) continue;
    const range = intervallo(verbo, argomenti);
    for (const p of argomenti) {
      if (!p || p.startsWith('-')) continue;
      const assoluto = path.resolve(dove, espandi(p));
      if (!eFile(assoluto)) continue;
      const file = reale(assoluto).split(path.sep).join('/');
      if (MAI_DA_MODIFICARE.test(file) || visti.has(file)) continue;
      visti.set(file, { file, intervallo: range });
    }
  }
  return [...visti.values()];
}

/** Il file del registro di questo agente in questa sessione, o '' senza session_id. */
export function fileRegistro(input, base = path.join(tmpdir(), 'filo-letture-shell')) {
  const sessione = String((input && input.session_id) || '');
  if (!sessione) return '';
  const chi = createHash('sha256').update(`${sessione}\u0000${String((input && input.agent_id) || '')}`).digest('hex').slice(0, 24);
  return path.join(base, `${chi}.txt`);
}

/** { letti, avvisati } dal registro: una riga `L <file>` per ogni lettura o scrittura riuscita, `A <file>` per un avviso. */
export function leggiRegistro(file) {
  const letti = new Set();
  const avvisati = new Set();
  let testo = '';
  try { testo = readFileSync(file, 'utf8'); } catch (_) { return { letti, avvisati }; }
  for (const riga of testo.split('\n')) {
    if (riga.startsWith('L ')) letti.add(riga.slice(2));
    else if (riga.startsWith('A ')) avvisati.add(riga.slice(2));
  }
  return { letti, avvisati };
}

// Righe brevi e in append: due ganci della stessa risposta che scrivono insieme non si cancellano a vicenda.
function annota(file, righe) {
  if (!file || !righe.length) return;
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    appendFileSync(file, righe.map((r) => `${r}\n`).join(''), 'utf8');
  } catch (_) { /* un registro che non si scrive costa al più un avviso ripetuto */ }
}

/** Il testo dell'avviso per i file visti, '' se non ce ne sono. PURA. */
export function avviso(visti) {
  if (!visti.length) return '';
  const riga = (v) => `${v.file}${v.intervallo ? ` (Read: offset ${v.intervallo.offset}, limit ${v.intervallo.limit})` : ''}`;
  const mostrati = visti.slice(0, MAX_FILE_NEL_MESSAGGIO).map(riga);
  const altri = visti.length - mostrati.length;
  const coda = altri > 0 ? `\n…e altri ${altri} file visti nello stesso comando.` : '';
  const testa = visti.length === 1
    ? 'Visto solo dalla shell, che per Edit e Write non conta come lettura: se lo modifichi, prima Read'
    : 'Visti solo dalla shell, che per Edit e Write non conta come lettura: se ne modifichi uno, prima Read';
  return `${testa} sull'intervallo da cambiare (offset e limit), o il rifiuto costa un turno.\n${mostrati.join('\n')}${coda}`;
}

/** L'uscita del gancio per un evento PostToolUse: { uscita } da stampare (o null) e le righe da annotare. Legge il disco. */
export function gancio(input, { registro = fileRegistro(input) } = {}) {
  const nome = String((input && input.tool_name) || '');
  const ti = (input && input.tool_input) || {};
  if (STRUMENTI_LETTURA.has(nome)) {
    const p = ti.file_path || ti.notebook_path;
    if (typeof p !== 'string' || !p) return { uscita: null, righe: [] };
    const file = reale(path.resolve(input.cwd || process.cwd(), p)).split(path.sep).join('/');
    return { uscita: null, righe: [`L ${file}`] };
  }
  if ((nome !== 'Bash' && nome !== 'PowerShell') || typeof ti.command !== 'string') return { uscita: null, righe: [] };
  const { letti, avvisati } = registro ? leggiRegistro(registro) : { letti: new Set(), avvisati: new Set() };
  const nuovi = fileVisti(ti.command, input.cwd, { powershell: nome === 'PowerShell' }).filter((v) => !letti.has(v.file) && !avvisati.has(v.file));
  const testo = avviso(nuovi);
  if (!testo) return { uscita: null, righe: [] };
  return {
    uscita: { hookSpecificOutput: { hookEventName: 'PostToolUse', additionalContext: testo } },
    righe: nuovi.map((v) => `A ${v.file}`),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let s = '';
  process.stdin.on('data', (d) => { s += d; });
  process.stdin.on('end', () => {
    try {
      const input = JSON.parse(s || '{}');
      if (input.hook_event_name && input.hook_event_name !== 'PostToolUse') return;
      const registro = fileRegistro(input);
      const { uscita, righe } = gancio(input, { registro });
      annota(registro, righe);
      if (uscita) process.stdout.write(JSON.stringify(uscita));
    } catch (_) { /* un gancio guasto non ferma il lavoro */ }
  });
}
