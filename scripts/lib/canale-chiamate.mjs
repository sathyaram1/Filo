// Il canale verso il server: la chiamata coi suoi ritentativi, la lettura delle risposte, biglietto, sonda, lavoro,
// immagini, misure e battito. Uno dei pezzi che scripts/routine-channel.mjs riesporta (#2495).

import { join } from 'node:path';
import os from 'node:os';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { repoDelLavoro } from './tools-pin.mjs';
import { ATTESA_LIMITE_MS, githubNonRisponde, limiteDiGithub, pausaDelLimite, rigaDelLimite } from './motivi-del-server.mjs';
import { lavoroVivo, SEGNI_RILASCIO_WORKER, cartelleDelLavoro } from './branch-integrity.mjs';
import { haFormaDiBigliettoVero } from './routine-ticket.mjs';
import { consumoSessione } from './consumo-progressivo.mjs';
import { quotaFile } from '../statusline.mjs';
import { letturaMemoria } from './memoria-contenitore.mjs';
import { oltreIlTetto } from './tetto-biglietti.mjs';
import { MOTIVO_IN_PROVA, serverVeroInProva } from './server-vero-in-prova.mjs';

// La radice del checkout, con lo stesso ripiego di dispatch: i marcatori del
// giro (biglietto, battito) stanno lì dentro, e chi lavora in una cartella di
// lavoro separata ha una radice diversa da quella dello script.
// Se questi strumenti sono la copia fissata fuori dal progetto
// (lib/tools-pin.mjs), il progetto vero lo dicono loro: senza, i marcatori del
// giro finirebbero accanto alla copia invece che dove li cerca chi consegna.
export const ROOT = repoDelLavoro();

// L'indirizzo del canale. `FILO_ROUTINE_API` esiste per i test e per un
// eventuale ambiente di prova: NON è un segreto, è solo dove sta il server.
const BASE = process.env.FILO_ROUTINE_API || 'https://europe-west1-filo-8b9cb.cloudfunctions.net';
// Il codice di una consegna fermata perché gira dentro una prova (regola in lib/server-vero-in-prova.mjs).
const IN_PROVA = 'IN_PROVA';
const PORTA_VIETATA = 'PORTA_VIETATA';

// Il battito va più fitto della scadenza del semaforo (60 minuti lato server):
// dieci minuti lasciano il margine per cinque battiti persi di fila.
const BEAT_EVERY_MS = 10 * 60 * 1000;
// Quanto dura il semaforo lato server senza battito (policy.js di
// filo-security: LEASE_TTL_MS, portato a 60 minuti dopo i biglietti morti a
// metà lavorazione del 24-28/08). Serve come tetto all'insistenza: oltre, il
// biglietto è morto comunque.
export const LEASE_TTL_MS = 60 * 60 * 1000;
// Su un intoppo si ribatte più fitto: dentro mezz'ora ci stanno quindici
// tentativi, abbastanza per attraversare un buco di rete senza perdere il lavoro.
export const RETRY_EVERY_MS = 2 * 60 * 1000;

/**
 * Una chiamata al canale. Ritenta solo sui guasti che possono passare da soli
 * (rete, 5xx): un rifiuto è una risposta, non un guasto, e ritentarlo
 * significherebbe solo consumare il tetto.
 * `entro` (un istante in ms) è il tetto di chi consegna (#2810.1): un tentativo che non ci starebbe non parte, e una
 * richiesta non aspetta oltre, salvo un minimo. `forseArrivata`: un tentativo può essere arrivato senza dire com'è andata.
 * `illeggibili`: ritenta anche una risposta che non è JSON, qualunque codice porti. `avvisa(ms, risposta)`: prima di ogni attesa.
 *
 * @returns {Promise<{ status: number, body: object, forseArrivata: boolean, durataMs: number }>}
 */
export async function call(path, payload, { attempts = 3, baseDelayMs = 1500, fetchImpl: passato, sleep = defaultSleep, entro = 0, illeggibili = false, avvisa } = {}) {
  if (serverVeroInProva({ fetchImpl: passato, url: BASE })) {
    return { status: 0, body: { ok: false, reason: 'network', code: IN_PROVA, detail: MOTIVO_IN_PROVA }, forseArrivata: false, durataMs: 0 };
  }
  const fetchImpl = passato || fetch;
  let last = { status: 0, body: { ok: false, reason: 'network' } };
  let forseArrivata = false;
  let durataMs = 0;
  for (let i = 1; i <= attempts; i++) {
    const inizio = Date.now();
    try {
      const res = await fetchImpl(`${BASE}/${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload || {}),
        ...(entro ? { signal: AbortSignal.timeout(Math.max(entro - inizio, MINIMO_RICHIESTA_MS)) } : {}),
      });
      const text = await res.text();
      let body = {};
      try { body = text ? JSON.parse(text) : {}; } catch (_) { body = { ok: false, reason: 'malformed_response' }; }
      last = { status: res.status, body };
    } catch (e) {
      const codice = codiceDelCollegamento(e);
      last = { status: 0, body: { ok: false, reason: 'network', detail: String((e && e.message) || e), ...(codice ? { code: codice } : {}) } };
    }
    durataMs = Date.now() - inizio;
    forseArrivata = forseArrivata || esitoDaAspettare(last.status, last.body) === 'ignoto';
    // `fault_declared` viaggia come 5xx, ma è una RISPOSTA deterministica, non un'interruzione che
    // può passare da sola: ritentarla darebbe tre volte lo stesso no. Il limite di GitHub passa, ma alla sua ora.
    const motivo = last.body && last.body.reason;
    const passaDaSola = last.status === 0 || (last.status >= 500 && motivo !== 'fault_declared' && !limiteDiGithub(motivo))
      || (illeggibili && motivo === 'malformed_response');
    if (!passaDaSola || i >= attempts) break;
    if (entro && Date.now() + baseDelayMs * i + durataMs > entro) break;
    if (avvisa) avvisa(baseDelayMs * i, last);
    await sleep(baseDelayMs * i);
  }
  return { ...last, forseArrivata, durataMs };
}

/**
 * `call`, che a richieste di GitHub finite aspetta la ripartenza se è vicina (#3536). `attesa` ({ restaMs, fattaMs }) si
 * passa per dividere il tetto fra più chiamate; il tetto `entro` si sposta di quanto si è aspettato.
 */
export async function callOltreIlLimite(path, payload, opts, attesa = attesaDelLimite(opts)) {
  const o = opts || {};
  let forseArrivata = false;
  for (;;) {
    const r = await call(path, payload, o.entro ? { ...o, entro: o.entro + attesa.fattaMs } : o);
    forseArrivata = forseArrivata || r.forseArrivata;
    const pausa = pausaDelLimite(r.body, attesa.restaMs);
    if (pausa < 0) return { ...r, forseArrivata };
    console.error(rigaDelLimite(r.body, pausa));
    await (o.sleep || defaultSleep)(pausa);
    attesa.restaMs -= pausa;
    attesa.fattaMs += pausa;
  }
}

export const attesaDelLimite = (o) => ({ restaMs: o && Number.isFinite(o.attesaLimiteMs) ? o.attesaLimiteMs : ATTESA_LIMITE_MS, fattaMs: 0 });

// Una richiesta vicina al tetto ha comunque questo tempo per rispondere: tagliata prima, non direbbe niente.
const MINIMO_RICHIESTA_MS = 15000;

/**
 * Il codice di un collegamento fallito: dice se la richiesta è partita (un collegamento rifiutato non è mai arrivato,
 * #2809). Una richiesta interrotta dal tetto è TIMEOUT: può essere arrivata. Le porte che fetch vieta (1 e 9, il «server
 * giù» delle prove) si riconoscono solo dal messaggio: senza codice passavano per «forse arrivata» (#3100). PURA.
 */
export function codiceDelCollegamento(e) {
  const c = (e && e.cause && e.cause.code) || (e && typeof e.code === 'string' && e.code) || '';
  if (c) return String(c);
  if (e && e.cause && e.cause.message === 'bad port') return PORTA_VIETATA;
  return e && (e.name === 'TimeoutError' || e.name === 'AbortError') ? 'TIMEOUT' : '';
}

export function defaultSleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

/**
 * Distingue un RIFIUTO da un GUASTO. PURA, ed è la distinzione che regge tutto
 * cosa deve fare chi lavora quando il server dice no.
 *
 * Un rifiuto è una RISPOSTA: il server ha guardato e ha detto no (il ruolo non
 * può, il passaggio di stato è illegale, il ramo non combacia, il biglietto è
 * morto). Ripiegare sulla vecchia strada dopo un rifiuto vorrebbe dire fare
 * lo stesso a dispetto del controllo — cioè rimettere in piedi esattamente il
 * buco che questa spec viene a chiudere.
 *
 * Un guasto è il server che non risponde. Lì la vecchia strada è un ripiego
 * legittimo, ma va detto ad alta voce.
 */
export function classifyReply(status, body) {
  if (status === 200 && body && body.ok) return 'ok';
  if (status === 0 || status >= 500) return 'fault';
  // Una risposta che non si legge (una pagina HTML al posto del JSON) non è
  // un no del server: è il server che non ha risposto. Detta come rifiuto
  // mandava a «leggere il motivo» di un motivo che non c'era (verifica del
  // giro 3 su questo lavoro).
  if (body && body.reason === 'malformed_response') return 'fault';
  return 'refused';
}

/** La frase che il server mette accanto al motivo di un no (numero e attesa di un tetto, #3166): {} se non c'è. PURA. */
export function fraseDelNo(body) {
  const d = body && body.detail ? String(body.detail) : '';
  return d ? { detail: d } : {};
}

/** Motivo e frase del server in una riga: chi legge solo il motivo aspetta alla cieca (#3166). PURA. */
export function motivoDetto(r) {
  const reason = String((r && r.reason) || '');
  const detail = String((r && (r.detail || (r.body && r.body.detail))) || '');
  return detail ? `${reason}: ${detail}` : reason;
}

// I collegamenti che non sono mai partiti: lì la consegna non è arrivata, e il canale è giù e basta.
const MAI_PARTITA = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', PORTA_VIETATA, IN_PROVA]);

/**
 * Cosa aspettare dopo una risposta del canale. PURA.
 * 'github': il server dice che GitHub non gli risponde (niente registrato, passa da sé); 'ignoto': nessuna risposta
 * leggibile, o la stessa consegna ancora al lavoro sul server (può essere registrata); '': l'esito si sa.
 */
export function esitoDaAspettare(status, body) {
  const b = body || {};
  if (status === 200 && b.ok) return '';
  const reason = String(b.reason || '');
  if (githubNonRisponde(reason)) return 'github';
  if (reason === 'network') return MAI_PARTITA.has(String(b.code || '')) ? '' : 'ignoto';
  if (reason === 'malformed_response' || reason === 'server_error' || reason === 'consegna_in_corso') return 'ignoto';
  return status >= 500 && !reason ? 'ignoto' : '';
}

/**
 * La lettura del lavoro vivo di un worker, una regola per l'attesa e il rilascio: i suoi processi nella cartella e i
 * sotto-agenti non chiusi della sessione (#2304), che dopo il rilascio scriverebbero nella cartella del prossimo.
 */
export async function lavoroVivoDelWorker() {
  const { sottoAgentiVivi } = await import('./veglia-worker.mjs');
  return () => {
    const v = lavoroVivo(ROOT, { cosa: SEGNI_RILASCIO_WORKER, altre: cartelleDelLavoro(ROOT) });
    const figli = sottoAgentiVivi();
    return figli.length ? { ...v, vivo: true, segni: [...figli, ...v.segni] } : v;
  };
}

/**
 * Traduce la risposta del canale nel vocabolario delle routine. PURA.
 *
 * Esiste perché la distinzione fra "non c'è lavoro" e "non riesco a sapere se
 * c'è lavoro" è la stessa che nel cammino su git è costata un'ondata di lavoro
 * fantasma: una coda illeggibile che sembrava una giornata tranquilla. Qui il
 * server la fa già, e questa funzione non deve appiattirla.
 *
 * @returns {{ outcome: 'work'|'nothing'|'fault', ticket?: string, reason?: string }}
 */
export function readTicketReply(status, body) {
  const b = body || {};
  if (status === 200 && b.ok && b.work && b.ticket) {
    // Il ruolo, quando il server lo manda, serve a chi guida per scegliere il
    // tipo di worker PRIMA di lanciarlo (sforzo per ruolo). Assente = server
    // vecchio: chi guida ripiega sul worker generico.
    const out = { outcome: 'work', ticket: String(b.ticket) };
    if (typeof b.role === 'string' && b.role) out.role = b.role;
    // Modello e sforzo decisi dal server per questo lavoro (#1189): assenti vale la definizione dell'agente. Il gancio
    // dell'orchestratore li controlla e li mette (lib/orchestratore-cieco.mjs).
    for (const k of ['model', 'effort']) if (typeof b[k] === 'string' && b[k].trim()) out[k] = b[k].trim();
    // Il feedback del biglietto, quando il server lo dice: chi l'ha chiesto per numero controlla di aver avuto quello.
    if (typeof b.feedback === 'string' && b.feedback.trim()) out.feedback = b.feedback.trim();
    return out;
  }
  if (status === 200 && b.ok && b.work === false) return { outcome: 'nothing', reason: String(b.reason || '') };
  return { outcome: 'fault', reason: String(b.reason || `http_${status}`), ...fraseDelNo(b) };
}

/**
 * `opts.feedback`: il numero del feedback per cui la sessione è stata accesa (SPEC-RIDISEGNO-LAVORO.md § 2). Il server
 * dà il biglietto di quel feedback, o risponde «niente» col motivo (non in coda, posti pieni, inesistente).
 * `sessione`: l'id della sessione cloud. Quella che il pacemaker ha acceso per un feedback scelto dal manutentore riceve
 * il biglietto di quello, una volta sola, anche senza chiederlo (functions/src/routine/accensioni.js).
 */
export function sessioneCloud(env = process.env) {
  const s = String(env.CLAUDE_CODE_REMOTE_SESSION_ID || '').trim();
  return /^[A-Za-z0-9_-]{8,120}$/.test(s) ? s : '';
}

// Un server caduto ci mette qualche decina di secondi a ripartire: si riprova dopo 30 e dopo 60 (#3633).
const BIGLIETTO_ATTESA_MS = 30 * 1000;
// Sotto i 270 secondi di un comando in primo piano: oltre, la sessione perderebbe la risposta.
const BIGLIETTO_TETTO_MS = 255 * 1000;

/** La richiesta di biglietto, che un server caduto o il tetto al minuto non chiudono al primo no (#3633). */
async function callDelBiglietto(payload, opts) {
  const sleep = (opts && opts.sleep) || defaultSleep;
  const avvisa = (ms, { status, body }) => console.error(
    `IL SERVER NON RISPONDE (${String((body && body.reason) || 'nessun motivo')}, ${status || 'rete'}): riprovo fra ${Math.ceil(ms / 1000)} s. Non è un guasto tuo, aspetta.`,
  );
  const o = { baseDelayMs: BIGLIETTO_ATTESA_MS, entro: Date.now() + BIGLIETTO_TETTO_MS, illeggibili: true, avvisa, ...opts, sleep };
  return oltreIlTetto(() => call('routineTicket', payload, o), { sleep, avvisa: opts && opts.avvisa, entro: o.entro - MINIMO_RICHIESTA_MS });
}

export async function ticket(passphrase, opts) {
  const feedback = opts && opts.feedback ? { feedback: String(opts.feedback) } : {};
  const sessione = sessioneCloud(opts && opts.env ? opts.env : process.env);
  // Uguale in tutti i tentativi: persa la prima risposta, il server ridà quel biglietto, non un altro (#3894).
  const richiesta = randomBytes(16).toString('hex');
  const { status, body } = await callDelBiglietto({ passphrase, richiesta, ...feedback, ...(sessione ? { sessione } : {}), ...creditiDi(opts) }, opts);
  return readTicketReply(status, body);
}

/**
 * Prontezza: c'è lavoro? Non lega niente e non prende semafori.
 *
 * Va chiesto PRIMA del setup dell'ambiente, che costa parecchio (installazione,
 * binario da un centinaio di mega): se il giro non è in grado di lavorare va
 * scoperto prima di averlo pagato. Un biglietto vero, chiesto in quel momento,
 * terrebbe un feedback fermo per tutta l'installazione e scadrebbe prima che
 * qualcuno inizi a lavorarci.
 *
 * @returns {{ outcome:'work'|'nothing'|'fault', reason?: string }}
 */
export async function probe(passphrase, opts) {
  const { status, body } = await callDelBiglietto({ passphrase, probe: true, ...creditiDi(opts) }, opts);
  const b = body || {};
  if (status === 200 && b.ok && b.work === true) return { outcome: 'work' };
  if (status === 200 && b.ok && b.work === false) return { outcome: 'nothing', reason: String(b.reason || '') };
  return { outcome: 'fault', reason: String(b.reason || `http_${status}`), ...fraseDelNo(b) };
}

/**
 * Ritira il proprio lavoro. Torna la BUSTA INTERA, non solo il payload.
 *
 * La busta è ruolo, indirizzo del feedback, numero e ramo: serve a chi guida il
 * giro per prendere in carico, posizionarsi sul ramo giusto e consegnare. Il
 * payload è il contenuto, già ritagliato a ciò che quel ruolo può vedere.
 *
 * Tenerne solo metà è già costato un giro intero: senza il ruolo, chi guida
 * consegnava al lavoratore una busta vuota e usciva dicendo che era andato
 * tutto bene — un guasto totale travestito da giro riuscito. Se aggiungi campi
 * lato server, aggiungili anche qui.
 *
 * Il limite di GitHub si aspetta come alla consegna (#3536): la sessione è già pagata, e il server allunga la finestra
 * del ritiro fino a dopo la ripartenza.
 */
export async function work(t, opts) {
  const { status, body } = await callOltreIlLimite('routineWork', { ticket: t }, opts);
  if (status === 200 && body && body.ok && body.role) {
    return {
      ok: true,
      role: String(body.role),
      id: String(body.id || ''),
      num: String(body.num || ''),
      branch: String(body.branch || ''),
      payload: body.payload || {},
    };
  }
  // Una risposta "riuscita" ma senza ruolo non è un lavoro: è una busta vuota,
  // e va trattata come guasto invece di essere consegnata a qualcuno.
  return { ok: false, reason: String((body && body.reason) || (status === 200 ? 'busta_incompleta' : `http_${status}`)), ...fraseDelNo(body) };
}

// Gli id delle immagini del contratto #900: `sN` della segnalazione, `rK.j` della risposta K; con `uM.` davanti sono
// dell'unita M di un pacchetto (#2267). Uguale a ID_RE in routine/immagini.js del server, le cui prove le confrontano.
export const ID_IMMAGINE_RE = /^(?:u(\d{1,2})\.)?(?:s\d{1,4}|r\d{1,4}\.\d{1,4})$/;

/**
 * Chi chiede un'immagine: l'id, e il biglietto se passato (davanti all'id o con `--ticket`, uguali se
 * tutti e due). Senza biglietto lo ritrova chi chiama, come heartbeat. PURA.
 * @returns {{ id: string, ticket: string } | { errore: string }}
 */
export function argomentiImmagine(args, aMano = '') {
  const lista = Array.isArray(args) ? args.map(String) : [];
  const mano = String(aMano || '').trim();
  let davanti = '';
  if (lista.length === 2 && haFormaDiBigliettoVero(lista[0])) davanti = lista.shift();
  if (lista.length !== 1) return { errore: 'Uso: immagine <id> [--ticket <codice>], un id solo (s2, r1.3).' };
  const id = lista[0].trim();
  if (!ID_IMMAGINE_RE.test(id)) return { errore: `Id d'immagine non valido: «${id.slice(0, 20)}». La forma è sN (segnalazione) o rK.j (risposta K), con uM. davanti per l'unita M di un pacchetto, come in «immagini».` };
  if (davanti && mano && davanti !== mano) return { errore: 'Due biglietti diversi: passane uno solo.' };
  return { id, ticket: davanti || mano };
}

/** Un'immagine rinviata, chiesta da sola allo stesso endpoint del lavoro (contratto #900 §3). */
export async function immagine(t, id, opts) {
  const { status, body } = await call('routineWork', { ticket: t, immagine: id }, opts);
  if (status === 200 && body && body.ok && body.immagine && typeof body.immagine === 'object') {
    return { outcome: 'ok', voce: body.immagine };
  }
  // Un 200 senza voce è un server che non conosce la domanda (prima del deploy): non è un no.
  const outcome = classifyReply(status, body);
  return { outcome: outcome === 'ok' ? 'fault' : outcome, reason: String((body && body.reason) || (outcome === 'ok' ? 'risposta_senza_immagine' : `http_${status}`)), ...fraseDelNo(body) };
}

// I motivi per cui il battito NON va ritentato: il server ha guardato il
// biglietto e ha detto che non vale più. Qualunque altro motivo (rete giù, 5xx,
// risposta illeggibile) è un intoppo che può passare da solo, e mollare lì
// vorrebbe dire far cadere il semaforo di un lavoro ancora vivo.
export const BATTITO_FINITO = new Set(['bad_ticket', 'dead_ticket']);

/** Un file di sistema, o null se non c'è (Windows, un contenitore senza cgroup). */
function leggiFileDiSistema(p) {
  try { return readFileSync(p, 'utf8'); } catch (_) { return null; }
}
function elencaCartella(p) {
  try { return readdirSync(p); } catch (_) { return []; }
}

/**
 * La memoria del CONTENITORE, dal suo cgroup (prima v2, poi v1):
 * { usedMb, limitMb }, con limitMb 0 se non c'è un tetto; null fuori da un
 * cgroup. In un contenitore la memoria «libera» del kernel è quella della
 * macchina che lo ospita, non la sua: un worker ucciso per aver superato il
 * tetto del cgroup lasciava un battito con venti giga liberi. Una lettura
 * sola, quella dei comandi (#2571): usata e tetto dello stesso cgroup. PURA
 * (legge con `leggi`).
 */
export function memoriaContenitore(leggi = leggiFileDiSistema) {
  const m = letturaMemoria(leggi);
  if (!Number.isFinite(m.usataMb)) return null;
  return { usedMb: m.usataMb, limitMb: Number.isFinite(m.tettoMb) ? m.tettoMb : 0 };
}

/**
 * Da quanto vive il CONTENITORE: l'età del suo processo 1, da /proc/1/stat
 * (campo 22: l'avvio in tick dall'avvio del kernel, 100 tick al secondo su
 * Linux). L'uptime del kernel, in un contenitore, è quello della macchina che
 * lo ospita. null dove /proc non c'è. PURA (legge con `leggi`).
 */
export function uptimeContenitore(uptimeKernelS, leggi = leggiFileDiSistema) {
  const stat = leggi('/proc/1/stat');
  if (!stat) return null;
  const dopoNome = String(stat).slice(String(stat).lastIndexOf(')') + 2).trim().split(/\s+/);
  const avvioTick = Number(dopoNome[19]);
  if (!Number.isFinite(avvioTick) || !Number.isFinite(uptimeKernelS)) return null;
  const s = uptimeKernelS - avvioTick / 100;
  return s >= 0 ? s : null;
}

/**
 * La memoria residente di TUTTI i processi visibili (somma di
 * /proc/<pid>/statm, pagine da 4 KB): la memoria del lavoro, non del solo
 * processo che batte. null senza /proc. PURA (legge con `leggi`/`elenca`).
 */
export function rssProcessi(leggi = leggiFileDiSistema, elenca = elencaCartella) {
  const pid = elenca('/proc').filter((n) => /^\d+$/.test(n));
  if (!pid.length) return null;
  let pagine = 0;
  for (const p of pid) {
    const statm = leggi(`/proc/${p}/statm`);
    if (!statm) continue;
    const n = Number(String(statm).trim().split(/\s+/)[1]);
    if (Number.isFinite(n)) pagine += n;
  }
  return (pagine * 4096) / 1048576;
}

/**
 * Lo stato del contenitore, da allegare a ogni battito (giro del 14/09: un
 * worker morto di memoria non lasciava nessuna traccia, il semaforo cadeva e
 * basta). Quattro numeri, gli stessi che il server salva:
 *   uptimeS  da quanto vive il contenitore (l'età del suo processo 1; fuori
 *            da un contenitore, l'uptime del sistema);
 *   freeMb   la memoria che resta ai comandi (lib/memoria-contenitore.mjs);
 *            dove non si legge, quanto manca al tetto del cgroup o MemFree;
 *   rssMb    la memoria usata dal contenitore (cgroup), o la somma di tutti i
 *            processi (Linux senza cgroup), o quella di questo processo (dove
 *            /proc non c'è);
 *   loadAvg  il carico dell'ultimo minuto.
 * Solo numeri: il server salva quelli e ignora il resto. Fino al 16/09/2026
 * rssMb era la memoria del processo che batte (piccola e costante) e uptime
 * e memoria libera erano quelli del kernel, cioè della macchina ospite.
 */
export function statoContenitore({ osImpl = os, proc = process, leggi = leggiFileDiSistema, elenca = elencaCartella } = {}) {
  const num = (v) => (Number.isFinite(v) ? v : undefined);
  const carico = osImpl.loadavg();
  // Usata e libera dalla stessa lettura, quella dei comandi: il tetto sta su un cgroup figlio, e MemFree non conta la
  // cache che si libera (#2571).
  const m = letturaMemoria(leggi);
  const upC = uptimeContenitore(Number(osImpl.uptime()), leggi);
  const usata = Number.isFinite(m.usataMb) ? m.usataMb : rssProcessi(leggi, elenca);
  const libera = Number.isFinite(m.disponibileMb) ? m.disponibileMb : osImpl.freemem() / 1048576;
  return {
    uptimeS: num(Math.round(upC !== null ? upC : osImpl.uptime())),
    freeMb: num(Math.round(libera)),
    rssMb: num(Math.round(usata !== null ? usata : proc.memoryUsage().rss / 1048576)),
    loadAvg: num(Math.round(((Array.isArray(carico) && carico[0]) || 0) * 100) / 100),
  };
}

/** Quanto aspettare il battito dopo: ogni dieci minuti, ma sempre ben dentro la scadenza che il server ha detto. PURA. */
export function attesaBattito(expiresAt, now = Date.now()) {
  const resta = Date.parse(String(expiresAt || '')) - now;
  if (!Number.isFinite(resta) || resta <= 0) return BEAT_EVERY_MS;
  return Math.min(BEAT_EVERY_MS, Math.max(1000, Math.floor(resta / 3)));
}

/**
 * I campi dei crediti nel battito (SPEC-DOMANDE.md §8.1): `consumo` cumulativo della sessione, `quota` (lettura
 * della barra di stato, se è di questa sessione) e `barra`. Best-effort: un campo che non si legge non parte.
 * La sessione la dicono FILO_TRANSCRIPT / FILO_SESSION_ID (dall'hook); il ripiego del transcript più recente vale
 * solo per una routine dichiarata o con un biglietto in cartella, dove non c'è la sessione di un altro da sbagliare.
 */
export function misureCrediti({ root = ROOT, env = process.env, cwd = process.cwd(), configDir = '', home = os.homedir(), nowMs = Date.now() } = {}) {
  const out = {};
  const routine = (Boolean(env.FILO_ROUTINE) && env.FILO_ROUTINE !== '0') || existsSync(join(root, '.claude', 'routine-ticket.json'));
  const { consumo } = consumoSessione({ root, env, cwd, configDir, ripiego: routine, nowMs });
  if (consumo) out.consumo = consumo;
  let letture = null;
  try { letture = JSON.parse(readFileSync(quotaFile(home), 'utf8')); } catch (_) { /* barra mai girata qui */ }
  const mia = consumo && letture && letture.sessioni && typeof letture.sessioni === 'object' ? letture.sessioni[consumo.sessionId] : null;
  if (consumo) out.barra = mia ? 'presente' : 'assente';
  if (mia && mia.lettura && typeof mia.lettura === 'object') out.quota = mia.lettura;
  return out;
}

/**
 * Le misure dei crediti da allegare a ogni chiamata della sessione (battito, biglietto, rilascio, chiusura): il
 * consumo dopo l'ultimo battito arriva così. Mai un motivo per non fare la chiamata.
 */
export function creditiDi(opts = {}) {
  const o = opts || {};
  try { return (o.misureCrediti || misureCrediti)(o); } catch (_) { return {}; }
}

/**
 * La misura del lavoro per il server (#1797): senza, un worker fermo su un permesso batte per ore e il server lo conta
 * vivo. Best-effort come le altre misure: un errore la lascia fuori, mai il battito.
 */
export async function attivitaDi(t, opts = {}) {
  const o = opts || {};
  try {
    if (o.attivitaDi) return o.attivitaDi(t);
    const { segniDiVita, attivitaPerBattito, spesaPerBattito } = await import('./veglia-worker.mjs');
    const { corsaPerBattito } = await import('./corsa-controlli.mjs');
    const { readRole } = await import('./routine-role.mjs');
    const segni = segniDiVita({ root: o.root || ROOT, ticket: t });
    const out = attivitaPerBattito(segni);
    // Solo un compito riparte da capo: per lui il server deve sapere la spesa anche se la sessione muore (#2705).
    const spesa = readRole(o.root || ROOT) === 'compito' ? await spesaPerBattito(segni).catch(() => null) : null;
    if (spesa) out.spesa = spesa;
    // La fase di finish:check (#3248): il pid serve solo a chi osserva le uscite, al server no.
    const corsa = corsaPerBattito(o.root || ROOT);
    if (corsa) { const { pid, ...finishCheck } = corsa; out.finishCheck = finishCheck; }
    return out;
  } catch (_) {
    return {};
  }
}

/**
 * Un battito. `uscita` ({ eventi }) è la riga d'uscita dell'osservatore (#3248); `soloUscita` il commiato del gestore di
 * un segnale: porta solo lei, un tentativo, entro `entro`. `spesa` è quella già misurata da chi ferma un compito (#2705).
 */
export async function heartbeat(t, opts = {}) {
  const o = opts || {};
  const uscita = o.uscita && Array.isArray(o.uscita.eventi) ? { uscita: { eventi: o.uscita.eventi } } : {};
  const corpo = o.soloUscita === true
    ? { ticket: t, ...uscita, soloUscita: true }
    : { ticket: t, ...statoContenitore(opts), ...creditiDi(opts), ...(await attivitaDi(t, opts)), ...(o.spesa ? { spesa: o.spesa } : {}), ...uscita };
  const { status, body } = await call('routineHeartbeat', corpo, o.soloUscita === true ? { ...o, attempts: 1 } : opts);
  if (status === 200 && body && body.ok) return { ok: true, expiresAt: body.expiresAt, avvisi: Array.isArray(body.avvisi) ? body.avvisi : [] };
  const reason = String((body && body.reason) || `http_${status}`);
  return { ok: false, reason, final: BATTITO_FINITO.has(reason), ...fraseDelNo(body) };
}
