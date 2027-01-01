// Il limite di durata di una sessione cloud (#3108): passato, la sessione si spegne senza preavviso e chi lavora un
// biglietto muore senza rilascio. Qui l'età della sessione, gli avvisi a chi lavora e il tempo che resta ai comandi lunghi.
// Regole: tests/unit/limiteSessione.test.mjs; il gancio è .claude/hooks/limite-sessione.sh.

import { closeSync, mkdirSync, openSync, readFileSync, readSync, writeFileSync } from 'node:fs';
import { tmpdir, uptime } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sessioneCloud } from './sessione-cloud.mjs';
import { avvioContenitoreS } from './memoria-contenitore.mjs';

// Le sessioni di #1908 sono morte due volte a 7 h 59 dal lancio del worker: è il limite osservato, non uno documentato.
export const DURATA_SESSIONE_MIN = 480;
export const VAR_DURATA = 'FILO_DURATA_SESSIONE_MIN';
// Il primo avviso lascia posto a un lancio intero di finish:check (100 minuti) più la consegna; l'ultimo a consegna e rilascio.
export const AVVISO_PRIMA_MIN = 120;
export const ULTIMO_PRIMA_MIN = 45;
// Il tempo che un comando lungo lascia libero prima della fine: piano, attesa dei processi, rilascio.
export const MARGINE_RILASCIO_MIN = 30;
// Sotto questo tempo la sessione non prende un biglietto nuovo: un giro di verifica o un lavoro piccolo ci stanno, e
// chiudere presto costa meno di un worker che parte per fermarsi subito.
export const LAVORO_NUOVO_MIN = 90;
// Un avviso già dato torna dopo questo tempo: un contesto compattato lo perde, e un altro worker della sessione non l'ha visto.
export const RIPETI_AVVISO_MIN = 30;
export const FILE_STATO = 'filo-limite-sessione.json';

/** I minuti di vita di una sessione: `FILO_DURATA_SESSIONE_MIN` se è un numero (0 spegne gli avvisi), se no il limite osservato. PURA. */
export function durataSessione(env = {}) {
  const scritto = env && env[VAR_DURATA] !== undefined ? String(env[VAR_DURATA]).trim() : '';
  const n = scritto ? Number(scritto) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : DURATA_SESSIONE_MIN;
}

/**
 * Da quanti secondi vive il contenitore: l'età del suo processo 1. L'uptime del kernel solo dove /proc non lo dice: in un
 * contenitore è quello della macchina che lo ospita, e una macchina accesa da giorni farebbe ogni sessione già finita. PURA.
 */
export function etaContenitoreS({ ora = Date.now(), avvioS = avvioContenitoreS(), uptimeKernelS = uptime() } = {}) {
  if (Number.isFinite(avvioS) && avvioS > 0 && avvioS * 1000 <= ora) return (ora - avvioS * 1000) / 1000;
  return uptimeKernelS;
}

/** L'inizio della sessione in ms: il più vecchio fra quelli noti, perché sbagliare in anticipo costa meno che morire. PURA. */
export function inizioSessione({ ora, uptimeS, inizioTranscript, memorizzato } = {}) {
  const noti = [];
  if (Number.isFinite(uptimeS) && uptimeS >= 0) noti.push(ora - uptimeS * 1000);
  for (const v of [inizioTranscript, memorizzato]) if (Number.isFinite(v) && v > 0 && v <= ora) noti.push(v);
  return noti.length ? Math.min(...noti) : NaN;
}

/** { livello: 0 niente, 1 avviso, 2 ultimo; etaMin; restantiMin }. Senza durata o senza inizio: livello 0, tempo infinito. PURA. */
export function statoLimite({ ora, inizio, durataMin }) {
  if (!(durataMin > 0) || !Number.isFinite(inizio)) return { livello: 0, etaMin: NaN, restantiMin: Infinity };
  const etaMin = (ora - inizio) / 60000;
  const restantiMin = durataMin - etaMin;
  const livello = restantiMin <= ULTIMO_PRIMA_MIN ? 2 : restantiMin <= AVVISO_PRIMA_MIN ? 1 : 0;
  return { livello, etaMin, restantiMin, durataMin };
}

const ore = (min) => {
  const h = Math.floor(min / 60);
  const m = Math.max(0, Math.round(min - h * 60));
  return m ? `${h} h ${m}` : `${h} ore`;
};

/** L'avviso per chi lavora, '' al livello 0. PURA. */
export function testoLimite(stato) {
  if (!stato || !stato.livello) return '';
  const resta = Math.max(0, Math.floor(stato.restantiMin));
  const ripresa = 'rilascia il biglietto con --ripresa "<dove sei arrivato>" (release del canale): chi riprende parte dal tuo ramo e dal piano. Un biglietto non rilasciato resta fermo un\'ora e chi viene dopo non sa dove eri (#3108).';
  if (stato.livello === 1) {
    const utile = Math.max(0, resta - MARGINE_RILASCIO_MIN);
    return `LIMITE DELLA SESSIONE: questa sessione cloud ha ${ore(stato.etaMin)} e si spegne da sola verso le ${ore(stato.durataMin)}, `
      + `senza preavviso: restano circa ${resta} minuti. Se lavori un biglietto, aggiorna adesso il piano e consegnalo (deliver piano), e `
      + `non lanciare niente che non finisca entro ${utile} minuti (finish:check e prova-test-nuovi si fermano da sé in tempo; se manca solo la prova dei test nuovi, consegna lo stesso coi file non provati elencati). Se il lavoro non ci sta, `
      + `consegna il piano e ${ripresa}`;
  }
  return `LIMITE DELLA SESSIONE: restano circa ${resta} minuti prima che la sessione si spenga da sola. Se lavori un biglietto e non `
    + `hai già consegnato l'esito: consegna adesso il piano aggiornato (deliver piano), aspetta o ferma i tuoi comandi in sottofondo, e ${ripresa}`;
}

/** Perché la sessione non prende lavoro nuovo, '' se lo prende. PURA. */
export function sessioneAllaFine(stato) {
  if (!stato || !(stato.restantiMin < LAVORO_NUOVO_MIN)) return '';
  return `niente da fare: la sessione cloud si spegne da sola fra circa ${Math.max(0, Math.floor(stato.restantiMin))} minuti, `
    + `e un lavoro nuovo non ci starebbe (#3108). Chiudi il giro: il pacemaker riaccende una sessione nuova.`;
}

/** Se dare l'avviso a `chiave` (un agente): al primo arrivo di un livello, poi ogni RIPETI_AVVISO_MIN. PURA. */
export function avvisoDaDare({ stato, chiave, avvisi, ora }) {
  if (!stato || !stato.livello) return false;
  const prima = avvisi && avvisi[chiave];
  if (!prima || !(prima.livello >= stato.livello)) return true;
  return ora - Number(prima.ms || 0) >= RIPETI_AVVISO_MIN * 60000;
}

/** Il primo `timestamp` del transcript (l'inizio della sessione), NaN se non si legge. Legge solo la testa del file. */
export function inizioDelTranscript(file) {
  if (!file) return NaN;
  let fd = null;
  try {
    fd = openSync(file, 'r');
    const buf = Buffer.alloc(256 * 1024);
    const n = readSync(fd, buf, 0, buf.length, 0);
    for (const riga of buf.subarray(0, n).toString('utf8').split('\n')) {
      let o = null;
      try { o = JSON.parse(riga); } catch (_) { continue; }
      const t = Date.parse(o && o.timestamp);
      if (Number.isFinite(t)) return t;
    }
  } catch (_) { /* niente transcript: vale l'avvio della macchina */ } finally {
    if (fd !== null) try { closeSync(fd); } catch (_) { /* già chiuso */ }
  }
  return NaN;
}

function leggiStato(file) {
  try { const s = JSON.parse(readFileSync(file, 'utf8')); return s && typeof s === 'object' ? s : {}; } catch (_) { return {}; }
}

/**
 * Lo stato del limite qui: livello 0 fuori dal cloud, dove la macchina non si spegne da sola. `transcript` aggiorna
 * l'inizio memorizzato, che vale poi anche per chi non ha il transcript (aspetta, finish:check).
 */
export function limiteQui({ env = process.env, ora = Date.now(), uptimeS = etaContenitoreS({ ora }), transcript = '', file = join(tmpdir(), FILE_STATO) } = {}) {
  if (!sessioneCloud(env)) return { livello: 0, etaMin: NaN, restantiMin: Infinity, file, memoria: {} };
  const memoria = leggiStato(file);
  const inizioTranscript = inizioDelTranscript(transcript);
  const inizio = inizioSessione({ ora, uptimeS, inizioTranscript, memorizzato: Number(memoria.inizio) });
  if (Number.isFinite(inizio) && inizio !== Number(memoria.inizio)) memoria.inizio = inizio;
  return { ...statoLimite({ ora, inizio, durataMin: durataSessione(env) }), file, memoria };
}

/** Il gancio PostToolUse: dall'input di Claude Code all'uscita JSON con l'avviso, '' se non c'è niente da dire. */
export function uscitaGancio(input, { env = process.env, ora = Date.now(), uptimeS = etaContenitoreS({ ora }), file } = {}) {
  let dati = {};
  try { dati = JSON.parse(String(input || '{}')) || {}; } catch (_) { dati = {}; }
  const stato = limiteQui({ env, ora, uptimeS, transcript: dati.transcript_path || '', ...(file ? { file } : {}) });
  const memoria = stato.memoria || {};
  const chiave = String(dati.agent_id || dati.session_id || 'sessione');
  const dare = avvisoDaDare({ stato, chiave, avvisi: memoria.avvisi, ora });
  if (stato.livello || Number.isFinite(Number(memoria.inizio))) {
    if (dare) memoria.avvisi = { ...(memoria.avvisi || {}), [chiave]: { livello: stato.livello, ms: ora } };
    try { mkdirSync(dirname(stato.file), { recursive: true }); writeFileSync(stato.file, JSON.stringify(memoria), 'utf8'); } catch (_) { /* l'avviso conta più della memoria */ }
  }
  if (!dare) return '';
  const evento = dati.hook_event_name || 'PostToolUse';
  return JSON.stringify({ hookSpecificOutput: { hookEventName: evento, additionalContext: testoLimite(stato) } });
}

const principale = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (principale) {
  let input = '';
  try { input = readFileSync(0, 'utf8'); } catch (_) { /* niente stdin */ }
  try {
    const out = uscitaGancio(input);
    if (out) process.stdout.write(`${out}\n`);
  } catch (_) { /* un gancio guasto non ferma il lavoro */ }
  process.exit(0);
}
