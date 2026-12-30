// Le letture esterne della sessione locale (SPEC-DOMANDE.md §1.2): web, posta e connettori. La lasciano fidata, ma ciò che
// apre da lì non vale come scritto dall'owner. Qui quali strumenti lo sono e il gancio PostToolUse che le annota: non
// decide la fiducia (la tiene il server) e non blocca mai uno strumento. Prove: tests/unit/lettureEsterne.test.mjs.

import { readFileSync } from 'node:fs';
import { spawn as avviaProcesso } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as B from './biglietto-locale.mjs';
import { URL_SERVER } from './git-server.mjs';

// Gli strumenti di Claude Code che non portano dentro niente da fuori: su questi il gancio non parte nemmeno. Li legge
// anche il server, per il manutentore, che è una routine in cloud e per uno strumento sconosciuto perde la fiducia.
export const STRUMENTI_SENZA_LETTURA = Object.freeze([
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
// Gli strumenti MCP che agiscono e rispondono con un esito, mai con testo scritto da altri. Elenco chiuso: ogni altro
// mcp__ è un connettore, cioè una lettura esterna.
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
// (eventi di altre sessioni, widget, browser) non ci stanno.
const CCD_SENZA_LETTURA = Object.freeze(['mark_chapter']);
const RE_CCD_SENZA_LETTURA = new RegExp(`^mcp__ccd(?:_[A-Za-z0-9-]+)+__(?:${CCD_SENZA_LETTURA.join('|')})$`);
const mcpSenzaLettura = (nome) => MCP_SENZA_LETTURA.includes(nome) || RE_CCD_SENZA_LETTURA.test(nome);
// Questo carica nel turno dopo CLAUDE.md, abilità ed estensioni della cartella registrata: di casa solo se l'origin git
// di quella cartella è il repo dichiarato e sta sotto il proprietario di Filo; owner e repo dell'input da soli li scrive
// chi chiama (#2026, controllo di sicurezza).
const MCP_SOLO_DEL_PROPRIETARIO = 'mcp__Claude_Code_Remote__register_repo_root';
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

const conHost = (nome, url) => {
  let host = '';
  try { host = new URL(String(url || '')).hostname; } catch (_) { /* resta senza */ }
  return host ? `${nome} (${pulisci(host, 120)})` : nome;
};

/** Il matcher del gancio nelle impostazioni: ogni strumento fuori da STRUMENTI_SENZA_LETTURA. PURA. */
export function matcherDelGancio() {
  // `.*` in coda: vale sia come RegExp non ancorata sia ancorata ai due capi.
  return `^(?!(?:${STRUMENTI_SENZA_LETTURA.join('|')})$).*`;
}

/**
 * Cosa ha letto da fuori la chiamata, '' se niente: solo web, artefatti, connettori e agenti che girano altrove. Un file
 * del PC, un'abilità o uno strumento sconosciuto no (#4388). `input` = lo stdin del gancio; `origine` = origineDelClone.
 */
export function motivoLettura(input, { origine } = {}) {
  const nome = String((input && input.tool_name) || '');
  const dati = (input && input.tool_input) || {};
  if (nome === 'WebFetch') return conHost(nome, dati.url);
  if (nome === 'WebSearch' || /^(?:List|Read)McpResource/.test(nome)) return nome;
  // Monitor col suo comando è la shell; con `ws` apre da sé un indirizzo e ne porta dentro il testo (#2337.1).
  if (nome === 'Monitor') return dati.ws && typeof dati.ws === 'object' ? conHost(nome, dati.ws.url) : '';
  if (nome === 'Artifact') {
    const azione = String(dati.action || 'publish');
    return ARTIFACT_SENZA_LETTURA.includes(azione) ? '' : `Artifact (${pulisci(azione, 40)})`;
  }
  // Un sotto-agente locale passa da questo gancio con le sue chiamate. Uno che gira altrove no, e il suo rapporto
  // arriva senza strumento: conta alla partenza.
  if (nome === 'Agent' || nome === 'Task') {
    const dove = String(dati.isolation || '');
    return dove === '' || dove === 'worktree' ? '' : `${nome} (${pulisci(dove, 40)})`;
  }
  if (nome === MCP_SOLO_DEL_PROPRIETARIO) {
    return delProprietario(dati, origine) ? '' : `${nome} (${pulisci(dati.owner, 40)}/${pulisci(dati.repo, 100)})`;
  }
  return nome.startsWith('mcp__') && !mcpSenzaLettura(nome) ? pulisci(nome, 160) : '';
}

/**
 * La radice della lettura (SPEC-DOMANDE.md §1.8), '' se non la sa dire: la pagina, la ricerca, il server MCP. Va
 * chiamata solo dopo un motivoLettura non vuoto. PURA.
 */
export function radiceLettura(input) {
  const nome = String((input && input.tool_name) || '');
  const dati = (input && input.tool_input) || {};
  if (nome === 'WebFetch') {
    try { const u = new URL(String(dati.url || '')); return /^https?:$/.test(u.protocol) ? `web:${u.href}` : ''; } catch (_) { return ''; }
  }
  if (nome === 'WebSearch') return String(dati.query || '').trim() ? `web:ricerca ${String(dati.query).trim()}` : '';
  const mcp = /^mcp__([^_]+(?:_[^_]+)*?)__/.exec(nome);
  return mcp ? `mcp:${mcp[1]}` : '';
}

/** Lancia in sottofondo la consegna delle letture annotate accanto al biglietto `percorso` (più `motivo`, se annotarlo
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
 * Il gancio PostToolUse: se la chiamata ha portato dentro testo esterno lo annota accanto al biglietto della sessione
 * (session_id dallo stdin) e ne lancia la consegna in sottofondo. Mai un'eccezione, mai un'attesa sul server.
 * @returns {{ esito: string, motivo?: string }}
 */
export function gancio({ input = {}, env = process.env, nowMs = Date.now(), avvia = avviaConsegna, origine = origineDelClone } = {}) {
  try {
    if (env.FILO_ROUTINE) return { esito: 'routine' };
    const motivo = motivoLettura(input, { origine });
    if (!motivo) return { esito: 'nessuna lettura esterna' };
    const cwd = String(input.cwd || env.CLAUDE_PROJECT_DIR || process.cwd());
    const sessione = String(input.session_id || '').trim();
    const envSessione = sessione ? { ...env, [B.ENV_SESSIONE]: sessione } : env;
    // La cartella corrente può stare fuori dal progetto (un'altra cartella di lavoro): il biglietto resta nel progetto
    // da cui la sessione è partita.
    let biglietti = B.trovaBiglietti({ env: envSessione, cwd });
    const progetto = String(env.CLAUDE_PROJECT_DIR || '').trim();
    if (!biglietti.length && progetto && progetto !== cwd) biglietti = B.trovaBiglietti({ env: envSessione, cwd: progetto });
    if (!biglietti.length) return { esito: 'senza biglietto' };
    const radice = radiceLettura(input);
    for (const b of biglietti) {
      let annotato = true;
      try { B.annotaSporco(b, motivo, nowMs, radice ? { radici: [radice] } : {}); } catch (_) { annotato = false; }
      // Già segnato sul server la consegna aspetta la prossima occasione: niente processi per ogni lettura.
      if (annotato && B.sporcoSulServer(b)) continue;
      avvia(b.path, { env, motivo: annotato ? '' : motivo });
    }
    return { esito: 'annotato', motivo };
  } catch (e) {
    return { esito: 'guasto', motivo: String((e && e.message) || e) };
  }
}
