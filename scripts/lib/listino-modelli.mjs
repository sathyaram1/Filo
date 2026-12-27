// listino-modelli.mjs — quanto costa una richiesta di un modello, per il rapporto di fine sessione e il battito.
// Un cambio di prezzi chiede una data nuova in LISTINO: sentinella in tests/unit/sessionReport.test.mjs.

// ─── Prezzi ($ per milione di token) ─────────────────────────────────────────
// Fonte: skill `claude-api` (tabella modelli del 2026-12-10 e note su cache):
// scrittura in cache a 5 minuti = 1,25× l'input, a UN'ORA = 2× l'input
// (`cacheWrite1h`). La lettura non è una frazione fissa dell'input, e nelle
// routine è quasi tutto il costo: si guarda modello per modello.
// Un modello che il listino non conosce per nome paga la tariffa della versione
// più vicina della sua famiglia (Opus 5 se non ne ha una), con una nota.
// Haiku 5.5 ha due listini: una richiesta col prompt (input + cache letta e
// scritta) oltre `soglia` paga tutta la tariffa `oltre`.
// Modalità veloce (`usage.speed: "fast"`): ogni voce, cache compresa, a
// `VELOCE` volte il listino.
//
// Le due durate si distinguono nel transcript (`usage.cache_creation.
// ephemeral_5m_input_tokens` / `ephemeral_1h_input_tokens`; la somma è
// `cache_creation_input_tokens`): prezzare tutto a 1,25× faceva uscire il
// costo più basso del 18-39% su ogni sessione.
export const PREZZI = Object.freeze({
  opus: { input: 5, cacheWrite: 6.25, cacheWrite1h: 10, cacheRead: 0.5, output: 25 },
  'opus-5-5': { input: 4, cacheWrite: 5, cacheWrite1h: 8, cacheRead: 0.2, output: 20 },
  sonnet: { input: 2, cacheWrite: 2.5, cacheWrite1h: 4, cacheRead: 0.2, output: 10 },
  'sonnet-5-5': { input: 2, cacheWrite: 2.5, cacheWrite1h: 4, cacheRead: 0.1, output: 10 },
  'sonnet-4': { input: 3, cacheWrite: 3.75, cacheWrite1h: 6, cacheRead: 0.3, output: 15 },
  haiku: { input: 1, cacheWrite: 1.25, cacheWrite1h: 2, cacheRead: 0.1, output: 5 },
  'haiku-5-5': {
    input: 0.1, cacheWrite: 0.125, cacheWrite1h: 0.2, cacheRead: 0.01, output: 0.5,
    soglia: 100000, oltre: { input: 0.5, cacheWrite: 0.625, cacheWrite1h: 1, cacheRead: 0.05, output: 2.5 },
  },
  fable: { input: 10, cacheWrite: 12.5, cacheWrite1h: 20, cacheRead: 0.25, output: 50 },
  'fable-5': { input: 10, cacheWrite: 12.5, cacheWrite1h: 20, cacheRead: 1, output: 50 },
  'fable-5-2': { input: 8, cacheWrite: 10, cacheWrite1h: 16, cacheRead: 0.2, output: 40 },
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
export const VELOCE = Object.freeze({
  opus: Object.freeze({ '5-6': 2, '5-5': 2, 5: 2, '4-8': 2 }), fable: Object.freeze({ '5-2': 2 }), mythos: Object.freeze({ '5-2': 2 }),
});
export const VELOCE_RIPIEGO = 2;

/**
 * La versione del listino (PREZZI, VERSIONI, VELOCE), scritta in ogni rapporto: chi confronta costi di prima e di dopo
 * un cambio di prezzi vede dove sta il salto (#882). I rapporti già scritti non si ricalcolano: quelli senza il campo
 * contavano Opus 5.5 al listino di Opus 5, quelli con '2026-10-06' lo stesso per Opus 5.6.
 */
export const LISTINO = '2026-12-27';

/** Le versioni che il listino conosce per nome, con la tariffa che devono avere. */
export const VERSIONI = Object.freeze({
  opus: { '5-6': 'opus-5-5', '5-5': 'opus-5-5', 5: 'opus', '4-8': 'opus', '4-7': 'opus', '4-6': 'opus', '4-5': 'opus' },
  sonnet: { '5-6': 'sonnet-5-5', '5-5': 'sonnet-5-5', 5: 'sonnet', '4-6': 'sonnet-4', '4-5': 'sonnet-4', 4: 'sonnet-4' },
  haiku: { '5-5': 'haiku-5-5', '4-5': 'haiku' },
  fable: { '5-2': 'fable-5-2', '5-1': 'fable', 5: 'fable-5' },
  mythos: { '5-2': 'fable-5-2', '5-1': 'fable', 5: 'fable-5' },
});

/** Il nome di ogni tariffa, per la nota del rapporto. */
export const NOMI_TARIFFA = Object.freeze({
  opus: 'Opus 5', 'opus-5-5': 'Opus 5.5', sonnet: 'Sonnet 5', 'sonnet-5-5': 'Sonnet 5.5', 'sonnet-4': 'Sonnet 4.6',
  haiku: 'Haiku 4.5', 'haiku-5-5': 'Haiku 5.5', fable: 'Fable 5.1', 'fable-5': 'Fable 5', 'fable-5-2': 'Fable 5.2',
});

/** Due versioni («5-6», «5»): negativo se `a` è più vecchia. PURA. */
export function confrontaVersioni(a, b) {
  const [x, y] = [a, b].map((v) => String(v).split('-').map(Number));
  return x[0] - y[0] || (x[1] || 0) - (y[1] || 0);
}

/** La versione più recente che il listino conosce di una famiglia. PURA. */
export function ultimaVersione(famiglia) {
  return Object.keys(VERSIONI[famiglia]).sort(confrontaVersioni).pop();
}

// Un nome senza numero di versione, o col numero prima della famiglia («claude-3-5-haiku-20241022»).
const SENZA_VERSIONE = Object.freeze({ opus: 'opus', sonnet: 'sonnet', haiku: 'haiku', fable: 'fable', mythos: 'fable' });

/**
 * La tariffa della versione nota più vicina: l'ultima non più nuova, prima fra quelle della stessa generazione. Una
 * versione appena uscita paga quindi come l'ultima nota, e non come la più vecchia (#3441.1). PURA.
 */
function tariffaVicina(famiglia, versione) {
  const numero = (v) => { const [g, minore = 0] = v.split('-').map(Number); return g * 100 + minore; };
  const note = Object.keys(VERSIONI[famiglia]).sort((a, b) => numero(a) - numero(b));
  const stessa = note.filter((v) => v.split('-')[0] === versione.split('-')[0]);
  const fra = stessa.length ? stessa : note;
  return VERSIONI[famiglia][fra.filter((v) => numero(v) <= numero(versione)).pop() || fra[0]];
}

/**
 * La tariffa di un modello. PURA. `known` è falso se il listino non conosce
 * quella versione per nome: Opus 5.5 passò in silenzio per Opus 5, il
 * prossimo modello di una famiglia nota deve almeno lasciare la nota.
 */
export function famigliaPrezzo(model) {
  const m = String(model || '').toLowerCase();
  // Generazione e minore hanno una o due cifre: un suffisso di data (otto) non è una versione.
  const v = /(fable|mythos|opus|sonnet|haiku)-(\d{1,2})(?!\d)(?:-(\d{1,2})(?!\d))?/.exec(m);
  if (!v) {
    const f = /fable|mythos|opus|sonnet|haiku/.exec(m);
    return { key: f ? SENZA_VERSIONE[f[0]] : 'opus', known: false, famiglia: '', versione: '' };
  }
  const versione = v[3] ? `${v[2]}-${v[3]}` : v[2];
  const nota = VERSIONI[v[1]][versione];
  return { key: nota || tariffaVicina(v[1], versione), known: !!nota, famiglia: v[1], versione };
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
 * Token e costo di UNA usage (l'ultima di un messaggio): una richiesta, quindi la soglia del listino vale qui. PURA.
 * La usano il rapporto e il lettore progressivo del battito (consumo-progressivo.mjs): un prezzo solo, in un posto solo.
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
