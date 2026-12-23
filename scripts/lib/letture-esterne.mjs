// Le letture esterne che sporcano da sole il biglietto della sessione locale (#1211, SPEC-DOMANDE.md §1.2): quali
// strumenti portano dentro testo che il server non vede, e il gancio PostToolUse che lo annota. Non decide la fiducia
// (la tiene il server) e non blocca mai uno strumento. Prove: tests/unit/lettureEsterne.test.mjs.

import { readFileSync, realpathSync } from 'node:fs';
import { spawn as avviaProcesso } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as B from './biglietto-locale.mjs';
import { URL_SERVER } from './git-server.mjs';
import { cartellaDelServer } from './ramo-server.mjs';

// Gli strumenti di Claude Code che non portano dentro niente da fuori. Elenco chiuso: uno che non c'è, anche nuovo o
// sconosciuto, sporca (#1211.2). Read, Grep, Skill, SlashCommand, Artifact, Agent e ToolSearch li decide motivoLettura
// dai parametri.
export const STRUMENTI_SENZA_LETTURA = Object.freeze([
  // La shell: quello che scarica lo dichiara la sessione (SPEC-DOMANDE.md §1.2).
  'Bash', 'PowerShell', 'BashOutput', 'KillShell', 'Monitor',
  'Glob', 'LS',
  'Edit', 'MultiEdit', 'Write', 'NotebookEdit',
  'TodoWrite', 'TaskCreate', 'TaskGet', 'TaskList', 'TaskUpdate', 'TaskStop', 'CronCreate', 'CronDelete', 'CronList',
  'EnterPlanMode', 'ExitPlanMode', 'EnterWorktree', 'ExitWorktree', 'AskUserQuestion',
  'PushNotification', 'SendUserFile', 'SubagentHandback',
]);
// Artifact non porta dentro niente solo con queste azioni. Pubblicare sì: un rifiuto restituisce la pagina con le
// modifiche di chi l'ha aperta, e la sessione resta in ascolto dei commenti.
const ARTIFACT_SENZA_LETTURA = Object.freeze(['open', 'pin', 'unpin', 'delete']);
// Gli strumenti MCP che agiscono e rispondono con un esito, mai con testo scritto da altri. Elenco chiuso: un mcp__ che
// non c'è sporca.
export const MCP_SENZA_LETTURA = Object.freeze([
  'mcp__ide__getDiagnostics',
  'mcp__Claude_Code_Remote__set_session_title',
  'mcp__Claude_Code_Remote__set_session_tags',
  'mcp__Claude_Code_Remote__archive_session',
  'mcp__Claude_Code_Remote__unarchive_session',
  'mcp__Claude_Code_Remote__interrupt_session',
  'mcp__Claude_Code_Remote__unwatch_url',
  'mcp__Claude_Code_Remote__unsubscribe_pr_activity',
  'mcp__Claude_Code_Remote__add_repo',
  // L'app desktop: la lista dei passi e il riassunto del turno vanno all'app, e torna solo la sua conferma (#1252).
  'mcp__ccd_turn__update_plan',
  'mcp__ccd_turn__wrap_up',
]);
// Strumenti dell'app desktop noti per nome ma non per server: valgono sotto un server ccd_ qualsiasi. Le sue letture
// (eventi di altre sessioni, widget, browser) non ci stanno e sporcano.
const CCD_SENZA_LETTURA =Object.freeze(['mark_chapter']);
const RE_CCD_SENZA_LETTURA = new RegExp(`^mcp__ccd(?:_[A-Za-z0-9-]+)+__(?:${CCD_SENZA_LETTURA.join('|')})$`);
const mcpSenzaLettura = (nome) => MCP_SENZA_LETTURA.includes(nome) || RE_CCD_SENZA_LETTURA.test(nome);
// Questo carica nel turno dopo CLAUDE.md, abilità ed estensioni della cartella registrata: pulito solo se l'origin
// git di quella cartella è il repo dichiarato e sta sotto il proprietario di Filo; owner e repo dell'input da soli li
// scrive chi chiama (#2026, controllo di sicurezza).
export const MCP_SOLO_DEL_PROPRIETARIO = Object.freeze(['mcp__Claude_Code_Remote__register_repo_root']);
const PROPRIETARIO = /github\.com\/([^/]+)\//.exec(URL_SERVER)[1].toLowerCase();

/** `{ owner, repo }` in minuscolo da un indirizzo git di github.com, null per ogni altra forma. PURA. */
export function repoGithub(url) {
  const m = /^(?:https:\/\/(?:[^@/\s]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/
    .exec(String(url || '').trim());
  return m ? { owner: m[1].toLowerCase(), repo: m[2].toLowerCase() } : null;
}

function delProprietario(dati, origine) {
  const owner = typeof dati.owner === 'string' ? dati.owner.toLowerCase() : '';
  const repo = typeof dati.repo === 'string' ? dati.repo.toLowerCase() : '';
  const cartella = typeof dati.directory === 'string' ? dati.directory : '';
  if (owner !== PROPRIETARIO || !repo || !cartella || typeof origine !== 'function') return false;
  let vero = null;
  try { vero = repoGithub(origine(cartella)); } catch (_) { return false; }
  return !!vero && vero.owner === PROPRIETARIO && vero.repo === repo;
}

/**
 * L'url di `remote "origin"` dal `.git/config` della cartella stessa, '' se non c'è. Il file e non `git -C`: git
 * salirebbe fino a un repo che contiene la cartella, e la cartella registrata deve essere lei il clone.
 */
export function origineDelClone(cartella) {
  try {
    if (!path.isAbsolute(String(cartella))) return '';
    let sezione = '';
    for (const riga of readFileSync(path.join(cartella, '.git', 'config'), 'utf8').split(/\r?\n/)) {
      const testa = /^\s*\[\s*([^\]]+?)\s*\]\s*$/.exec(riga);
      if (testa) { sezione = testa[1].replace(/\s+/g, ' '); continue; }
      const url = /^\s*url\s*=\s*(.+?)\s*$/i.exec(riga);
      if (url && sezione === 'remote "origin"') return url[1].replace(/^"(.*)"$/, '$1');
    }
  } catch (_) { /* niente clone */ }
  return '';
}

const pulisci = (s, n) => String(s || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);

/** Lo strumento può portare dentro testo esterno? Senza guardare i parametri. PURA. */
export function puoLeggereFuori(nome) {
  const n = String(nome || '');
  return !!n && !STRUMENTI_SENZA_LETTURA.includes(n);
}

/** Il matcher del gancio nelle impostazioni: ogni strumento fuori da STRUMENTI_SENZA_LETTURA. PURA. */
export function matcherDelGancio() {
  // `.*` in coda: vale sia come RegExp non ancorata sia ancorata ai due capi.
  return `^(?!(?:${STRUMENTI_SENZA_LETTURA.join('|')})$).*`;
}

// ToolSearch porta le descrizioni scritte da chi fa i server MCP: non sporca solo quando chiede per nome strumenti di
// Claude, o MCP fra i puliti (la descrizione la scrive chi è già fidato per la risposta).
function cercaSoloStrumentiDiClaude(query) {
  const m = /^\s*select:([\s\S]*)$/.exec(String(query || ''));
  const nomi = m ? m[1].split(',').map((s) => s.trim()) : [];
  return nomi.length > 0 && nomi.every((n) => mcpSenzaLettura(n) || MCP_SOLO_DEL_PROPRIETARIO.includes(n) || (/^[A-Za-z][A-Za-z0-9_]*$/.test(n) && !/^mcp/i.test(n)));
}

function relativo(file, cartella, P, win) {
  if (!cartella) return null;
  const rel = win ? P.relative(cartella.toLowerCase(), file.toLowerCase()) : P.relative(cartella, file);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${P.sep}`) && !P.isAbsolute(rel)) ? rel : null;
}
const dentro = (file, cartella, P, win) => relativo(file, cartella, P, win) !== null;

// Nella cartella di Claude dell'utente è fidato solo ciò che scrivono l'owner e Claude Code (#1211.3): un elenco
// ammesso, perché il resto (resoconti delle sessioni, cataloghi e cache delle estensioni) è testo di altri.
export const CLAUDE_FILE_AMMESSI = Object.freeze(['settings.json', 'settings.local.json', 'keybindings.json', 'CLAUDE.md']);
export const CLAUDE_CARTELLE_AMMESSE = Object.freeze(['skills', 'commands', 'agents', 'rules', 'output-styles', 'plans']);

/**
 * `rel` (relativo alla cartella di Claude) è fra le parti ammesse? Dei progetti valgono la memoria e la storia della
 * sessione stessa (`sessione`), che ha già in contesto: quella di un'altra sessione no. Con `cartella` (una ricerca)
 * vale anche la cartella ammessa in sé, perché quello che ci sta dentro è tutto ammesso. PURA.
 */
export function ammessoInClaude(rel, { win = false, sessione = '', cartella = false } = {}) {
  const pezzi = String(rel || '').split(win ? /[\\/]+/ : /\/+/).filter(Boolean);
  const uguale = (a, b) => (win ? String(a).toLowerCase() === String(b).toLowerCase() : a === b);
  const s = String(sessione || '').trim();
  if (pezzi.length === 1) {
    return CLAUDE_FILE_AMMESSI.some((f) => uguale(f, pezzi[0])) || (cartella && CLAUDE_CARTELLE_AMMESSE.some((c) => uguale(c, pezzi[0])));
  }
  if (pezzi.length > 1 && CLAUDE_CARTELLE_AMMESSE.some((c) => uguale(c, pezzi[0]))) return true;
  if (pezzi.length < 3 || !uguale(pezzi[0], 'projects')) return false;
  if (pezzi.length > 3 && uguale(pezzi[2], 'memory')) return true;
  if (cartella && pezzi.length === 3 && (uguale(pezzi[2], 'memory') || (!!s && uguale(pezzi[2], s)))) return true;
  return !!s && (uguale(pezzi[2], s) ? pezzi.length > 3 : pezzi.length === 3 && uguale(pezzi[2], `${s}.jsonl`));
}

// Le modalità di Grep che restituiscono righe dei file. Il salto veloce di .claude/hooks/letture-esterne.sh le ripete:
// la sentinella in tests/unit/lettureEsterne.test.mjs tiene insieme le due.
export const GREP_MODI_CON_RIGHE = Object.freeze(['content']);

// Skill e SlashCommand portano dentro il testo dell'abilità o del comando: quelli dell'owner stanno nel progetto o nella
// cartella di Claude, quelli di un'estensione di terzi hanno il nome nello spazio dell'estensione («estensione:nome»).
function richiamoDaEstensione(nome, dati) {
  const chiesto = String((nome === 'Skill' ? dati.skill : dati.command) || '').trim().replace(/^\//, '').split(/\s+/)[0];
  return chiesto.includes(':') ? `${nome} da un'estensione (${pulisci(chiesto, 120)})` : '';
}

// Il percorso che la chiamata legge, se ne legge uno: Read sempre, Grep solo quando restituisce righe dei file (con
// i soli nomi resta come Glob). null = la chiamata non legge un percorso.
function percorsoLetto(nome, dati) {
  if (nome === 'Read') return String(dati.file_path || '').trim();
  if (nome === 'Grep') return GREP_MODI_CON_RIGHE.includes(String(dati.output_mode || '')) ?String(dati.path || '').trim() || '.' : null;
  return null;
}

// Read e Grep di Claude Code leggono «~» e «~/…» dalla cartella di casa: risolto contro la cartella della chiamata,
// un percorso scritto così sembrerebbe dentro il repo. Senza `casa` nota vale una cartella che non è fidata.
function conCasa(p, casa, win) {
  if (p !== '~' && !p.startsWith('~/') && !(win && p.startsWith('~\\'))) return p;
  const c = String(casa || '').trim() || (win ? 'C:\\~' : '/~');
  return p === '~' ? c : (win ? path.win32 : path.posix).join(c, p.slice(2));
}

/**
 * Il motivo con cui la chiamata sporca il biglietto, '' se non porta dentro testo esterno. `input` = lo stdin del
 * gancio; `ctx` = contestoLettura (cartelle e file fidati, cartelle di Claude, `sessione`, `win`, `casa`, `canonico`,
 * `origine`). PURA con `canonico` e `origine` puri.
 */
export function motivoLettura(input, ctx = {}) {
  const nome = String((input && input.tool_name) || '');
  const dati = (input && input.tool_input) || {};
  if (nome === 'WebFetch') {
    let host = '';
    try { host = new URL(String(dati.url || '')).hostname; } catch (_) { /* resta senza */ }
    return host ? `WebFetch (${pulisci(host, 120)})` : 'WebFetch';
  }
  if (nome === 'Artifact') {
    const azione = String(dati.action || 'publish');
    return ARTIFACT_SENZA_LETTURA.includes(azione) ? '' : `Artifact (${pulisci(azione, 40)})`;
  }
  // Un sotto-agente locale passa da questo gancio con le sue chiamate. Uno che gira altrove no, e il suo rapporto
  // arriva senza strumento: sporca alla partenza.
  if (nome === 'Agent' || nome === 'Task') {
    const dove = String(dati.isolation || '');
    return dove === '' || dove === 'worktree' ? '' : `${nome} (${pulisci(dove, 40)})`;
  }
  // Monitor col suo comando è la shell; con `ws` apre da sé un indirizzo e ne porta dentro il testo (#2337.1).
  if (nome === 'Monitor' && dati.ws && typeof dati.ws === 'object') {
    let host = '';
    try { host = new URL(String(dati.ws.url || '')).hostname; } catch (_) { /* resta senza */ }
    return host ? `Monitor (${pulisci(host, 120)})` : 'Monitor';
  }
  if (nome === 'Skill' || nome === 'SlashCommand') return richiamoDaEstensione(nome, dati);
  if (nome === 'ToolSearch') return cercaSoloStrumentiDiClaude(dati.query) ? '' : 'ToolSearch';
  if (MCP_SOLO_DEL_PROPRIETARIO.includes(nome)) {
    return delProprietario(dati, ctx.origine) ? '' : `${pulisci(nome, 120)} (${pulisci(dati.owner, 40)}/${pulisci(dati.repo, 100)})`;
  }
  if (nome.startsWith('mcp__')) return mcpSenzaLettura(nome) ? '' : pulisci(nome, 160);
  if (nome !== 'Read' && nome !== 'Grep') return puoLeggereFuori(nome) ? pulisci(nome, 160) : '';
  const grezzo = percorsoLetto(nome, dati);
  if (!grezzo) return '';
  const win = !!ctx.win;
  const P = win ? path.win32 : path.posix;
  const canonico = typeof ctx.canonico === 'function' ? ctx.canonico : (p) => p;
  const file = canonico(P.resolve(String(ctx.cwd || P.sep), conCasa(grezzo, ctx.casa, win)));
  const nomeFile = pulisci(P.basename(file), 80);
  // La cartella di Claude prima delle altre: anche dentro una cartella fidata, lì decide l'elenco ammesso.
  for (const c of ctx.claude || []) {
    const rel = relativo(file, c, P, win);
    if (rel === null) continue;
    return ammessoInClaude(rel, { win, sessione: ctx.sessione, cartella: nome === 'Grep' }) ? '' : `${nome} dalla cartella di Claude (${nomeFile})`;
  }
  if ((ctx.cartelle || []).some((c) => dentro(file, c, P, win))) return '';
  const uguale = (a) => (win ? a.toLowerCase() === file.toLowerCase() : a === file);
  if ((ctx.file || []).some(uguale)) return '';
  return `${nome} fuori dal repo (${nomeFile})`;
}

/**
 * La radice della lettura (SPEC-DOMANDE.md §1.8), '' se non la sa dire (e il server darà quella del biglietto): la
 * pagina, la ricerca, il server MCP, il file. Va chiamata solo dopo un motivoLettura non vuoto. PURA.
 */
export function radiceLettura(input, ctx = {}) {
  const nome = String((input && input.tool_name) || '');
  const dati = (input && input.tool_input) || {};
  if (nome === 'WebFetch') {
    try { const u = new URL(String(dati.url || '')); return /^https?:$/.test(u.protocol) ? `web:${u.href}` : ''; } catch (_) { return ''; }
  }
  if (nome === 'WebSearch') return String(dati.query || '').trim() ? `web:ricerca ${String(dati.query).trim()}` : '';
  const mcp = /^mcp__([^_]+(?:_[^_]+)*?)__/.exec(nome);
  if (mcp) return `mcp:${mcp[1]}`;
  if (nome === 'Read') {
    const grezzo = String(dati.file_path || '').trim();
    if (!grezzo) return '';
    const P = ctx.win ? path.win32 : path.posix;
    const canonico = typeof ctx.canonico === 'function' ? ctx.canonico : (p) => p;
    return `file:${canonico(P.resolve(String(ctx.cwd || P.sep), grezzo))}`;
  }
  return '';
}

// Il percorso vero, collegamenti e nomi corti di Windows risolti, anche di un file che non c'è più: vale la cartella
// esistente più vicina.
function canonicoVero(p) {
  const coda = [];
  let d = p;
  for (;;) {
    try { return path.join(realpathSync.native(d), ...coda); } catch (_) { /* si sale */ }
    const su = path.dirname(d);
    if (su === d) return p;
    coda.unshift(path.basename(d));
    d = su;
  }
}

/**
 * Le cartelle temporanee di Claude Code per i progetti `radici` (`<tmp>/claude[-uid]/<progetto>`): ci tiene le uscite
 * dei comandi in sottofondo e gli appunti, e leggerle è leggere la shell, che non sporca. Gli appunti dell'app del PC
 * (`<tmp>/claude/s/<n>/scratchpad`) no: da qui non si sa quali sono di questa sessione (#3293). PURA.
 */
export function cartelleTemporaneeDiClaude(radici, { env = {}, tmp = [], uid = null, win = false } = {}) {
  const P = win ? path.win32 : path.posix;
  const basi = [String(env.CLAUDE_CODE_TMPDIR || '').trim(), ...tmp].filter(Boolean);
  const nomi = Number.isInteger(uid) ? [`claude-${uid}`, 'claude'] : ['claude'];
  // Il nome della cartella del progetto è il suo percorso con ogni carattere che non è lettera o cifra cambiato in «-».
  const progetti = [...new Set(radici.filter(Boolean).map((r) => P.resolve(r).replace(/[^A-Za-z0-9]/g, '-')))];
  return [...new Set(basi.flatMap((b) => nomi.flatMap((n) => progetti.map((p) => P.join(P.resolve(b), n, p)))))];
}

// I file dell'owner sopra il repo che la sessione locale e i suoi sotto-agenti devono leggere (#3293). Nient'altro di
// quella cartella: ci stanno anche report e laboratori.
export const REGOLE_DEI_SOTTOAGENTI = 'SOTTOAGENTI-LOCALI.md';
export const FILE_FIDATI_SOPRA_IL_REPO = Object.freeze(['LOCAL.md', REGOLE_DEI_SOTTOAGENTI]);

/**
 * Dove si legge senza sporcarsi: il repo (anche da una sua worktree, e la cartella del progetto), il checkout del
 * server accanto, la cartella temporanea di Claude del progetto, FILE_FIDATI_SOPRA_IL_REPO; e nella cartella di Claude
 * dell'utente (`claude`) le parti ammesse, con la storia di `sessione`.
 */
export function contestoLettura({ cwd = process.cwd(), env = process.env, sistema = process.platform, biglietti = [], sessione = '' } = {}) {
  const win = sistema === 'win32';
  const P = win ? path.win32 : path.posix;
  // Il repo della cartella corrente vale solo se è il progetto, una sua worktree o il repo che tiene il biglietto della
  // sessione: un repo clonato da fuori in cui la sessione si è spostata resta testo altrui (#1211 giro 2).
  const progetto = String(env.CLAUDE_PROJECT_DIR || '').trim();
  const comuneProgetto = progetto ? B.radiceCondivisa(progetto) : '';
  const delBiglietto = biglietti.map((b) => P.dirname(P.resolve(String((b && b.path) || ''))))
    .filter((d) => P.basename(d) === 'biglietti' && P.basename(P.dirname(d)) === '.claude').map((d) => P.dirname(P.dirname(d)));
  const casa = [comuneProgetto, ...delBiglietto].filter(Boolean);
  const daQui = B.radiceCondivisa(cwd);
  const chiave = (c) => { const k = canonicoVero(P.resolve(c)); return win ? k.toLowerCase() : k; };
  const suo = !!daQui && (!progetto || casa.some((c) => chiave(c) === chiave(daQui)));
  const comune = suo ? daQui : comuneProgetto;
  const radici = [suo ? B.radiceRepo(cwd) : '', comune, progetto].filter(Boolean);
  const server = comune ? cartellaDelServer(comune) : '';
  const claude = [P.join(homedir(), '.claude'), String(env.CLAUDE_CONFIG_DIR || '').trim()].filter(Boolean);
  const uid = typeof process.getuid === 'function' ? process.getuid() : null;
  const tmp = [...new Set([tmpdir(), ...(win ? [] : ['/tmp'])])];
  const temporanee = cartelleTemporaneeDiClaude(radici, { env, tmp, uid, win });
  const cartelle = [...radici, ...(server ? [P.dirname(server)] : []), ...temporanee].map((c) => canonicoVero(P.resolve(c)));
  const file = radici.flatMap((r) => FILE_FIDATI_SOPRA_IL_REPO.map((f) => canonicoVero(P.join(P.dirname(P.resolve(r)), f))));
  return {
    cwd, win, casa: homedir(), cartelle: [...new Set(cartelle)], file: [...new Set(file)], canonico: canonicoVero,
    claude: [...new Set(claude.map((c) => canonicoVero(P.resolve(c))))], sessione: String(sessione || '').trim(),
    origine: origineDelClone,
  };
}

/** Lancia in sottofondo la consegna dello sporco annotato accanto al biglietto `percorso` (più `motivo`, se annotarlo
 * non è riuscito): chi chiama non aspetta. */
export function avviaConsegna(percorso, { env = process.env, motivo = '' } = {}) {
  const script = fileURLToPath(new URL('../biglietto.mjs', import.meta.url));
  const figlio = avviaProcesso(process.execPath, [script, 'consegna', ...(motivo ? [motivo] : [])], {
    detached: true, stdio: 'ignore', windowsHide: true, env: { ...env, [B.ENV_FILE]: percorso },
  });
  figlio.on('error', () => {});
  figlio.unref();
}

/**
 * Il gancio PostToolUse: se la chiamata ha portato dentro testo esterno annota lo sporco accanto al biglietto della
 * sessione (session_id dallo stdin) e ne lancia la consegna in sottofondo. Mai un'eccezione, mai un'attesa sul server.
 * @returns {{ esito: string, motivo?: string }}
 */
export function gancio({ input = {}, env = process.env, nowMs = Date.now(), avvia = avviaConsegna, contesto = contestoLettura, origine = origineDelClone } = {}) {
  try {
    if (env.FILO_ROUTINE) return { esito: 'routine' };
    if (!input || typeof input !== 'object' || !puoLeggereFuori(input.tool_name)) return { esito: 'nessuna lettura esterna' };
    // Le cartelle fidate (altre chiamate a git) servono solo a chi legge un percorso: per il resto il motivo si sa subito.
    const subito = percorsoLetto(String(input.tool_name || ''), input.tool_input || {}) ? null : motivoLettura(input, { origine });
    if (subito === '') return { esito: 'nessuna lettura esterna' };
    const cwd = String(input.cwd || env.CLAUDE_PROJECT_DIR || process.cwd());
    const sessione = String(input.session_id || '').trim();
    const envSessione = sessione ? { ...env, [B.ENV_SESSIONE]: sessione } : env;
    // La cartella corrente può stare fuori dal progetto (un'altra cartella di lavoro): il biglietto resta nel progetto
    // da cui la sessione è partita.
    let biglietti = B.trovaBiglietti({ env: envSessione, cwd });
    const progetto = String(env.CLAUDE_PROJECT_DIR || '').trim();
    if (!biglietti.length && progetto && progetto !== cwd) biglietti = B.trovaBiglietti({ env: envSessione, cwd: progetto });
    if (!biglietti.length) return { esito: 'senza biglietto' };
    const ctx = subito === null ? contesto({ cwd, env, biglietti, sessione }) : null;
    const motivo = subito ?? motivoLettura(input, ctx);
    if (!motivo) return { esito: 'nessuna lettura esterna' };
    const radice = radiceLettura(input, ctx || { cwd });
    for (const b of biglietti) {
      let annotato = true;
      try { B.annotaSporco(b, motivo, nowMs, radice ? { radici: [radice] } : {}); } catch (_) { annotato = false; }
      // Già sporco sul server la consegna aspetta la prossima occasione: niente processi per ogni lettura. L'annotazione
      // resta, e da sola tiene sporco il biglietto anche se il segno l'ha scritto chi non doveva.
      if (annotato && B.sporcoSulServer(b)) continue;
      avvia(b.path, { env, motivo: annotato ? '' : motivo });
    }
    return { esito: 'annotato', motivo };
  } catch (e) {
    return { esito: 'guasto', motivo: String((e && e.message) || e) };
  }
}
