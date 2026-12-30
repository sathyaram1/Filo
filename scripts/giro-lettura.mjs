// Il giro di lettura (SPEC-FILA § 3, #3042). Gira in un compito col biglietto suo (ambito giro_lettura): legge i testi,
// lancia gli agenti senza credenziali (lib/giro-agente.mjs) e consegna al server solo l'esito a scelte fisse. Il
// manutentore lo lancia e ne applica l'esito con `manutentoreGiro`, senza mai ricevere testi. Prove: tests/unit/giroLettura*.test.mjs.

import { execFileSync } from './lib/lanci-nascosti.cjs';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dentroIlRepo } from './lib/dentro-il-repo.mjs';
import { espandiInclusioni } from './lib/role-text.mjs';
import { repoDelLavoro } from './lib/tools-pin.mjs';
import { casiDellaSuite, conSuite } from './lib/giro-suite.mjs';
import { leggiCorse } from './rossi-della-suite.mjs';
import { argomentiAgente, blocchiDelGiro, controlloDaRisposta, doppioniDelGiro, envAgente, testiDelFlusso } from './lib/giro-agente.mjs';
import '../src/shared/feedbackTransitions.js';
import '../src/shared/schede.js';

const SS = globalThis.SN_SCHEDE;
const QUI = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Dalla copia fissata degli strumenti è il clone: da lì si prende il codice di main.
const ROOT = repoDelLavoro();
// Scelta dell'owner (SPEC-FILA § 3.2): un feedback giudicato male costa più dei pochi centesimi di differenza.
export const MODELLO = 'opus';
export const HAIKU = 'haiku';
// Il comando gira in sottofondo nel compito, che non aspetta oltre le due ore: Opus ha i testi già pronti e non apre shell.
const TIMEOUT_MS = 105 * 60_000;
const TIMEOUT_CONTROLLO_MS = 10 * 60_000;
// I doppioni stanno nel tempo del compito dopo la lettura: oltre, il giro si consegna senza.
const TIMEOUT_DOPPIONI_MS = 20 * 60_000;
const PARALLELI_CONTROLLO = 6;
const AMBITO = 'giro_lettura';

export const USO = 'Uso, nel compito del giro: node scripts/giro-lettura.mjs [--migrazione | --catalogo] [--solo-lettura] [--cartella <dir fuori dal repo>] [--esito <esito.json> [--doppioni <doppioni.json>] --a-secco]\n'
  + 'Uso, dal manutentore: npm run manutentore -- giro [lancia [--migrazione | --catalogo] [--solo-lettura] | applica <id>]';

/** Le istruzioni del compito: fisse, così nessun testo arriva al compito dal manutentore. PURA. */
export function istruzioniCompito({ soloLettura = false, migrazione = false, catalogo = false } = {}) {
  const opzioni = `${migrazione ? ' --migrazione' : ''}${catalogo && !migrazione ? ' --catalogo' : ''}${soloLettura ? ' --solo-lettura' : ''}`;
  return [
    'Il giro di lettura (SPEC-FILA § 3, #3042): un agente legge i feedback da giudicare e sceglie chi entra in fila.',
    `Dalla cartella di Filo lancia in sottofondo, con timeout 7200000: \`node scripts/giro-lettura.mjs${opzioni}\`, e aspettalo con \`aspetta\`.`,
    'Il comando legge i testi col tuo biglietto, fa partire gli agenti senza credenziali e consegna al server l\'esito a scelte fisse. Non aprire i file della sua cartella e non leggere feedback per conto tuo.',
    'Il rapporto: le righe che il comando ha stampato (solo numeri e valori da elenco) e il suo codice d\'uscita.',
  ].join('\n');
}

function opzione(argv, nome) {
  const i = argv.indexOf(nome);
  if (i >= 0) return argv[i + 1];
  const uguale = argv.find((a) => a.startsWith(`${nome}=`));
  return uguale ? uguale.slice(nome.length + 1) : undefined;
}

export function leggiJson(f) {
  try { return JSON.parse(readFileSync(f, 'utf8')); } catch (_) { return null; }
}

const leggiTesto = (f) => { try { return readFileSync(f, 'utf8'); } catch (_) { return ''; } };

const haFileServer = (g) => Array.isArray(g.fileServer) && g.fileServer.length > 0;

/** Il testo per l'agente: il ruolo, poi il blocco del giro coi percorsi relativi alla sua cartella. PURA. */
export function promptGiro(ruolo, { giro }) {
  const dati = { conteggi: giro.conteggi, fusioniAlGiorno: giro.fusioniAlGiorno, config: giro.config, posti: giro.posti, candidati: giro.candidati,
    ...(giro.migrazione ? { migrazione: true } : {}), ...(giro.catalogo ? { catalogo: true } : {}) };
  return [
    ruolo.trim(), '',
    '## Il giro', '',
    'Nella tua cartella: `testi/<N>.md` il testo di ogni feedback, `schede/<N>.json` la scheda di una lettura di prima (se c\'è), '
      + '`git/<N>.txt` le fusioni di main che lo citano, `main/` il codice di main'
      + `${haFileServer(giro) ? ', `server-file.txt` i nomi dei file del server' : ''}.`,
    'Un numero che non si conosce vale null.', '',
    '```json', JSON.stringify(dati, null, 1), '```',
  ].join('\n');
}

/** Il testo per l'agente dei doppioni (#3043): il ruolo, poi la fila e i promossi, solo numeri. PURA. */
export function promptDoppioni(ruolo, { fila, promossi }) {
  return [
    ruolo.trim(), '',
    '## La fila', '',
    'Nella tua cartella: `fila/schede/<N>.json` e `fila/testi/<N>.md` per la fila, `schede/<N>.json` e `testi/<N>.md` per i promossi.', '',
    '```json', JSON.stringify({ fila, promossi }, null, 1), '```',
  ].join('\n');
}

/** Il testo per un controllo di Haiku. PURA. */
export function promptControllo(ruolo, numero) {
  return [ruolo.trim(), '', `Feedback: ${numero}`, `Testo: testi/${numero}.md`, `Fusioni che lo citano: git/${numero}.txt`, 'Codice di main: main/'].join('\n');
}

/**
 * I token e il costo dall'uscita di `claude -p` (json, o l'ultima riga di stream-json): `modelUsage` somma anche i
 * sotto-agenti; senza, `usage`. PURA. → { letti, cacheScritti, cacheLetti, scritti, costo, modelli } | null
 */
export function consumoDa(stdout) {
  const t = String(stdout || '').trim();
  let j = null;
  for (const pezzo of [t, t.slice(t.lastIndexOf('\n{') + 1)]) {
    try { j = JSON.parse(pezzo); break; } catch (_) { /* il prossimo */ }
  }
  if (!j || typeof j !== 'object') return null;
  const n = (v) => Number(v) || 0;
  const out = { letti: 0, cacheScritti: 0, cacheLetti: 0, scritti: 0, costo: n(j.total_cost_usd), modelli: [] };
  const mu = j.modelUsage && typeof j.modelUsage === 'object' ? j.modelUsage : null;
  if (mu && Object.keys(mu).length) {
    for (const [m, u] of Object.entries(mu)) {
      out.letti += n(u.inputTokens); out.cacheScritti += n(u.cacheCreationInputTokens); out.cacheLetti += n(u.cacheReadInputTokens); out.scritti += n(u.outputTokens);
      out.modelli.push(m);
    }
  } else if (j.usage) {
    out.letti = n(j.usage.input_tokens); out.cacheScritti = n(j.usage.cache_creation_input_tokens);
    out.cacheLetti = n(j.usage.cache_read_input_tokens); out.scritti = n(j.usage.output_tokens);
  }
  return out;
}

const migliaia = (x) => (x >= 1000 ? `${Math.round(x / 1000)}k` : String(x));
const trattino = (v) => (v === null || v === undefined ? '-' : String(v));
const elenco = (l) => (l.length ? l.map((n) => `#${n}`).join(', ') : '-');

/** Il costo di un giro in una riga. PURA. */
export function rigaConsumo(c) {
  return `Costo del giro: ${migliaia(c.letti + c.cacheScritti + c.cacheLetti)} token letti (${migliaia(c.cacheLetti)} dalla cache, `
    + `${migliaia(c.cacheScritti)} scritti in cache), ${migliaia(c.scritti)} scritti; ${c.costo.toFixed(2)} $ dichiarati`
    + `${c.modelli.length ? ` (${c.modelli.join(', ')})` : ''}.`;
}

/** Il giro prima della lettura: numeri della fila. PURA. */
export function righeGiro(g) {
  const c = g.conteggi || {};
  const cfg = g.config || {};
  const cand = g.candidati || [];
  return [
    `Giro di lettura: ${cand.length} feedback da leggere (${cand.filter((x) => x.controllo).length} col controllo di Haiku, `
      + `${cand.filter((x) => x.ultimaLettura).length} già letti).`,
    `Feedback a 3: ${trattino(c.tre)}, a 2: ${trattino(c.due)}, a 1 da giudicare: ${trattino(c.unoDaGiudicare)}, a 1 fermi: ${trattino(c.unoFermo)}, `
      + `a 0: ${trattino(c.zero)}; fusioni al giorno: ${trattino(g.fusioniAlGiorno)}; posti sotto il tetto di ${trattino(cfg.tetto)}: ${trattino(g.posti)}.`,
  ];
}

/** Chi va in fila o a catalogo per la suite (#3411). Solo in sola lettura: in un giro vero sta nella nota del feedback. PURA. */
export function righeSuite(dec) {
  return [
    ...(dec.rosse.length ? [`In fila perché ancora rossi su main: ${dec.rosse.map((x) => `#${x.numero} (corsa ${x.corsa})`).join(', ')}.`] : []),
    ...(dec.verdi.length ? [`A catalogo perché verdi nelle ultime corse della suite: ${elenco(dec.verdi)}.`] : []),
  ];
}

/** Quello che si applicherebbe: numeri e motivi fissi. PURA. */
export function righeDecisione(dec) {
  const a = (l) => l || [];
  const motivi = (m) => a(dec.declassati).filter((x) => x.motivo === m).map((x) => x.numero);
  return [
    `In fila, nell'ordine: ${elenco(a(dec.fila))}.`,
    `Rimandati: ${a(dec.rimandati).length}. Catalogo: ${elenco(a(dec.catalogo))}. Fermi con la domanda: ${elenco(a(dec.fermi))}.`,
    `Da archiviare: ${a(dec.archivia).length ? dec.archivia.map((x) => `#${x.numero} (${x.motivo}${x.doppioneDi ? ` di #${x.doppioneDi}` : ''})`).join(', ') : '-'}.`,
    ...Object.keys(SS.DECLASSATI).filter((m) => motivi(m).length).map((m) => `Restano da giudicare, ${SS.DECLASSATI[m]}: ${elenco(motivi(m))}.`),
    ...(a(dec.nonGiudicati).length ? [`Senza voce (li rilegge il giro dopo): ${elenco(dec.nonGiudicati)}.`] : []),
  ];
}

const gruppo = (l) => (l || []).map((n) => `#${n}`).join('+');

/** Unioni e doppioni proposti (validaDoppioni, o come li ridà il server): numeri soltanto. PURA. */
export function righeDoppioni(dp) {
  if (!dp) return [];
  const u = (dp.unioni || []).map((x) => (Array.isArray(x) ? x : x.numeri));
  const d = dp.doppioni || [];
  return [`Unioni: ${u.length ? u.map(gruppo).join(', ') : '-'}. Doppioni da archiviare: ${d.length ? d.map((x) => `#${x.numero} (di #${x.doppioneDi})`).join(', ') : '-'}.`];
}

const giaIn = (l) => (l || []).map((p) => `#${p.numero} era già nel pacchetto #${p.pacchetto}`).join(', ');

/**
 * Un'unione non fatta perché un originale sta già in un pacchetto (#3338): il comando per farla a mano, col pacchetto al
 * posto dell'originale. PURA.
 */
function unioneAMano(x) {
  const dentro = new Map((x.pacchetti || []).map((p) => [String(p.numero), String(p.pacchetto)]));
  const numeri = [...new Set((x.numeri || []).map((n) => dentro.get(String(n)) || String(n)))];
  return `${gruppo(x.numeri)}: unione non fatta (${x.motivo}); ${giaIn(x.pacchetti)}. Uniscili a mano quando si può: npm run manutentore -- pacchetto ${numeri.join(',')}.`;
}

/** Quello che il server ha applicato. PURA. */
export function righeApplicato(r) {
  const a = (l) => l || [];
  const doppioni = r.unioni || r.doppioniArchiviati || r.nonUniti || r.doppioniNonArchiviati ? [
    `Unioni fatte: ${a(r.unioni).length ? a(r.unioni).map((x) => `${gruppo(x.numeri)} in #${x.pacchetto}${a(x.pacchetti).length ? ` (${giaIn(x.pacchetti)}: assorbito anche lui)` : ''}`).join(', ') : '-'}; doppioni archiviati: ${elenco(a(r.doppioniArchiviati).map((x) => x.numero))}.`,
    ...a(r.nonUniti).map((x) => (a(x.pacchetti).length ? unioneAMano(x) : `${gruppo(x.numeri)}: unione non fatta (${x.motivo}).`)),
    ...a(r.doppioniNonArchiviati).map((x) => `#${x.numero}: doppione non archiviato (${x.motivo}).`),
  ] : [];
  return [
    `Applicato: ${a(r.fila).length} in fila (${elenco(a(r.fila))}), ${a(r.rimandati).length} rimandati, ${a(r.catalogo).length} in catalogo, `
      + `${a(r.fermi).length} fermi, ${a(r.archiviati).length} archiviati; ${trattino(r.schede)} schede salvate.`,
    ...a(r.fermi).map((f) => `#${f.numero} fermo sulla domanda ${f.domanda}.`),
    ...a(r.nonApplicati).map((x) => `#${x.numero}: ${x.esito} non applicato (${x.motivo}): resta da giudicare.`),
    ...a(r.scartati).map((x) => `#${x.numero}: non toccato (${x.motivo}).`),
    ...Object.keys(SS.DECLASSATI).map((m) => [m, a(r.declassati).filter((x) => x.motivo === m).map((x) => x.numero)])
      .filter(([, l]) => l.length).map(([m, l]) => `Restano da giudicare, ${SS.DECLASSATI[m]}: ${elenco(l)}.`),
    ...doppioni,
  ];
}

const ESITI_COMPITO = Object.freeze({ rapporto: 'rapporto consegnato', tentativi_finiti: 'tentativi finiti senza esito', oltre_tetto: 'oltre il tetto di costo',
  annullato: 'annullato', superato: 'superato' });
const volte = (n, una, tante) => `${trattino(n)} ${n === 1 ? una : tante}`;

/** I giri lanciati (#3321): quanti aperti, e lo stato di ogni compito del giro, da codici e numeri del server. PURA. */
export function righeLanciati(g) {
  const compiti = Array.isArray(g.compiti) ? g.compiti : [];
  const righe = [`Giri aperti: ${trattino(g.giriAperti)} (compiti del giro nati e non chiusi).`];
  for (const c of compiti) {
    const conti = `${volte(c.tentativi, 'tentativo', 'tentativi')}${c.guasti ? `, ${volte(c.guasti, 'guasto', 'guasti')}` : ''}`;
    const giro = c.esitoGiro === 'nessuno' ? 'nessun esito consegnato' : `esito ${trattino(c.giro)} ${c.esitoGiro === 'applicato' ? 'applicato' : 'da applicare'}`;
    let stato;
    if (c.stato === 'al_lavoro') stato = `al lavoro, biglietto preso da ${trattino(c.bigliettoDaMin)} min, ultimo battito ${c.battitoDaMin === null || c.battitoDaMin === undefined ? '-' : `${c.battitoDaMin} min fa`}`;
    else if (c.stato === 'in_attesa') stato = 'aspetta un biglietto';
    else if (c.stato === 'fermo_guasto') stato = 'fermo per un guasto, finché non lo sblocchi';
    else if (c.stato === 'chiuso') stato = `chiuso il ${trattino(c.chiuso)} (${ESITI_COMPITO[c.esito] || trattino(c.esito)})`;
    else stato = trattino(c.stato);
    righe.push(`  ${c.compito}, nato il ${trattino(c.nato)}: ${stato}; ${conti}; ${giro}.`);
  }
  return righe;
}

/** Due consumi in uno (Opus e i controlli di Haiku). PURA. */
export function sommaConsumi(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return { letti: a.letti + b.letti, cacheScritti: a.cacheScritti + b.cacheScritti, cacheLetti: a.cacheLetti + b.cacheLetti,
    scritti: a.scritti + b.scritti, costo: a.costo + b.costo, modelli: [...new Set([...a.modelli, ...b.modelli])] };
}

function ruoloDi(nome) {
  const dirRuoli = join(QUI, 'routines', 'roles');
  return espandiInclusioni(readFileSync(join(dirRuoli, nome), 'utf8'), dirRuoli);
}

/**
 * Claude Code da riga di comando per gli agenti del giro: ambiente, strumenti e permessi di lib/giro-agente.mjs, e la
 * cartella del giro come unica cartella. → { ok, lancia(modello, nome, prompt, timeoutMs, { flusso }) }
 */
export async function preparaClaude(cartella, lancio, env = process.env) {
  const { trovaClaude, accessoDaStatus, SENZA_ACCESSO, esegui, leggiUscitaClaude } = lancio || await import('./orchestratore-locale.mjs');
  const bin = trovaClaude(env);
  if (!bin) return { ok: false, errore: 'non trovo Claude Code da riga di comando (FILO_CLAUDE_BIN, o `claude` nel PATH)' };
  const pulito = envAgente(env);
  const auth = await esegui(bin, ['auth', 'status'], { cwd: cartella, env: pulito, timeoutMs: 60_000 });
  if (!accessoDaStatus(auth.stdout)) return { ok: false, errore: SENZA_ACCESSO };
  return {
    ok: true,
    lancia: async (modello, nome, prompt, timeoutMs, { flusso = false } = {}) => {
      const out = await esegui(bin, argomentiAgente({ model: modello, nome, flusso }), { cwd: cartella, env: pulito, input: prompt, timeoutMs });
      const u = leggiUscitaClaude(out.stdout, out.stderr, out.code);
      // Il testo dell'agente non si stampa: ha letto il non fidato. Si dice solo com'è finita.
      return { ok: u.ok, testo: u.testo, stdout: out.stdout, consumo: consumoDa(out.stdout), errore: u.ok ? '' : `l'agente è finito male (uscita ${out.code})` };
    },
  };
}

/**
 * I controlli di Haiku sui feedback vecchi (SPEC-FILA § 3.4, passo 1), lanciati dal comando prima di Opus: così si sa
 * che sono partiti, e solo per chi ne ha bisogno. → { valori: Map numero → valore | null, consumo }
 */
async function lanciaControlli(candidati, claude) {
  const vecchi = candidati.filter((c) => c.controllo);
  const valori = new Map();
  let consumo = null;
  if (!vecchi.length) return { valori, consumo };
  const ruolo = ruoloDi('giro-controllo.md');
  const coda = [...vecchi];
  const uno = async () => {
    for (let c = coda.shift(); c; c = coda.shift()) {
      const r = await claude.lancia(HAIKU, `controllo #${c.numero}`, promptControllo(ruolo, c.numero), TIMEOUT_CONTROLLO_MS);
      consumo = sommaConsumi(consumo, r.consumo);
      valori.set(c.numero, r.ok ? controlloDaRisposta(r.testo, c.numero, SS.CONTROLLI) : null);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLELI_CONTROLLO, vecchi.length) }, uno));
  return { valori, consumo };
}

/**
 * La risposta dell'agente col controllo che ha dato Haiku: `controllo` lo scrive il comando, non l'agente. Un vecchio il
 * cui controllo non è riuscito vale «ancora valido»: si archivia solo come doppione. PURA.
 */
export function conControlli(esito, candidati, valori) {
  if (!esito || typeof esito !== 'object' || !Array.isArray(esito.voci)) return esito;
  const vecchi = new Set(candidati.filter((c) => c.controllo).map((c) => c.numero));
  return { ...esito, voci: esito.voci.map((v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v;
    const { controllo: _scritto, ...resto } = v;
    const n = SS.numeroPulito(String(v.numero == null ? '' : v.numero).trim());
    return vecchi.has(n) ? { ...resto, controllo: valori.get(n) || 'ancora_valido' } : resto;
  }) };
}

/** Quello che l'agente ha scritto parlando, nei file della cartella: schede, domande, esito. */
function scriviBlocchi(cartella, b) {
  for (const [n, s] of b.schede) if (s && typeof s === 'object') writeFileSync(join(cartella, 'schede', `${n}.json`), `${JSON.stringify(s, null, 1)}\n`);
  for (const [n, q] of b.domande) if (q && typeof q === 'object') writeFileSync(join(cartella, 'domande', `${n}.json`), `${JSON.stringify(q, null, 1)}\n`);
  if (b.esito !== undefined) writeFileSync(join(cartella, 'esito.json'), `${JSON.stringify(b.esito, null, 1)}\n`);
}

/** Le schede della cartella per i feedback giudicati: buone (complete) o da rifare, per numero. */
function schedeDelGiro(cartella, numeri) {
  const buone = new Map();
  const male = [];
  for (const n of numeri) {
    const s = leggiJson(join(cartella, 'schede', `${n}.json`));
    if (s && !SS.validaScheda(s, n, { completa: true }).length && JSON.stringify(s).length <= SS.MAX_BYTE) buone.set(n, SS.campiDellAgente(s));
    else male.push(n);
  }
  return { buone, male };
}

/**
 * Il giro, nel compito. `chiama(op, dati)` parla col server col biglietto del compito; `materiale(cartella, giro)`
 * scrive testi, schede di prima, fusioni e codice di main (e rende chi lo toglie); `corse()` dà le corse della suite;
 * `lancio` sostituisce i pezzi di orchestratore-locale nelle prove; `env` è l'ambiente da cui si toglie tutto prima dell'agente. → codice d'uscita.
 */
/** I promossi che l'esito porterebbe in fila, con le regole del giro (decidiGiro). PURA. */
function promossiDi(esito, g) {
  return SS.decidiGiro(esito, g.candidati, { maxFila: g.config.maxFila, posti: g.posti === null ? Infinity : g.posti }).fila;
}

/** I doppioni proposti sui numeri del giro: unibili le 2 non partite e i promossi, originali tutta la fila. PURA. */
export function validaDoppioniDelGiro(dp, g, promossi) {
  const fila = (Array.isArray(g.fila) ? g.fila : []).filter((x) => x && x.numero);
  return SS.validaDoppioni(dp, [...fila.filter((x) => x.unibile).map((x) => String(x.numero)), ...promossi], [...fila.map((x) => String(x.numero)), ...promossi]);
}

/**
 * Doppioni e unioni sulla fila (SPEC-FILA § 3.6), dopo un esito valido che promuove: un secondo agente legge le schede di
 * tutta la fila e dei promossi, e i testi interi dei simili. Una risposta storta non ferma il giro: si consegna senza.
 * → { doppioni?, consumo, righe }
 */
async function cercaDoppioni(cartella, g, esito, claude) {
  if (!SS.validaEsitoGiro(esito, g.candidati).ok) return { consumo: null, righe: [] };
  if (!Array.isArray(g.fila)) return { consumo: null, righe: ['Doppioni: il server non manda la fila, non si cercano.'] };
  const promossi = promossiDi(esito, g);
  const fila = g.fila.filter((x) => x && x.numero);
  if (!promossi.length || fila.length + promossi.length < 2) return { consumo: null, righe: [] };
  const a = await claude.lancia(MODELLO, 'doppioni della fila', promptDoppioni(ruoloDi('giro-doppioni.md'), { fila, promossi }), TIMEOUT_DOPPIONI_MS, { flusso: true });
  const dp = doppioniDelGiro(testiDelFlusso(a.stdout));
  if (!a.ok || !dp) return { consumo: a.consumo, righe: [`Doppioni: ${a.ok ? 'nessun blocco a scelte fisse' : a.errore}; il giro si consegna senza.`] };
  const v = validaDoppioniDelGiro(dp, g, promossi);
  if (!v.ok) return { consumo: a.consumo, righe: [`Doppioni: la risposta non è a scelte fisse (${v.errori.slice(0, 10).join('; ')}); il giro si consegna senza.`] };
  writeFileSync(join(cartella, 'doppioni.json'), `${JSON.stringify(dp, null, 1)}\n`);
  return { doppioni: dp, consumo: a.consumo, righe: righeDoppioni(v) };
}

export async function giro(argv, { chiama = null, materiale = null, corse = () => leggiCorse({ root: ROOT }), lancio = null, env = process.env } = {}) {
  const soloLettura = argv.includes('--solo-lettura') || argv.includes('--a-secco');
  const migrazione = argv.includes('--migrazione');
  const catalogo = !migrazione && argv.includes('--catalogo');
  const fileEsito = opzione(argv, '--esito');
  const fileDoppioni = opzione(argv, '--doppioni');
  if (!chiama) { console.error(`RIFIUTATO: il giro si fa da un compito col biglietto suo (ambito ${AMBITO}): lancialo con \`npm run manutentore -- giro lancia\`.`); return 1; }
  const cartella = resolve(opzione(argv, '--cartella') || mkdtempSync(join(tmpdir(), 'filo-giro-')));
  if (dentroIlRepo(cartella, ROOT)) {
    console.error('RIFIUTATO: testi, schede e domande dei feedback dentro il repo pubblico non li scrivo. Scegli una --cartella fuori.');
    return 1;
  }
  const g = await chiama('giro', migrazione ? { migrazione: true } : (catalogo ? { catalogo: true } : {}));
  if (!g || g.ok === false) { console.error(`RIFIUTATO dal server: ${(g && (g.motivo || g.reason || g.detail)) || 'nessuna risposta'}`); return 4; }
  const turno = g.migrazione && Number.isInteger(g.migrazione.turno) ? g.migrazione.turno : null;
  if (turno) console.log(`Passaggio della migrazione, turno ${turno}: al più ${trattino(g.config && g.config.maxFila)} in fila, il tetto non vale.`);
  console.log(righeGiro(g).join('\n'));
  if (!g.candidati.length) { console.log(migrazione ? 'Niente da leggere nel passaggio della migrazione.' : (catalogo ? 'Catalogo vuoto.' : 'Niente da giudicare.')); return 0; }
  for (const d of ['schede', 'domande', 'testi', 'git', 'fila/schede', 'fila/testi']) mkdirSync(join(cartella, d), { recursive: true });

  let esito;
  let doppioni;
  const righeD = [];
  if (fileEsito) {
    esito = leggiJson(resolve(fileEsito));
    if (fileDoppioni && esito) {
      const dp = leggiJson(resolve(fileDoppioni));
      const v = validaDoppioniDelGiro(dp, g, promossiDi(esito, g));
      if (v.ok) { doppioni = dp; righeD.push(...righeDoppioni(v)); } else righeD.push(`Doppioni: la risposta non è a scelte fisse (${v.errori.slice(0, 10).join('; ')}); il giro si consegna senza.`);
    }
  } else {
    const togli = materiale ? await materiale(cartella, g) : null;
    if (!haFileServer(g)) console.log('I nomi dei file del server non sono arrivati: le schede stimano solo i file dell\'app.');
    try {
      const claude = await preparaClaude(cartella, lancio, env);
      if (!claude.ok) { console.error(`GUASTO: ${claude.errore}. Niente consegnato.`); return 3; }
      const h = await lanciaControlli(g.candidati, claude);
      const nulli = [...h.valori].filter(([, v]) => !v).map(([n]) => n);
      if (h.valori.size) console.log(`Controlli di Haiku: ${h.valori.size}${nulli.length ? `, non riusciti (valgono «ancora valido»): ${elenco(nulli)}` : ''}.`);
      const s = casiDellaSuite(g.candidati, { leggi: corse, main: join(cartella, 'main'), testo: (n) => leggiTesto(join(cartella, 'testi', `${n}.md`)) });
      if (s.guasto) console.log(s.guasto);
      if (soloLettura && s.righe.length) console.log(s.righe.join('\n'));
      const daLeggere = { ...g, candidati: g.candidati.map((c) => ({ ...c, ...(c.controllo ? { haiku: h.valori.get(c.numero) || null } : {}), ...s.casi.get(c.numero) })) };
      const a = await claude.lancia(MODELLO, 'giro di lettura', promptGiro(ruoloDi('giro-lettura.md'), { giro: daLeggere }), TIMEOUT_MS, { flusso: true });
      let consumo = sommaConsumi(a.consumo, h.consumo);
      scriviBlocchi(cartella, blocchiDelGiro(testiDelFlusso(a.stdout)));
      if (!a.ok) {
        if (consumo) console.log(rigaConsumo(consumo));
        console.error(`GUASTO: ${a.errore}. Niente consegnato; quello che ha scritto resta in ${cartella}.`);
        return 3;
      }
      esito = conSuite(conControlli(leggiJson(join(cartella, 'esito.json')), g.candidati, h.valori), s.casi);
      if (esito) {
        writeFileSync(join(cartella, 'esito.json'), `${JSON.stringify(esito, null, 1)}\n`);
        const d = await cercaDoppioni(cartella, g, esito, claude);
        doppioni = d.doppioni;
        righeD.push(...d.righe);
        consumo = sommaConsumi(consumo, d.consumo);
      }
      if (consumo) console.log(rigaConsumo(consumo));
    } finally { if (togli) await togli(); }
  }
  if (!esito) { console.error(`RIFIUTATO: manca la risposta dell'agente (il blocco «esito», in JSON). Niente consegnato.`); return 4; }
  const v = SS.validaEsitoGiro(esito, g.candidati);
  if (!v.ok) { console.error(`RIFIUTATO: la risposta dell'agente non è a scelte fisse, niente consegnato: ${v.errori.slice(0, 20).join('; ')}`); return 4; }

  const fermi = esito.voci.filter((x) => x.esito === 'fermo').map((x) => SS.numeroPulito(String(x.numero)));
  const domande = {};
  for (const n of fermi) {
    const q = leggiJson(join(cartella, 'domande', `${n}.json`));
    if (q && typeof q === 'object' && !Array.isArray(q)) domande[n] = q;
  }
  const dec = SS.decidiGiro(esito, g.candidati, { maxFila: g.config.maxFila, posti: g.posti === null ? Infinity : g.posti, conDomanda: new Set(Object.keys(domande)) });
  const giudicati = esito.voci.map((x) => SS.numeroPulito(String(x.numero)));
  const schede = schedeDelGiro(cartella, giudicati);
  console.log([...righeDecisione(dec), ...(soloLettura ? righeSuite(dec) : [])].join('\n'));
  console.log(`Schede complete: ${schede.buone.size} su ${giudicati.length}${schede.male.length ? `; mancanti o da rifare: ${elenco(schede.male)}` : ''}.`);
  if (righeD.length) console.log(righeD.join('\n'));
  if (soloLettura) { console.log(`Sola lettura: niente consegnato. Schede, domande ed esito restano in ${cartella}.`); return 0; }

  const r = await chiama('giro.consegna', { esito, domande, schede: Object.fromEntries(schede.buone), letturaMs: g.letturaMs,
    ...(turno ? { turno } : {}), ...(catalogo ? { catalogo: true } : {}), ...(doppioni ? { doppioni } : {}) });
  if (!r || r.ok === false) { console.error(`RIFIUTATO dal server: ${(r && (r.motivo || r.reason)) || 'nessuna risposta'}. Niente consegnato; esito e schede restano in ${cartella}.`); return 4; }
  console.log(`Consegnato al server: giro ${r.giro}, ${trattino(r.voci)} voci, ${trattino(r.schede)} schede, ${trattino(r.domande)} domande`
    + `${doppioni ? `, ${trattino(r.unioni)} unioni e ${trattino(r.doppioni)} doppioni` : ''}`
    + `${r.doppioniRifiutati ? ' (doppioni lasciati fuori dal server: la fila è cambiata dalla lettura)' : ''}. Lo applica il manutentore.`);
  return 0;
}

/** Le fusioni di main che citano `numero`, coi file toccati: per i due controlli, senza shell. */
function gitDelFeedback(numero, root = ROOT) {
  const git = (args) => { try { return execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }); } catch (_) { return ''; } };
  const log = git(['log', 'origin/main', '--oneline', '-i', '-E', `--grep=#${numero.replace('.', '\\.')}([^0-9.]|$)`, '-n', '10']).trim();
  if (!log) return 'Nessuna fusione di main cita questo numero.\n';
  const sha = log.split('\n').slice(0, 3).map((r) => r.split(' ')[0]);
  return [log, '', ...sha.map((s) => git(['show', '--stat', '--format=%h %s', s]).trim())].join('\n') + '\n';
}

/**
 * Il materiale vero: testi e schede col biglietto del compito, fusioni e una copia di main. `root` è il clone da cui si
 * prendono fusioni e main; `leggiTesto(n, opz)` e `leggiSchede(ticket, opz)` sostituiscono il server nelle prove.
 */
export function materialeVero(ticket, { root = ROOT, leggiTesto = null, leggiSchede = null } = {}) {
  return async (cartella, g) => {
    const testo = leggiTesto || (await import('./leggi-feedback.mjs')).leggiDalCloud;
    const schede = leggiSchede || (await import('./lib/feedback-cloud.mjs')).leggiDalServer;
    const numeri = g.candidati.map((c) => c.numero);
    for (const n of numeri) {
      const t = await testo(n, { ticket, cartella: join(cartella, 'allegati', n) });
      writeFileSync(join(cartella, 'testi', `${n}.md`), t.codice ? `Non letto: ${t.errore}\n` : `${t.testo}\n`);
      writeFileSync(join(cartella, 'git', `${n}.txt`), gitDelFeedback(n, root));
    }
    const conScheda = g.candidati.filter((c) => c.conScheda).map((c) => c.numero);
    if (conScheda.length) {
      const r = await schede(ticket, { numeri: conScheda, testi: false, schede: true });
      for (const v of (r && r.ok && r.voci) || []) {
        const n = SS.numeroPulito(String(v.num || ''));
        if (n && v.scheda && typeof v.scheda === 'object') writeFileSync(join(cartella, 'schede', `${n}.json`), `${JSON.stringify(SS.campiDellAgente(v.scheda), null, 1)}\n`);
      }
    }
    // La fila per i doppioni (§ 3.6): schede e testi in una lettura sola; un testo che non arriva lo sostituisce la scheda.
    const fila = (Array.isArray(g.fila) ? g.fila : []).map((x) => SS.numeroPulito(String((x && x.numero) || ''))).filter(Boolean);
    if (fila.length) {
      const r = await schede(ticket, { numeri: fila, testi: true, schede: true });
      for (const v of (r && r.ok && r.voci) || []) {
        const n = SS.numeroPulito(String(v.num || ''));
        if (!n) continue;
        if (v.scheda && typeof v.scheda === 'object') writeFileSync(join(cartella, 'fila', 'schede', `${n}.json`), `${JSON.stringify(SS.campiDellAgente(v.scheda), null, 1)}\n`);
        const t = v.testi && typeof v.testi === 'object' ? v.testi : null;
        writeFileSync(join(cartella, 'fila', 'testi', `${n}.md`), t ? `# ${String(t.name || '')}\n\n${String(t.text || '')}\n` : 'Testo non arrivato: decidi sulla scheda.\n');
      }
    }
    // Del server chi legge testo non fidato vede solo i nomi dei file (D-422), scritti come li vuole `file_probabili`.
    if (haFileServer(g)) writeFileSync(join(cartella, 'server-file.txt'), g.fileServer.map((f) => `filo-security/${f}\n`).join(''));
    const main = join(cartella, 'main');
    execFileSync('git', ['-C', root, 'worktree', 'add', '--detach', main, 'origin/main'], { stdio: 'ignore' });
    return () => {
      try { execFileSync('git', ['-C', root, 'worktree', 'remove', '--force', main], { stdio: 'ignore' }); } catch (_) { rmSync(main, { recursive: true, force: true }); }
    };
  };
}

/**
 * Il giro dal manutentore: `giro` mostra i numeri della fila e gli esiti consegnati, `giro lancia` fa nascere il
 * compito, `giro applica <id>` applica un esito consegnato. Al manutentore escono solo numeri e codici. → codice d'uscita.
 */
export async function manutentoreGiro(argv, chiama) {
  const [sotto, arg] = argv.filter((a) => !a.startsWith('--'));
  if (sotto === 'lancia') {
    const migrazione = argv.includes('--migrazione');
    const catalogo = !migrazione && argv.includes('--catalogo');
    const titolo = migrazione ? 'Giro di lettura della migrazione' : (catalogo ? 'Giro di lettura sul catalogo' : 'Giro di lettura');
    const r = await chiama('compito', { titolo, istruzioni: istruzioniCompito({ soloLettura: argv.includes('--solo-lettura'), migrazione, catalogo }), ambito: AMBITO, urgenza: 45 });
    if (!r || r.ok === false) { console.error(`RIFIUTATO dal server: ${(r && r.reason) || 'nessuna risposta'}${r && r.detail ? `: ${r.detail}` : ''}`); return 4; }
    console.log(`Compito ${r.compito} nato (${r.fiducia || '-'}): il giro lo fa lui col suo biglietto. Quando ha consegnato, \`npm run manutentore -- giro\` ne mostra l'esito.`);
    return 0;
  }
  if (sotto === 'applica') {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(String(arg || ''))) { console.error(`RIFIUTATO: applica vuole l'id di un giro consegnato.\n${USO}`); return 1; }
    const r = await chiama('giro.applica', { giro: arg });
    if (!r || r.ok === false) { console.error(`RIFIUTATO dal server: ${(r && r.reason) || 'nessuna risposta'}${r && r.detail ? `: ${r.detail}` : ''}. Niente applicato.`); return 4; }
    console.log(righeApplicato(r).join('\n'));
    return 0;
  }
  if (sotto) { console.error(USO); return 1; }
  const g = await chiama('giro', {});
  if (!g || g.ok === false) { console.error(`RIFIUTATO dal server: ${(g && g.reason) || 'nessuna risposta'}${g && g.detail ? `: ${g.detail}` : ''}`); return 4; }
  console.log(righeGiro(g).join('\n'));
  console.log(righeLanciati(g).join('\n'));
  const consegne = Array.isArray(g.consegne) ? g.consegne : [];
  if (!consegne.length) console.log('Nessun esito consegnato da applicare.');
  for (const c of consegne) {
    console.log(`Esito ${c.id} consegnato il ${trattino(c.consegnato)}: ${trattino(c.voci)} voci, ${trattino(c.schede)} schede${c.turno ? `, turno ${c.turno} della migrazione` : ''}.`);
    if (c.decisione) console.log(righeDecisione(c.decisione).map((r) => `  ${r}`).join('\n'));
    if (c.unioni || c.doppioni) console.log(righeDoppioni(c).map((r) => `  ${r}`).join('\n'));
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const argv = process.argv.slice(2);
  if (argv.includes('--help')) { console.log(USO); process.exit(0); }
  const { stradaDelGiro, chiamaFeedback } = await import('./lib/feedback-cloud.mjs');
  const s = await stradaDelGiro(ROOT);
  const deps = s.via === 'cloud' ? { chiama: (op, d) => chiamaFeedback(s.ticket, { op, ...d }), materiale: materialeVero(s.ticket) } : {};
  giro(argv, deps).then((c) => process.exit(c), (e) => { console.error(e && e.stack ? e.stack : e); process.exit(1); });
}
