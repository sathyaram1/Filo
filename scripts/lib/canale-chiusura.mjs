// Il canale alla fine del lavoro: il rilascio del biglietto col rapporto, e la domanda di fine sessione.
// Uno dei pezzi che scripts/routine-channel.mjs riesporta (#2495).

import { randomUUID } from 'node:crypto';
import { call, classifyReply, creditiDi } from './canale-chiamate.mjs';

/**
 * Fine lavoro. `fault`, se presente, è il GUASTO DICHIARATO: il motivo per cui
 * questo lavoro non può andare avanti, registrato AL CANALE invece che raccontato a
 * parole (il testo di ritorno di un worker non lo legge nessuna macchina). Il
 * server lo tronca e non lo interpreta, e ferma quel solo lavoro (docs/SPEC-MANUTENTORE.md §7).
 *
 * `report`, se presente, è il rapporto di fine sessione (session-report.mjs):
 * viaggia nel corpo col nome `report`. Per la ritentata quando il server lo
 * rifiuta c'è releaseConRapporto, qui sotto.
 *
 * `spedito` ({ branch, sha }) è la punta che il rilascio ha appena spinto: il server la confronta con quella vera e la
 * scrive nel registro del ramo con la fiducia del biglietto (#2021). Solo dopo una spinta riuscita.
 */
export async function release(t, fault = '', opts, report = null, spedito = null) {
  const payload = { ticket: t };
  const motivo = String(fault || '').trim();
  if (motivo) payload.fault = motivo;
  if (report && typeof report === 'object') Object.assign(payload, registrazioniDelRapporto(report));
  // La domanda di fine turno del manutentore arriva solo qui, a ramo spedito (SPEC-DOMANDE § 5.4); l'orchestratore non la chiede.
  if (opts && opts.domandaAlRilascio === true) payload.domandaAlRilascio = true;
  const processo = String((opts && opts.processo) || '').trim();
  if (processo) payload.domandaProcesso = processo;
  if (opts && opts.oltreTetto) payload.oltreTetto = opts.oltreTetto;
  // Il contenitore ripartito sotto il worker (#4028): il server lo rimette in coda, e il guasto vale se è la seconda di fila.
  if (opts && opts.riavvio) payload.riavvio = opts.riavvio;
  if (spedito && typeof spedito.branch === 'string' && spedito.branch && /^[0-9a-f]{40}$/.test(String(spedito.sha || ''))) {
    payload.branch = spedito.branch;
    payload.sha = spedito.sha;
  }
  Object.assign(payload, creditiDi(opts));
  const { status, body } = await call('routineRelease', payload, opts);
  const ok = classifyReply(status, body) === 'ok';
  return { ok, reason: String((body && body.reason) || (ok ? '' : `http_${status}`)), status, body };
}

/**
 * Un rilascio non andato: l'uscita (4 rifiuto, 3 canale giù, come le consegne) e cosa fare. Senza, chi rilascia crede il
 * semaforo libero e se ne va (#2017). PURA.
 * @returns {{ uscita: 3|4, testo: string }}
 */
export function rilascioFallito(r) {
  const { status, body, reason } = r || {};
  if (classifyReply(status, body) !== 'refused') {
    return { uscita: 3, testo: 'guasto: il canale non ha risposto, il rilascio non risulta registrato. Lo strumento ha già ritentato: non insistere, chiudi. Il biglietto scade da solo.' };
  }
  if (reason === 'dead_ticket') {
    return { uscita: 4, testo: 'RIFIUTATO dal server: questo biglietto non ha più il semaforo, il lavoro è già tornato in coda o è di un altro. Non c\'è niente da rilanciare: chiudi.' };
  }
  return { uscita: 4, testo: 'RIFIUTATO dal server: il biglietto NON è rilasciato, e quello che dichiaravi nel rilascio non è registrato. Leggi il motivo: se lo puoi correggere rilancia il comando corretto, altrimenti chiudi. Il biglietto scade da solo.' };
}

/**
 * Rilascio col rapporto allegato, e le due ritentate che il server prevede:
 *   - 413 `report_too_big` → una volta senza `tools.byName` e `notes`; se è
 *     ancora troppo, senza rapporto, e lo si dice;
 *   - 400 `report_malformed` → senza strumenti falliti e attese, se c'erano;
 *     poi senza `listino`, se c'era (la versione passa nelle note); poi senza
 *     rapporto, e lo si dice.
 *   - 413: prima senza strumenti falliti e attese, poi come sopra.
 * Il rilascio è idempotente: riprovare è sicuro. `esito.rapporto` dice cosa è
 * arrivato al server: 'allegato', 'ridotto', 'scartato' o 'assente';
 * `esito.avviso` è la riga da stampare quando qualcosa è andato perso.
 */
// Dalla veglia al suo rilascio: il quadro del worker fermo, per le note del rapporto.
export const ENV_QUADRO_FERMO = 'FILO_VEGLIA_QUADRO';
// I dati del § 6 di SPEC-MANUTENTORE: un server che non li conosce ancora riceve il resto del rapporto, e lo si dice.
export const CAMPI_FALLITI_E_ATTESE = Object.freeze(['falliti', 'attese', 'atteseOltre30']);
export const CAMPI_NUOVI_DEL_RAPPORTO = Object.freeze(['listino', 'cache']);
// Il server (manutentoreRegole.RILASCIO) tiene sul biglietto solo le attese sopra i 30 s, e rifiuta le altre.
const ATTESA_SOPRA_S = 30;
// Il tetto della domanda di processo sul server: oltre, il rilascio si rifiuta prima di partire.
export const PROCESSO_MAX = 4000;
// I ruoli il cui biglietto non porta un feedback (server: guasti.domandaDiProcesso lo vuole).
export const RUOLI_SENZA_FEEDBACK = Object.freeze(['compito', 'risposta', 'smistamento', 'manutentore', 'orchestrator']);

/** «131.2:120» (spesi e tetto, in dollari) → { usd, tettoUsd } per il server (#2303), o null se non si legge. PURA. */
export function leggiOltreTetto(v) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*:\s*(\d+(?:[.,]\d+)?)\s*$/.exec(typeof v === 'string' ? v : '');
  if (!m) return null;
  const usd = Number(m[1].replace(',', '.'));
  const tettoUsd = Number(m[2].replace(',', '.'));
  return tettoUsd > 0 ? { usd, tettoUsd } : null;
}

/**
 * Il corpo del rilascio dal rapporto: falliti e attese escono dal rapporto e vanno nei campi che il server conserva sul
 * biglietto per il manutentore (`strumentiFalliti` { nome, errore, poi }, `attese` { cosa, secondi }). PURA.
 */
export function registrazioniDelRapporto(report) {
  const { falliti, attese, ...resto } = report || {};
  const out = { report: resto };
  if (Array.isArray(falliti) && falliti.length) {
    out.strumentiFalliti = falliti.filter((f) => f && f.strumento && f.errore)
      .map((f) => ({ nome: f.cosa ? `${f.strumento}: ${f.cosa}` : String(f.strumento), errore: String(f.errore), ...(f.dopo ? { poi: String(f.dopo) } : {}) }));
  }
  if (Array.isArray(attese) && attese.length) {
    out.attese = attese.filter((a) => a && a.strumento && Number(a.s) > ATTESA_SOPRA_S)
      .map((a) => ({ cosa: a.cosa ? `${a.strumento}: ${a.cosa}` : String(a.strumento), secondi: Math.round(Number(a.s)) }));
  }
  return out;
}

const malformato = (r) => r.status === 400 && r.reason === 'report_malformed';
// Il dettaglio è nella PRIMA risposta (quella che ha rifiutato il
// rapporto), non nella seconda: letto dopo la ritentata si perdeva.
const dettaglioDi = (r) => (r.body && r.body.detail ? `: ${r.body.detail}` : '');

/**
 * Un server che non conosce ancora `listino` (#882) non deve costare il rapporto intero: rifiutato (`r`) per la forma,
 * il rapporto riparte una volta senza, con la versione nelle note. Una regola sola per rilascio e chiusura (#1170.2).
 * `tenta(rep)` lo spedisce → { ok, status, reason, body }. Torna `r` com'era se non cambia niente.
 */
async function ritentaSenzaListino(tenta, rep, r, avvisi) {
  if (!malformato(r) || !Object.prototype.hasOwnProperty.call(rep, 'listino')) return r;
  const { listino, ...senza } = rep;
  if (Array.isArray(rep.notes)) senza.notes = [...rep.notes, `listino ${listino}`];
  const r2 = await tenta(senza);
  if (malformato(r2)) return r;
  if (r2.ok) avvisi.push(`il server non accetta il campo listino (report_malformed${dettaglioDi(r)}): ${senza.notes ? 'la versione è nelle note' : 'allegato senza la versione del listino'}.`);
  return r2;
}

export async function releaseConRapporto(t, fault, report, opts, spedito = null) {
  const tenta = (rep) => release(t, fault, opts, rep, spedito);
  if (!report || typeof report !== 'object') return { ...(await tenta(null)), rapporto: 'assente' };
  const troppoGrande = (r) => r.status === 413 && r.reason === 'report_too_big';
  const avvisi = [];
  const haDati = (rep) => CAMPI_FALLITI_E_ATTESE.some((k) => Object.prototype.hasOwnProperty.call(rep, k));
  const senzaDati = (rep) => {
    const out = { ...rep };
    for (const k of CAMPI_FALLITI_E_ATTESE) delete out[k];
    return out;
  };
  const conListino = (rep, r) => ritentaSenzaListino(tenta, rep, r, avvisi);
  // I dollari della cache (#2121) escono per primi: un server che non li conosce ancora non deve costare strumenti
  // falliti e attese, che ormai conosce.
  const tentaRapporto = async (completo) => {
    const r = await tenta(completo);
    if (!malformato(r) || !Object.prototype.hasOwnProperty.call(completo, 'cache')) return restoDellaCatena(completo, r, r);
    const { cache, ...rep } = completo;
    const r1 = await tenta(rep);
    if (r1.ok) avvisi.push(`il server non accetta il campo cache (report_malformed${dettaglioDi(r)}): allegato senza.`);
    return restoDellaCatena(rep, r1, r);
  };
  // `primo` è il rifiuto da citare: quello del rapporto completo.
  const restoDellaCatena = async (rep, r, primo) => {
    if (!malformato(r) || !haDati(rep)) {
      const r1 = await conListino(rep, r);
      return malformato(r1) ? primo : r1;
    }
    const senza = senzaDati(rep);
    const r2 = await conListino(senza, await tenta(senza));
    if (malformato(r2)) return primo;
    if (r2.ok) avvisi.push(`il server non accetta ancora strumenti falliti e attese (report_malformed${dettaglioDi(primo)}): allegato senza.`);
    return r2;
  };
  const conAvvisi = (r, rapporto, avviso) => {
    const righe = [...avvisi, ...(avviso ? [avviso] : [])];
    return { ...r, rapporto: rapporto === 'allegato' && avvisi.length ? 'ridotto' : rapporto, ...(righe.length ? { avviso: righe.join(' ') } : {}) };
  };
  let r = await tentaRapporto(report);
  if (troppoGrande(r)) {
    const misura = `${r.body && r.body.bytes ? r.body.bytes : '?'} byte, massimo ${r.body && r.body.max ? r.body.max : '?'}`;
    if (haDati(report)) {
      r = await tentaRapporto(senzaDati(report));
      if (!troppoGrande(r) && !malformato(r)) return conAvvisi(r, 'ridotto', `rapporto troppo grande (${misura}): allegato senza strumenti falliti e attese.`);
    }
  }
  if (troppoGrande(r)) {
    const misura = `${r.body && r.body.bytes ? r.body.bytes : '?'} byte, massimo ${r.body && r.body.max ? r.body.max : '?'}`;
    const snello = { ...senzaDati(report), tools: { ...(report.tools || {}) } };
    delete snello.tools.byName;
    delete snello.notes;
    r = await tentaRapporto(snello);
    if (r.status === 413 && r.reason === 'report_too_big') {
      r = await tenta(null);
      return conAvvisi(r, 'scartato', `rapporto troppo grande anche senza l'elenco degli strumenti (${misura}): rilasciato SENZA rapporto.`);
    }
    if (!malformato(r)) return conAvvisi(r, 'ridotto', `rapporto troppo grande (${misura}): allegato senza l'elenco degli strumenti e le note${haDati(report) ? ', né falliti e attese' : ''}.`);
  }
  if (malformato(r)) {
    const dettaglio = dettaglioDi(r);
    r = await tenta(null);
    return conAvvisi(r, 'scartato', `il server non ha capito il rapporto (report_malformed${dettaglio}): rilasciato SENZA rapporto.`);
  }
  return conAvvisi(r, 'allegato');
}

// ─── Domanda di fine sessione (endpoint routineClosing) ─────────────────────

/** Il corpo della richiesta: una credenziale sola, il server ne rifiuta due o nessuna. PURA. */
export function corpoChiusura(op, { passphrase = '', ticket = '', id = '', answer, requestId = '', report = null } = {}) {
  if (!passphrase === !ticket) throw new Error('serve esattamente una fra parola d\'ordine e biglietto');
  const corpo = passphrase ? { passphrase: String(passphrase), op } : { ticket: String(ticket), op };
  if ((op === 'question' || op === 'report') && passphrase && requestId) corpo.requestId = String(requestId);
  if (op === 'report') corpo.report = report;
  if (op === 'answer') {
    if (passphrase) corpo.id = String(id || '');
    corpo.answer = String(answer ?? '');
    // Il rapporto della chiusura è dell'orchestratore: quello di un worker viaggia col suo rilascio.
    if (passphrase && report && typeof report === 'object') corpo.report = report;
  }
  return corpo;
}

/**
 * Traduce la risposta di `routineClosing`. PURA.
 * 'assente' = nessuna domanda da avere (endpoint che non c'è, rete, 5xx): si
 * chiude comunque. 'rifiutato' = il server ha guardato e ha detto no.
 */
export function leggiRispostaChiusura(status, body) {
  const b = body || {};
  if (status === 200 && b.ok) {
    return { esito: 'ok', question: typeof b.question === 'string' ? b.question : '', id: b.id ? String(b.id) : '' };
  }
  const reason = String(b.reason || `http_${status}`);
  // Un 404 senza motivo del server è la funzione che non esiste (pagina HTML);
  // `bad_closing` è un 404 vero del server, e resta un rifiuto.
  const senzaServer = status === 0 || status >= 500 || b.reason === 'malformed_response' || (status === 404 && !b.reason);
  if (senzaServer) return { esito: 'assente', reason: status === 404 ? 'endpoint_assente' : reason };
  const out = { esito: 'rifiutato', reason };
  if (b.detail) out.detail = String(b.detail);
  if (b.bytes !== undefined) out.bytes = b.bytes;
  if (b.max !== undefined) out.max = b.max;
  return out;
}

export const EXIT_CHIUSURA = { ok: 0, assente: 2, rifiutato: 4 };

/** La riga da stampare su un rifiuto: su `answer_too_big` coi numeri, perché chi scrive accorci lui. PURA. */
export function testoRifiutoChiusura(r) {
  if (r.reason === 'answer_too_big') {
    return `RIFIUTATO dal server: answer_too_big — la risposta è di ${r.bytes ?? '?'} byte, il massimo è ${r.max ?? '?'}. `
      + 'Non è stato salvato niente: accorciala tu e rilancia.';
  }
  return `RIFIUTATO dal server: ${r.reason}${r.detail ? `: ${r.detail}` : ''}`;
}

export async function domandaChiusura(cred, opts) {
  // Un id per invocazione, uguale in tutti i ritentativi di call(): il server ritrova lo
  // stesso documento invece di crearne uno orfano per ogni 5xx arrivato dopo la scrittura.
  const requestId = cred.passphrase ? randomUUID() : '';
  const { status, body } = await call('routineClosing', { ...corpoChiusura('question', { ...cred, requestId }), ...creditiDi(opts) }, opts);
  const r = leggiRispostaChiusura(status, body);
  // Senza testo, o senza l'id con cui rispondere, non c'è una domanda a cui rispondere.
  if (r.esito === 'ok' && (!r.question.trim() || (cred.passphrase && !r.id))) return { esito: 'assente', reason: 'busta_incompleta' };
  return r;
}

/** Una chiamata di chiusura col rapporto, e la ritentata senza `listino`. → { r, avvisi }: `r` è l'ultima risposta utile. */
async function chiusuraConRapporto(op, dati, report, opts) {
  const avvisi = [];
  const tenta = async (rap) => {
    const { status, body } = await call('routineClosing', { ...corpoChiusura(op, { ...dati, report: rap }), ...creditiDi(opts) }, opts);
    return { ok: classifyReply(status, body) === 'ok', status, body, reason: String((body && body.reason) || '') };
  };
  const r = await tenta(report);
  return { tenta, avvisi, r: report ? await ritentaSenzaListino(tenta, report, r, avvisi) : r };
}

const conAvviso = (r, avvisi) => ({ ...leggiRispostaChiusura(r.status, r.body), ...(avvisi.length ? { avviso: avvisi.join(' ') } : {}) });

/**
 * `report` (solo orchestratore): i suoi turni dopo l'ultimo rapporto arrivato. Se il server non lo prende nemmeno senza
 * `listino`, la risposta riparte senza rapporto e lo si dice: la risposta conta più del rapporto.
 */
export async function rispostaChiusura(cred, answer, opts, report = null) {
  const allegato = cred.passphrase ? report : null;
  const { tenta, avvisi, r } = await chiusuraConRapporto('answer', { ...cred, answer }, allegato, opts);
  if (allegato && (r.reason === 'report_too_big' || r.reason === 'report_malformed')) {
    const b = r.body || {};
    const motivo = `${r.reason}${b.bytes ? ` (${b.bytes} byte, massimo ${b.max ?? '?'})` : ''}${dettaglioDi(r)}`;
    return conAvviso(await tenta(null), [`il server non ha preso il rapporto della chiusura (${motivo}): risposta mandata SENZA rapporto.`]);
  }
  return conAvviso(r, avvisi);
}

/**
 * Il rapporto da solo, senza domanda di fine sessione: l'accensione fermata dal controllo iniziale (#1170.1). Una
 * domanda per ognuna riempirebbe l'elenco dell'owner di risposte vuote.
 */
export async function soloRapportoChiusura(cred, report, opts) {
  const { avvisi, r } = await chiusuraConRapporto('report', { ...cred, requestId: randomUUID() }, report, opts);
  return conAvviso(r, avvisi);
}

/**
 * Le parole di `domanda` e `risposta`: la parola d'ordine (orchestratore) o
 * `--biglietto` (worker), mai tutte e due. `chiusura` è solo dell'orchestratore. PURA.
 * @returns {{ cred: object, motivo?: string } | { errore: string }}
 */
export function argomentiChiusura(cmd, args, data = {}) {
  if (cmd === 'chiusura') {
    const uso = 'Uso: chiusura "<parola-d-ordine>" "<perché l\'accensione si è fermata>"';
    if (Object.keys(data).length || args.length !== 2 || args.some((a) => !String(a).trim())) return { errore: uso };
    return { cred: { passphrase: args[0] }, motivo: String(args[1]).trim() };
  }
  const uso = cmd === 'risposta'
    ? 'risposta "<parola-d-ordine>" <id>  oppure  risposta --biglietto <biglietto>, col testo da stdin'
    : 'domanda "<parola-d-ordine>"  oppure  domanda --biglietto <biglietto>';
  const estranei = Object.keys(data).filter((k) => k !== 'biglietto');
  if (estranei.length) return { errore: `--${estranei[0]} non vale qui. Uso: ${uso}` };
  const biglietto = typeof data.biglietto === 'string' ? data.biglietto.trim() : '';
  if (biglietto) {
    if (args.length) return { errore: `Argomento non capito: "${String(args[0]).slice(0, 40)}": col biglietto non serve altro. Uso: ${uso}` };
    return { cred: { ticket: biglietto } };
  }
  const attesi = cmd === 'risposta' ? 2 : 1;
  if (args.length !== attesi || args.some((a) => !String(a).trim())) return { errore: `Uso: ${uso}` };
  return { cred: cmd === 'risposta' ? { passphrase: args[0], id: args[1] } : { passphrase: args[0] } };
}

/**
 * La domanda che il server consegna col rilascio (quella del manutentore), col comando per rispondere; '' se non c'è.
 * Il biglietto è chiuso: il ramo non si spedisce più, e la risposta va al server. PURA.
 */
export function testoDomandaAlRilascio(body, io, ticket) {
  const q = body && typeof body.domanda === 'string' ? body.domanda.trim() : '';
  if (!q) return '';
  return `Domanda di fine sessione (il ramo è già spedito: rispondi e basta, senza toccare altro):\n${q}\n\nPer rispondere:\n${comandoRisposta(io, { ticket }, '')}`;
}

/** Il comando esatto per rispondere, stampato insieme alla domanda. La parola d'ordine resta segnaposto. PURA. */
export function comandoRisposta(io, cred, id) {
  const chi = cred.ticket ? `--biglietto ${cred.ticket}` : `"<parola-d-ordine>" ${id}`;
  return `node "${io}" risposta ${chi} <<'FINE'\n<la tua risposta>\nFINE`;
}
