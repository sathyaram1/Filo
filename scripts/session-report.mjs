// Rapporto di fine sessione, da script e non dall'agente.
//
// PERCHÉ ESISTE (giro del 14/09/2026)
//   Di come è andata una sessione di routine — quanto è durata, quanto è
//   costata, quante volte ha ricominciato da freddo, quali strumenti hanno
//   sforato o sono falliti, quanto si è aspettato — il server non sapeva niente: il worker "riportava" a parole, e
//   le parole non si sommano. Il transcript JSONL di Claude Code contiene già
//   tutti i numeri: qui si leggono e si impacchettano in un oggetto che
//   `routine-channel.mjs release` allega da solo al rilascio.
//
// USO
//   node scripts/session-report.mjs [--transcript <file>] [--role <ruolo>]
//                                   [--ticket <biglietto>] [--out <file>]
//     → il JSON su stdout (o nel file di --out), cinque righe di riassunto su
//       stderr. Non fallisce mai: senza transcript esce un rapporto minimo con
//       una nota.
//
// DOVE STA IL TRANSCRIPT
//   `--transcript`, poi FILO_TRANSCRIPT; altrimenti il `.jsonl` scritto più di
//   recente in `~/.claude/projects/<slug>/` (CLAUDE_CONFIG_DIR al posto di
//   `~/.claude` se c'è), dove <slug> è il percorso assoluto della cartella di
//   lavoro con ogni carattere non alfanumerico sostituito da `-`. Contano
//   anche i transcript dei sotto-agenti (`<sessione>/subagents/*.jsonl`): nelle
//   routine chi rilascia è un sotto-agente dell'orchestratore, e il suo
//   transcript è l'ultimo scritto. I sotto-agenti di un sotto-agente stanno
//   nella stessa cartella, accanto a lui: si riconoscono dal tempo (cominciano
//   fra la sua chiamata Agent e il risultato) e si sommano nel suo rapporto,
//   come quelli di una sessione (figliDelSottoAgente). Da una cartella di lavoro separata (git
//   worktree) si guarda anche la cartella del checkout principale, dove Claude
//   Code li scrive davvero. E la cartella che contiene `<CLAUDE_CODE_SESSION_ID>.jsonl`: una sessione con più
//   repository parte da quella sopra i cloni, che non è nessuna delle due (#1761).
//   `since` (il rilascio lo prende dal marcatore del biglietto) limita il conto
//   a quello che è successo da quel momento.
//
// FORMA DEL JSONL (verificata su file veri il 16/09/2026)
//   righe {"type":"assistant","timestamp":…,"message":{"id","model","usage":{
//     input_tokens, cache_creation_input_tokens, cache_read_input_tokens,
//     output_tokens, speed}, "content":[{type:"tool_use", id, name}]}} — un messaggio
//   può stare su PIÙ righe (una per blocco di contenuto), con lo stesso `id` e
//   la stessa `usage` ripetuta: si conta una volta per `id`; in cima alla
//   riga c'è anche `effort` (lo sforzo del turno: "high", "xhigh"…);
//   righe {"type":"user","message":{"content":[{type:"tool_result",
//     tool_use_id, is_error, content}]}}.
//
// I file sono decine di MB: si leggono riga per riga, mai interi.

import { closeSync, createReadStream, existsSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { resolve, join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATTESA_BLOCCANTE_MAX_S, aspettaNelComando } from './lib/attesa-in-primo-piano.mjs';
import { marcatoreWorker } from './lib/dati-worker.mjs';
import { confrontoDecisione, decisioneDelBiglietto, dirImpostazioniUtente, modelloForzato } from './lib/orchestratore-cieco.mjs';

// Una riga dell'assistente col modello «<synthetic>» è una richiesta interrotta o un errore dell'API, non un turno.
export const rigaSintetica = (msg) => /^<[^>]*>$/.test(String((msg && msg.model) || ''));

// ─── Prezzi ($ per milione di token) ─────────────────────────────────────────
// Fonte: skill `claude-api` (tabella modelli del 2026-06-24 e note su cache):
// scrittura in cache a 5 minuti = 1,25× l'input, a UN'ORA = 2× l'input
// (`cacheWrite1h`), lettura = 0,1× l'input, tranne Fable 5.1 (lettura
// 0,25 $/M) e Fable 5 (1 $/M). Sonnet 4.x costa 3/15, Sonnet 5 costa 2/10.
// Opus 5.5 costa 4/20 (lettura 0,20 $/M): a tariffa opus le routine
// risultavano care più del doppio, perché la lettura della cache è quasi tutto.
// Un modello che il listino non conosce per nome paga la tariffa della sua
// famiglia (opus se non ne ha una), con una nota nel rapporto.
// Haiku 5.5 (tabella del 2026-10-06) ha due listini: una richiesta col prompt
// (input + cache letta e scritta) oltre `soglia` paga tutta la tariffa `oltre`.
// Modalità veloce (`usage.speed: "fast"`, stessa tabella): ogni voce, cache
// compresa, a `VELOCE` volte il listino; Opus 5.5 8/40, Opus 5 e 4.8 10/50.
//
// Le due durate si distinguono nel transcript (`usage.cache_creation.
// ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`; la somma è
// `cache_creation_input_tokens`). Fino al giro 4 della verifica (16/09/2026)
// tutto era prezzato a 1,25×: su questa macchina un messaggio su cinque
// scrive a un'ora, e il costo usciva più basso del 18-39% su ogni sessione.
export const PREZZI = Object.freeze({
  opus: { input: 5, cacheWrite: 6.25, cacheWrite1h: 10, cacheRead: 0.5, output: 25 },
  'opus-5-5': { input: 4, cacheWrite: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 },
  sonnet: { input: 2, cacheWrite: 2.5, cacheWrite1h: 4, cacheRead: 0.2, output: 10 },
  'sonnet-4': { input: 3, cacheWrite: 3.75, cacheWrite1h: 6, cacheRead: 0.3, output: 15 },
  haiku: { input: 1, cacheWrite: 1.25, cacheWrite1h: 2, cacheRead: 0.1, output: 5 },
  'haiku-5-5': {
    input: 0.1, cacheWrite: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5,
    soglia: 100000, oltre: { input: 0.5, cacheWrite: 0.625, cacheWrite1h: 1, cacheRead: 0.05, output: 2.5 },
  },
  fable: { input: 10, cacheWrite: 12.5, cacheWrite1h: 20, cacheRead: 0.25, output: 50 },
  'fable-5': { input: 10, cacheWrite: 12.5, cacheWrite1h: 20, cacheRead: 1, output: 50 },
});

/**
 * Le scritture in cache di una usage, divise per durata: { cw5m, cw1h }.
 * Con il dettaglio (`cache_creation`) si prende quello; senza (un transcript
 * vecchio) tutto il totale vale come cinque minuti. Se il dettaglio non torna
 * col totale, la differenza si conta a cinque minuti: non si perde niente.
 * PURA.
 */
export function scrittureCache(u) {
  const tot = Number(u && u.cache_creation_input_tokens) || 0;
  const det = u && u.cache_creation && typeof u.cache_creation === 'object' ? u.cache_creation : null;
  if (!det) return { cw5m: tot, cw1h: 0 };
  const cw1h = Math.max(0, Number(det.ephemeral_1h_input_tokens) || 0);
  const cw5m = Math.max(0, Number(det.ephemeral_5m_input_tokens) || 0);
  const resto = Math.max(0, tot - cw1h - cw5m);
  return { cw5m: cw5m + resto, cw1h };
}

/** Il moltiplicatore della modalità veloce per le versioni che il listino conosce; le altre: `VELOCE_RIPIEGO`, con la nota. */
export const VELOCE = Object.freeze({ opus: Object.freeze({ '5-5': 2, 5: 2, '4-8': 2 }) });
export const VELOCE_RIPIEGO = 2;

/**
 * La versione del listino (PREZZI, VERSIONI, VELOCE), scritta in ogni rapporto: chi confronta costi di prima e di dopo
 * un cambio di prezzi vede dove sta il salto (#882). I rapporti senza il campo non si ricalcolano: fino al 02/10/2026
 * contavano Opus 5.5 al listino di Opus 5. Si cambia insieme ai prezzi: sentinella in sessionReport.test.
 */
export const LISTINO = '2026-10-06';

/** Le versioni che il listino conosce per nome, con la tariffa che devono avere. */
export const VERSIONI = Object.freeze({
  opus: { '5-5': 'opus-5-5', 5: 'opus', '4-8': 'opus', '4-7': 'opus', '4-6': 'opus', '4-5': 'opus' },
  sonnet: { '5-5': 'sonnet', 5: 'sonnet', '4-6': 'sonnet-4', '4-5': 'sonnet-4', 4: 'sonnet-4' },
  haiku: { '5-5': 'haiku-5-5', '4-5': 'haiku' },
  fable: { '5-1': 'fable', 5: 'fable-5' },
  mythos: { '5-1': 'fable', 5: 'fable-5' },
});

/** Il nome di ogni tariffa, per la nota del rapporto. */
export const NOMI_TARIFFA = Object.freeze({
  opus: 'Opus 5', 'opus-5-5': 'Opus 5.5', sonnet: 'Sonnet 5', 'sonnet-4': 'Sonnet 4.6',
  haiku: 'Haiku 4.5', 'haiku-5-5': 'Haiku 5.5', fable: 'Fable 5.1', 'fable-5': 'Fable 5',
});

/**
 * La tariffa di un modello. PURA. `known` è falso se il listino non conosce
 * quella versione per nome: Opus 5.5 passò in silenzio per Opus 5, il
 * prossimo modello di una famiglia nota deve almeno lasciare la nota.
 */
export function famigliaPrezzo(model) {
  const m = String(model || '').toLowerCase();
  let key = 'opus';
  if (/fable|mythos/.test(m)) key = /(fable|mythos)-5(?![-\d])/.test(m) ? 'fable-5' : 'fable';
  else if (m.includes('opus')) key = /opus-5-5(?!\d)/.test(m) ? 'opus-5-5' : 'opus';
  else if (m.includes('sonnet')) key = /sonnet-4/.test(m) ? 'sonnet-4' : 'sonnet';
  else if (m.includes('haiku')) {
    // Una Haiku di quinta generazione o dopo è più vicina al listino di 5.5 che a quello di 4.5 (dieci volte tanto).
    const g = /haiku-(\d{1,2})(?!\d)/.exec(m);
    key = g && Number(g[1]) >= 5 ? 'haiku-5-5' : 'haiku';
  }
  // La minore ha una o due cifre: un suffisso di data (otto) non è una versione.
  const v = /(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d{1,2})(?!\d))?/.exec(m);
  const versione = v ? (v[3] ? `${v[2]}-${v[3]}` : v[2]) : '';
  return { key, known: !!v && VERSIONI[v[1]][versione] === key, famiglia: v ? v[1] : '', versione };
}

/**
 * Il moltiplicatore della velocità di una usage: { molt, speed, known }, `speed` '' a velocità normale. PURA.
 * `known` è falso per una velocità che il listino non conosce su quel modello: il rapporto lo dice.
 */
export function velocitaPrezzo(u, fam) {
  const speed = typeof (u && u.speed) === 'string' ? u.speed.trim().toLowerCase().slice(0, 40) : '';
  if (!speed || speed === 'standard') return { molt: 1, speed: '', known: true };
  if (speed !== 'fast') return { molt: 1, speed, known: false };
  const molt = fam && fam.known && VELOCE[fam.famiglia] ? VELOCE[fam.famiglia][fam.versione] : 0;
  return molt ? { molt, speed, known: true } : { molt: VELOCE_RIPIEGO, speed, known: false };
}

/**
 * Token e costo di UNA usage (l'ultima di un messaggio): una richiesta, quindi la soglia del listino vale qui.
 * PURA. La usano il rapporto di fine sessione e il lettore progressivo del battito
 * (lib/consumo-progressivo.mjs): un prezzo solo, scritto in un posto solo.
 */
export function valutaUso(u, model) {
  const input = Number(u && u.input_tokens) || 0;
  const { cw5m, cw1h } = scrittureCache(u);
  const cacheRead = Number(u && u.cache_read_input_tokens) || 0;
  const output = Number(u && u.output_tokens) || 0;
  const fam = famigliaPrezzo(model);
  const listino = PREZZI[fam.key];
  const oltreSoglia = !!listino.oltre && input + cw5m + cw1h + cacheRead > listino.soglia;
  const p = oltreSoglia ? listino.oltre : listino;
  const velocita = velocitaPrezzo(u, fam);
  const costo = velocita.molt * (input * p.input + cw5m * p.cacheWrite + cw1h * p.cacheWrite1h + cacheRead * p.cacheRead + output * p.output) / 1e6;
  // Le scritture già a un'ora non hanno né sovrapprezzo né risparmio: l'ora c'è già.
  const cache = {
    scritta: velocita.molt * (cw5m * p.cacheWrite + cw1h * p.cacheWrite1h) / 1e6,
    sovrapprezzoOra: velocita.molt * cw5m * (p.cacheWrite1h - p.cacheWrite) / 1e6,
    risparmioOra: velocita.molt * cw5m * (p.cacheWrite - p.cacheRead) / 1e6,
  };
  return { input, cacheWrite: cw5m + cw1h, cacheRead, output, costo, cache, fam, oltreSoglia, velocita };
}

/** Il nome della cartella dei transcript per una cartella di lavoro. PURA. */
export function slugProgetto(percorso) {
  return String(percorso || '').replace(/[^A-Za-z0-9]/g, '-');
}

// I comandi della shell che scaricano da un indirizzo, contati in `tools.byName` sotto questo nome (#2337).
export const STRUMENTO_RETE = 'Bash_rete';
// L'elenco del classificatore dei comandi (PROGRAMMI_RETE di src/shared/cmdClassify.js), qui senza importarlo: un
// modulo dell'app raggiunto da uno script dell'owner vorrebbe il suo sì a ogni modifica. La sentinella in
// tests/unit/perizia.test.mjs li tiene uguali. In più gh, e un interprete che apre un indirizzo; git solo con un indirizzo.
const RE_PROGRAMMA_RETE = /^(?:curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod|aria2c|lynx|w3m|links|nc|ncat|netcat|telnet|ssh|scp|sftp|ftp|rsync|http|https|xh|ping|nslookup|dig|host|resolve-dnsname|test-netconnection|start-bitstransfer|certutil|bitsadmin|tracert|traceroute|whois|socat|smbclient|git)(?:\.exe)?\b/i;
const RE_SOLO_QUI = /^gh(?:\.exe)?\b/i;
const RE_INTERPRETE = /^(?:node|nodejs|deno|bun|python[0-9.]*|py|perl|ruby|php|pwsh|powershell)(?:\.exe)?\b/i;
const RE_INDIRIZZO = /\b(?:https?|ftp):\/\//i;
// I prefissi che lasciano il programma dopo (#2337.3): anche «timeout 30», le variabili («LANG=C»), nice e simili.
// Anche le parole dei cicli e delle condizioni («do curl …», «then wget …»).
const RE_PREFISSI = /^(?:(?:sudo|command|exec|nohup|time|setsid|unbuffer|chronic|do|then|else|elif|if|while|until|!|\{|nice(?:\s+-n\s*\S+|\s+-\S+)*|ionice(?:\s+-\S+)*|stdbuf(?:\s+-\S+)*|timeout(?:\s+-[ks]\s+\S+|\s+--?\S+)*\s+\d\S*|env(?:\s+-\S+)*(?:\s+\S+=\S*)*|xargs(?:\s+-\S+)*|[A-Za-z_][A-Za-z0-9_]*=\S*)\s+)+/i;
// Il comando passato a una shell figlia o a eval, fra virgolette o no: si guarda come un comando suo (#2337.3).
const RE_SHELL_FIGLIA = /(?:^|[\s;&|(`])(?:(?:[^\s"']*[\\/])?(?:bash|sh|zsh|dash|ksh|fish)(?:\.exe)?(?:\s+-[A-Za-z]+)*\s+-[A-Za-z]*c|eval)\s+(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+))/g;

/** Il comando chiama la rete? Ogni pezzo in posizione di comando, anche col percorso intero del programma. PURA. */
export function chiamaLaRete(comando, profondita = 0) {
  const tutto = String(comando || '');
  if (profondita < 4) {
    for (const m of tutto.matchAll(RE_SHELL_FIGLIA)) {
      const dentro = m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : (m[2] !== undefined ? m[2] : m[3]);
      if (dentro && chiamaLaRete(dentro, profondita + 1)) return true;
    }
  }
  for (const pezzo of tutto.split(/[;&|\n`()]|\$\(/)) {
    const s = pezzo.trim().replace(RE_PREFISSI, '').replace(/^["']?(?:[^\s"']*[\\/])?/, '');
    const m = RE_PROGRAMMA_RETE.exec(s);
    if (m && (!/^git\b/i.test(m[0]) || RE_INDIRIZZO.test(s))) return true;
    // Il codice di un interprete sta fra virgolette e parentesi, che spezzano il comando: l'indirizzo si cerca in tutto.
    if (RE_SOLO_QUI.test(s) || (RE_INTERPRETE.test(s) && RE_INDIRIZZO.test(tutto))) return true;
  }
  return false;
}

// Le letture a mano dei rami dei worker (commit, file, differenze), che il ruolo vieta al manutentore (#2337.5): il
// server le conta come uno strumento fuori dall'elenco pulito. Elencare i rami (branch, ls-remote, fetch) non legge.
export const STRUMENTO_RAMI = 'Bash_rami';
const RE_LETTURA_RAMO = /\bgit\b(?:\s+-[Cc]\s+\S+|\s+--?[\w-]+(?:=\S+)?)*\s+(?:show|log|diff|cat-file|grep|blame|archive|checkout|switch|restore|merge|cherry-pick|rebase|worktree|format-patch|whatchanged|ls-tree|shortlog|range-diff)\b[^;&|\n]*\bworker\//i;

/** Il comando legge il contenuto di un ramo di un worker? PURA. */
export function leggeIRamiDeiWorker(comando) {
  return RE_LETTURA_RAMO.test(String(comando || ''));
}

/** Una chiave ammessa da Firestore: solo [A-Za-z0-9_-], il resto diventa `_`. PURA. */
export function chiaveSicura(nome) {
  const s = String(nome || '').replace(/[^A-Za-z0-9_-]/g, '_');
  return s || '_';
}

/** Il testo di un tool_result, comunque sia impacchettato. PURA. */
function testoDi(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((c) => (typeof c === 'string' ? c : (c && typeof c.text === 'string' ? c.text : ''))).join('\n');
  return '';
}

/** Il rapporto vuoto: ogni chiave al suo posto, così un server che lo legge non trova buchi. */
export function rapportoVuoto({ role = '', ticket = '' } = {}) {
  const rep = {
    v: 3,
    listino: LISTINO,
    role: String(role || ''),
    ticket: String(ticket || ''),
    sessionId: '',
    models: [],
    startedAt: '',
    endedAt: '',
    durationS: 0,
    turns: 0,
    coldTurns: 0,
    // Cache scaduta anche solo in parte (scrive più di quanto legge): i
    // sotto-agenti hanno la cache a 5 minuti, un comando lungo la fa scadere.
    rewarmTurns: 0,
    rewarmTokens: 0,
    maxContextTokens: 0,
    tokens: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
    costUsd: 0,
    // Richieste pagate al listino alto perché il prompt passava la soglia, per
    // modello ({ 'claude-haiku-5-5': 3 }): un costo che si evita col contesto stretto.
    oltreSoglia: {},
    // I turni dell'orchestratore fra il biglietto prima e questo (FUORI da
    // costUsd): senza, un terzo del consumo vero non stava in nessun rapporto.
    orchestrator: null,
    tools: { total: 0, byName: {}, timeouts: 0, errors: 0 },
    // Turni per sforzo dichiarato ({ xhigh: 40 }): dice se le definizioni degli
    // agenti hanno avuto effetto. Un turno senza il campo non si conta.
    effort: {},
    subagents: 0,
    // I transcript dei sotto-agenti letti e sommati, e la loro parte del costo
    // (che sta gia' dentro costUsd e nei totali qui sopra).
    subagentRuns: 0,
    subagentCostUsd: 0,
    longestToolS: 0,
    // SPEC-MANUTENTORE § 6: quali strumenti falliscono e cosa è successo dopo, e le attese sopra i 30 s. Dal
    // transcript, non dal worker; elenchi a budget di byte (ELENCO_MAX_BYTE), i conti interi in tools.errors e qui.
    falliti: [],
    attese: [],
    atteseOltre30: 0,
    // La cache in dollari, ogni richiesta col suo listino: il conto della cache a un'ora (`manutentore rapporti
    // --cache`, #2121) legge questi e non riprezza i token. Ora = se le scritture a 5 minuti fossero a un'ora.
    cache: cacheVuota(),
    // #2869: i token dei risultati per strumento, del solo filo letto per primo (i sotto-agenti hanno un contesto loro),
    // e per ogni rewarm, sotto-agenti compresi, cosa ha preceduto l'attesa (`rapporti --cache` li somma per ruolo).
    contesto: contestoVuoto(),
    rewarm: rewarmVuoto(),
    notes: [],
  };
  perModelloDi(rep);
  contestoInizialeDi(rep);
  return rep;
}

// ─── Spesa per modello e contesto iniziale (#2123) ──────────────────────────
// Come i rifiuti: fuori dal JSON, perché il server rifiuta un rapporto con un campo che non conosce; viaggiano nelle
// note NOTA_MODELLI e NOTA_CONTESTO_INIZIALE, che `manutentore rapporti --sessioni` rilegge.
export const NOTA_MODELLI = 'spesa per modello';
export const NOTA_CONTESTO_INIZIALE = 'contesto iniziale';
export const NOTE_DEI_CONTI = /^(spesa per modello|contesto iniziale):/;
const campoNascosto = (rep, nome, vuoto) => {
  if (!Object.prototype.hasOwnProperty.call(rep, nome)) Object.defineProperty(rep, nome, { value: vuoto(), enumerable: false, writable: true });
  return rep[nome];
};
/** { 'claude-opus-5-5': { usd, turni } }: costUsd diviso per modello, sotto-agenti compresi. */
export const perModelloDi = (rep) => campoNascosto(rep, 'perModello', () => ({}));
/** { primo, ruolo } in token: la prima richiesta della sessione e la prima dopo le istruzioni del ruolo; 0 = non vista. */
export const contestoInizialeDi = (rep) => campoNascosto(rep, 'contestoIniziale', () => ({ primo: 0, ruolo: 0 }));

/** La nota della spesa per modello, '' senza spesa. PURA. */
export function notaModelli(perModello) {
  const voci = Object.entries(perModello || {}).filter(([, g]) => g && (Number(g.usd) > 0 || Number(g.turni) > 0));
  if (!voci.length) return '';
  return `${NOTA_MODELLI}: ${voci.map(([m, g]) => `${m} ${(Number(g.usd) || 0).toFixed(4)} $ in ${Number(g.turni) || 0} turni`).join('; ')}`;
}

/** I conti di una nota di notaModelli (anche con un prefisso, «orchestratore: …»), o null se non è quella. PURA. */
export function leggiNotaModelli(nota) {
  const t = String(nota || '');
  const i = t.indexOf(`${NOTA_MODELLI}:`);
  if (i < 0) return null;
  const out = {};
  for (const m of t.slice(i + NOTA_MODELLI.length + 1).matchAll(/([^\s;]+) (\d+(?:\.\d+)?) \$ in (\d+) turni/g)) out[m[1]] = { usd: Number(m[2]), turni: Number(m[3]) };
  return out;
}

/** La nota del contesto iniziale, '' se non se n'è visto niente. PURA. */
export function notaContestoIniziale(c) {
  const primo = Number(c && c.primo) || 0;
  const ruolo = Number(c && c.ruolo) || 0;
  return primo || ruolo ? `${NOTA_CONTESTO_INIZIALE}: prima richiesta ${primo}, dopo il ruolo ${ruolo}` : '';
}

/** Il rapporto da spedire: le due note dei conti al posto di quelle vecchie. Muta `rep` e lo restituisce. PURA. */
export function conNoteDeiConti(rep) {
  rep.notes = (rep.notes || []).filter((n) => !NOTE_DEI_CONTI.test(n));
  for (const nota of [notaModelli(perModelloDi(rep)), notaContestoIniziale(contestoInizialeDi(rep))]) if (nota) rep.notes.push(nota);
  return rep;
}

/** I token di una nota di notaContestoIniziale, o null se non è quella. PURA. */
export function leggiNotaContestoIniziale(nota) {
  const m = /^contesto iniziale: prima richiesta (\d+), dopo il ruolo (\d+)/.exec(String(nota || ''));
  return m ? { primo: Number(m[1]), ruolo: Number(m[2]) } : null;
}

/** Le voci in dollari di `rep.cache`: scritta, riscaldata, sovrapprezzo dell'ora, risparmio sui rewarm e su tutto. */
export const CACHE_VOCI = Object.freeze(['scrittaUsd', 'rewarmUsd', 'sovrapprezzoOraUsd', 'risparmioOraUsd', 'risparmioSeTuttoUsd']);
export const cacheVuota = () => Object.fromEntries(CACHE_VOCI.map((k) => [k, 0]));

// Gli elenchi viaggiano fuori dal rapporto, nei campi che il server tiene sul biglietto fino a 200 voci
// (manutentoreRegole.RILASCIO): il tetto qui è il suo, con un margine in byte che una sessione vera non tocca.
export const ATTESA_MIN_S = 30;
export const ELENCO_MAX_VOCI = 200;
export const ELENCO_MAX_BYTE = 60_000;
const RIGA_ERRORE_MAX = 120;
const RIGA_COSA_MAX = 60;
// Il nome con cui un'attesa dichiarata dal fornitore sta fra le attese degli strumenti.
export const ATTESA_FORNITORE = 'API';

/**
 * L'attesa che Claude Code dichiara prima di ritentare una richiesta al fornitore (limite di frequenza, servizio
 * sovraccarico): la riga di sistema `api_error` col suo `retryInMs` (#2303). PURA.
 * @returns {{ inizioMs: number, finoMs: number, tentativo: number, di: number } | null}
 */
export function attesaDichiarata(o) {
  if (!o || o.type !== 'system' || o.subtype !== 'api_error') return null;
  const ms = Date.parse(String(o.timestamp || ''));
  const attesa = Number(o.retryInMs);
  if (!Number.isFinite(ms) || !Number.isFinite(attesa) || attesa <= 0) return null;
  const intero = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : 0);
  return { inizioMs: ms, finoMs: ms + attesa, tentativo: intero(o.retryAttempt), di: intero(o.maxRetries) };
}

/**
 * Una riga da mettere nel rapporto: una riga sola, corta, senza le stringhe lunghe che potrebbero essere un biglietto o
 * una chiave (anche un errore può citarli). PURA.
 */
export function rigaPulita(s, max) {
  const t = String(s == null ? '' : s)
    .replace(/<\/?tool_use_error>/g, '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/[A-Za-z0-9_-]{32,}/g, '[…]')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

// Le righe che dicono l'errore. La prima dell'uscita è spesso l'intestazione di npm («> filo@… test:unit») o il remoto di
// git («To github.com:…»): il manutentore deve leggere perché è fallito, non cosa si stava lanciando. Prima i segni di
// un fallimento (TAP «not ok», ✖ ✘, «XxxError:», git «! [rejected]»), poi le parole: il nome di una prova PASSATA che
// contiene «errore» è la prima riga con una parola d'errore in quasi ogni uscita delle prove di logica.
const RIGA_DI_FALLIMENTO = /^not ok\b|^[✖✘×]|^!\s*\[[a-z ]*rejected\]|^(?:npm ERR!|npm error\b|fatal:|error:|remote: error\b)|(?:^|[\s(])(?:[A-Z][A-Za-z]*)?Error(?:\s*\[[A-Z_]+\])?:\s/;
const RIGA_DI_ERRORE = /\b(error|errore|fatal|failed|failure|rejected|refused|denied|not ok|exception|cannot|can't|unable|timed? ?out|no such|not found|ENOENT|EACCES|ERR!|RIFIUTATO|✘)\b|^\s*[!✘×]/i;
const RIGA_DI_CONTORNO = /^(>\s|To\s\S+$|npm (notice|warn)\b|\$\s)/i;
const RIGA_PASSATA = /^(#\s*Subtest:|ok\s+\d+\b|[✔✓]\s)/;

const righeDelRisultato = (content) => testoDi(content).split('\n').map((r) => r.replace(/<\/?tool_use_error>/g, '').trim()).filter(Boolean);

/** L'uscita che Claude Code scrive in testa al risultato di un comando fallito («Exit code 137»), o NaN. PURA. */
export function codiceUscita(content) {
  const prima = righeDelRisultato(content)[0];
  const m = prima ? /^Exit code (\d+)$/i.exec(prima) : null;
  return m ? Number(m[1]) : NaN;
}

/** La riga che dice perché uno strumento è fallito: «exit 1: <la riga d'errore, o la prima utile>». PURA. */
export function rigaErrore(content) {
  const righe = righeDelRisultato(content);
  let codice = '';
  const n = codiceUscita(content);
  if (Number.isFinite(n)) { codice = `exit ${n}`; righe.shift(); }
  const utili = righe.filter((r) => !RIGA_DI_CONTORNO.test(r) && !RIGA_PASSATA.test(r));
  const scelta = utili.find((r) => RIGA_DI_FALLIMENTO.test(r)) || utili.find((r) => RIGA_DI_ERRORE.test(r)) || utili[0] || righe[0] || '';
  return rigaPulita([codice, scelta].filter(Boolean).join(': '), RIGA_ERRORE_MAX) || '(senza testo)';
}

/** Cosa ha fatto chi lavorava subito dopo un fallimento, dalla chiamata che segue. PURA. */
export function rigaDopo(fallita, seguente) {
  if (!seguente) return 'niente: la sessione finisce lì';
  if (seguente.nome === fallita.nome && seguente.firma === fallita.firma) return 'riprovato uguale';
  if (seguente.nome === fallita.nome) return rigaPulita(`riprovato diverso${seguente.cosa ? `: ${seguente.cosa}` : ''}`, RIGA_COSA_MAX + 20);
  return rigaPulita(`${seguente.nome}${seguente.cosa ? `: ${seguente.cosa}` : ''}`, RIGA_COSA_MAX + 20);
}

/** Le voci che stanno in `max` byte di JSON e nel numero che il server accetta, nell'ordine dato. PURA. */
export function dentroBudget(voci, max = ELENCO_MAX_BYTE, maxVoci = ELENCO_MAX_VOCI) {
  const out = [];
  let byte = 2;
  for (const v of voci) {
    const n = Buffer.byteLength(JSON.stringify(v), 'utf8') + 1;
    if (byte + n > max || out.length >= maxVoci) break;
    out.push(v);
    byte += n;
  }
  return out;
}

// ─── I rifiuti di scrittura (#2188) ─────────────────────────────────────────
// Un Edit o un Write che Claude Code rifiuta è un turno pagato per niente. Il conto viaggia solo nella nota NOTA_RIFIUTI,
// che l'owner legge com'è (il server non guarda le chiavi del rapporto, solo i suoi 64 KB): un campo accanto la
// duplicherebbe. `rapporti --rifiuti` la rilegge con leggiNotaRifiuti.
export const STRUMENTI_SCRITTURA = Object.freeze(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
export const NOTA_RIFIUTI = 'rifiuti di scrittura';
export const RIFIUTO_NON_LETTO = /has not been read yet/i;
export const RIFIUTO_MODIFICATO = /has been modified since read/i;
// Le cause, nell'ordine in cui si decidono: letto prima allo stesso percorso (stato perso: una compattazione), letto
// sotto un'altra cartella (la sessione invece del clone), nominato solo da un comando della shell, mai.
export const CAUSE_NON_LETTO = Object.freeze([['prima', 'letto prima'], ['altraCartella', 'letto in un\'altra cartella'], ['shell', 'solo dalla shell'], ['mai', 'mai letto']]);
// Una shell fra l'ultima lettura e il rifiuto è il lavoro di chi scrive; senza, il file l'ha cambiato qualcun altro.
export const CAUSE_MODIFICATO = Object.freeze([['shell', 'shell in mezzo'], ['senzaShell', 'senza shell in mezzo']]);
export const rifiutiVuoti = () => ({
  nonLetto: Object.fromEntries(CAUSE_NON_LETTO.map(([k]) => [k, 0])),
  modificato: Object.fromEntries(CAUSE_MODIFICATO.map(([k]) => [k, 0])),
});
const somma = (o) => Object.values(o || {}).reduce((t, n) => t + (Number(n) || 0), 0);
const percorsoNorma = (p) => String(p || '').replace(/\\/g, '/').split('/').filter(Boolean);

// I conti stanno sul rapporto fuori dal JSON: nessuna copia del rapporto li porta al server.
function rifiutiDi(rep) {
  if (!Object.prototype.hasOwnProperty.call(rep, 'rifiutiScrittura')) {
    Object.defineProperty(rep, 'rifiutiScrittura', { value: rifiutiVuoti(), enumerable: false, writable: true });
  }
  return rep.rifiutiScrittura;
}

/** Perché `file` non risultava letto, dai percorsi letti e dai comandi della shell venuti prima: una chiave di CAUSE_NON_LETTO. PURA. */
export function causaNonLetto(file, letti, comandi) {
  const parti = percorsoNorma(file);
  if (!parti.length) return 'mai';
  if (letti.has(parti.join('/'))) return 'prima';
  const coda = parti.slice(-2).join('/');
  if (parti.length > 1 && [...letti].some((l) => l === coda || l.endsWith(`/${coda}`))) return 'altraCartella';
  const nome = parti[parti.length - 1];
  if (comandi.some((c) => c.includes(nome))) return 'shell';
  return 'mai';
}

/** La nota coi rifiuti, '' se non ce ne sono. PURA. */
export function notaRifiuti(r) {
  const nl = somma(r && r.nonLetto);
  const mo = somma(r && r.modificato);
  if (!nl && !mo) return '';
  const dettaglio = (cause, conti) => cause.map(([k, etichetta]) => `${etichetta} ${Number(conti && conti[k]) || 0}`).join(', ');
  return `${NOTA_RIFIUTI}: non letto ${nl} (${dettaglio(CAUSE_NON_LETTO, r.nonLetto)}), modificato dopo la lettura ${mo} (${dettaglio(CAUSE_MODIFICATO, r.modificato)})`;
}

/** I conti di una nota di notaRifiuti, o null se la nota non è quella. PURA. */
export function leggiNotaRifiuti(nota) {
  const t = String(nota || '');
  if (!t.startsWith(`${NOTA_RIFIUTI}:`)) return null;
  const r = rifiutiVuoti();
  const numero = (etichetta) => {
    const m = new RegExp(`[(,] ?${etichetta.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} (\\d+)`).exec(t);
    return m ? Number(m[1]) : 0;
  };
  for (const [k, etichetta] of CAUSE_NON_LETTO) r.nonLetto[k] = numero(etichetta);
  for (const [k, etichetta] of CAUSE_MODIFICATO) r.modificato[k] = numero(etichetta);
  return r;
}

// ─── Cosa riempie il contesto, e cosa ha fatto scadere la cache (#2869) ─────
// I token dei risultati si stimano dai caratteri, al rapporto misurato nella sessione stessa (taraturaContesto); senza
// una misura vale questo: 2,06 caratteri a token sui risultati di un worker vero (dicembre 2026, codice e italiano).
export const TOK_PER_CARATTERE = 0.485;
// Sotto questi caratteri misurati la taratura della sessione non regge, e vale TOK_PER_CARATTERE.
export const TARATURA_MIN_CARATTERI = 5000;
export const CONTESTO_PRIMI = 5;
const RIGA_CONTESTO_MAX = 80;
// Le voci dei rewarm stanno nel rapporto (64 KB sul server): i conti interi restano in `rewarm.perCausa`.
export const REWARM_MAX_VOCI = 60;
export const REWARM_MAX_BYTE = 10_000;
// La durata della cache dei sotto-agenti: un'attesa che la supera fa riscrivere il contesto al turno dopo (#2121).
export const SCADENZA_CACHE_S = 300;
export { ATTESA_BLOCCANTE_MAX_S };
// Al suo timeout Claude Code sposta in sottofondo un comando in primo piano e risponde con questa frase: il comando
// continua, ma l'attesa fino al timeout c'è stata (#2793). Il segno resta nella riga, perché il server tiene la forma.
export const RISULTATO_SPOSTATO = /moved to the background/i;
export const SEGNO_SPOSTATA = ' (spostata)';
// La riga tagliata si ferma prima del secondo aspetta: senza il conto, quattro aspetta di fila sembrano un'attesa sola (#3247).
export const segnoAspetta = (n) => (n > 1 ? ` (aspetta ×${n})` : '');
/**
 * La riga di una chiamata dentro `max` caratteri, coi segni che il taglio nasconderebbe: gli aspetta ripetuti, e in
 * fondo (lo cerca il manutentore) se Claude Code l'ha spostata in sottofondo. PURA.
 */
export function rigaConSegno(cosa, max, spostata, aspetta = 0) {
  const segni = `${segnoAspetta(aspetta)}${spostata ? SEGNO_SPOSTATA : ''}`;
  return `${rigaPulita(cosa, max - segni.length)}${segni}`;
}
// Le cause di un rewarm che non sono uno strumento.
export const CAUSA = Object.freeze({ compattazione: 'compattazione', notifica: 'notifica', messaggio: 'messaggio', ignota: '_' });
// Un'immagine di cui non si leggono le misure vale quanto la più grande che il modello riceve (1568 px di lato, ~1,15 MP).
const IMMAGINE_TOK_MAX = 1600;
const IMMAGINE_LATO_MAX = 1568;
// Le note sui tagli si rifanno sui conti interi: chi le trova in un rapporto da sommare le salta.
export const NOTE_DEI_TAGLI = /^(strumenti falliti|attese oltre|rewarm elencati)/;

// Il titolo d'apertura di un ruolo (routines/roles/*.md) in un risultato: a capo, a capo scritto in un JSON
// (la stampa di dispatch) o dopo il numero di riga di Read.
export const RIGA_DEL_RUOLO = /(?:^|\n|\\n|\t)# Ruolo: /;

/** Una riga prima di `since`: la prima richiesta (l'ultima usage del suo messaggio) e se un ruolo era già arrivato. Muta `p`. */
function osservaPrimaDelBiglietto(p, e, riga) {
  const msg = e.message && typeof e.message === 'object' ? e.message : null;
  if (!msg) return;
  if (e.type === 'assistant' && !rigaSintetica(msg)) {
    const id = typeof msg.id === 'string' && msg.id ? msg.id : `riga-${riga}`;
    if (!p.id) p.id = id;
    if (p.id === id && msg.usage && typeof msg.usage === 'object') { p.u = msg.usage; p.model = msg.model; }
  }
  if (e.type === 'user' && Array.isArray(msg.content)
    && msg.content.some((b) => b && b.type === 'tool_result' && RIGA_DEL_RUOLO.test(testoDi(b.content)))) p.altroRuolo = true;
}

/** La prima richiesta della sessione: quella prima del biglietto se c'è (0 se la sessione aveva già un ruolo), o `contesto`. PURA. */
function contestoDellaPrima(p, contesto) {
  if (!p.u) return contesto;
  if (p.altroRuolo) return 0;
  const { input, cacheWrite, cacheRead } = valutaUso(p.u, p.model);
  return input + cacheWrite + cacheRead;
}
export const contestoVuoto = () => ({ tokPerCar: TOK_PER_CARATTERE, misurata: false, tok: 0, perStrumento: {}, bash: [], risultati: [] });
export const rewarmVuoto = () => ({ perCausa: {}, voci: [] });

/** I token di un blocco immagine: dalle misure scritte in testa a un PNG, o il massimo. PURA. */
export function tokImmagine(blocco) {
  const data = blocco && blocco.source && typeof blocco.source.data === 'string' ? blocco.source.data : '';
  let w = 0;
  let h = 0;
  const testa = Buffer.from(data.slice(0, 32), 'base64');
  if (testa.length >= 24 && testa.readUInt32BE(0) === 0x89504e47) { w = testa.readUInt32BE(16); h = testa.readUInt32BE(20); }
  if (!(w > 0 && h > 0)) return IMMAGINE_TOK_MAX;
  const scala = Math.min(1, IMMAGINE_LATO_MAX / Math.max(w, h));
  return Math.min(IMMAGINE_TOK_MAX, Math.ceil((w * scala * h * scala) / 750));
}

/** I caratteri di testo e i token delle immagini di un tool_result. PURA. */
export function misuraRisultato(content) {
  if (typeof content === 'string') return { car: content.length, img: 0 };
  let car = 0;
  let img = 0;
  for (const c of Array.isArray(content) ? content : []) {
    if (typeof c === 'string') car += c.length;
    else if (c && c.type === 'image') img += tokImmagine(c);
    else if (c && typeof c.text === 'string') car += c.text.length;
  }
  return { car, img };
}

/**
 * Di cosa parla una chiamata, per gli elenchi del contesto: il comando senza il `cd` d'apertura (ogni worker comincia
 * così e la riga finiva lì), il file dalle ultime tre parti, lo schema cercato, la descrizione. PURA.
 */
export function etichettaChiamata(input) {
  const i = input && typeof input === 'object' ? input : {};
  const stringa = (v) => (typeof v === 'string' ? v : '');
  let s = '';
  if (stringa(i.command)) {
    s = i.command.split('\n')[0];
    for (let prima = ''; prima !== s;) { prima = s; s = s.replace(/^\s*cd\s+("[^"]*"|'[^']*'|\S+)\s*(&&|;)\s*/, ''); }
  } else if (stringa(i.file_path) || stringa(i.notebook_path)) {
    s = percorsoNorma(i.file_path || i.notebook_path).slice(-3).join('/');
  } else {
    s = stringa(i.pattern) || stringa(i.description) || stringa(i.url) || stringa(i.query) || stringa(i.prompt);
  }
  return rigaPulita(s, RIGA_CONTESTO_MAX);
}

/**
 * Token per carattere misurati nella sessione: fra due turni che hanno in mezzo solo risultati di testo, il contesto
 * cresce dell'output del primo più i risultati. `tratti`: [{ car, token }] già filtrati. PURA.
 */
export function taraturaContesto(tratti) {
  let car = 0;
  let tok = 0;
  // Su un tratto corto l'output del turno prima (il ragionamento) pesa più dei risultati: la misura sarebbe rumore.
  for (const t of Array.isArray(tratti) ? tratti : []) {
    if (Number(t.car) >= 1000 && Number(t.token) > 0) { car += Number(t.car); tok += Number(t.token); }
  }
  const r = car >= TARATURA_MIN_CARATTERI ? tok / car : NaN;
  return Number.isFinite(r) && r > 0.05 && r < 2 ? { tokPerCar: Math.round(r * 1000) / 1000, misurata: true } : { tokPerCar: TOK_PER_CARATTERE, misurata: false };
}

/**
 * Il contesto dai risultati letti ([{ nome, cosa, car, img }]): token per strumento, i comandi della shell con l'uscita
 * più lunga (sommati per comando) e i risultati singoli più lunghi. PURA.
 */
export function contestoDaiRisultati(risultati, taratura) {
  const out = Object.assign(contestoVuoto(), taratura || {});
  const shell = new Map();
  const singoli = [];
  for (const r of Array.isArray(risultati) ? risultati : []) {
    const tok = Math.round((Number(r.car) || 0) * out.tokPerCar + (Number(r.img) || 0));
    const nome = chiaveSicura(r.nome);
    const g = out.perStrumento[nome] || (out.perStrumento[nome] = { n: 0, tok: 0 });
    g.n += 1; g.tok += tok; out.tok += tok;
    if (nome === 'Bash' || nome === 'PowerShell') {
      const c = shell.get(r.cosa) || { cosa: r.cosa, n: 0, tok: 0 };
      c.n += 1; c.tok += tok;
      shell.set(r.cosa, c);
    }
    singoli.push({ strumento: nome, cosa: r.cosa, tok });
  }
  const primi = (xs) => xs.filter((x) => x.tok > 0).sort((a, b) => b.tok - a.tok).slice(0, CONTESTO_PRIMI);
  out.bash = primi([...shell.values()]);
  out.risultati = primi(singoli);
  return out;
}

/**
 * Cosa c'è stato fra un turno e il seguente, il perché della sua attesa: una compattazione, se c'è (riscrive il contesto
 * da sé); se no lo strumento che ha messo più tempo a rispondere; poi una notifica, un'attesa del fornitore, un
 * messaggio. PURA.
 */
export function causaDelTratto(t) {
  if (!t) return { strumento: CAUSA.ignota, cosa: '' };
  if (t.compattazione) return { strumento: CAUSA.compattazione, cosa: '' };
  const lungo = (Array.isArray(t.risultati) ? t.risultati : []).reduce((m, r) => (!m || (Number(r.s) || 0) > (Number(m.s) || 0) ? r : m), null);
  if (lungo) return { strumento: lungo.nome, cosa: lungo.cosa || '' };
  if (typeof t.notifica === 'string') return { strumento: CAUSA.notifica, cosa: t.notifica };
  if (t.api) return { strumento: ATTESA_FORNITORE, cosa: 'attesa dichiarata dal fornitore' };
  if (t.messaggio) return { strumento: CAUSA.messaggio, cosa: '' };
  return { strumento: CAUSA.ignota, cosa: '' };
}

/**
 * Una voce di rewarm nel conto per causa: turni, token, dollari, secondi d'attesa, e quanti e quanto dopo un'attesa oltre
 * la durata della cache (gli altri sono contesto cresciuto in un colpo). Muta `perCausa`. PURA.
 */
function sommaCausa(perCausa, causa, v) {
  const k = chiaveSicura(causa);
  const g = perCausa[k] || (perCausa[k] = { turni: 0, tok: 0, usd: 0, s: 0, scaduti: 0, scadutiUsd: 0 });
  const usd = (a, b) => Math.round(((Number(a) || 0) + (Number(b) || 0)) * 10000) / 10000;
  g.turni += Number(v.turni) || 0;
  g.tok += Number(v.tok) || 0;
  g.usd = usd(g.usd, v.usd);
  g.s += Number(v.s) || 0;
  g.scaduti = (Number(g.scaduti) || 0) + (Number(v.scaduti) || 0);
  g.scadutiUsd = usd(g.scadutiUsd, v.scadutiUsd);
}

/** Il sommario di una notifica di Claude Code, accorciato. PURA. */
function sommarioNotifica(e) {
  const msg = e && e.message;
  const testo = msg && (typeof msg.content === 'string' ? msg.content
    : Array.isArray(msg.content) ? msg.content.map((b) => (b && typeof b.text === 'string' ? b.text : '')).join('\n') : '');
  const m = /<summary>([\s\S]*?)<\/summary>/.exec(String(testo || (e && e.content) || ''));
  return rigaPulita(m ? m[1] : '', RIGA_CONTESTO_MAX);
}

/**
 * Gli elenchi dentro il budget, e la nota quando ne resta fuori qualcosa: i falliti in ordine di tempo, le attese dalla
 * più lunga, i rewarm dal più caro. Muta `rep`. PURA.
 */
export function stringiElenchi(rep) {
  const falliti = Array.isArray(rep.falliti) ? rep.falliti : [];
  const attese = (Array.isArray(rep.attese) ? rep.attese : []).slice().sort((a, b) => (Number(b.s) || 0) - (Number(a.s) || 0));
  rep.falliti = dentroBudget(falliti);
  rep.attese = dentroBudget(attese);
  rep.rewarm = rep.rewarm || rewarmVuoto();
  const voci = (Array.isArray(rep.rewarm.voci) ? rep.rewarm.voci : []).slice().sort((a, b) => (Number(b.usd) || 0) - (Number(a.usd) || 0));
  rep.rewarm.voci = dentroBudget(voci, REWARM_MAX_BYTE, REWARM_MAX_VOCI);
  rep.notes = (rep.notes || []).filter((n) => !NOTE_DEI_TAGLI.test(n) && !n.startsWith(`${NOTA_RIFIUTI}:`));
  const rifiuti = notaRifiuti(rep.rifiutiScrittura);
  if (rifiuti) rep.notes.push(rifiuti);
  const errori = Math.max(Number(rep.tools && rep.tools.errors) || 0, falliti.length);
  if (errori > rep.falliti.length) rep.notes.push(`strumenti falliti ${errori}, elencati i primi ${rep.falliti.length}`);
  const lunghe = Math.max(Number(rep.atteseOltre30) || 0, attese.length);
  if (lunghe > rep.attese.length) rep.notes.push(`attese oltre ${ATTESA_MIN_S} s ${lunghe}, elencate le ${rep.attese.length} più lunghe`);
  const riscaldati = Math.max(Object.values(rep.rewarm.perCausa || {}).reduce((t, g) => t + (Number(g && g.turni) || 0), 0), voci.length);
  if (riscaldati > rep.rewarm.voci.length) rep.notes.push(`rewarm elencati ${rep.rewarm.voci.length} su ${riscaldati}, dai più cari`);
  return rep;
}

/**
 * Il checkout principale di una cartella di lavoro separata (git worktree),
 * o '' se `cwd` è già il checkout principale, un repo nudo, o non è git.
 * Claude Code scrive i transcript nella cartella del progetto da cui la
 * sessione è partita: chi lavora in `.claude/worktrees/<nome>` li trova lì.
 */
export function checkoutPrincipale(cwd) {
  // Il clone di un worker ha la sua .git: la sessione è partita dalla cartella che il marcatore nomina (#1182).
  const worker = marcatoreWorker(cwd);
  if (worker) return resolve(worker.principale);
  try {
    const comune = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    if (!comune || basename(comune) !== '.git') return '';
    const principale = resolve(dirname(comune));
    return principale === resolve(cwd) ? '' : principale;
  } catch (_) {
    return '';
  }
}

/** Un transcript è quello di un sotto-agente se sta in `<sessione>/subagents/`. PURA. */
export function eSottoAgente(file) {
  return basename(dirname(file)) === 'subagents';
}

/** L'id di un sotto-agente dal nome del suo transcript (`agent-<id>.jsonl`). PURA. */
export function agentIdDi(file) {
  return basename(file, '.jsonl').replace(/^agent-/, '');
}

/**
 * Il meta di un sotto-agente: Claude Code scrive accanto a ogni transcript
 * `agent-<id>.meta.json` con `parentAgentId` (chi lo ha lanciato) e
 * `toolUseId` (la chiamata Agent che lo ha lanciato). È il legame vero
 * figlio → lanciatore; il tempo è solo un ripiego (giro 6 della verifica del
 * 16/09/2026). Torna null se il file manca o non è JSON.
 */
export function leggiMeta(file) {
  const p = file.replace(/\.jsonl$/, '.meta.json');
  try {
    const m = JSON.parse(readFileSync(p, 'utf8'));
    return m && typeof m === 'object' ? m : null;
  } catch (_) {
    return null;
  }
}

/** Il transcript del lanciatore dichiarato dal meta, se sta nella stessa cartella; altrimenti ''. */
function lanciatoreDi(file) {
  const meta = leggiMeta(file);
  const pid = meta && typeof meta.parentAgentId === 'string' ? meta.parentAgentId.trim() : '';
  if (!pid) return '';
  for (const nome of [`agent-${pid}.jsonl`, `${pid}.jsonl`]) {
    const p = join(dirname(file), nome);
    if (existsSync(p) && resolve(p) !== resolve(file)) return p;
  }
  return '';
}

/**
 * I transcript di una cartella del progetto, con la data dell'ultima
 * scrittura: i `.jsonl` delle sessioni E quelli dei loro sotto-agenti
 * (`<sessione>/subagents/*.jsonl`). Nelle routine i worker SONO sotto-agenti
 * dell'orchestratore (routines/roles/orchestrator.md): il transcript scritto
 * più di recente è quello di chi sta rilasciando, e fino al 16/09/2026 il
 * rapporto guardava solo le sessioni, cioè prendeva l'orchestratore con
 * dentro tutti i worker del giro (verifica del giro 2).
 */
function candidatiIn(cartella) {
  const out = [];
  for (const n of readdirSync(cartella)) {
    const p = join(cartella, n);
    if (n.endsWith('.jsonl')) { out.push({ p, m: recenzaDi(p) }); continue; }
    const sub = join(p, 'subagents');
    let figli = [];
    try { figli = readdirSync(sub); } catch (_) { continue; }
    for (const f of figli) {
      if (!f.endsWith('.jsonl')) continue;
      const pf = join(sub, f);
      out.push({ p: pf, m: recenzaDi(pf) });
    }
  }
  return out;
}

/**
 * Quanto è «recente» un transcript: la data dell'ultimo messaggio
 * dell'assistente che contiene, e la data di scrittura del file solo se non
 * se ne trova uno in coda. La sessione madre, ferma ad aspettare un
 * sotto-agente, continua a ricevere righe di servizio (code, promemoria,
 * allegati) e il suo file può risultare scritto DOPO quello del sotto-agente
 * che sta rilasciando: ma un messaggio dell'assistente, in quel momento, lo
 * scrive solo il sotto-agente.
 */
function recenzaDi(file) {
  const dalContenuto = ultimoAssistantMs(file);
  if (Number.isFinite(dalContenuto)) return dalContenuto;
  try { return statSync(file).mtimeMs; } catch (_) { return 0; }
}

const CODA_BYTE = 512 * 1024;

/** La data dell'ultimo messaggio dell'assistente negli ultimi 512 KB del file, o NaN. */
export function ultimoAssistantMs(file) {
  let fd = null;
  try {
    const size = statSync(file).size;
    if (!size) return NaN;
    const da = Math.max(0, size - CODA_BYTE);
    const buf = Buffer.alloc(size - da);
    fd = openSync(file, 'r');
    readSync(fd, buf, 0, buf.length, da);
    const righe = buf.toString('utf8').split('\n');
    for (let i = righe.length - 1; i >= 0; i -= 1) {
      const r = righe[i];
      if (!r.includes('"type":"assistant"')) continue;
      const m = r.match(/"timestamp":"([^"]+)"/);
      const ms = m ? Date.parse(m[1]) : NaN;
      if (Number.isFinite(ms)) return ms;
    }
    return NaN;
  } catch (_) {
    return NaN;
  } finally {
    if (fd !== null) { try { closeSync(fd); } catch (_) { /* già chiuso */ } }
  }
}

/**
 * Trova il transcript. `explicit` vince, poi `env`, poi il `.jsonl` scritto
 * più di recente — sessione o sotto-agente — nella cartella del progetto (e,
 * da una cartella di lavoro separata, in quella del checkout principale).
 * Se il più recente è un sotto-agente il cui meta punta a un lanciatore
 * nella stessa cartella, si risale a lui: al rilascio un figlio in sottofondo
 * ancora vivo è più recente del worker, ma il rapporto è del worker (giro 6).
 * Torna { file, note } — `file` vuoto se non c'è niente, con la nota che
 * spiega dove si è guardato.
 */
/** Le cartelle dei transcript di questa cartella di lavoro (e del checkout principale, da un worktree). */
export function cartelleTranscript({ env = process.env, cwd = process.cwd(), configDir = '' } = {}) {
  const base = configDir || env.CLAUDE_CONFIG_DIR || join(os.homedir(), '.claude');
  const cartelle = [];
  for (const dir of [resolve(cwd), checkoutPrincipale(cwd)]) {
    if (!dir) continue;
    const c = join(base, 'projects', slugProgetto(dir));
    if (!cartelle.includes(c)) cartelle.push(c);
  }
  const s = cartellaDellaSessione(join(base, 'projects'), env.CLAUDE_CODE_SESSION_ID);
  if (s && !cartelle.includes(s)) cartelle.push(s);
  return cartelle;
}

/** La cartella di progetto col transcript della sessione `id`, o ''. */
function cartellaDellaSessione(progetti, id) {
  const s = String(id || '').trim();
  if (!/^[A-Za-z0-9_-]+$/.test(s)) return '';
  let nomi = [];
  try { nomi = readdirSync(progetti); } catch (_) { return ''; }
  const n = nomi.find((d) => existsSync(join(progetti, d, `${s}.jsonl`)));
  return n ? join(progetti, n) : '';
}

export function trovaTranscript({ explicit = '', env = process.env, cwd = process.cwd(), configDir = '' } = {}) {
  const dichiarato = String(explicit || env.FILO_TRANSCRIPT || '').trim();
  if (dichiarato) {
    return existsSync(dichiarato) ? { file: dichiarato, note: '' } : { file: '', note: `transcript indicato ma assente: ${dichiarato}` };
  }
  const cartelle = cartelleTranscript({ env, cwd, configDir });
  const guardate = [];
  const candidati = [];
  for (const cartella of cartelle) {
    if (!existsSync(cartella)) continue;
    guardate.push(cartella);
    try {
      candidati.push(...candidatiIn(cartella));
    } catch (e) {
      return { file: '', note: `cartella dei transcript illeggibile (${cartella}): ${String(e && e.message)}` };
    }
  }
  if (!guardate.length) return { file: '', note: `nessuna cartella di transcript per questa sessione (${cartelle.join(' né ')})` };
  if (!candidati.length) return { file: '', note: `nessun transcript in ${guardate.join(' né ')}` };
  candidati.sort((a, b) => b.m - a.m);
  let scelto = candidati[0].p;
  const visti = new Set([resolve(scelto)]);
  while (eSottoAgente(scelto)) {
    const su = lanciatoreDi(scelto);
    if (!su || visti.has(resolve(su))) break;
    visti.add(resolve(su));
    scelto = su;
  }
  return { file: scelto, note: '' };
}

/**
 * Il cuore: legge le righe (un iterabile, anche asincrono) e produce il
 * rapporto. Turno = messaggio assistant con `usage`, contato una volta per
 * id. Turno freddo = cache letta 0 e cache scritta ≥ 20.000, escluso il
 * primo. `timeouts` = tool_result col testo «timed out»; `subagents` =
 * tool_use di nome Agent o Task; `longestToolS` = distanza massima fra un
 * tool_use e il suo tool_result.
 */
export async function analizzaRighe(righe, { role = '', ticket = '', since = '', finestreAgent = null, continua = false } = {}) {
  const rep = rapportoVuoto({ role, ticket });
  // L'usage di ogni messaggio, per id: un messaggio su più righe (pensa, poi
  // chiama uno strumento) porta sulla PRIMA riga un output parziale (2, 5, 7
  // token) e sull'ultima quello vero (163, 273, 309: verificato sui file di
  // questa macchina il 16/09/2026). Vale l'ultima usage vista per quell'id;
  // fino al giro 2 valeva la prima, e l'output usciva sei volte più basso.
  const usi = new Map();
  const strumentiVisti = new Set();
  const inCorso = new Map();
  const modelli = new Set();
  const sconosciuti = new Map();
  const velocitaIgnote = new Map();
  // Nome, descrizione e forma di ogni chiamata, per i falliti e le attese; i falliti che aspettano la chiamata dopo.
  const chiamate = new Map();
  let senzaSeguito = [];
  // Per la causa dei rifiuti di scrittura: i percorsi letti o scritti (con l'ordine dell'ultima volta) e i comandi.
  const letti = new Set();
  const tocchi = new Map();
  const comandi = [];
  let ultimaShell = -1;
  // #2869: i risultati letti, e per ogni turno il tratto che lo precede (cosa è arrivato, quando è finito il turno prima).
  const risultati = [];
  const nuovoTratto = () => ({ risultati: [], car: 0, pulito: true, ultimoMs: NaN });
  let tratto = nuovoTratto();
  const tratti = new Map();
  let fineTurnoMs = NaN;
  // `since`: solo quello che è successo da quel momento (il biglietto di
  // questo giro): quando l'orchestratore rilascia il biglietto di un worker
  // morto, il suo transcript è quello scelto, e senza finestra ci finirebbero
  // tutti i worker del giro.
  const sinceMs = since ? Date.parse(String(since)) : NaN;
  let primoMs = Infinity;
  let ultimoMs = -Infinity;
  let illeggibili = 0;
  let riga = 0;
  let ruoloArrivato = false;
  let idDopoRuolo = '';
  // Il biglietto nasce dopo la prima richiesta (quella che lo chiede): la prima della sessione si cerca anche prima di
  // `since`, e vale se prima del biglietto non era arrivato il ruolo di un altro.
  const primaDelBiglietto = { id: '', u: null, model: '', altroRuolo: false };

  for await (const linea of righe) {
    riga += 1;
    const t = String(linea || '').trim();
    if (!t) continue;
    let e;
    try { e = JSON.parse(t); } catch (_) { illeggibili += 1; continue; }
    if (!e || typeof e !== 'object') continue;
    if (!rep.sessionId && typeof e.sessionId === 'string') rep.sessionId = e.sessionId;
    const ms = e.timestamp ? Date.parse(e.timestamp) : NaN;
    if (Number.isFinite(sinceMs) && Number.isFinite(ms) && ms < sinceMs) { osservaPrimaDelBiglietto(primaDelBiglietto, e, riga); continue; }
    if (Number.isFinite(ms)) { if (ms < primoMs) primoMs = ms; if (ms > ultimoMs) ultimoMs = ms; }
    const fornitore = attesaDichiarata(e);
    if (fornitore) {
      const s = Math.round((fornitore.finoMs - fornitore.inizioMs) / 1000);
      if (s > ATTESA_MIN_S) {
        rep.atteseOltre30 += 1;
        const tentativo = fornitore.tentativo ? `, tentativo ${fornitore.tentativo}${fornitore.di ? ` di ${fornitore.di}` : ''}` : '';
        rep.attese.push({ strumento: ATTESA_FORNITORE, cosa: `attesa dichiarata dal fornitore${tentativo}`, s });
      }
      tratto.api = true;
    }
    if (e.type === 'system' && e.subtype === 'compact_boundary') { tratto.compattazione = true; tratto.pulito = false; }
    const msg = e.message && typeof e.message === 'object' ? e.message : null;
    if (e.type !== 'assistant' && Number.isFinite(ms)) tratto.ultimoMs = ms;
    if (e.type === 'queue-operation' || e.type === 'attachment') {
      if (testaNotifica(e)) tratto.notifica = sommarioNotifica({ content: e.content || (e.attachment && e.attachment.prompt) });
    }
    if (!msg) continue;
    // Le righe col modello «<synthetic>» (una richiesta interrotta, un errore
    // dell'API) hanno usage a zero e non sono un turno: contate, gonfiavano i
    // turni e lasciavano in ogni rapporto la nota del modello sconosciuto
    // (giro del 14/09, terza verifica: 36 righe così nei transcript di una
    // macchina sola).
    if (e.type === 'assistant' && rigaSintetica(msg)) continue;

    if (e.type === 'assistant') {
      const u = msg.usage && typeof msg.usage === 'object' ? msg.usage : null;
      const id = typeof msg.id === 'string' && msg.id ? msg.id : `riga-${riga}`;
      if (!tratti.has(id)) {
        tratti.set(id, Object.assign(tratto, { daMs: fineTurnoMs, aMs: Number.isFinite(tratto.ultimoMs) ? tratto.ultimoMs : ms }));
        tratto = nuovoTratto();
        if (ruoloArrivato && !idDopoRuolo) idDopoRuolo = id;
      }
      if (Number.isFinite(ms)) fineTurnoMs = ms;
      if (u) usi.set(id,{ u, model: msg.model, effort: typeof e.effort === 'string' && e.effort ? e.effort : (usi.get(id) || {}).effort });
      const blocchi = Array.isArray(msg.content) ? msg.content : [];
      for (const b of blocchi) {
        if (!b || b.type !== 'tool_use') continue;
        const bid = typeof b.id === 'string' && b.id ? b.id : `${id}:${strumentiVisti.size}`;
        if (strumentiVisti.has(bid)) continue;
        strumentiVisti.add(bid);
        rep.tools.total += 1;
        const nome = chiaveSicura(b.name);
        rep.tools.byName[nome] = (rep.tools.byName[nome] || 0) + 1;
        if (b.name === 'Agent' || b.name === 'Task') {
          rep.subagents += 1;
          // La finestra in cui quel sotto-agente ha lavorato: da questa
          // chiamata al suo risultato. Serve a ritrovare il suo transcript
          // quando chi rilascia e' a sua volta un sotto-agente (figliDelSottoAgente).
          if (Array.isArray(finestreAgent) && Number.isFinite(ms)) finestreAgent.push({ id: bid, inizio: ms, fine: Infinity });
        }
        if (Number.isFinite(ms)) inCorso.set(bid, ms);
        const input = b.input && typeof b.input === 'object' ? b.input : {};
        let firma = '';
        try { firma = JSON.stringify(input); } catch (_) { firma = ''; }
        // Senza descrizione, la prima riga del comando: quaranta prove fallite non devono diventare quaranta «Bash» uguali.
        const comando = typeof input.command === 'string' ? input.command.split('\n')[0] : '';
        const info = { nome, cosa: rigaPulita(typeof input.description === 'string' && input.description.trim() ? input.description : comando, RIGA_COSA_MAX), firma, etichetta: etichettaChiamata(input), aspetta: aspettaNelComando(input.command) };
        const ordine = rep.tools.total;
        const conta = (n) => { rep.tools.byName[n] = (rep.tools.byName[n] || 0) + 1; };
        // Monitor lancia un comando come la shell, o apre un indirizzo da sé (#2337.1).
        if ((b.name === 'Bash' || b.name === 'PowerShell' || b.name === 'Monitor') && typeof input.command === 'string') {
          comandi.push(input.command);
          ultimaShell = ordine;
          // Il server ritira la fiducia del manutentore a ogni strumento fuori dall'elenco pulito (#2337): la rete della shell conta a parte.
          if (chiamaLaRete(input.command)) conta(STRUMENTO_RETE);
          if (leggeIRamiDeiWorker(input.command)) conta(STRUMENTO_RAMI);
        }
        if (b.name === 'Monitor' && input.ws && typeof input.ws === 'object' && input.ws.url) conta(STRUMENTO_RETE);
        const file = percorsoNorma(typeof input.file_path === 'string' ? input.file_path : input.notebook_path).join('/');
        if (file && (b.name === 'Read' || STRUMENTI_SCRITTURA.includes(b.name))) {
          Object.assign(info, { file, ordine });
          if (b.name !== 'Read') info.scrittura = { causa: causaNonLetto(file, letti, comandi), shellInMezzo: ultimaShell > (tocchi.has(file) ? tocchi.get(file) : -1) };
        }
        chiamate.set(bid, info);
        for (const f of senzaSeguito) f.voce.dopo = rigaDopo(f.chiamata, info);
        senzaSeguito = [];
      }
    } else if (e.type === 'user') {
      const blocchi = Array.isArray(msg.content) ? msg.content : [];
      if (!blocchi.length || blocchi.some((b) => !b || b.type !== 'tool_result')) {
        tratto.pulito = false;
        if (testaNotifica(e)) tratto.notifica = sommarioNotifica(e);
        else tratto.messaggio = true;
      }
      for (const b of blocchi) {
        if (!b || b.type !== 'tool_result') continue;
        const chiamataDi = chiamate.get(b.tool_use_id) || { nome: '_', etichetta: '' };
        const { car, img } = misuraRisultato(b.content);
        risultati.push({ nome: chiamataDi.nome, cosa: chiamataDi.etichetta, car, img });
        if (!ruoloArrivato && RIGA_DEL_RUOLO.test(testoDi(b.content))) ruoloArrivato = true;
        tratto.car += car;
        if (img) tratto.pulito = false;
        // Un timeout è un risultato IN ERRORE che comincia con «Command timed
        // out after …»: il testo di un file letto che contiene quelle parole
        // (uno spec, questo script) non lo è. Fino al giro 3 contava anche
        // quello, e il rapporto di una verifica diceva «timeout 2» senza che
        // nessun comando fosse scaduto.
        if (b.is_error === true && /timed out/i.test(testoDi(b.content).split('\n')[0])) rep.tools.timeouts += 1;
        if (b.is_error === true) rep.tools.errors += 1;
        const chiamata = chiamate.get(b.tool_use_id) || { nome: '_', cosa: '', firma: '' };
        if (b.is_error === true) {
          const voce = { strumento: chiamata.nome, ...(chiamata.cosa ? { cosa: chiamata.cosa } : {}), errore: rigaErrore(b.content), dopo: '' };
          rep.falliti.push(voce);
          senzaSeguito.push({ voce, chiamata });
          if (chiamata.scrittura) {
            const testo = testoDi(b.content);
            const r = rifiutiDi(rep);
            if (RIFIUTO_NON_LETTO.test(testo)) r.nonLetto[chiamata.scrittura.causa] += 1;
            else if (RIFIUTO_MODIFICATO.test(testo)) r.modificato[chiamata.scrittura.shellInMezzo ? 'shell' : 'senzaShell'] += 1;
          }
        } else if (chiamata.file) {
          letti.add(chiamata.file);
          tocchi.set(chiamata.file, chiamata.ordine);
        }
        if (Array.isArray(finestreAgent) && Number.isFinite(ms)) {
          const f = finestreAgent.find((x) => x.id === b.tool_use_id);
          if (f) f.fine = ms;
        }
        const inizio = inCorso.get(b.tool_use_id);
        const spostata = RISULTATO_SPOSTATO.test(testoDi(b.content).split('\n')[0]);
        tratto.risultati.push({ nome: chiamataDi.nome, cosa: rigaConSegno(chiamataDi.etichetta, RIGA_CONTESTO_MAX, spostata, chiamataDi.aspetta), s: inizio !== undefined && Number.isFinite(ms) ? (ms - inizio) / 1000 : 0 });
        if (inizio !== undefined) {
          inCorso.delete(b.tool_use_id);
          if (Number.isFinite(ms)) {
            const s = Math.round(((ms - inizio) / 1000) * 10) / 10;
            rep.longestToolS = Math.max(rep.longestToolS, s);
            if (s > ATTESA_MIN_S) {
              rep.atteseOltre30 += 1;
              rep.attese.push({ strumento: chiamata.nome, cosa: rigaConSegno(chiamata.cosa, RIGA_COSA_MAX, spostata, chiamata.aspetta), s: Math.round(s) });
            }
          }
        }
      }
    }
  }

  // I conti, a fine lettura, con l'ULTIMA usage di ogni messaggio (in ordine
  // di prima comparsa: il primo turno non è mai «freddo»).
  let costo = 0;
  const dollariCache = cacheVuota();
  const misure = [];
  let turnoPrima = null;
  for (const [id, { u, model, effort }] of usi) {
    const { input, cacheWrite: cw, cacheRead: cr, output: out, fam, costo: c, cache, oltreSoglia, velocita } = valutaUso(u, model);
    const t = tratti.get(id);
    const contesto = input + cw + cr;
    if (turnoPrima && t && t.pulito && t.car > 0) misure.push({ car: t.car, token: contesto - turnoPrima.contesto - turnoPrima.out });
    turnoPrima = { contesto, out };
    rep.turns += 1;
    if (oltreSoglia) rep.oltreSoglia[chiaveSicura(model)] = (rep.oltreSoglia[chiaveSicura(model)] || 0) + 1;
    if (effort) rep.effort[chiaveSicura(effort)] = (rep.effort[chiaveSicura(effort)] || 0) + 1;
    if ((rep.turns > 1 || continua) && cr === 0 && cw >= 20000) rep.coldTurns += 1;
    dollariCache.scrittaUsd += cache.scritta;
    dollariCache.sovrapprezzoOraUsd += cache.sovrapprezzoOra;
    dollariCache.risparmioSeTuttoUsd += cache.risparmioOra;
    if ((rep.turns > 1 || continua) && cw >= 20000 && cw > cr) {
      rep.rewarmTurns += 1; rep.rewarmTokens += cw;
      dollariCache.rewarmUsd += cache.scritta;
      dollariCache.risparmioOraUsd += cache.risparmioOra;
      const causa = causaDelTratto(t);
      const s = t && Number.isFinite(t.aMs) && Number.isFinite(t.daMs) ? Math.max(0, Math.round((t.aMs - t.daMs) / 1000)) : 0;
      const voce = { strumento: causa.strumento, ...(causa.cosa ? { cosa: causa.cosa } : {}), s, tok: cw, usd: Math.round(cache.scritta * 10000) / 10000 };
      rep.rewarm.voci.push(voce);
      const scaduta = s >= SCADENZA_CACHE_S;
      sommaCausa(rep.rewarm.perCausa, causa.strumento, { turni: 1, tok: cw, usd: voce.usd, s, scaduti: scaduta ? 1 : 0, scadutiUsd: scaduta ? voce.usd : 0 });
    }
    rep.maxContextTokens = Math.max(rep.maxContextTokens, input + cw + cr);
    const ci = contestoInizialeDi(rep);
    if (rep.turns === 1 && !continua) ci.primo = contestoDellaPrima(primaDelBiglietto, contesto);
    if (id === idDopoRuolo) ci.ruolo = contesto;
    const perModello = perModelloDi(rep);
    const pm = perModello[chiaveSicura(model)] || (perModello[chiaveSicura(model)] = { usd: 0, turni: 0 });
    pm.usd += c;
    pm.turni += 1;
    rep.tokens.input += input;
    rep.tokens.cacheWrite += cw;
    rep.tokens.cacheRead += cr;
    rep.tokens.output += out;
    if (typeof model === 'string' && model) modelli.add(model);
    if (!fam.known && model) sconosciuti.set(String(model), fam.key);
    if (!velocita.known) {
      const k = JSON.stringify([String(model || ''), velocita.speed]);
      const prima = velocitaIgnote.get(k);
      velocitaIgnote.set(k, { model: String(model || ''), speed: velocita.speed, molt: velocita.molt, key: fam.key, turni: (prima ? prima.turni : 0) + 1 });
    }
    costo += c;
  }

  rep.models = [...modelli];
  if (Number.isFinite(primoMs)) rep.startedAt = new Date(primoMs).toISOString();
  if (Number.isFinite(ultimoMs)) rep.endedAt = new Date(ultimoMs).toISOString();
  if (Number.isFinite(primoMs) && Number.isFinite(ultimoMs)) rep.durationS = Math.round((ultimoMs - primoMs) / 1000);
  rep.costUsd = Math.round(costo * 10000) / 10000;
  for (const g of Object.values(perModelloDi(rep))) g.usd = Math.round(g.usd * 10000) / 10000;
  for (const k of CACHE_VOCI) rep.cache[k] = Math.round(dollariCache[k] * 10000) / 10000;
  rep.contesto = contestoDaiRisultati(risultati, taraturaContesto(misure));
  for (const [m, key] of sconosciuti) rep.notes.push(`modello sconosciuto «${m}»: costo calcolato a tariffa ${NOMI_TARIFFA[key]}`);
  for (const v of velocitaIgnote.values()) {
    const turni = v.turni === 1 ? '1 turno calcolato' : `${v.turni} turni calcolati`;
    const tariffa = v.molt === 1 ? `a tariffa ${NOMI_TARIFFA[v.key]}` : `a ${v.molt}× la tariffa ${NOMI_TARIFFA[v.key]}`;
    rep.notes.push(`velocità «${v.speed}» non a listino per «${v.model || '(senza modello)'}»: ${turni} ${tariffa}`);
  }
  if (illeggibili) rep.notes.push(`${illeggibili} righe del transcript non erano JSON e sono state saltate`);
  for (const f of senzaSeguito) f.voce.dopo = rigaDopo(f.chiamata, null);
  return stringiElenchi(rep);
}

/** Le righe di un file, una alla volta. */
function righeDelFile(file) {
  return createInterface({ input: createReadStream(file, { encoding: 'utf8' }), crlfDelay: Infinity });
}

/**
 * I dollari spesi finora nei transcript `file` da `since` (ISO), col listino del rapporto: la misura in corsa del tetto
 * di costo di un compito (#2303). Un file illeggibile non conta e si dice in `illeggibili`.
 */
export async function costoDeiFile(file, { since = '' } = {}) {
  let usd = 0;
  let illeggibili = 0;
  for (const f of Array.isArray(file) ? file : []) {
    try {
      usd += Number((await analizzaRighe(righeDelFile(f), { since })).costUsd) || 0;
    } catch (_) {
      illeggibili += 1;
    }
  }
  return { usd: Math.round(usd * 10000) / 10000, illeggibili };
}

/**
 * I transcript dei sotto-agenti di una sessione. Claude Code li scrive in
 * `<cartella>/<nome della sessione>/subagents/*.jsonl` (verificato su file
 * veri il 16/09/2026), coi loro token. Le regole del repo dicono di delegare
 * le esplorazioni: e' li' che una sessione spende la parte piu' grossa, e un
 * rapporto che li ignorava diceva 29 $ per una sessione in cui UN solo
 * sotto-agente su diciassette ne valeva 55 (giro del 14/09, verifica).
 */
export function transcriptSottoAgenti(file) {
  const dir = join(dirname(file), basename(file, '.jsonl'), 'subagents');
  if (!existsSync(dir)) return [];
  try {
    return readdirSync(dir).filter((n) => n.endsWith('.jsonl')).sort().map((n) => join(dir, n));
  } catch (_) {
    return [];
  }
}

/**
 * La data della prima riga con un timestamp, o NaN. Si leggono righe INTERE,
 * a blocchi: la prima riga di un sotto-agente è il suo compito, e il
 * timestamp sta in coda al testo — con un compito da 100.000 caratteri un
 * prefisso di 64 KB non ci arrivava e il figlio spariva dal conto (giro 6).
 */
export function primoTimestampMs(file) {
  let fd = null;
  try {
    const size = statSync(file).size;
    if (!size) return NaN;
    fd = openSync(file, 'r');
    const BLOCCO = 64 * 1024;
    const buf = Buffer.alloc(BLOCCO);
    let resto = '';
    let pos = 0;
    const dataIn = (r) => {
      const m = r.match(/"timestamp":"([^"]+)"/);
      return m ? Date.parse(m[1]) : NaN;
    };
    while (pos < size) {
      const n = readSync(fd, buf, 0, BLOCCO, pos);
      if (!n) break;
      pos += n;
      resto += buf.toString('utf8', 0, n);
      const righe = resto.split('\n');
      resto = righe.pop();
      for (const r of righe) {
        const ms = dataIn(r);
        if (Number.isFinite(ms)) return ms;
      }
    }
    return dataIn(resto);
  } catch (_) {
    return NaN;
  } finally {
    if (fd !== null) { try { closeSync(fd); } catch (_) { /* già chiuso */ } }
  }
}

/**
 * I transcript dei sotto-agenti lanciati da un SOTTO-AGENTE. Claude Code non
 * li annida sotto di lui: li scrive accanto, nella stessa cartella
 * `subagents/` della sessione madre, con lo stesso sessionId e un agentId
 * loro, senza un puntatore a chi li ha lanciati (verificato dal vivo il
 * 16/09/2026, verifica del giro 5). Nelle routine il worker E' un sotto-agente
 * e il suo ruolo gli chiede di delegare le letture grosse: fino al giro 5 il
 * rapporto cercava i figli in <worker>/subagents/, che non esiste, e il
 * rilascio allegava un rapporto senza le esplorazioni delegate.
 * Il legame è nel meta accanto a ogni transcript (`agent-<id>.meta.json`,
 * campo `parentAgentId`): figli, e nipoti per la stessa via, sono costo del
 * worker. Un fratello di un altro giro (un worker precedente) punta a un
 * altro lanciatore. Fino al giro 6 il legame era solo il tempo — un figlio
 * comincia dentro la finestra fra la chiamata Agent e il suo risultato — e
 * un figlio in sottofondo, che comincia DOPO la risposta immediata «avviato»,
 * spariva dal conto. Il tempo resta come ripiego per chi non ha un meta, e
 * il rapporto lo dichiara (`note`). PURA a meno della lettura dei file.
 */
export function figliDelSottoAgente(file, finestre, note = []) {
  const dir = dirname(file);
  let nomi = [];
  try { nomi = readdirSync(dir); } catch (_) { return []; }
  const fratelli = [];
  for (const n of nomi.sort()) {
    if (!n.endsWith('.jsonl')) continue;
    const p = join(dir, n);
    if (resolve(p) === resolve(file)) continue;
    const meta = leggiMeta(p);
    const parent = meta && typeof meta.parentAgentId === 'string' ? meta.parentAgentId.trim() : '';
    fratelli.push({ p, id: agentIdDi(p), parent });
  }
  const out = [];
  // Dal meta: figli, poi i figli dei figli, finché non se ne trovano più.
  const miei = new Set([agentIdDi(file)]);
  let trovati = true;
  while (trovati) {
    trovati = false;
    for (const f of fratelli) {
      if (!f.parent || out.includes(f.p) || !miei.has(f.parent)) continue;
      out.push(f.p);
      miei.add(f.id);
      trovati = true;
    }
  }
  // Ripiego dal tempo, solo per chi non dichiara un lanciatore.
  const finestreValide = Array.isArray(finestre) ? finestre : [];
  for (const f of fratelli) {
    if (f.parent || !finestreValide.length) continue;
    const t = primoTimestampMs(f.p);
    if (!Number.isFinite(t)) continue;
    // Due secondi di margine prima: la riga della chiamata e la prima riga
    // del figlio si scrivono a orologi diversi.
    if (finestreValide.some((w) => t >= w.inizio - 2000 && t <= w.fine)) {
      out.push(f.p);
      note.push(`sotto-agente ${basename(f.p)} senza meta: legato dal tempo della chiamata Agent, non dal lanciatore dichiarato`);
    }
  }
  return out;
}

const arrotonda = (x) => Math.round(x * 10000) / 10000;

/**
 * Somma nel rapporto della sessione i numeri di un sotto-agente: costo,
 * token, turni, sforzo, strumenti, modelli. Muta `rep` e lo restituisce. PURA.
 */
export function sommaSottoAgente(rep, sub) {
  rep.subagentRuns += 1;
  rep.subagentCostUsd = arrotonda(rep.subagentCostUsd + (Number(sub.costUsd) || 0));
  rep.costUsd = arrotonda(rep.costUsd + (Number(sub.costUsd) || 0));
  rep.turns += Number(sub.turns) || 0;
  rep.coldTurns += Number(sub.coldTurns) || 0;
  rep.rewarmTurns += Number(sub.rewarmTurns) || 0;
  rep.rewarmTokens += Number(sub.rewarmTokens) || 0;
  rep.cache = rep.cache || cacheVuota();
  for (const k of CACHE_VOCI) rep.cache[k] = arrotonda((Number(rep.cache[k]) || 0) + (Number(sub.cache && sub.cache[k]) || 0));
  rep.maxContextTokens = Math.max(rep.maxContextTokens, Number(sub.maxContextTokens) || 0);
  for (const k of Object.keys(rep.tokens)) rep.tokens[k] += Number(sub.tokens && sub.tokens[k]) || 0;
  const st = sub.tools || {};
  rep.tools.total += Number(st.total) || 0;
  rep.tools.timeouts += Number(st.timeouts) || 0;
  rep.tools.errors += Number(st.errors) || 0;
  for (const [nome, n] of Object.entries(st.byName || {})) rep.tools.byName[nome] = (rep.tools.byName[nome] || 0) + (Number(n) || 0);
  for (const [sforzo, n] of Object.entries(sub.effort || {})) rep.effort[sforzo] = (rep.effort[sforzo] || 0) + (Number(n) || 0);
  for (const [modello, n] of Object.entries(sub.oltreSoglia || {})) rep.oltreSoglia[modello] = (rep.oltreSoglia[modello] || 0) + (Number(n) || 0);
  const perModello = perModelloDi(rep);
  for (const [modello, g] of Object.entries(sub.perModello || leggiNotaModelli((sub.notes || []).find((n) => String(n).startsWith(`${NOTA_MODELLI}:`))) || {})) {
    const d = perModello[modello] || (perModello[modello] = { usd: 0, turni: 0 });
    d.usd = arrotonda(d.usd + (Number(g && g.usd) || 0));
    d.turni += Number(g && g.turni) || 0;
  }
  rep.subagents += Number(sub.subagents) || 0;
  rep.longestToolS = Math.max(rep.longestToolS, Number(sub.longestToolS) || 0);
  for (const m of Array.isArray(sub.models) ? sub.models : []) if (!rep.models.includes(m)) rep.models.push(m);
  for (const n of Array.isArray(sub.notes) ? sub.notes : []) {
    // Le note sui tagli degli elenchi si rifanno qui sotto sui conti sommati.
    if (NOTE_DEI_TAGLI.test(n) || n.startsWith(`${NOTA_RIFIUTI}:`) || NOTE_DEI_CONTI.test(n)) continue;
    const nota = `sotto-agente: ${n}`;
    if (!rep.notes.includes(nota)) rep.notes.push(nota);
  }
  const rifiuti = rifiutiDi(rep);
  const suoi = sub.rifiutiScrittura || leggiNotaRifiuti((sub.notes || []).find((n) => String(n).startsWith(`${NOTA_RIFIUTI}:`))) || rifiutiVuoti();
  for (const parte of ['nonLetto', 'modificato']) for (const k of Object.keys(rifiuti[parte])) rifiuti[parte][k] += Number(suoi[parte] && suoi[parte][k]) || 0;
  rep.falliti = [...(rep.falliti || []), ...(Array.isArray(sub.falliti) ? sub.falliti : [])];
  rep.attese = [...(rep.attese || []), ...(Array.isArray(sub.attese) ? sub.attese : [])];
  rep.atteseOltre30 = (Number(rep.atteseOltre30) || 0) + (Number(sub.atteseOltre30) || 0);
  rep.rewarm = rep.rewarm || rewarmVuoto();
  const suoiRewarm = sub.rewarm && typeof sub.rewarm === 'object' ? sub.rewarm : rewarmVuoto();
  for (const [causa, g] of Object.entries(suoiRewarm.perCausa || {})) sommaCausa(rep.rewarm.perCausa, causa, g || {});
  rep.rewarm.voci = [...(rep.rewarm.voci || []), ...(Array.isArray(suoiRewarm.voci) ? suoiRewarm.voci : []).map((v) => ({ ...v, sotto: true }))];
  return stringiElenchi(rep);
}

/**
 * Il comando chiama il rilascio del canale, comunque sia scritto: in cloud il preflight lo consegna col percorso
 * intero fra virgolette, e c'è chi mette davanti una variabile o un `cd`. Si leggono le parole, non la grafia. PURA.
 */
export function eRilascio(comando) {
  const parole = [...String(comando || '').matchAll(/"([^"]*)"|'([^']*)'|([^\s"']+)/g)].map((m) => m[1] ?? m[2] ?? m[3]);
  return parole.some((p, i) => /(^|[\\/])routine-channel\.mjs$/.test(p) && parole[i + 1] === 'release');
}

/**
 * L'intestazione di una notifica di Claude Code, solo dove la mette lui (coda, allegato, messaggio di testo):
 * un turno o il risultato di uno strumento che la cita non è una notifica. Fino al riassunto, perché il
 * rapporto di un worker riportato dentro può citare altri id. '' se la riga non è una notifica. PURA.
 */
export function testaNotifica(e) {
  if (!e || typeof e !== 'object') return '';
  const msg = e.message && typeof e.message === 'object' ? e.message : null;
  let s = '';
  if (e.type === 'queue-operation' && typeof e.content === 'string') s = e.content;
  else if (e.type === 'attachment' && e.attachment && typeof e.attachment.prompt === 'string') s = e.attachment.prompt;
  else if (e.type === 'user' && msg) {
    s = typeof msg.content === 'string' ? msg.content
      : Array.isArray(msg.content) ? msg.content.filter((b) => b && b.type === 'text').map((b) => String(b.text || '')).join('\n') : '';
  }
  s = s.trimStart();
  if (!s.startsWith('<task-notification>')) return '';
  return s.split(/<summary>|<result>/)[0];
}

/**
 * Le righe del thread principale che toccano al biglietto in corso: i turni
 * dell'orchestratore dopo la fine del worker di prima (o dopo un suo rilascio
 * di un biglietto morto, già contato lì) fino a adesso, cioè fino al rilascio
 * del worker che sta lavorando. Un worker lanciato in sottofondo (il default di
 * Claude Code) riceve subito «Async agent launched»: la sua fine è la notifica
 * col suo tool-use-id, non quel risultato. PURA.
 */
export function finestraOrchestratore(linee) {
  const voci = [];
  for (const l of linee) {
    let e;
    try { e = JSON.parse(l); } catch (_) { continue; }
    const ms = e && e.timestamp ? Date.parse(e.timestamp) : NaN;
    voci.push({ l, e: e || {}, ms });
  }
  const chiamate = new Map();
  const rilasci = [];
  const turni = [];
  for (const { e, ms } of voci) {
    const msg = e.message && typeof e.message === 'object' ? e.message : null;
    if (!msg || !Number.isFinite(ms)) continue;
    const blocchi = Array.isArray(msg.content) ? msg.content : [];
    if (e.type === 'assistant') {
      // Una richiesta fallita («<synthetic>», usage a zero) non ha toccato la cache: non accorcia l'attesa.
      if (msg.usage && !rigaSintetica(msg)) turni.push(ms);
      for (const b of blocchi) {
        if (!b || b.type !== 'tool_use') continue;
        if (b.name === 'Agent' || b.name === 'Task') chiamate.set(b.id, { inizio: ms, fine: NaN });
        if (b.input && eRilascio(b.input.command)) rilasci.push(ms);
      }
    } else if (e.type === 'user') {
      for (const b of blocchi) {
        if (!b || b.type !== 'tool_result' || !chiamate.has(b.tool_use_id)) continue;
        const testo = testoDi(b.content);
        const c = chiamate.get(b.tool_use_id);
        if (/^\s*Async agent launched/i.test(testo)) { c.sottofondo = true; c.agentId = (testo.match(/agentId:\s*([\w-]+)/) || [])[1] || ''; continue; }
        c.fine = ms;
      }
    }
  }
  // Un worker in sottofondo finisce solo con la prima notifica dopo il lancio che lo NOMINA (tool-use-id della
  // chiamata o task-id = agentId del lancio): un Monitor, un comando, un artefatto o un testo che ne parla non lo chiudono.
  const aperta = (c, ms) => c.inizio <= ms && !(c.fine <= ms);
  for (const { e, ms } of voci) {
    const testa = Number.isFinite(ms) ? testaNotifica(e) : '';
    if (!testa) continue;
    const ids = [...testa.matchAll(/<tool-use-id>([^<]+)<\/tool-use-id>/g)].map((m) => m[1].trim());
    const task = [...testa.matchAll(/<task-id>([^<]+)<\/task-id>/g)].map((m) => m[1].trim());
    for (const [id, c] of chiamate) {
      if (aperta(c, ms) && (ids.includes(id) || (c.agentId && task.includes(c.agentId)))) c.fine = ms;
    }
  }
  // La finestra arriva fino a adesso: in primo piano dopo la chiamata aperta
  // non c'è niente, in sottofondo i turni d'attesa dopo il lancio sono suoi.
  const confini = [...[...chiamate.values()].map((c) => c.fine), ...rilasci].filter((t) => Number.isFinite(t));
  let inizio = confini.length ? Math.max(...confini) : -Infinity;
  // Un turno sta su più righe con la stessa usage: il confine che ne taglia uno va dopo la sua ultima riga,
  // o le righe scritte dopo (un'altra chiamata nello stesso turno del rilascio) lo farebbero contare due volte.
  const messaggi = new Map();
  for (const { e, ms } of voci) {
    const id = e.type === 'assistant' && e.message && typeof e.message.id === 'string' ? e.message.id : '';
    if (!id || !Number.isFinite(ms)) continue;
    const m = messaggi.get(id) || { primo: ms, ultimo: ms };
    messaggi.set(id, { primo: Math.min(m.primo, ms), ultimo: Math.max(m.ultimo, ms) });
  }
  for (const { primo, ultimo } of messaggi.values()) if (primo <= inizio && ultimo > inizio) inizio = ultimo;
  const prima = turni.filter((t) => t <= inizio);
  const dentro = turni.filter((t) => t > inizio);
  return {
    inizioMs: inizio,
    righe: voci.filter((v) => Number.isFinite(v.ms) && v.ms > inizio).map((v) => v.l),
    // Quanto è rimasto fermo il thread principale prima del primo turno: oltre
    // un'ora la sua cache (a un'ora) è scaduta e il turno riscrive tutto.
    attesaPrimaS: prima.length && dentro.length ? Math.round((Math.min(...dentro) - Math.max(...prima)) / 1000) : 0,
    // Il primo turno della finestra non è il primo della sessione: se riscrive
    // la cache dopo l'attesa, conta come riscaldata.
    continua: prima.length > 0,
  };
}

async function lineeDi(file) {
  const linee = [];
  for await (const l of righeDelFile(file)) if (String(l).trim()) linee.push(l);
  return linee;
}

async function rapportoOrchestratore(principale, note = []) {
  if (!existsSync(principale)) return null;
  const { righe, attesaPrimaS, continua } = finestraOrchestratore(await lineeDi(principale));
  const r = await analizzaRighe(righe, { role: 'orchestrator', continua });
  // Le sue note (una tariffa di ripiego) vanno nel rapporto: il suo costo è stimato quanto quello del worker.
  // La sua spesa per modello viaggia così, «orchestratore: spesa per modello: …» (#2123).
  const modelli = notaModelli(perModelloDi(r));
  for (const n of [...r.notes, ...(modelli ? [modelli] : [])]) if (!note.includes(`orchestratore: ${n}`)) note.push(`orchestratore: ${n}`);
  return {
    costUsd: r.costUsd, turns: r.turns, coldTurns: r.coldTurns, rewarmTurns: r.rewarmTurns, rewarmTokens: r.rewarmTokens,
    maxContextTokens: r.maxContextTokens, attesaPrimaS, tokens: r.tokens, oltreSoglia: r.oltreSoglia, startedAt: r.startedAt, endedAt: r.endedAt,
  };
}

/**
 * Quando è nato `ticket` nel thread principale: la prima risposta di uno strumento che lo contiene (la stampa di
 * `ticket … --json`). ISO, o '' se non c'è. Il marcatore del biglietto lo scrive il worker: se muore prima, è di un altro.
 */
export async function nascitaBiglietto(principale, ticket) {
  const t = String(ticket || '').trim();
  if (t.length < 2) return '';
  for (const l of await lineeDi(principale)) {
    if (!l.includes(t)) continue;
    let e;
    try { e = JSON.parse(l); } catch (_) { continue; }
    const blocchi = e && e.type === 'user' && e.message && Array.isArray(e.message.content) ? e.message.content : [];
    const ms = Date.parse(e && e.timestamp);
    if (Number.isFinite(ms) && blocchi.some((b) => b && b.type === 'tool_result' && testoDi(b.content).includes(t))) return new Date(ms).toISOString();
  }
  return '';
}

/** Il confine della finestra dell'orchestratore prima di `since`: { since: ISO, o '' = dall'inizio; continua }. */
async function inizioFinestraPrima(principale, since) {
  const sinceMs = Date.parse(String(since));
  if (!Number.isFinite(sinceMs)) {
    // Senza un momento del biglietto: dall'ultimo confine prima di questo rilascio, mai dall'inizio, che è già
    // nei rapporti di prima. Il rilascio in corso è anche lui nel transcript, ed è un confine: si guarda prima.
    const linee = await lineeDi(principale);
    let ultimo = linee.length;
    for (let i = linee.length - 1; i >= 0; i -= 1) {
      let e;
      try { e = JSON.parse(linee[i]); } catch (_) { continue; }
      const blocchi = e && e.type === 'assistant' && e.message && Array.isArray(e.message.content) ? e.message.content : [];
      if (blocchi.some((b) => b && b.type === 'tool_use' && b.input && eRilascio(b.input.command))) { ultimo = i; break; }
    }
    const { inizioMs, continua } = finestraOrchestratore(linee.slice(0, ultimo));
    return { since: Number.isFinite(inizioMs) ? new Date(inizioMs + 1).toISOString() : '', continua, senzaBiglietto: true };
  }
  const prima = (await lineeDi(principale)).filter((l) => {
    let ms = NaN;
    try { ms = Date.parse(JSON.parse(l).timestamp); } catch (_) { /* riga illeggibile: la scarta finestraOrchestratore */ }
    return !Number.isFinite(ms) || ms < sinceMs;
  });
  const { inizioMs, continua } = finestraOrchestratore(prima);
  return { since: Number.isFinite(inizioMs) ? new Date(inizioMs + 1).toISOString() : '', continua };
}

/**
 * Il rapporto di questa sessione, sotto-agenti compresi. Non lancia mai per
 * un transcript assente o illeggibile: torna il rapporto minimo con la nota.
 * (Un errore di programmazione qui dentro sì: lo prende chi chiama.)
 */
export async function generaRapporto({ transcript = '', role = '', ticket = '', cwd = process.cwd(), env = process.env, configDir = '', since = '' } = {}) {
  const trovato = trovaTranscript({ explicit: transcript, env, cwd, configDir });
  if (!trovato.file) {
    const rep = rapportoVuoto({ role, ticket });
    rep.notes.push(trovato.note || 'transcript non trovato');
    return rep;
  }
  try {
    const finestre = [];
    const sottoAgente = eSottoAgente(trovato.file);
    // L'orchestratore che rilascia per un worker morto: i suoi turni fra la fine del worker di prima e il
    // biglietto (il primo riscrive la cache) non li porta nessun altro rapporto.
    // I sotto-agenti restano dal biglietto: quelli di prima sono di altri biglietti. Il biglietto è quello
    // rilasciato, nato nel transcript: il marcatore può essere del worker di prima, già contato (giro 5).
    const perMorto = !sottoAgente && role === 'orchestrator';
    const sinceBiglietto = perMorto ? ((await nascitaBiglietto(trovato.file, ticket)) || since) : since;
    const finestra = perMorto ? await inizioFinestraPrima(trovato.file, sinceBiglietto) : { since, continua: false };
    const sinceFigli = perMorto ? (sinceBiglietto || finestra.since) : since;
    const rep = await analizzaRighe(righeDelFile(trovato.file), { role, ticket, since: finestra.since, continua: finestra.continua, finestreAgent: finestre });
    if (!rep.turns) rep.notes.push(`nessun turno nel transcript ${trovato.file}`);
    if (finestra.senzaBiglietto) rep.notes.push('momento del biglietto non trovato: contato dalla fine dell\'ultimo worker');
    if (sottoAgente) rep.notes.push(`sotto-agente della sessione ${basename(dirname(dirname(trovato.file)))}`);
    // Modello e sforzo dei turni del worker contro la decisione del server, prima di sommare i figli, che hanno i loro (#2553).
    if (sottoAgente) {
      const voce = decisioneDelBiglietto(ticket, { dir: configDir || dirImpostazioniUtente(env) });
      rep.notes.push(...confrontoDecisione({ voce, modelli: rep.models, sforzi: rep.effort, forzato: modelloForzato(env) }));
    }
    // Una sessione ha i suoi sotto-agenti in <sessione>/subagents/; un
    // sotto-agente li ha ACCANTO a se', e li si riconosce dal meta (o, in
    // mancanza, dal tempo, e allora il rapporto lo dice).
    const figli = sottoAgente ? figliDelSottoAgente(trovato.file, finestre, rep.notes) : transcriptSottoAgenti(trovato.file);
    for (const f of figli) {
      try {
        sommaSottoAgente(rep, await analizzaRighe(righeDelFile(f), { role, ticket, since: sinceFigli }));
      } catch (e) {
        rep.notes.push(`transcript di un sotto-agente illeggibile (${f}): ${String((e && e.message) || e)}`);
      }
    }
    if (sottoAgente) {
      try {
        rep.orchestrator = await rapportoOrchestratore(`${dirname(dirname(trovato.file))}.jsonl`, rep.notes);
      } catch (e) {
        rep.notes.push(`thread principale illeggibile: ${String((e && e.message) || e)}`);
      }
    }
    return conNoteDeiConti(rep);
  } catch (e) {
    const rep = rapportoVuoto({ role, ticket });
    rep.notes.push(`transcript illeggibile (${trovato.file}): ${String((e && e.message) || e)}`);
    return rep;
  }
}

/** «claude-haiku-5-5 3, …», o '' se nessuna richiesta ha passato la soglia. PURA. */
function testoOltreSoglia(o) {
  return Object.entries(o || {}).filter(([, n]) => Number(n) > 0).map(([m, n]) => `${m} ${n}`).join(', ');
}

/** La riga del contesto e delle cause dei rewarm (#2869). PURA. */
function rigaContesto(rep) {
  const c = rep.contesto || contestoVuoto();
  const per = Object.entries(c.perStrumento || {}).sort((a, b) => b[1].tok - a[1].tok).map(([k, g]) => `${k} ${g.tok}`).join(', ');
  const cause = Object.entries((rep.rewarm && rep.rewarm.perCausa) || {}).sort((a, b) => b[1].usd - a[1].usd)
    .map(([k, g]) => `${k} ${g.turni} ($${(Number(g.usd) || 0).toFixed(2)}, ${g.s}s)`).join(', ');
  return `contesto: risultati degli strumenti ${c.tok} token${c.misurata ? '' : ' (stima fissa)'}${per ? ` (${per})` : ''} · rewarm per causa: ${cause || 'nessuno'}`;
}

/** Le sei righe per chi guarda lo schermo. PURA. */
export function riassunto(rep) {
  const durata = `${Math.floor(rep.durationS / 60)}m${String(rep.durationS % 60).padStart(2, '0')}s`;
  const oltre = testoOltreSoglia(rep.oltreSoglia);
  const oltreOrch = rep.orchestrator ? testoOltreSoglia(rep.orchestrator.oltreSoglia) : '';
  return [
    `rapporto sessione — ruolo: ${rep.role || '(nessuno)'}, biglietto: ${rep.ticket ? `${rep.ticket.slice(0, 8)}…` : '(nessuno)'}, sessione: ${rep.sessionId || '(sconosciuta)'}`,
    `durata ${durata}, ${rep.turns} turni (${rep.coldTurns} freddi), modelli: ${rep.models.join(', ') || '(nessuno)'}, sforzo: ${Object.entries(rep.effort || {}).map(([k, n]) => `${k} ${n}`).join(', ') || '(non dichiarato)'}`,
    `token: input ${rep.tokens.input}, cache letta ${rep.tokens.cacheRead}, cache scritta ${rep.tokens.cacheWrite}, output ${rep.tokens.output}`,
    `costo stimato: $${rep.costUsd.toFixed(4)} (listino ${rep.listino || 'non dichiarato'})${rep.orchestrator ? ` + orchestratore $${rep.orchestrator.costUsd.toFixed(4)} (${rep.orchestrator.turns} turni, contesto ${rep.orchestrator.maxContextTokens}, ${rep.orchestrator.rewarmTurns} da riscaldare, fermo ${rep.orchestrator.attesaPrimaS}s${oltreOrch ? `, oltre soglia: ${oltreOrch}` : ''})` : ''} · cache riscaldata ${rep.rewarmTurns} volte${oltre ? ` · richieste oltre la soglia del prompt: ${oltre}` : ''}`,
    `strumenti: ${rep.tools.total} (timeout ${rep.tools.timeouts}, errori ${rep.tools.errors}, sotto-agenti ${rep.subagents}, il più lungo ${rep.longestToolS}s, attese oltre ${ATTESA_MIN_S} s ${Number(rep.atteseOltre30) || 0}) · sotto-agenti letti: ${Number(rep.subagentRuns) || 0}, il loro costo $${(Number(rep.subagentCostUsd) || 0).toFixed(4)}${rep.notes.length ? ` — note: ${rep.notes.join(' | ')}` : ''}`,
    rigaContesto(rep),
  ];
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const argv = process.argv.slice(2);
  const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { console.error(`Argomento non capito: "${a}". Opzioni: --transcript <file> --role <ruolo> --ticket <biglietto> --out <file>`); process.exit(1); }
    const uguale = a.indexOf('=');
    if (uguale > 2) { opt[a.slice(2, uguale)] = a.slice(uguale + 1); continue; }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) { console.error(`${a} vuole un valore dopo di sé.`); process.exit(1); }
    opt[a.slice(2)] = next; i += 1;
  }
  const ammesse = new Set(['transcript', 'role', 'ticket', 'out']);
  for (const k of Object.keys(opt)) {
    if (!ammesse.has(k)) { console.error(`Opzione non capita: --${k}. Opzioni: --transcript --role --ticket --out`); process.exit(1); }
  }
  const rep = await generaRapporto({ transcript: opt.transcript || '', role: opt.role || '', ticket: opt.ticket || '', cwd: process.env.CLAUDE_PROJECT_DIR || process.cwd() });
  const json = JSON.stringify(rep, null, 2);
  if (opt.out) writeFileSync(opt.out, `${json}\n`, 'utf8');
  else process.stdout.write(`${json}\n`);
  for (const r of riassunto(rep)) console.error(r);
}
