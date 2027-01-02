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
import { execFileSync } from './lib/lanci-nascosti.cjs';
import os from 'node:os';
import { resolve, join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATTESA_BLOCCANTE_MAX_S, aspettaNelComando } from './lib/attesa-in-primo-piano.mjs';
import { contoMessaggi, rigaBlocchi } from './lib/attese-messaggio.mjs';
import { RIGA_COSA_MAX, RISULTATO_SPOSTATO, codiceUscita, rigaConSegno, rigaDopo, rigaErrore, rigaPulita, testoDi } from './lib/righe-rapporto.mjs';
export { RISULTATO_SPOSTATO, SEGNO_SPOSTATA, codiceUscita, rigaConSegno, rigaDopo, rigaErrore, rigaPulita, segnoAspetta } from './lib/righe-rapporto.mjs';
import { agentIdDi, eSottoAgente, idLanciatore, lanciatoreDi, leggiMeta } from './lib/meta-sotto-agente.mjs';
import { TOK_PER_CARATTERE, misuraRisultato, taraturaContesto } from './lib/token-risultati.mjs';
export { TARATURA_MIN_CARATTERI, TOK_PER_CARATTERE, misuraRisultato, taraturaContesto, tokImmagine } from './lib/token-risultati.mjs';
import { LISTINO, NOMI_TARIFFA, valutaUso } from './lib/listino-modelli.mjs';
export {
  LISTINO, NOMI_TARIFFA, PREZZI, VELOCE, VELOCE_RIPIEGO, VERSIONI, confrontaVersioni, famigliaPrezzo, scrittureCache, ultimaVersione, valutaUso,
  velocitaPrezzo,
} from './lib/listino-modelli.mjs';
import { NOTA_RETE, leggiNotaRete, notaRete, rifiutataDaUnGancio, vietatiNellaChiamata } from './routine-rete-shell.mjs';
export { STRUMENTO_RAMI, STRUMENTO_RETE, chiamaLaRete, leggeIRamiDeiWorker } from './routine-rete-shell.mjs';
import { marcatoreWorker } from './lib/dati-worker.mjs';
import { confrontoDecisione, decisioneDelBiglietto, dirImpostazioniUtente, modelloForzato } from './lib/orchestratore-cieco.mjs';

// Una riga dell'assistente col modello «<synthetic>» è una richiesta interrotta o un errore dell'API, non un turno.
export const rigaSintetica = (msg) => /^<[^>]*>$/.test(String((msg && msg.model) || ''));

/** Il nome della cartella dei transcript per una cartella di lavoro. PURA. */
export function slugProgetto(percorso) {
  return String(percorso || '').replace(/[^A-Za-z0-9]/g, '-');
}

/** { curl: 2, gh: 1 }: quale programma ha fatto scattare il conto (#3500). Viaggia nella nota NOTA_RETE, come i rifiuti. */
export const reteDi = (rep) => campoNascosto(rep, 'retePerNome', () => ({}));

/** Una chiave ammessa da Firestore: solo [A-Za-z0-9_-], il resto diventa `_`. PURA. */
export function chiaveSicura(nome) {
  const s = String(nome || '').replace(/[^A-Za-z0-9_-]/g, '_');
  return s || '_';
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
    // I turni che riscrivono contesto già del turno prima, e i token riscritti (tokRiscritti): i sotto-agenti hanno la
    // cache a 5 minuti, un comando lungo la fa scadere.
    rewarmTurns: 0,
    rewarmTokens: 0,
    maxContextTokens: 0,
    tokens: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0 },
    costUsd: 0,
    // Richieste pagate al listino alto perché il prompt passava la soglia, per
    // modello ({ 'claude-haiku-5-5': 3 }): un costo che si evita col contesto stretto.
    oltreSoglia: {},
    // I turni dell'orchestratore dall'ultimo rapporto consegnato a questo
    // (FUORI da costUsd): senza, un terzo del consumo vero non stava in nessun rapporto.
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
    // I messaggi dove più chiamate in fila hanno sommato le attese: il fermo vero del turno, fuori da `attese` perché
    // le sue chiamate ci sono già (#3262). { cosa, chiamate, aspetta, s }.
    blocchiMessaggio: [],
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
export const CONTESTO_PRIMI = 5;
const RIGA_CONTESTO_MAX = 80;
// Le voci dei rewarm stanno nel rapporto (64 KB sul server): i conti interi restano in `rewarm.perCausa`.
export const REWARM_MAX_VOCI = 60;
export const REWARM_MAX_BYTE = 10_000;
// La durata della cache dei sotto-agenti: un'attesa che la supera fa riscrivere il contesto al turno dopo (#2121).
export const SCADENZA_CACHE_S = 300;
export { ATTESA_BLOCCANTE_MAX_S };
// Da quanti token riscritti un turno è un rewarm. Con la cache intera al turno prima mancano 2-4 token; quando scade
// resta solo il prefisso comune a ogni sessione, e manca tutto il resto.
export const REWARM_MIN_TOK = 20_000;
// Le cause di un rewarm che non sono uno strumento.
export const CAUSA = Object.freeze({ compattazione: 'compattazione', notifica: 'notifica', messaggio: 'messaggio', ignota: '_' });
// Le note sui tagli si rifanno sui conti interi: chi le trova in un rapporto da sommare le salta.
export const NOTE_DEI_TAGLI = /^(strumenti falliti|attese oltre|messaggi fermi|rewarm elencati)/;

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
  return contestoDi(valutaUso(p.u, p.model));
}

/** Il contesto di una richiesta: ingresso, cache scritta e cache letta. PURA. */
const contestoDi = ({ input, cacheWrite, cacheRead }) => input + cacheWrite + cacheRead;

/**
 * I token di cache scritti che il turno prima aveva già, 0 se non ne aveva (`contestoPrima` 0). Il testo nuovo entrato
 * in questo turno non conta (#3507). PURA.
 */
const tokRiscritti = (contestoPrima, { cacheWrite, cacheRead }) => Math.min(cacheWrite, Math.max(0, contestoPrima - cacheRead));

export const contestoVuoto = () => ({ tokPerCar: TOK_PER_CARATTERE, misurata: false, tok: 0, perStrumento: {}, bash: [], risultati: [] });
export const rewarmVuoto = () => ({ perCausa: {}, voci: [] });

/**
 * Di cosa parla una chiamata, per gli elenchi del contesto: il comando senza `cd` ed `export` d'apertura (ogni worker comincia
 * così e la riga finiva lì), il file dalle ultime tre parti, lo schema cercato, la descrizione. PURA.
 */
export function etichettaChiamata(input) {
  const i = input && typeof input === 'object' ? input : {};
  const stringa = (v) => (typeof v === 'string' ? v : '');
  let s = '';
  if (stringa(i.command)) {
    s = i.command.split('\n')[0];
    for (let prima = ''; prima !== s;) { prima = s; s = s.replace(/^\s*(?:cd\s+(?:"[^"]*"|'[^']*'|\S+)|export\s+\w+=[^\s;&]*)\s*(?:&&|;)\s*/, ''); }
  } else if (stringa(i.file_path) || stringa(i.notebook_path)) {
    s = percorsoNorma(i.file_path || i.notebook_path).slice(-3).join('/');
  } else {
    s = stringa(i.pattern) || stringa(i.description) || stringa(i.url) || stringa(i.query) || stringa(i.prompt);
  }
  return rigaPulita(s, RIGA_CONTESTO_MAX);
}

/**
 * Il contesto dai risultati letti ([{ nome, cosa, car, img }]): token per strumento, i comandi della shell con l'uscita
 * più lunga e i più ripetuti (sommati per comando), e i risultati singoli più lunghi. PURA.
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
  // Anche i più ripetuti: un comando dall'uscita corta rilanciato cento volte rilegge il contesto cento volte (#4490).
  const ripetuti = [...shell.values()].filter((x) => x.n > 1).sort((a, b) => b.n - a.n).slice(0, CONTESTO_PRIMI);
  out.bash = [...new Set([...primi([...shell.values()]), ...ripetuti])];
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
 * la durata della cache (gli altri hanno riscritto senza che scadesse, come una compattazione). Muta `perCausa`. PURA.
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
  const blocchi = (Array.isArray(rep.blocchiMessaggio) ? rep.blocchiMessaggio : []).slice().sort((a, b) => (Number(b.s) || 0) - (Number(a.s) || 0));
  rep.blocchiMessaggio = dentroBudget(blocchi);
  rep.rewarm = rep.rewarm || rewarmVuoto();
  const voci = (Array.isArray(rep.rewarm.voci) ? rep.rewarm.voci : []).slice().sort((a, b) => (Number(b.usd) || 0) - (Number(a.usd) || 0));
  rep.rewarm.voci = dentroBudget(voci, REWARM_MAX_BYTE, REWARM_MAX_VOCI);
  rep.notes = (rep.notes || []).filter((n) => !NOTE_DEI_TAGLI.test(n) && !n.startsWith(`${NOTA_RIFIUTI}:`) && !n.startsWith(`${NOTA_RETE}:`));
  const rifiuti = notaRifiuti(rep.rifiutiScrittura);
  if (rifiuti) rep.notes.push(rifiuti);
  const rete = notaRete(rep.retePerNome);
  if (rete) rep.notes.push(rete);
  const errori = Math.max(Number(rep.tools && rep.tools.errors) || 0, falliti.length);
  if (errori > rep.falliti.length) rep.notes.push(`strumenti falliti ${errori}, elencati i primi ${rep.falliti.length}`);
  const lunghe = Math.max(Number(rep.atteseOltre30) || 0, attese.length);
  if (lunghe > rep.attese.length) rep.notes.push(`attese oltre ${ATTESA_MIN_S} s ${lunghe}, elencate le ${rep.attese.length} più lunghe`);
  if (blocchi.length > rep.blocchiMessaggio.length) rep.notes.push(`messaggi fermi ${blocchi.length}, elencati i ${rep.blocchiMessaggio.length} più lunghi`);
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
 * tool_use e il suo tool_result. `contestoPrima` = il contesto del turno
 * prima di queste righe, 0 se cominciano con la sessione.
 */
export async function analizzaRighe(righe, { role = '', ticket = '', since = '', until = '', finestreAgent = null, contestoPrima = 0 } = {}) {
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
  const perMessaggio = contoMessaggi();
  let senzaSeguito = [];
  // Per la causa dei rifiuti di scrittura: i percorsi letti o scritti (con l'ordine dell'ultima volta) e i comandi.
  const letti = new Set();
  const tocchi = new Map();
  const comandi = [];
  let ultimaShell = -1;
  const somma1 = (o, k, d) => { o[k] = (o[k] || 0) + d; if (o[k] <= 0) delete o[k]; };
  const contaVietati = (voci, d) => {
    for (const v of voci) {
      somma1(rep.tools.byName, v.conto, d);
      if (v.programma) somma1(reteDi(rep), v.programma, d);
    }
  };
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
  // `until`: fin dove arriva la finestra dell'orchestratore (la consegna di questo rapporto); il resto è del prossimo.
  const untilMs = until ? Date.parse(String(until)) : NaN;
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
    if (Number.isFinite(untilMs) && Number.isFinite(ms) && ms > untilMs) continue;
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
        const info = { nome, cosa: rigaPulita(typeof input.description === 'string' && input.description.trim() ? input.description : comando, RIGA_COSA_MAX), firma, etichetta: etichettaChiamata(input), aspetta: aspettaNelComando(input.command), msg: id };
        perMessaggio.chiamata(id, ms, { aspetta: info.aspetta > 0 });
        const ordine = rep.tools.total;
        if ((b.name === 'Bash' || b.name === 'PowerShell' || b.name === 'Monitor') && typeof input.command === 'string') {
          comandi.push(input.command);
          ultimaShell = ordine;
        }
        // Il server ritira la fiducia del manutentore a ogni strumento fuori dall'elenco pulito (#2337): questi contano a parte.
        info.vietati = vietatiNellaChiamata(b.name, input);
        contaVietati(info.vietati, 1);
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
        if (chiamata.vietati && chiamata.vietati.length && rifiutataDaUnGancio(chiamata.nome, testoDi(b.content), b.is_error)) {
          contaVietati(chiamata.vietati, -1);
          chiamata.vietati = [];
        }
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
        const lancio = inCorso.get(b.tool_use_id);
        const inizio = lancio === undefined ? undefined : perMessaggio.misura(chiamataDi.msg, lancio, ms);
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

  rep.blocchiMessaggio = perMessaggio.blocchi(ATTESA_MIN_S);

  // I conti, a fine lettura, con l'ULTIMA usage di ogni messaggio (in ordine
  // di prima comparsa: il primo turno non è mai «freddo»).
  let costo = 0;
  const dollariCache = cacheVuota();
  const misure = [];
  let turnoPrima = null;
  for (const [id, { u, model, effort }] of usi) {
    const valutata = valutaUso(u, model);
    const { input, cacheWrite: cw, cacheRead: cr, output: out, fam, costo: c, cache, oltreSoglia, velocita } = valutata;
    const t = tratti.get(id);
    const contesto = contestoDi(valutata);
    const riscritti = tokRiscritti(turnoPrima ? turnoPrima.contesto : contestoPrima, valutata);
    if (turnoPrima && t && t.pulito && t.car > 0) misure.push({ car: t.car, token: contesto - turnoPrima.contesto - turnoPrima.out });
    turnoPrima = { contesto, out };
    rep.turns += 1;
    if (oltreSoglia) rep.oltreSoglia[chiaveSicura(model)] = (rep.oltreSoglia[chiaveSicura(model)] || 0) + 1;
    if (effort) rep.effort[chiaveSicura(effort)] = (rep.effort[chiaveSicura(effort)] || 0) + 1;
    if ((rep.turns > 1 || contestoPrima) && cr === 0 && cw >= 20000) rep.coldTurns += 1;
    dollariCache.scrittaUsd += cache.scritta;
    dollariCache.sovrapprezzoOraUsd += cache.sovrapprezzoOra;
    dollariCache.risparmioSeTuttoUsd += cache.risparmioOra;
    if (riscritti >= REWARM_MIN_TOK) {
      const usd = cache.scritta * (riscritti / cw);
      rep.rewarmTurns += 1; rep.rewarmTokens += riscritti;
      dollariCache.rewarmUsd += usd;
      dollariCache.risparmioOraUsd += cache.risparmioOra * (riscritti / cw);
      const causa = causaDelTratto(t);
      const s = t && Number.isFinite(t.aMs) && Number.isFinite(t.daMs) ? Math.max(0, Math.round((t.aMs - t.daMs) / 1000)) : 0;
      const voce = { strumento: causa.strumento, ...(causa.cosa ? { cosa: causa.cosa } : {}), s, tok: riscritti, usd: Math.round(usd * 10000) / 10000 };
      rep.rewarm.voci.push(voce);
      const scaduta = s >= SCADENZA_CACHE_S;
      sommaCausa(rep.rewarm.perCausa, causa.strumento, { turni: 1, tok: riscritti, usd: voce.usd, s, scaduti: scaduta ? 1 : 0, scadutiUsd: scaduta ? voce.usd : 0 });
    }
    rep.maxContextTokens = Math.max(rep.maxContextTokens, contesto);
    const ci = contestoInizialeDi(rep);
    if (rep.turns === 1 && !contestoPrima) ci.primo = contestoDellaPrima(primaDelBiglietto, contesto);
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
    fratelli.push({ p, id: agentIdDi(p), parent: idLanciatore(leggiMeta(p)) });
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
    if (NOTE_DEI_TAGLI.test(n) || n.startsWith(`${NOTA_RIFIUTI}:`) || n.startsWith(`${NOTA_RETE}:`) || NOTE_DEI_CONTI.test(n)) continue;
    const nota = `sotto-agente: ${n}`;
    if (!rep.notes.includes(nota)) rep.notes.push(nota);
  }
  const rifiuti = rifiutiDi(rep);
  const suoi = sub.rifiutiScrittura || leggiNotaRifiuti((sub.notes || []).find((n) => String(n).startsWith(`${NOTA_RIFIUTI}:`))) || rifiutiVuoti();
  for (const parte of ['nonLetto', 'modificato']) for (const k of Object.keys(rifiuti[parte])) rifiuti[parte][k] += Number(suoi[parte] && suoi[parte][k]) || 0;
  const rete = reteDi(rep);
  const suaRete = sub.retePerNome || leggiNotaRete((sub.notes || []).find((n) => String(n).startsWith(`${NOTA_RETE}:`))) || {};
  for (const [nome, n] of Object.entries(suaRete)) rete[nome] = (rete[nome] || 0) + (Number(n) || 0);
  rep.falliti = [...(rep.falliti || []), ...(Array.isArray(sub.falliti) ? sub.falliti : [])];
  rep.attese = [...(rep.attese || []), ...(Array.isArray(sub.attese) ? sub.attese : [])];
  rep.atteseOltre30 = (Number(rep.atteseOltre30) || 0) + (Number(sub.atteseOltre30) || 0);
  rep.blocchiMessaggio = [...(rep.blocchiMessaggio || []), ...(Array.isArray(sub.blocchiMessaggio) ? sub.blocchiMessaggio : [])];
  rep.rewarm = rep.rewarm || rewarmVuoto();
  const suoiRewarm = sub.rewarm && typeof sub.rewarm === 'object' ? sub.rewarm : rewarmVuoto();
  for (const [causa, g] of Object.entries(suoiRewarm.perCausa || {})) sommaCausa(rep.rewarm.perCausa, causa, g || {});
  rep.rewarm.voci = [...(rep.rewarm.voci || []), ...(Array.isArray(suoiRewarm.voci) ? suoiRewarm.voci : []).map((v) => ({ ...v, sotto: true }))];
  return stringiElenchi(rep);
}

/**
 * Le parole di un comando di shell, virgolette tolte: si leggono le parole, non la grafia. Il testo di un heredoc
 * non è del comando: una risposta che scrive «--biglietto» non diventa quella di un worker. PURA.
 */
function paroleDi(comando) {
  const trovate = [...String(comando || '').matchAll(/"([^"]*)"|'([^']*)'|([^\s"']+)/g)];
  const heredoc = trovate.findIndex((m) => m[3] !== undefined && m[3].startsWith('<<'));
  return (heredoc >= 0 ? trovate.slice(0, heredoc) : trovate).map((m) => m[1] ?? m[2] ?? m[3]);
}

/** Il sottocomando del canale chiamato da `parole`, o ''. */
function sottocomandoCanale(parole) {
  const i = parole.findIndex((p) => /(^|[\\/])routine-channel\.mjs$/.test(p));
  return i >= 0 ? String(parole[i + 1] || '') : '';
}

/**
 * Il comando chiama il rilascio del canale, comunque sia scritto: in cloud il preflight lo consegna col percorso
 * intero fra virgolette, e c'è chi mette davanti una variabile o un `cd`. PURA.
 */
export function eRilascio(comando) {
  return sottocomandoCanale(paroleDi(comando)) === 'release';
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
 * Che rapporto consegna un comando: 'rilascio' (il rilascio di un biglietto), 'veglia' (chi guida il giro aspetta il
 * worker: se è morto la veglia rilascia per lui, col rapporto), 'chiusura' (la risposta dell'orchestratore alla
 * domanda di fine sessione, con la parola d'ordine: quella col biglietto è di un worker e non ne porta; o il solo
 * rapporto di un'accensione fermata dal controllo iniziale), o ''. Un rilascio con `--senza-rapporto` non ne porta. PURA.
 */
export function consegnaRapporto(comando) {
  const parole = paroleDi(comando);
  const sotto = sottocomandoCanale(parole);
  if (sotto === 'veglia') return 'veglia';
  if (sotto === 'release') return parole.includes('--senza-rapporto') ? '' : 'rilascio';
  if (sotto === 'chiusura') return 'chiusura';
  if (sotto === 'risposta') return parole.some((p) => p === '--biglietto' || p.startsWith('--biglietto=')) ? '' : 'chiusura';
  return '';
}

const CONFERMA = { rilascio: /OK: biglietto rilasciato/, veglia: /^(?:Worker|Compito) .*: biglietto rilasciato/m, chiusura: /OK: (?:risposta registrata|rapporto di chiusura registrato)/ };
// Le righe con cui il canale dice che non ha consegnato, e un codice d'uscita diverso da zero stampato da chi chiama.
const NON_CONSEGNATO = /rilascio non riuscito|LAVORO VIVO|NON è arrivato su origin|Non ho rilasciato niente|non ho mandato niente|risposta non arrivata|rapporto non arrivato|RIFIUTATO|NESSUN BIGLIETTO|Argomento non capito|Opzione non capita|^Uso:|\bexit(?:\s+code)?\s*[=:]?\s*[1-9]\d*\b/im;

/**
 * L'uscita di una consegna dice che il rapporto è arrivato al server. Un fallimento si vede (la riga del canale, il
 * codice d'uscita, una ritentata partita senza rapporto); un esito che non si vede (uscita in un file, filtrata,
 * comando in sottofondo) vale arrivato, come quasi sempre è: se no quei turni finirebbero in due rapporti (#1170.1).
 * La veglia invece conta solo se lo dice: quasi sempre il worker lavora ancora e non ha rilasciato niente.
 * `errore`: il risultato dello strumento segnato come errore. PURA.
 */
export function rapportoArrivato(tipo, testo, { errore = false } = {}) {
  const t = String(testo || '');
  if (!CONFERMA[tipo] || /SENZA rapporto/.test(t)) return false;
  if (CONFERMA[tipo].test(t)) return true;
  if (tipo === 'veglia' || errore || NON_CONSEGNATO.test(t)) return false;
  return !Object.entries(CONFERMA).some(([altro, re]) => altro !== tipo && re.test(t));
}

/**
 * Le consegne di un rapporto in un transcript, riga per riga: `arrivate` sono i momenti (ms della riga che le
 * chiama) di quelle che il server ha preso; `ultima[tipo]` è l'ultima chiamata di quel tipo, arrivata o in corso.
 * Il JSON si apre solo per le righe che possono contare: i transcript dei worker pesano decine di MB.
 */
function raccoltaConsegne() {
  const attese = new Map();
  const arrivate = [];
  const ultima = { rilascio: NaN, chiusura: NaN };
  return {
    arrivate,
    ultima,
    leggi(linea) {
      const l = String(linea || '');
      if (!l.includes('routine-channel') && !(attese.size && [...attese.keys()].some((id) => l.includes(id)))) return;
      let e;
      try { e = JSON.parse(l); } catch (_) { return; }
      const msg = e && e.message && typeof e.message === 'object' ? e.message : null;
      const blocchi = msg && Array.isArray(msg.content) ? msg.content : [];
      const ms = Date.parse(e && e.timestamp);
      if (e.type === 'assistant' && Number.isFinite(ms)) {
        for (const b of blocchi) {
          if (!b || b.type !== 'tool_use' || !b.input) continue;
          const tipo = consegnaRapporto(b.input.command);
          if (!tipo) continue;
          if (b.id) attese.set(String(b.id), { tipo, ms });
          const chiave = tipo === 'veglia' ? 'rilascio' : tipo;
          if (!(ultima[chiave] >= ms)) ultima[chiave] = ms;
        }
      } else if (e.type === 'user') {
        for (const b of blocchi) {
          const a = b && b.type === 'tool_result' ? attese.get(String(b.tool_use_id || '')) : null;
          if (!a) continue;
          attese.delete(String(b.tool_use_id));
          if (rapportoArrivato(a.tipo, testoDi(b.content), { errore: b.is_error === true })) arrivate.push(a.ms);
        }
      }
    },
  };
}

async function consegneDelFile(file) {
  const r = raccoltaConsegne();
  for await (const l of righeDelFile(file)) r.leggi(l);
  return r;
}

/**
 * La finestra dell'orchestratore per il rapporto che si sta consegnando: le righe del thread principale dopo
 * l'ultimo rapporto ARRIVATO al server (rilascio di un worker o dell'orchestratore, risposta di chiusura) e fino
 * a `fine`, il momento di questa consegna. Il confine è dove il rapporto di prima ha smesso di contare, non la
 * fine del worker: una notifica provvisoria, una consegna arrivata prima della notifica o un lancio fallito e
 * riprovato spostavano la fine e lasciavano fuori da ogni rapporto i turni lì in mezzo (#1170).
 * `confini`: i momenti delle consegne arrivate negli ALTRI transcript della sessione (i worker); quelle del thread
 * principale si leggono qui. PURA.
 */
export function finestraOrchestratore(linee, { confini = [], fine = Infinity } = {}) {
  const voci = [];
  const consegne = raccoltaConsegne();
  for (const l of linee) {
    let e;
    try { e = JSON.parse(l); } catch (_) { continue; }
    consegne.leggi(l);
    const ms = e && e.timestamp ? Date.parse(e.timestamp) : NaN;
    voci.push({ l, e: e || {}, ms });
  }
  let limite = Number.isFinite(fine) ? fine : Infinity;
  const passati = [...(Array.isArray(confini) ? confini : []), ...consegne.arrivate].filter((t) => Number.isFinite(t) && t < limite);
  let inizio = passati.length ? Math.max(...passati) : -Infinity;
  // Un turno sta su più righe con la stessa usage: un confine che ne taglia uno va dopo la sua ultima riga (il
  // turno resta tutto nella finestra di prima), o le righe scritte dopo lo farebbero contare due volte.
  const messaggi = new Map();
  const turni = [];
  for (const { e, ms } of voci) {
    const msg = e.type === 'assistant' && e.message && typeof e.message === 'object' ? e.message : null;
    if (!msg || !Number.isFinite(ms)) continue;
    // Una richiesta fallita («<synthetic>», usage a zero) non ha toccato la cache: non accorcia l'attesa.
    if (msg.usage && !rigaSintetica(msg)) turni.push({ ms, u: msg.usage, model: msg.model });
    const id = typeof msg.id === 'string' ? msg.id : '';
    if (!id) continue;
    const m = messaggi.get(id) || { primo: ms, ultimo: ms };
    messaggi.set(id, { primo: Math.min(m.primo, ms), ultimo: Math.max(m.ultimo, ms) });
  }
  for (const { primo, ultimo } of messaggi.values()) {
    if (primo <= inizio && ultimo > inizio) inizio = ultimo;
    if (primo <= limite && ultimo > limite) limite = ultimo;
  }
  const dentro = (t) => t > inizio && t <= limite;
  const prima = turni.filter((t) => t.ms <= inizio).reduce((m, t) => (!m || t.ms >= m.ms ? t : m), null);
  const suoi = turni.map((t) => t.ms).filter(dentro);
  return {
    inizioMs: inizio,
    fineMs: limite,
    righe: voci.filter((v) => Number.isFinite(v.ms) && dentro(v.ms)).map((v) => v.l),
    // Quanto è rimasto fermo il thread principale prima del primo turno: oltre
    // un'ora la sua cache (a un'ora) è scaduta e il turno riscrive tutto.
    attesaPrimaS: prima && suoi.length ? Math.round((Math.min(...suoi) - prima.ms) / 1000) : 0,
    // Il contesto del turno prima della finestra, 0 se comincia con la sessione: se il suo primo turno lo riscrive
    // dopo l'attesa, conta come riscaldata.
    contestoPrima: prima ? contestoDi(valutaUso(prima.u, prima.model)) : 0,
  };
}

async function lineeDi(file) {
  const linee = [];
  for await (const l of righeDelFile(file)) if (String(l).trim()) linee.push(l);
  return linee;
}

/** Il transcript principale di una sessione, anche partendo da quello di un suo sotto-agente. PURA. */
function principaleDi(file) {
  return eSottoAgente(file) ? `${dirname(dirname(file))}.jsonl` : file;
}

/**
 * La finestra dell'orchestratore per la consegna in corso: `corrente` è il transcript che la sta facendo (il
 * worker, o il thread principale stesso) e `tipo` la consegna ('rilascio' | 'chiusura'). I confini arrivano da
 * tutti i transcript della sessione. → { linee, finestra } o null senza thread principale.
 */
async function finestraPerConsegna(principale, { corrente = '', tipo = 'rilascio' } = {}) {
  if (!existsSync(principale)) return null;
  const linee = await lineeDi(principale);
  const confini = [];
  let fine = NaN;
  for (const f of transcriptSottoAgenti(principale)) {
    const c = await consegneDelFile(f);
    confini.push(...c.arrivate);
    if (corrente && resolve(f) === resolve(corrente)) fine = c.ultima[tipo];
  }
  if (corrente && resolve(corrente) === resolve(principale)) {
    const c = raccoltaConsegne();
    for (const l of linee) c.leggi(l);
    fine = c.ultima[tipo];
  }
  return { linee, finestra: finestraOrchestratore(linee, { confini, fine: Number.isFinite(fine) ? fine : Infinity }) };
}

/**
 * I numeri dei turni dell'orchestratore nella finestra, con le note della sua lettura: una tariffa di ripiego, e la
 * sua spesa per modello, che nel rapporto del worker diventa «orchestratore: spesa per modello: …» (#2123).
 */
async function rapportoOrchestratore(principale, opzioni) {
  const f = await finestraPerConsegna(principale, opzioni);
  if (!f) return null;
  const { righe, attesaPrimaS, contestoPrima } = f.finestra;
  const r = await analizzaRighe(righe, { role: 'orchestrator', contestoPrima });
  const modelli = notaModelli(perModelloDi(r));
  return {
    costUsd: r.costUsd, turns: r.turns, coldTurns: r.coldTurns, rewarmTurns: r.rewarmTurns, rewarmTokens: r.rewarmTokens,
    maxContextTokens: r.maxContextTokens, attesaPrimaS, tokens: r.tokens, oltreSoglia: r.oltreSoglia, startedAt: r.startedAt, endedAt: r.endedAt,
    notes: [...r.notes, ...(modelli ? [modelli] : [])],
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

const isoDopo = (ms) => (Number.isFinite(ms) ? new Date(ms + 1).toISOString() : '');
const isoA = (ms) => (Number.isFinite(ms) ? new Date(ms).toISOString() : '');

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
    // L'orchestratore che rilascia per un worker morto: il rapporto è suo, coi turni dall'ultimo rapporto
    // arrivato (il primo riscrive la cache), che nessun altro porta. I sotto-agenti restano dal biglietto:
    // quelli di prima sono di altri biglietti. Il biglietto è quello rilasciato, nato nel transcript: il
    // marcatore può essere del worker di prima, già contato (giro 5).
    const perMorto = !sottoAgente && role === 'orchestrator';
    const sinceBiglietto = perMorto ? ((await nascitaBiglietto(trovato.file, ticket)) || since) : since;
    const finestra = perMorto ? (await finestraPerConsegna(trovato.file, { corrente: trovato.file, tipo: 'rilascio' })).finestra : null;
    const rep = await analizzaRighe(righeDelFile(trovato.file), finestra
      ? { role, ticket, since: isoDopo(finestra.inizioMs), until: isoA(finestra.fineMs), contestoPrima: finestra.contestoPrima }
      : { role, ticket, since, finestreAgent: finestre });
    const sinceFigli = perMorto ? (sinceBiglietto || isoDopo(finestra.inizioMs)) : since;
    if (!rep.turns) rep.notes.push(`nessun turno nel transcript ${trovato.file}`);
    if (perMorto && !sinceBiglietto) rep.notes.push('momento del biglietto non trovato: sotto-agenti contati dall\'ultimo rapporto arrivato');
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
        const o = await rapportoOrchestratore(principaleDi(trovato.file), { corrente: trovato.file, tipo: 'rilascio' });
        if (o) {
          const { notes: noteOrch, ...numeri } = o;
          rep.orchestrator = numeri;
          // Il suo costo è stimato quanto quello del worker: una tariffa di ripiego va detta.
          for (const n of noteOrch) if (!rep.notes.includes(`orchestratore: ${n}`)) rep.notes.push(`orchestratore: ${n}`);
        }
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

/**
 * Il rapporto della chiusura dell'orchestratore: i suoi turni dopo l'ultimo rapporto arrivato (la cache
 * riscritta dopo l'ultimo worker, il biglietto che risponde «niente da fare», la domanda e la risposta di fine
 * sessione) o, in un'accensione senza worker, tutta la sessione. Nessun rilascio li porta: viaggia con la sua
 * risposta alla domanda di fine sessione, o da solo se l'accensione si è fermata al controllo iniziale. Non lancia mai.
 */
export async function rapportoChiusura({ transcript = '', cwd = process.cwd(), env = process.env, configDir = '' } = {}) {
  const base = { v: 3, listino: LISTINO, role: 'orchestrator', closing: true, sessionId: '', notes: [] };
  const trovato = trovaTranscript({ explicit: transcript, env, cwd, configDir });
  if (!trovato.file) return { ...base, notes: [trovato.note || 'transcript non trovato'] };
  const principale = principaleDi(trovato.file);
  try {
    const o = await rapportoOrchestratore(principale, { corrente: principale, tipo: 'chiusura' });
    if (!o) return { ...base, notes: [`thread principale assente: ${principale}`] };
    return { ...base, sessionId: basename(principale, '.jsonl'), ...o };
  } catch (e) {
    return { ...base, notes: [`thread principale illeggibile: ${String((e && e.message) || e)}`] };
  }
}

/** La riga per chi guarda lo schermo, alla risposta di chiusura. PURA. */
export function riassuntoChiusura(rep) {
  if (!rep || rep.turns === undefined) return `chiusura dell'orchestratore: nessun rapporto${rep && rep.notes && rep.notes.length ? ` (${rep.notes.join(' | ')})` : ''}`;
  return `chiusura dell'orchestratore: $${Number(rep.costUsd || 0).toFixed(4)} (${rep.turns} turni, contesto ${rep.maxContextTokens}, ${rep.rewarmTurns} da riscaldare, fermo ${rep.attesaPrimaS}s)${rep.notes.length ? ` — note: ${rep.notes.join(' | ')}` : ''}`;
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
    `strumenti: ${rep.tools.total} (timeout ${rep.tools.timeouts}, errori ${rep.tools.errors}, sotto-agenti ${rep.subagents}, il più lungo ${rep.longestToolS}s, attese oltre ${ATTESA_MIN_S} s ${Number(rep.atteseOltre30) || 0}${rigaBlocchi(rep.blocchiMessaggio)}) · sotto-agenti letti: ${Number(rep.subagentRuns) || 0}, il loro costo $${(Number(rep.subagentCostUsd) || 0).toFixed(4)}${rep.notes.length ? ` — note: ${rep.notes.join(' | ')}` : ''}`,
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
