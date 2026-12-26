// owner-feedback.mjs — l'owner scrive sui feedback, con le SUE credenziali.
//
// PERCHÉ ESISTE (spec docs/ROUTINE-AUTH-SPEC.md §8.5)
//   La coda su git nasceva da un vincolo delle ROUTINE: non potendo scrivere su
//   Firestore, depositavano la decisione come file nel repo e un automatismo la
//   applicava. L'owner quel vincolo non l'ha mai avuto — le sue credenziali
//   scrivono direttamente. Passava dalla coda solo perché la coda c'era.
//
//   Smontata la coda, questa è la strada dell'owner: diretta, senza fogliettini
//   nel repo pubblico e senza aspettare un automatismo.
//
//   Le decisioni delle routine NON passano di qui: passano dal canale
//   autenticato, dove il server le valida. Questo strumento presuppone le
//   credenziali dell'owner, che le routine non hanno.
//
// LE SESSIONI LOCALI (#908): UNA REGOLA, NON UN MURO
//   Lo usano soprattutto le sessioni locali, che hanno le credenziali dell'owner
//   e quindi tutti i suoi poteri. Per regola però non spostano feedback DAI
//   Ricevuti (aspettano una decisione dell'owner, in Gestione) né dalle sue
//   conferme, non lavorano feedback di utenti senza il sì dell'owner (solo da Gestione, #957) e non stampano testo dei feedback:
//   qui si rifiuta prima di scrivere. Firestore lo permetterebbe; è una scelta.
//
// PERCHÉ IL CONTROLLO QUI FUNZIONA DAVVERO
//   La validazione dei passaggi di stato ha bisogno di leggere lo stato attuale,
//   che è cifrato. L'automatismo su GitHub la chiave non ce l'aveva, quindi non
//   sapeva mai da dove si partiva e per prudenza applicava lo stesso — era il
//   difetto (b) della spec. L'owner la chiave ce l'ha: qui il controllo gira.
//
// USO
//   node scripts/owner-feedback.mjs <n|id> <status> "nota"  [--branch <nome>]
//                                                         [--reason <slug>]
//                                                         [--starred|--unstar]
//                                                         [--frase "per l'utente"]
//                                                         [--priorita <0-3>]
//                                                         [--come-routine]
//                                                         [--dry-run]
//   node scripts/owner-feedback.mjs <n|id> --frase "…"     (solo la frase per chi ha segnalato, stato invariato)
//   node scripts/owner-feedback.mjs <n|id> --priorita <0-3> (solo la priorità, stato invariato)
//   node scripts/owner-feedback.mjs <n|id> --solo-locale    (segno «solo in locale»)
//   node scripts/owner-feedback.mjs <n|id> --non-locale
//   node scripts/owner-feedback.mjs <n|id> --serve-locale ["perché"]
//   node scripts/owner-feedback.mjs <n|id> --aspetta-anche 676,663.2   (le aggiunge a quelle che ci sono)
//   node scripts/owner-feedback.mjs <n|id> --aspetta 676,663.2 [--sostituisci]   (l'elenco intero; se toglie attese non fuse rifiuta, a meno di --sostituisci)
//   node scripts/owner-feedback.mjs <n|id> --aspetta-niente
//
//   <n|id>: il numero del feedback (910, #910, 22.1) o il suo id.
//   `--priorita`: come il pallino di Gestione (cifrata, `priorityManual`: il giudice non la riabbassa). Da sola vale
//   su ogni stato, Ricevuti compresi, perché non sposta la pratica; con uno stato segue le regole del passaggio.
//   Un segno locale su una pratica chiusa ne toglie la scheda dalla bacheca pubblica: era un lavoro locale.
//
//   `--solo-locale`: la pratica la lavora solo una sessione locale, nessuna
//   routine la prende, e in Gestione porta l'etichetta «server». Solo sui feedback
//   dell'owner o di una sessione con la prova del mittente (#595).
//   `--non-locale` lo toglie. Su un feedback di un utente il segno si rifiuta:
//   se richiede lavoro locale, `--serve-locale` lo riporta nei Ricevuti
//   (stato design, nota «Richiede lavoro locale») e decide l'owner.
//   Il sì dell'owner a un feedback di un utente o di una routine (`localApproval`, #913) qui non si dà: solo il
//   tasto «💻 Lavoro server» dei Ricevuti in Gestione (#957). Salta L5, e una sessione ingannata da un testo
//   d'utente, con le credenziali dell'owner, se lo darebbe da sola. `--approva-locale` si rifiuta. Per la
//   stessa ragione la fiducia (#1148): «Segna fidato» lo dà solo l'owner, in Gestione, dopo aver letto il testo.
//   E una nota nuova su un feedback fidato, da una sessione senza biglietto pulito, gliela toglie prima (#1428). Non
//   quella composta da uno strumento con un modello di lib/note-fisse.mjs (#1428.1): dalla riga di comando non si chiede.
//   `--riconosci`, `--preapprova` e `--chiedi-prima` non ci sono più e si rifiutano col perché.
//
//   `--come-routine`: la macchina a stati distingue chi scrive. L'owner decide
//   sui feedback che aspettano lui (approvare, riaprire, archiviare); i passaggi
//   dell'ITER di lavorazione — prendere in carico, consegnare, chiudere un fix —
//   appartengono alle routine. Quando l'owner li fa al posto loro (chiude a mano
//   una pratica lavorata in locale) sta agendo come routine, e deve DIRLO. Non è
//   burocrazia: senza, chiudere a mano una pratica passerebbe da una tabella
//   che quel passaggio non contempla, e il controllo direbbe no per il motivo
//   sbagliato — oppure, se lo si allargasse, non direbbe più no a niente.
//
//   status ∈ todo | working | revision_capability | revision_security |
//            done | design | archived | attack_confirmed | spam_confirmed
//
//   La nota si AGGIUNGE alla conversazione, non la sostituisce.

import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { acquireBearer, FIRESTORE_BASE } from './lib/firestore-auth.mjs';
import { isRoutineInstance } from './lib/routine-role.mjs';
import { fetchRitentato } from './lib/rete.mjs';
import { avvisoDaCampi, parseRiferimento, risolviFeedback } from './lib/pratica-locale.mjs';
import { PARTI, RAMO_RE, partiDaCampi } from './lib/parti-lavoro.mjs';
import { cambiataNelFrattempo, firmaOra, patchFirmato } from './lib/firma-ora.mjs';
import { notaFissa } from './lib/note-fisse.mjs';
import { PRIORITA_AMMESSE, parsePriorita } from './lib/priorita.mjs';
// Moduli IIFE: importarli li registra su globalThis.
import '../src/shared/feedbackThread.js';
// La PUBBLICA va caricata PRIMA della cifratura: senza, il gate risulta spento e
// lo stato verrebbe riscritto IN CHIARO su un documento pubblico — cioè si
// disferebbe, un feedback alla volta, la cifratura che protegge lo stato.
import '../src/shared/feedbackPublicKey.js';
import '../src/shared/feedbackCrypto.js';
import '../src/shared/feedback.js';
import '../src/shared/feedbackStatus.js';
import '../src/shared/feedbackAttese.js';
import '../src/shared/manageReview.js';
import { getDoc, statoAttuale, toFsValue } from './lib/feedback-doc.mjs';
import { chiLoAspetta, rifiutoSostituzione, rispostaAttese, segnaAttese, spostaAttese } from './lib/attese-feedback.mjs';
import { MOTIVO_RITIRO, notaRitiro, ritiroVietato, sostitutoVietato, statoDopoFiduciaTolta } from './lib/ritiro.mjs';

// Mai `export { … } from`: non crea il nome in questo file, e i comandi in fondo lo usano (#3410).
export { statoAttuale, segnaAttese, rifiutoSostituzione, rispostaAttese };

const THREAD = globalThis.SN_FEEDBACK_THREAD;
const FS = globalThis.SN_FB_STATUS;
const CRYPTO = globalThis.SN_FEEDBACK_CRYPTO;
const MR = globalThis.SN_MANAGE_REVIEW;
const statusToPublic = globalThis.SN_FEEDBACK?.statusToPublic;

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// L'owner può fare tutto ciò che la macchina a stati concede al suo ruolo, più
// gli stati dell'iter (quando chiude una pratica a mano al posto di una routine).
export const ALLOWED = Object.freeze([
  'todo', 'working', 'revision_capability', 'revision_security',
  'done', 'design', 'archived', 'attack_confirmed', 'spam_confirmed', 'aligned', 'unlabeled',
]);

/**
 * Chi sta scrivendo, per il segno «fondi senza chiedermelo»: l'email dentro
 * il token dell'owner, o l'account di servizio. Un bearer che non è un JWT
 * (token di accesso OAuth) non dice chi è: si scrive che è lo script.
 */
export function chiScrive(bearer) {
  try {
    const parti = String(bearer || '').split('.');
    if (parti.length === 3) {
      const payload = JSON.parse(Buffer.from(parti[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      const email = String(payload.email || payload.client_email || payload.iss || '').trim();
      if (email) return email.slice(0, 120);
    }
  } catch (_) { /* non è un JWT leggibile */ }
  return 'owner (script)';
}

/**
 * Da qui una sessione non sposta niente (#908). PURA. '' = si può partire.
 * I Ricevuti aspettano una decisione dell'owner; i confermati SONO una sua decisione.
 */
export function partenzaVietata(from) {
  const s = String(from || '');
  if (MR.isRicevutiStatus(s)) {
    return `«${s}» è uno stato dei Ricevuti: aspetta una decisione dell'owner, in Gestione. Per regola una sessione non sposta feedback da lì`;
  }
  if (/_confirmed$/.test(s)) return `«${s}» è una conferma dell'owner: la cambia lui, in Gestione`;
  return '';
}

// Gli stati del lavoro: una sessione ci porta solo pratiche sue o dell'owner, la stessa regola di start/finish --feedback (#908).
export const STATI_DEL_LAVORO = Object.freeze(['working', 'revision_capability', 'revision_security', 'done']);

/** Il passaggio porta la pratica nel lavoro, e non è dell'owner né di una sessione? null = si può. */
async function lavoroVietato(doc, to) {
  if (!STATI_DEL_LAVORO.includes(to)) return null;
  const fb = await praticaInChiaro(doc);
  if (!fb) return { motivo: 'mittente o stato non decifrabili: non so di chi è la pratica', utente: false };
  const chi = MR.localSenderCheck(fb);
  if (!chi.ok) return { motivo: chi.motivo, utente: !!chi.utente, routine: !!chi.routine, senzaProva: !!chi.senzaProva, nonFidato: !!chi.nonFidato, ...contestoDelRifiuto(fb) };
  // Presa in carico: la stessa regola di start --feedback (praticaPerLaSessione).
  if (to === 'working' && !MR.isLocalOnly(fb)) return { motivo: SENZA_SEGNO, utente: false, senzaSegno: true };
  return null;
}

const SENZA_SEGNO = 'manca il segno «solo in locale»: senza, le routine la prendono, e la riprendono mentre la lavori';

/** Dove sta la pratica rifiutata: decide quali strade il rifiuto può proporre (rifiutoPratica). PURA. */
function contestoDelRifiuto(fb) {
  return { ricevuti: MR.isRicevutiStatus(fb && fb.status), segnalato: !!MR.segnalatoComeAttacco(fb) };
}

/**
 * I campi che servono a decidere sul segno, decifrati. null se mittente o stato
 * non si leggono: senza sapere di chi è la pratica non si segna niente.
 */
export async function praticaInChiaro(doc) {
  const f = doc?.fields || {};
  const grezzi = { _id: doc.name, clientId: f.clientId?.stringValue || '', status: f.status?.stringValue || '' };
  let dec = grezzi;
  if (CRYPTO?.isEncrypted?.(grezzi.clientId) || CRYPTO?.isEncrypted?.(grezzi.status)) {
    try {
      const { decryptFeedbackFields, PLACEHOLDER } = await import('./lib/decrypt-feedback-fields.mjs');
      dec = await decryptFeedbackFields(grezzi);
      if ([dec.clientId, dec.status].some((v) => v === PLACEHOLDER || CRYPTO.isEncrypted(v))) return null;
    } catch (_) { return null; }
  }
  const status = String(dec.status || '').trim();
  if (!FS.isCanonical(status)) return null;
  const lo = f.localOnly?.mapValue?.fields;
  const la = f.localApproval?.mapValue?.fields;
  // Il giudizio, per la regola del lettore (MR.segnalatoComeAttacco): un segnalato non prende segno né prova da qui.
  let pipeline;
  if (f.pipeline) {
    const { giudizioInChiaro } = await import('./leggi-feedback.mjs');
    const { decryptFeedbackFields } = await import('./lib/decrypt-feedback-fields.mjs');
    pipeline = await giudizioInChiaro(f, decryptFeedbackFields);
  }
  return {
    clientId: String(dec.clientId || ''),
    status,
    ...(pipeline === undefined ? {} : { pipeline }),
    senderProof: f.senderProof?.stringValue || '',
    // La fiducia (#1148) la scrive solo il server: è in chiaro, e decide chi lavora la pratica in locale.
    // Campo assente resta undefined (pratica prima della migrazione, regola di prima); presente ma non testo = '', cioè un no.
    fiducia: f.fiducia === undefined ? undefined : (typeof f.fiducia.stringValue === 'string' ? f.fiducia.stringValue : ''),
    statusPublic: f.statusPublic?.stringValue || 'open',
    localOnly: lo ? { by: lo.by?.stringValue || '', at: Number(lo.at?.integerValue || 0) } : undefined,
    localApproval: la ? { by: la.by?.stringValue || '', at: Number(la.at?.integerValue || 0) } : undefined,
    userNote: f.userNote?.stringValue || '',
    unite: uniteDalCampo(f.unisce).length,
    beatAt: f.beatAt?.stringValue || f.beatAt?.timestampValue || '',
    workingSince: f.workingSince?.stringValue || f.workingSince?.timestampValue || '',
  };
}
const CAMPI_PRATICA = ['clientId', 'senderProof', 'status', 'statusPublic', 'localOnly', 'localApproval', 'localMerges', 'userNote', 'beatAt', 'workingSince', 'pipeline', 'fiducia', 'unisce'];

/** Le unite di un pacchetto dal campo `unisce` del documento: [{ id, num }]. PURA. */
export function uniteDalCampo(campo) {
  return (campo?.arrayValue?.values || [])
    .map((v) => ({ id: String(v?.mapValue?.fields?.id?.stringValue || ''), num: String(v?.mapValue?.fields?.num?.stringValue || '') }))
    .filter((u) => u.id);
}

/**
 * Il segno «solo in locale» (#908): `valore` true lo mette ({ by, at } in ms), false lo toglie.
 * La regola sta in SN_MANAGE_REVIEW.localSignCheck, la stessa del tasto in Gestione.
 * Ritorna { ok, segno } o { ok:false, motivo, utente } (utente = feedback di un utente).
 */
export async function segnaLocale(id, valore, opts = {}) {
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, CAMPI_PRATICA);
  if (opts.letture) opts.letture.aggiungi(1, 'segnalazioni riscritte');
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const fb = await praticaInChiaro(doc);
  if (!fb) return { ok: false, motivo: 'mittente o stato non decifrabili: non so di chi è la pratica' };
  const check = MR.localSignCheck(fb, valore);
  if (!check.ok) return { ok: false, motivo: check.motivo, utente: !!check.utente, routine: !!check.routine, senzaProva: !!check.senzaProva, ...contestoDelRifiuto(fb) };
  const segno = valore ? { by: chiScrive(bearer), at: Date.now() } : null;
  const chiusa = !!check.chiusa;
  // Il feedback di un utente approvato tiene la scheda: è da lì che chi l'ha mandato vede la risoluzione.
  const tieneScheda = MR.isLocalApproved(fb);
  if (opts.dryRun) return { ok: true, dryRun: true, segno, chiusa, tieneScheda };
  const fields = segno ? { localOnly: toFsValue(segno), updatedAt: firmaOra() } : { updatedAt: firmaOra() };
  // Il sì dell'owner (#913) resta anche col segno tolto: si dà solo dai Ricevuti, e senza il segno non si rimetterebbe.
  const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?updateMask.fieldPaths=localOnly&updateMask.fieldPaths=updatedAt`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ fields }),
  }, { fetchImpl: fetchRitentato });
  if (!res.ok) return { ok: false, motivo: `scrittura fallita (${res.status}): ${(await res.text()).slice(0, 200)}` };
  if (!chiusa) return { ok: true, segno, tieneScheda };
  // Tolto da una pratica chiusa: la scheda la rimette l'app dell'owner alla prossima sincronizzazione della bacheca.
  if (!valore || tieneScheda) return { ok: true, segno, chiusa, tieneScheda };
  const scheda = await togliScheda(id, bearer);
  return { ok: true, segno, chiusa, scheda };
}

/** Un lavoro locale non sta nella bacheca pubblica: la sua scheda si toglie. '' se fatto (o non c'era), sennò il motivo. */
async function togliScheda(id, bearer) {
  const res = await fetchRitentato(`${FIRESTORE_BASE}/feedback-public/${encodeURIComponent(id)}`, {
    method: 'DELETE', headers: { Authorization: `Bearer ${bearer}` },
  });
  return res.ok || res.status === 404 ? '' : `la scheda nella bacheca pubblica è rimasta (${res.status})`;
}

/**
 * Un feedback di un utente che richiederebbe lavoro locale torna nei Ricevuti:
 * stato design, motivo 'locale', nota «Richiede lavoro locale». Decide l'owner.
 * È il passaggio che una routine fa quando ha domande, e si dichiara come tale.
 */
export async function serveLocale(id, nota = '', opts = {}) {
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, CAMPI_PRATICA);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const fb = await praticaInChiaro(doc);
  if (!fb) return { ok: false, motivo: 'mittente o stato non decifrabili: non so di chi è la pratica' };
  if (MR.isFidato(fb)) {
    return { ok: false, motivo: 'la pratica è fidata: per lavorarla in locale usa --solo-locale' };
  }
  if (fb.status === 'design') return { ok: false, motivo: 'è già nei Ricevuti, in attesa di una scelta dell’owner' };
  const testo = `Richiede lavoro locale.${String(nota || '').trim() ? ` ${String(nota).trim()}` : ''}`;
  return scrivi(id, 'design', testo, { ...opts, bearer, attore: 'routine', reason: 'locale' });
}

const STATI_DEL_LAVORO_LOCALE = Object.freeze(['todo', 'working', 'revision_capability', 'revision_security']);

/**
 * Il giro di un lavoro locale nella sua pratica (#908): presa in carico se è ancora in coda, e la nota nella
 * conversazione. Fuori dagli stati del lavoro (Ricevuti, chiusa) non la tocca.
 * @returns {Promise<{ ok: true, from: string, to: string } | { ok: false, motivo: string }>}
 */
export async function annotaPratica(id, nota, opts = {}) {
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, ['status']);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const { from, leggibile } = await statoAttuale(doc);
  if (!leggibile) return { ok: false, motivo: 'stato non decifrabile' };
  if (!STATI_DEL_LAVORO_LOCALE.includes(from)) return { ok: false, motivo: `la pratica è in «${from}», fuori dal lavoro: non la tocco` };
  return scrivi(id, from === 'todo' ? 'working' : from, nota, { ...opts, bearer, attore: 'routine' });
}

/**
 * Una sessione locale può legare il suo lavoro a questa pratica (verify-local start --feedback, finish
 * --feedback)? Solo se è dell'owner o di una sessione con la prova, o se l'owner l'ha approvata come lavoro locale (#913).
 * Per cominciare serve anche il segno locale dove le routine la prendono: il server rimette in coda un «In
 * lavorazione» senza segno, e una routine la rifà mentre la sessione la lavora. `allaChiusura`: basta l'avviso.
 * @returns {Promise<{ ok: true, avviso: string } | { ok: false, motivo: string, utente: boolean }>}
 */
export async function praticaPerLaSessione(id, opts = {}) {
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, CAMPI_PRATICA);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente`, utente: false };
  const fb = await praticaInChiaro(doc);
  if (!fb) return { ok: false, motivo: 'mittente o stato non decifrabili: non so di chi è la pratica', utente: false };
  const chi = MR.localSenderCheck(fb);
  if (!chi.ok) return { ok: false, motivo: chi.motivo, utente: !!chi.utente, routine: !!chi.routine, senzaProva: !!chi.senzaProva, ...contestoDelRifiuto(fb) };
  if (!opts.allaChiusura && !MR.isLocalOnly(fb) && STATI_DEL_LAVORO_LOCALE.includes(fb.status)) {
    return { ok: false, motivo: SENZA_SEGNO, utente: false, senzaSegno: true };
  }
  const avviso = [avvisoDaCampi(doc.fields), avvisoFrase(fb, id)].filter(Boolean).join('\n');
  return { ok: true, avviso, fiducia: fb.fiducia === 'fidato' ? 'fidato' : 'non_fidato', primaDellaMigrazione: fb.fiducia === undefined };
}

/**
 * Il promemoria della frase per chi ha segnalato (regola: SN_MANAGE_REVIEW.fraseAttesa), '' se non serve. Anche per un
 * pacchetto senza frase: le unite che chiude la prendono da lui, e senza leggono quella di ripiego. PURA.
 */
export function avvisoFrase(fb, rif) {
  // Il comando si incolla: un «#951» in bash e in PowerShell apre un commento, e npm partirebbe senza argomenti.
  const chi = String(rif ?? '').trim().replace(/^#+/, '');
  if (fb && fb.unite > 0 && !String(fb.userNote || '').trim()) {
    return `È un pacchetto senza frase: chi ha mandato le segnalazioni unite, quando il pacchetto le chiude, legge la sua frase, e senza quella di ripiego. Se il lavoro cambia qualcosa che vedono, scrivila (una riga in chiaro, niente dettagli di sicurezza): npm run feedback -- ${chi} --frase "…". Raggiunge anche le unite già chiuse.`;
  }
  if (!MR.fraseAttesa(fb)) return '';
  return `Chi l’ha mandato è un utente: a pratica chiusa vede la risoluzione con la sola frase per lui, e questa pratica non ne ha una. Se il lavoro cambia qualcosa che vede, scrivila (una riga in chiaro, niente dettagli di sicurezza): npm run feedback -- ${chi} --frase "…". Vale anche a pratica chiusa.`;
}

/** Lo stesso promemoria letto in rete, per chi ha la pratica ma non l'ha appena riletta (finish, server:fondi). '' anche se non si legge. */
export async function fraseDaScrivere(id, rif = id, opts = {}) {
  try {
    const bearer = opts.bearer || await acquireBearer();
    const doc = await getDoc(id, bearer, CAMPI_PRATICA);
    const fb = doc && await praticaInChiaro(doc);
    return fb ? avvisoFrase(fb, rif) : '';
  } catch (_) { return ''; }
}

// Il tetto di `userNote` nelle regole del database: oltre, la frase si rifiuta col numero, mai tagliata.
const FRASE_MAX = 500;
function fraseTroppoLunga(testo) {
  return testo.length > FRASE_MAX ? `la frase è di ${testo.length} caratteri e la bacheca ne tiene ${FRASE_MAX}: accorciala` : '';
}

/**
 * La frase del pacchetto `pId` raggiunge le unite che ha chiuso lui, a ogni livello (SN_FB_ATTESE.uniteDellaFrase): alla
 * chiusura hanno preso la sua frase di allora, o quella di ripiego, e chi le ha segnalate legge quella.
 * → { aggiornate: [num], fallite: [{ num, motivo }] }
 */
async function fraseAlleUnite(pId, unisce, versione, testo, bearer) {
  const ATT = globalThis.SN_FB_ATTESE;
  const aggiornate = [];
  const fallite = [];
  let trovate;
  try {
    trovate = await ATT.uniteDellaFrase({ id: pId, unisce, resolvedInVersion: versione }, (ids) => Promise.all(ids.map(async (id) => {
      const doc = await getDoc(id, bearer, ['status', 'statusReason', 'resolvedInVersion', 'unisce', ATT.CAMPO]);
      if (!doc) return null;
      const { from, leggibile } = await statoAttuale(doc);
      const f = doc.fields || {};
      return {
        _id: id, status: leggibile ? from : '', statusReason: f.statusReason?.stringValue || '', resolvedInVersion: f.resolvedInVersion?.stringValue || '',
        unisce: uniteDalCampo(f.unisce), [ATT.CAMPO]: uniteDalCampo(f[ATT.CAMPO]),
      };
    })));
  } catch (e) {
    return { aggiornate, fallite, illeggibile: `lettura delle unite fallita: ${String((e && e.message) || e).slice(0, 160)}` };
  }
  for (const u of trovate.illeggibili) fallite.push({ num: u.num, motivo: 'stato non decifrabile' });
  for (const u of trovate.unite) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(u.id)}?updateMask.fieldPaths=userNote&updateMask.fieldPaths=updatedAt`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: JSON.stringify({ fields: { userNote: toFsValue(testo), updatedAt: firmaOra() } }),
      }, { fetchImpl: fetchRitentato });
      if (res.ok) aggiornate.push(u.num);
      // eslint-disable-next-line no-await-in-loop
      else fallite.push({ num: u.num, motivo: `scrittura fallita (${res.status}): ${(await res.text()).slice(0, 120)}` });
    } catch (e) {
      fallite.push({ num: u.num, motivo: String((e && e.message) || e).slice(0, 160) });
    }
  }
  return { aggiornate, fallite };
}

/** Le righe che dicono dove è arrivata la frase di un pacchetto, e come rimediare dove non è arrivata. PURA. */
export function righeFraseUnite(esito, testo) {
  const r = [];
  if (esito && esito.aggiornate && esito.aggiornate.length) r.push(`La stessa frase sulle unite già chiuse dal pacchetto: ${esito.aggiornate.map((n) => `#${n}`).join(', ')}.`);
  if (esito && esito.illeggibile) r.push(`FRASE NON SCRITTA sulle unite del pacchetto (${esito.illeggibile}). Rilancia lo stesso comando.`);
  for (const f of (esito && esito.fallite) || []) r.push(`FRASE NON SCRITTA su #${f.num}, unita del pacchetto (${f.motivo}). Rimedia con: npm run feedback -- ${f.num} --frase ${JSON.stringify(testo)}`);
  return r;
}

/**
 * Solo la frase per chi ha segnalato, stato invariato: `<n|id> --frase "…"`. Dai Ricevuti no, come ogni passaggio di una
 * sessione (partenzaVietata): lì decide l'owner. Su una pratica chiusa sì: la bacheca la mostra alla prossima sincronizzazione.
 * Su un pacchetto arriva anche alle unite che ha chiuso (`unite` nella risposta).
 */
export async function scriviFrase(id, frase, opts = {}) {
  const testo = String(frase || '').trim();
  if (!testo) return { ok: false, motivo: 'la frase è vuota' };
  const lunga = fraseTroppoLunga(testo);
  if (lunga) return { ok: false, motivo: lunga };
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, ['status', 'unisce', 'resolvedInVersion']);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const { from, leggibile } = await statoAttuale(doc);
  if (!leggibile) return { ok: false, motivo: 'stato attuale non decifrabile: non so dove sta la pratica' };
  const vietata = partenzaVietata(from);
  if (vietata) return { ok: false, motivo: vietata };
  const fields = { userNote: toFsValue(testo), updatedAt: firmaOra() };
  if (opts.dryRun) return { ok: true, dryRun: true };
  const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?updateMask.fieldPaths=userNote&updateMask.fieldPaths=updatedAt`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ fields }),
  }, { fetchImpl: fetchRitentato });
  if (!res.ok) return { ok: false, motivo: `scrittura fallita (${res.status}): ${(await res.text()).slice(0, 200)}` };
  const unite = uniteDalCampo(doc.fields?.unisce);
  return { ok: true, ...(unite.length ? { unite: await fraseAlleUnite(id, unite, doc.fields?.resolvedInVersion?.stringValue || '', testo, bearer) } : {}) };
}

/**
 * Stato in chiaro e parti già su main della pratica di un lavoro locale (#915).
 * @returns {Promise<{ ok: true, status: string, parti: object, locale: boolean } | { ok: false, motivo: string }>}
 */
export async function partiDellaPratica(id, opts = {}) {
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, ['status', 'localOnly', 'localMerges']);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const { from, leggibile } = await statoAttuale(doc);
  if (!leggibile) return { ok: false, motivo: 'stato non decifrabile' };
  return { ok: true, status: from, parti: partiDaCampi(doc.fields), locale: !!doc.fields?.localOnly?.mapValue };
}

/**
 * La parte di un lavoro locale arrivata su main, nella pratica (#915): `localMerges.<parte>` = adesso, in ms.
 * `opts.solo`: il lavoro stava tutto in questa parte, e `localMerges.solo` lo dice a chi arrivasse dopo.
 * `opts.ramo`: il ramo fuso; una parte tardiva vale solo col suo stesso nome (parteTardiva).
 */
export async function registraParte(id, parte, opts = {}) {
  if (!PARTI.includes(parte)) return { ok: false, motivo: `parte sconosciuta: ${parte}` };
  const at = Math.floor(opts.ora ?? Date.now());
  if (opts.dryRun) return { ok: true, dryRun: true, at };
  const bearer = opts.bearer || await acquireBearer();
  const campi = {
    [parte]: { integerValue: String(at) },
    ...(opts.solo ? { solo: { stringValue: parte } } : {}),
    ...(RAMO_RE.test(String(opts.ramo || '')) ? { ramo: { stringValue: opts.ramo } } : {}),
  };
  const fields = { localMerges: { mapValue: { fields: campi } }, updatedAt: firmaOra() };
  const q = [...Object.keys(campi).map((k) => `updateMask.fieldPaths=localMerges.${k}`), 'updateMask.fieldPaths=updatedAt'].join('&');
  const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?${q}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ fields }),
  }, { fetchImpl: fetchRitentato });
  if (!res.ok) return { ok: false, motivo: `scrittura fallita (${res.status}): ${(await res.text()).slice(0, 200)}` };
  return { ok: true, at };
}

/**
 * Il rifiuto di una pratica come lo legge la sessione. PURA. Propone solo le strade che su QUESTA pratica
 * funzionano: niente prova su parola a un segnalato, niente rimando nei Ricevuti a chi c'è già.
 */
export function rifiutoPratica(id, r) {
  const righe = [`RIFIUTATO: ${String((r && r.motivo) || 'pratica non lavorabile in locale').replace(/\.$/, '')}.`];
  if (r && r.senzaSegno) {
    righe.push('Se l’owner ti ha chiesto di lavorarla in locale, mettilo e rilancia (col segno e il lavoro fidato, alla chiusura si fonde senza chiedergli):');
    righe.push(`  node scripts/owner-feedback.mjs ${id} --solo-locale`);
    righe.push('Se il segno l’ha tolto lui, chiediglielo prima: la vuole rivedere prima della fusione, o lasciare alle routine.');
  }
  if (r && r.senzaProva && r.segnalato) {
    righe.push('È segnalato dai giudici: se l’owner se ne fida lo segna fidato lui, in Gestione, dopo averlo guardato.');
  } else if (r && r.nonFidato) {
    righe.push(SOLO_DA_GESTIONE_MIO);
  } else if (r && r.senzaProva) {
    righe.push(SOLO_DA_GESTIONE_MIO);
    righe.push('Altrimenti vale come un utente.');
  }
  if (r && (r.utente || r.routine) && r.ricevuti) {
    righe.push(`È già nei Ricevuti: se richiede lavoro locale, dillo all’owner. ${SOLO_DA_GESTIONE}`);
  } else if (r && (r.utente || r.routine)) {
    righe.push('Se richiede lavoro locale, riportalo nei Ricevuti e decide l’owner:');
    righe.push(`  node scripts/owner-feedback.mjs ${id} --serve-locale "perché"`);
  }
  return righe.join('\n');
}

/** Il sì come lavoro locale a un feedback non dell'owner (#957): nessuno strumento delle sessioni lo scrive. */
export const SOLO_DA_GESTIONE = 'Come lavoro server lo approva solo l’owner, in Gestione, col tasto «💻 Lavoro server» dei Ricevuti dopo averlo letto: da riga di comando non si può.';
/** La fiducia (#1148): salta giudici e L5, quindi la dà solo l'owner, dalla finestra di Filo. */
export const SOLO_DA_GESTIONE_MIO = 'La fiducia la dà solo l’owner, in Gestione, col tasto «🤝 Segna fidato» dopo aver letto il testo: da riga di comando non si può.';
/** «Fondi senza chiedermelo» non esiste più: al suo posto «Segna fidato», che vale prima del lavoro (#1148). */
export const SOLO_DA_GESTIONE_PREAPPROVA = '«fondi senza chiedermelo» non c’è più: il lavoro fidato si fonde da sé, e la fiducia la dà solo l’owner, in Gestione, col tasto «🤝 Segna fidato».';

/** «910», «#910», «22.1»: un numero di feedback, non un id. PURA. */
export function numeroDiFeedback(riferimento) {
  return !!parseRiferimento(riferimento).seq;
}

/**
 * Il numero (#910, 910, #22.1) vale come nella lettura, nella verifica e nella chiusura: la sessione ha quello.
 * Un id passa così com'è. @returns {Promise<{ ok: true, id: string } | { ok: false, motivo: string }>}
 */
export async function idDelFeedback(riferimento, { bearer, base = FIRESTORE_BASE, fetchImpl = fetch } = {}) {
  if (!numeroDiFeedback(riferimento)) return { ok: true, id: String(riferimento) };
  const r = await risolviFeedback(riferimento, { bearer, base, fetchImpl });
  return r.ok ? { ok: true, id: r.id } : { ok: false, motivo: r.motivo };
}

/** La priorità da scrivere: una della scala, mai assente (chi scrive --priorita ne vuole una). PURA. */
export function prioritaDaScrivere(raw) {
  const p = parsePriorita(raw);
  if (!p.ok) return p;
  if (p.valore === null) return { ok: false, motivo: `--priorita vuole un valore: ammessi ${PRIORITA_AMMESSE.join(', ')}` };
  return p;
}

/** Cifrata come in Gestione (SN_FEEDBACK.updateStatus); senza cifratura non si scrive, mai in chiaro (#602). */
async function prioritaCifrata(valore) {
  if (!CRYPTO?.isEnabled?.()) return { ok: false, motivo: 'manca la chiave con cui si cifra: la priorità in chiaro, su un documento pubblico, non la scrivo' };
  try {
    const cifrata = await CRYPTO.encryptForOwner(String(valore));
    if (!CRYPTO.isEncrypted(cifrata)) return { ok: false, motivo: 'la priorità non risulta cifrata: non la scrivo' };
    return { ok: true, valore: cifrata };
  } catch (e) {
    return { ok: false, motivo: `cifratura della priorità fallita: ${e?.message || e}` };
  }
}

/** La priorità che c'era, per dire «era N». null se non c'era o non si legge (senza chiave privata). */
async function prioritaPrecedente(doc) {
  const f = doc?.fields?.priority;
  if (!f) return null;
  if (f.integerValue !== undefined) return Number(f.integerValue);
  if (!CRYPTO?.isEncrypted?.(f.stringValue)) return null;
  try {
    const { decryptFeedbackFields } = await import('./lib/decrypt-feedback-fields.mjs');
    const dec = await decryptFeedbackFields({ _id: doc.name, priority: f.stringValue });
    return Number.isInteger(dec.priority) ? dec.priority : null;
  } catch (_) { return null; }
}

/**
 * Solo la priorità, stato invariato (`<n|id> --priorita 3`): i campi del pallino di Gestione. Nessun controllo
 * sullo stato: un riordino non sposta la pratica, e i Ricevuti si riordinano come il resto.
 * @returns {Promise<{ ok: true, a: number, prima: number|null, dryRun?: true, campi?: string[] } | { ok: false, motivo: string }>}
 */
export async function scriviPriorita(id, raw, opts = {}) {
  const p = prioritaDaScrivere(raw);
  if (!p.ok) return p;
  const cifrata = await prioritaCifrata(p.valore);
  if (!cifrata.ok) return cifrata;
  const bearer = opts.bearer || await acquireBearer();
  // Letto prima: una PATCH su un id che non c'è creerebbe un documento.
  const doc = await getDoc(id, bearer, ['priority']);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const prima = await prioritaPrecedente(doc);
  const fields = { priority: { stringValue: cifrata.valore }, priorityManual: { booleanValue: true }, updatedAt: firmaOra() };
  const campi = Object.keys(fields);
  if (opts.dryRun) return { ok: true, dryRun: true, a: p.valore, prima, campi };
  const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?${campi.map((m) => `updateMask.fieldPaths=${m}`).join('&')}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
    body: JSON.stringify({ fields }),
  }, { fetchImpl: fetchRitentato });
  if (!res.ok) return { ok: false, motivo: `scrittura fallita (${res.status}): ${(await res.text()).slice(0, 200)}` };
  return { ok: true, a: p.valore, prima };
}

// Come li legge chi lancia la prova a vuoto: il valore che avrebbero, non solo il nome.
const CAMPI_SPIEGATI = Object.freeze({ priority: 'cifrata', priorityManual: 'true, decisa a mano', updatedAt: 'adesso', localMerges: 'via: riaperta, le parti su main ripartono da zero' });
export function campiLeggibili(campi, priorita) {
  return (campi || []).map((c) => {
    if (c === 'priority' && Number.isInteger(priorita)) return `priority (${priorita}, cifrata)`;
    return CAMPI_SPIEGATI[c] ? `${c} (${CAMPI_SPIEGATI[c]})` : c;
  }).join(', ');
}

/** Cosa stampa `<n|id> --priorita N`, a vuoto o per davvero. PURA. */
export function messaggioPriorita(rif, r) {
  const era = r.prima === null || r.prima === undefined ? '' : r.prima === r.a ? `, era già ${r.prima}` : `, era ${r.prima}`;
  if (r.dryRun) return `(prova a vuoto) ${rif}: priorità ${r.a}${era}; stato invariato. Campi che scriverei: ${campiLeggibili(r.campi, r.a)}`;
  return `OK: ${rif} a priorità ${r.a}${era}. Decisa a mano: il giudice non la cambia. Stato invariato.`;
}

/** La versione in costruzione: è quella in cui un fix confluisce. */
function packageVersion() {
  try {
    return JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')).version || '';
  } catch (_) { return ''; }
}

/**
 * La transizione è ammessa? PURA rispetto ai suoi ingressi.
 *
 * L'owner fa un passo solo: le sue righe sono le azioni delle pagine, e una catena
 * (archivia poi ripristina) inventerebbe un passaggio che nessuna pagina offre (#776).
 * Come routine vale la catena: chiudendo a mano si salta da todo a done.
 */
export function transizioneAmmessa(from, to, attore = 'owner') {
  if (!FS.isCanonical(from)) return { ok: false, motivo: `stato di partenza non riconosciuto ("${from}")` };
  if (from === to) return { ok: true };
  const ammessa = attore === 'owner' ? FS.canTransition(from, to, 'owner') : FS.canReach(from, to, attore);
  if (!ammessa) return { ok: false, motivo: `${from} → ${to} non è un passaggio permesso` };
  return { ok: true };
}

/**
 * Scrive la decisione. Ritorna { ok, from, to } oppure { ok:false, motivo }.
 */
/** Le note esistenti, in chiaro: la fusione non si fa mai sul cifrato. */
async function notePrecedentiInChiaro(doc) {
  const grezzo = doc.fields?.notes?.stringValue || '';
  if (!CRYPTO?.isEncrypted?.(grezzo)) return grezzo;
  try {
    const { decryptFeedbackFields } = await import('./lib/decrypt-feedback-fields.mjs');
    const dec = await decryptFeedbackFields({ _id: doc.name, notes: grezzo });
    const chiaro = String(dec.notes || '');
    // Se non si decifra, meglio ripartire dal solo testo nuovo che appiccicare
    // un blob illeggibile davanti: quello che c'era resta comunque perso, ma
    // almeno quello che scrivi adesso si legge.
    // Due forme di "non si legge", non una: il testo cifrato così com'è e il
    // SEGNAPOSTO che l'helper mette quando ha provato a decifrare e non ci è
    // riuscito. Riconoscerne una sola vuol dire fondere il segnaposto dentro la
    // conversazione e ricifrarcelo sopra.
    return THREAD?.reportUnreadable?.(chiaro) ? '' : chiaro;
  } catch (_) { return ''; }
}

/** Il biglietto di chi scrive e la fiducia tolta: oggetto, perché le prove li sostituiscono (i veri vanno in rete). */
export const sessione = {
  async biglietto() {
    const { trovaBiglietto } = await import('./lib/biglietto-locale.mjs');
    return trovaBiglietto();
  },
  async togliFiducia(id) {
    const { togliFiducia } = await import('./lib/togli-fiducia.mjs');
    return togliFiducia(id);
  },
  async segnaNota(id, impronta) {
    const { segnaNotaFidata } = await import('./lib/biglietto-locale.mjs');
    return segnaNotaFidata(id, impronta);
  },
};

/** Perché il biglietto di chi scrive non è pulito; '' se lo è. Assente, sporco, in attesa o illeggibile non lo sono. PURA. */
export function bigliettoNonPulito(b) {
  if (b && b.inAttesa) return 'il biglietto ha una lettura esterna che il server non ha ancora ricevuto';
  if (b && b.errore) return `il biglietto non si legge (${b.errore})`;
  if (!b || !b.fp) return 'questa sessione non ha un biglietto';
  if (b.fiducia !== 'fidato') return 'il biglietto della sessione è sporco';
  return '';
}

/** Cosa dice il terminale quando una nota toglie la fiducia (#1428). PURA. */
export function avvisoFiduciaTolta(rif, motivo, { dryRun = false } = {}) {
  const chi = String(rif ?? '').trim();
  const prima = dryRun ? `(prova a vuoto) Toglierei la fiducia a ${chi}` : `Ho tolto la fiducia a ${chi}`;
  return `${prima} prima di scrivere la nota, perché ${motivo} e chi lavora un feedback legge le note come decisioni dell’owner. `
    + 'La rimette solo l’owner, in Gestione, col tasto «🤝 Segna fidato» dopo aver letto la nota.';
}

async function bigliettoDiChiScrive() {
  try { return await sessione.biglietto(); } catch (e) { return { errore: String((e && e.message) || e) }; }
}

/**
 * `nota`: un testo, o una nota fissa di lib/note-fisse.mjs (composta da uno strumento, fuori dalla regola del biglietto).
 * `opts.statoAtteso`: lo `status` com'era quando chi chiama ha deciso (una prova a secco riusata); se adesso è un altro
 * non si scrive niente e torna `cambiata` (#680.2).
 */
export async function scrivi(id, to, nota, opts = {}) {
  if (!ALLOWED.includes(to)) return { ok: false, motivo: `stato non valido: "${to}"` };
  // La regola del biglietto (#1428) vale per il testo che sceglie la sessione, non per quello composto da un modello.
  const fissa = notaFissa(nota);
  if (!fissa && nota != null && typeof nota !== 'string') return { ok: false, motivo: 'nota non valida: un testo, o una nota fissa composta da uno strumento' };
  const testoNota = fissa ? nota.testo : nota;
  if (typeof opts.frase === 'string') {
    const lunga = fraseTroppoLunga(opts.frase.trim());
    if (lunga) return { ok: false, motivo: lunga };
  }
  let priorita = null;
  if (opts.priorita !== undefined) {
    const p = prioritaDaScrivere(opts.priorita);
    if (!p.ok) return p;
    const cifrata = await prioritaCifrata(p.valore);
    if (!cifrata.ok) return cifrata;
    priorita = cifrata.valore;
  }
  const bearer = opts.bearer || await acquireBearer();
  // La pratica coi campi di ogni altro passaggio (CAMPI_PRATICA: senza il sì dell'owner un approvato
  // sembra un utente, #913) più le note da fondere. La lettura va nel conto di chi ci ha mandato qui (#680).
  // Anche ogni campo che il passaggio può scrivere: una riapertura che non arriva in fondo si rimette com'era.
  const doc = await getDoc(id, bearer, [...CAMPI_PRATICA, ...CAMPI_SCRITTI, 'notes', 'seq', 'subSeq', 'bigliettoLocale', 'bigliettoDelSegno']);
  if (opts.letture) opts.letture.aggiungi(1, 'segnalazioni riscritte');
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const cambiataDaAllora = 'la pratica è cambiata da quando è stata letta per decidere: non la riscrivo';
  if (opts.statoAtteso !== undefined && (doc.fields?.status?.stringValue || '') !== String(opts.statoAtteso || '')) {
    return { ok: false, cambiata: true, motivo: cambiataDaAllora };
  }

  const { from, leggibile } = await statoAttuale(doc);
  if (!leggibile) {
    // In dubbio ci si ferma: applicare senza sapere da dove si parte è
    // esattamente ciò che il vecchio automatismo faceva "per prudenza".
    return { ok: false, motivo: 'stato attuale non decifrabile: non posso sapere se il passaggio è legale' };
  }
  // Il ritiro (#3137) parte anche dai Ricevuti, con la sua regola al posto di quella delle sessioni.
  if (opts.ritiro) {
    if (to !== 'archived' || !fissa) return { ok: false, motivo: 'il ritiro archivia, con la sua nota fissa', from };
    const r = await ritiroDelDoc(doc, await bigliettoDiChiScrive());
    if (!r.ok) return { ok: false, motivo: r.motivo, from, ritiro: true };
  } else {
    const vietata = partenzaVietata(from);
    if (vietata) return { ok: false, motivo: vietata, from };
  }
  const lavoro = from === to ? null : await lavoroVietato(doc, to);
  if (lavoro) return { ok: false, motivo: lavoro.motivo, utente: lavoro.utente, routine: lavoro.routine, senzaProva: lavoro.senzaProva, senzaSegno: lavoro.senzaSegno, from };
  const check = transizioneAmmessa(from, to, opts.attore || 'owner');
  if (!check.ok) return { ok: false, motivo: check.motivo, from };

  const fields = {};
  const mask = [];
  const set = (k, v) => { fields[k] = toFsValue(v); mask.push(k); };

  // Lo status fine va cifrato e imbottito a lunghezza fissa (il documento è
  // pubblico: il cifrato non deve rivelare lo stato con la sola lunghezza).
  let fine = to;
  if (CRYPTO?.isEnabled?.()) {
    try { fine = await CRYPTO.encryptForOwner(FS.padForCipher(to)); }
    catch (e) { return { ok: false, motivo: `cifratura dello stato fallita: ${e?.message || e}` }; }
  }
  set('status', fine);
  set('statusPublic', statusToPublic ? statusToPublic(to) : 'open');
  set('workingSince', to === 'working' ? new Date().toISOString() : '');
  // Riaperta, la pratica riparte col registro delle parti vuoto (#938, regola: SN_FEEDBACK.riapre). Maschera senza
  // campo: per Firestore vuol dire «via».
  if (doc.fields?.localMerges && globalThis.SN_FEEDBACK?.riapre?.(statusToPublic(from), to)) mask.push('localMerges');

  // I DUE TESTI (spec docs/ROUTINE-AUTH-SPEC.md §8): il report per te viaggia
  // cifrato, la frase per chi ha mandato il feedback resta in chiaro — la legge
  // sulla sua macchina, che la chiave non ce l'ha.
  let notaNuova = false;
  let impronta = null;
  if (typeof testoNota === 'string' && testoNota.trim()) {
    // Si fonde e si taglia sul testo IN CHIARO, poi si cifra.
    const esistenti = await notePrecedentiInChiaro(doc);
    const fuse = THREAD ? THREAD.mergeModelReport(esistenti, testoNota) : testoNota;
    notaNuova = fuse !== esistenti;
    const capped = THREAD?.capNotes ? THREAD.capNotes(fuse) : fuse;
    if (notaNuova && THREAD) impronta = await THREAD.improntaDelTurnoAggiunto(esistenti, capped);
    if (CRYPTO?.isEnabled?.()) {
      try { set('notes', await CRYPTO.encryptForOwner(capped)); }
      catch (e) { return { ok: false, motivo: `cifratura del report fallita: ${e?.message || e}` }; }
    } else {
      set('notes', capped);
    }
  }
  if (typeof opts.frase === 'string' && opts.frase.trim()) {
    set('userNote', opts.frase.trim());
  }
  if (typeof opts.branch === 'string') set('branch', opts.branch.slice(0, 200));
  if (typeof opts.reason === 'string') {
    set('statusReason', opts.reason.slice(0, 60));
    set('blockReason', opts.reason.slice(0, 60));
  }
  if (typeof opts.starred === 'boolean') set('starred', opts.starred);
  if (priorita) {
    set('priority', priorita);
    set('priorityManual', true);
  }
  if (to === 'done') set('resolvedInVersion', packageVersion());
  // Una consegna reale azzera il contatore delle interruzioni.
  if (to !== 'working' && to !== 'todo') set('workingResets', 0);

  mask.push('updatedAt');
  fields.updatedAt = firmaOra();

  // #1428: chi lavora legge le note come decisioni dell'owner, e un fidato salta giudici e L5. Da una sessione senza
  // biglietto pulito la nota non si distingue da una falsa: il feedback perde prima la fiducia, e senza questo niente nota.
  let fiduciaTolta = '';
  let biglietto = null;
  if (notaNuova && !fissa && MR.isFidato({ fiducia: doc.fields?.fiducia?.stringValue })) {
    biglietto = await bigliettoDiChiScrive();
    fiduciaTolta = bigliettoNonPulito(biglietto);
  }
  // Il server toglie la fiducia solo a una pratica aperta (MR.fiduciaTogliCheck): chi la riapre la riapre prima e scrive
  // la nota dopo; chi la lascia chiusa non ha modo di toglierla, quindi la nota non parte.
  const chiusa = (s) => (statusToPublic ? statusToPublic(s) : 'open') === 'closed';
  const chiusaPrima = fiduciaTolta && (chiusa(from) || doc.fields?.statusPublic?.stringValue === 'closed');
  if (chiusaPrima && chiusa(to)) {
    return { ok: false, motivo: `la pratica è chiusa e fidata, e da chiusa la fiducia non si toglie: senza toglierla la nota non la scrivo, perché ${fiduciaTolta}. Non ho toccato niente. La scrive una sessione col biglietto pulito; oppure riaprila con la stessa nota, e la fiducia cade prima della nota`, from };
  }
  // #3137: tolta la fiducia, un lavoro server il server lo porta nei Ricevuti, da dove una sessione non scrive. Si
  // calcola prima: un comando che non arriverebbe in fondo non toglie niente.
  if (fiduciaTolta) {
    const quando = chiusaPrima ? to : from;
    const previsto = statoDopoFiduciaTolta({ status: quando, locale: !!doc.fields?.localOnly?.mapValue });
    if (previsto !== quando) {
      const rif = String(opts.rif || numeroDelDoc(doc) || id).replace(/^#+/, '');
      const ritirabile = to === 'archived' && (await ritiroDelDoc(doc, biglietto)).ok;
      const strada = ritirabile
        ? `Per togliere un feedback aperto da questa sessione c’è il ritiro, che non tocca la fiducia: npm run feedback -- ${rif} --ritira (con --sostituito-da <numero> se l’hai riaperto).`
        : 'La nota la scrive una sessione col biglietto pulito.';
      return { ok: false, motivo: `togliendo la fiducia, perché ${fiduciaTolta}, il server porterebbe la pratica da «${quando}» nei Ricevuti («${previsto}»), e da lì una sessione non scrive: la nota resterebbe fuori. Non ho toccato niente. ${strada}`, from };
    }
  }
  // La prova a vuoto lo dice solo a chi l'ha chiesta (la riga di comando): server:fondi la usa come controllo prima di scrivere.
  if (opts.dryRun) return { ok: true, from, to, dryRun: true, campi: mask, ...(fiduciaTolta ? { fiduciaTolta } : {}) };
  // Con uno stato atteso la prima scrittura vale solo sul documento appena letto: chi lo cambia in mezzo la respinge.
  let condizione = opts.statoAtteso !== undefined && doc.updateTime ? `&currentDocument.updateTime=${encodeURIComponent(doc.updateTime)}` : '';
  let respinta = false;
  const scriviCampi = async (m) => {
    const q = m.map((k) => `updateMask.fieldPaths=${k}`).join('&') + condizione;
    condizione = '';
    const corpo = Object.fromEntries(Object.entries(fields).filter(([k]) => m.includes(k)));
    const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?${q}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ fields: corpo }),
    }, { fetchImpl: fetchRitentato });
    if (res.ok) return '';
    const testo = (await res.text()).slice(0, 200);
    respinta = cambiataNelFrattempo(res.status, testo);
    return `scrittura fallita (${res.status}): ${testo}`;
  };
  let daScrivere = mask;
  let riaperta = false;
  if (fiduciaTolta) {
    if (chiusaPrima) {
      const errore = await scriviCampi(mask.filter((k) => k !== 'notes'));
      if (errore) return { ok: false, motivo: respinta ? cambiataDaAllora : `${errore}. Non ho toccato niente`, from, ...(respinta ? { cambiata: true } : {}) };
      riaperta = true;
      daScrivere = ['notes', 'updatedAt'];
    }
    const t = await sessione.togliFiducia(id).catch((e) => ({ ok: false, motivo: String((e && e.message) || e) }));
    if (!t || !t.ok) {
      // La riapertura senza la nota sarebbe un comando a metà: si rimette com'era (#3137).
      const rimessa = riaperta ? await rimettiComEra(id, doc, mask, bearer) : '';
      const giaRiaperta = !riaperta ? ' Non ho toccato niente.'
        : rimessa ? ` Avevo riaperto la pratica («${from}» → «${to}») e non sono riuscito a rimetterla com’era (${rimessa}): rilancia lo stesso comando.`
          : ' Avevo riaperto la pratica e l’ho rimessa com’era.';
      return { ok: false, motivo: `non ho potuto togliere la fiducia (${(t && t.motivo) || 'senza motivo'}). Senza, su un feedback fidato la nota non la scrivo, perché ${fiduciaTolta}.${giaRiaperta}`, from };
    }
    // Ogni porta (riga di comando, giri di verifica, server:fondi, finish) lo dice sul terminale senza doverlo ripetere.
    (typeof opts.avviso === 'function' ? opts.avviso : console.error)(avvisoFiduciaTolta(opts.rif || numeroDelDoc(doc) || id, fiduciaTolta));
    // Il passaggio è stato controllato sullo stato letto prima: se il server ha spostato la pratica, quel controllo non vale più.
    const atteso = riaperta ? to : from;
    const dopo = await getDoc(id, bearer, ['status']).then((d) => (d ? statoAttuale(d) : { leggibile: false })).catch(() => ({ leggibile: false }));
    if (!dopo.leggibile || dopo.from !== atteso) {
      const ferma = dopo.leggibile && partenzaVietata(dopo.from);
      return { ok: false, motivo: `ho tolto la fiducia, ma la pratica ${dopo.leggibile ? `è passata da «${atteso}» a «${dopo.from}»` : 'non si rilegge'}: la nota non l'ho scritta, ${ferma ? 'e da lì una sessione non la sposta: decide l’owner, in Gestione' : 'rilancia il comando'}`, from };
    }
  }

  const errore = await scriviCampi(daScrivere);
  if (errore && respinta && !fiduciaTolta) return { ok: false, cambiata: true, motivo: cambiataDaAllora, from };
  if (errore) return { ok: false, motivo: `${errore}${fiduciaTolta ? `. La fiducia l’ho già tolta${riaperta ? ' e la pratica è riaperta, senza la nota' : ''}` : ''}`, from };
  // La nota prende la fiducia del biglietto di adesso (#1919): senza il segno del server chi la legge si sporca.
  const notaNonFidata = impronta ? await sessione.segnaNota(id, impronta).catch((e) => String((e && e.message) || e)) : '';
  const unite = mask.includes('userNote') ? uniteDalCampo(doc.fields?.unisce) : [];
  return {
    ok: true, from, to, ...(mask.includes('localMerges') ? { partiAzzerate: true } : {}), ...(fiduciaTolta ? { fiduciaTolta } : {}),
    ...(notaNonFidata ? { notaNonFidata } : {}),
    ...(unite.length ? { unite: await fraseAlleUnite(id, unite, doc.fields?.resolvedInVersion?.stringValue || '', opts.frase.trim(), bearer) } : {}),
  };
}

/** «#553» dai campi del documento, '' senza numero: l'avviso deve nominare la pratica come la mostra la Gestione. */
function numeroDelDoc(doc) {
  const f = doc?.fields || {};
  const n = globalThis.SN_FEEDBACK?.formatNum?.(Number(f.seq?.integerValue), Number(f.subSeq?.integerValue)) || '';
  return n ? `#${n}` : '';
}

// I campi che `scrivi` può toccare oltre a quelli della pratica: letti prima, per rimetterli com'erano.
const CAMPI_SCRITTI = ['branch', 'statusReason', 'blockReason', 'starred', 'priority', 'priorityManual', 'resolvedInVersion', 'workingResets'];

/** Rimette i campi di `mask` (tranne note e ora) come li aveva `doc` letto prima: '' se fatto, sennò il motivo. */
async function rimettiComEra(id, doc, mask, bearer) {
  const campi = mask.filter((k) => k !== 'notes' && k !== 'updatedAt');
  const fields = { updatedAt: firmaOra() };
  // Un campo che prima non c'era va nella maschera senza valore: per Firestore vuol dire «via».
  for (const k of campi) if (doc.fields?.[k] !== undefined) fields[k] = doc.fields[k];
  const q = [...campi, 'updatedAt'].map((k) => `updateMask.fieldPaths=${k}`).join('&');
  try {
    const res = await patchFirmato(`${FIRESTORE_BASE}/feedback/${encodeURIComponent(id)}?${q}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ fields }),
    }, { fetchImpl: fetchRitentato });
    return res.ok ? '' : `scrittura fallita (${res.status})`;
  } catch (e) { return String((e && e.message) || e); }
}

/** La regola del ritiro (lib/ritiro.mjs) sul documento letto, col biglietto di chi scrive. */
async function ritiroDelDoc(doc, biglietto) {
  const fb = await praticaInChiaro(doc);
  if (!fb) return { ok: false, motivo: 'mittente o stato non decifrabili: non so di chi è' };
  const f = doc.fields || {};
  const registrato = f.bigliettoLocale?.stringValue || f.bigliettoDelSegno?.stringValue || '';
  return ritiroVietato({ ...fb, resolvedInVersion: f.resolvedInVersion?.stringValue || '', biglietto: registrato },
    { fpSessione: (biglietto && !biglietto.errore && biglietto.fp) || '' });
}

/**
 * Il ritiro (#3137): la sessione che ha aperto `id` lo archivia, con la nota fissa e il motivo «ritirato»; con
 * `sostitutoDa` (numero o id) le attese su di lui passano al sostituto prima dell'archiviazione. Nessuna fiducia tolta:
 * la nota la compone lo strumento. `dryRun` legge e dice cosa scriverebbe, attese comprese.
 * → { ok, from, nota, dipendenti, spostati?, sostituto?, senzaBiglietto?, dryRun? } | { ok: false, motivo, passo? }
 */
export async function ritira(id, opts = {}) {
  const bearer = opts.bearer || await acquireBearer();
  const doc = await getDoc(id, bearer, [...CAMPI_PRATICA, 'seq', 'subSeq', 'resolvedInVersion', 'bigliettoLocale', 'bigliettoDelSegno']);
  if (!doc) return { ok: false, motivo: `feedback ${id} inesistente` };
  const regola = await ritiroDelDoc(doc, await bigliettoDiChiScrive());
  if (!regola.ok) return { ok: false, motivo: regola.motivo };
  const num = numeroDelDoc(doc).slice(1);
  // `sostitutoNato`: il feedback che feedback:apri --sostituisce ha appena aperto, che il server non ha ancora giudicato.
  let sostituto = opts.sostitutoNato ? { id: String(opts.sostitutoNato.id), num: String(opts.sostitutoNato.num || '') } : null;
  if (!sostituto && opts.sostitutoDa) {
    const r = await idDelFeedback(String(opts.sostitutoDa), { bearer });
    if (!r.ok) return { ok: false, motivo: `sostituto: ${r.motivo}` };
    const dm = await getDoc(r.id, bearer, CAMPI_PRATICA.concat(['seq', 'subSeq']));
    const m = dm && await praticaInChiaro(dm);
    const vietato = sostitutoVietato(m && { ...m, id: r.id, num: numeroDelDoc(dm).slice(1) }, { idRitirato: id });
    if (vietato) return { ok: false, motivo: vietato };
    sostituto = { id: r.id, num: numeroDelDoc(dm).slice(1) };
  }
  const dipendenti = await chiLoAspetta({ id, num }, { bearer });
  if (sostituto && dipendenti.length && !sostituto.num) return { ok: false, motivo: 'il sostituto non ha un numero, e le attese su questo si scrivono per numero' };
  const nota = notaRitiro({ sostituitoDa: sostituto ? sostituto.num : '' });
  const base = { from: '', nota: nota.testo, num, dipendenti, sostituto, ...(regola.senzaBiglietto ? { senzaBiglietto: true } : {}) };
  // Controllato a vuoto prima di scrivere: il passaggio e le attese che passerebbero al sostituto.
  const prova = await scrivi(id, 'archived', nota, { bearer, ritiro: true, reason: MOTIVO_RITIRO, dryRun: true });
  if (!prova.ok) return { ok: false, motivo: prova.motivo };
  base.from = prova.from;
  const conSostituto = sostituto && dipendenti.length;
  const provaAttese = conSostituto ? await spostaAttese(dipendenti, { id, num }, sostituto, { bearer, dryRun: true }) : null;
  if (provaAttese && !provaAttese.ok) return { ok: false, motivo: `le attese di #${provaAttese.fallito.num || provaAttese.fallito.id} non passerebbero a #${sostituto.num}: ${provaAttese.fallito.motivo}` };
  if (opts.dryRun) return { ok: true, dryRun: true, ...base, campi: prova.campi, spostati: provaAttese ? provaAttese.spostati : [] };
  const spostate = conSostituto ? await spostaAttese(dipendenti, { id, num }, sostituto, { bearer }) : { ok: true, spostati: [] };
  if (!spostate.ok) {
    const gia = spostate.spostati.length ? ` Già passate al sostituto: ${spostate.spostati.map((d) => `#${d.num || d.id}`).join(', ')}.` : '';
    return { ok: false, passo: 'attese', motivo: `le attese di #${spostate.fallito.num || spostate.fallito.id} non sono passate a #${sostituto.num} (${spostate.fallito.motivo}): non l’ho ritirato.${gia} Rilancia lo stesso comando` };
  }
  const r = await scrivi(id, 'archived', nota, { bearer, ritiro: true, reason: MOTIVO_RITIRO, statoAtteso: doc.fields?.status?.stringValue || '' });
  if (!r.ok) return { ok: false, passo: 'archivio', motivo: `${r.motivo}${spostate.spostati.length ? `. Le attese su di lui sono già passate a #${sostituto.num}` : ''}` };
  return { ok: true, ...base, spostati: spostate.spostati };
}

/** Cosa stampa il ritiro, a vuoto o per davvero. PURA. */
export function righeRitiro(rif, r) {
  const n = `#${String(rif).replace(/^#+/, '')}`;
  const ATT = globalThis.SN_FB_ATTESE;
  const righe = [r.dryRun
    ? `(prova a vuoto) ${n}: ${r.from} → archived, motivo «${MOTIVO_RITIRO}», nota «${r.nota}». Campi che scriverei: ${campiLeggibili(r.campi)}`
    : `OK: ${n} ritirato (da «${r.from}» ad archiviato). In Gestione si ritrova fra gli archiviati, segnato «ritirato», e l’owner lo ripristina da lì.`];
  const dip = r.dipendenti || [];
  if (dip.length && r.sostituto) {
    righe.push(`${r.dryRun ? 'Passerebbero' : 'Passate'} a #${r.sostituto.num} le attese di ${ATT.testoAttese(dip)}: ${r.dryRun ? 'aspetterebbero' : 'aspettano'} il sostituto invece di ${n}.`);
  } else if (dip.length) {
    righe.push(`ATTENZIONE: lo ${r.dryRun ? 'aspettano' : 'aspettavano'} ${ATT.testoAttese(dip)}. Un archiviato non si fonde: il server li porta nei Ricevuti («un feedback che aspettava si è chiuso senza fusione»). Se c’è un sostituto, ritiralo con --sostituito-da <numero>.`);
  }
  if (r.senzaBiglietto) righe.push('Il feedback non registra la sessione che l’ha aperto: lo poteva ritirare qualunque sessione locale.');
  return righe;
}

/** Chi aspetta un feedback appena archiviato a mano, detto (#3137): da solo resterebbe fermo su un archiviato. PURA. */
export function rigaAttesiArchiviato(rif, dipendenti) {
  if (!dipendenti || !dipendenti.length) return '';
  const n = String(rif).replace(/^#+/, '');
  return `ATTENZIONE: #${n} lo aspettano ${globalThis.SN_FB_ATTESE.testoAttese(dipendenti)}. Un archiviato non si fonde: il server li porta nei Ricevuti («un feedback che aspettava si è chiuso senza fusione»). Per farli aspettare un altro: npm run feedback -- <numero> --aspetta-anche <altro>.`;
}

// ─── CLI ─────────────────────────────────────────────────────────────────────

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let argv = process.argv.slice(2);
  const flag = (nome) => {
    const i = argv.indexOf(`--${nome}`);
    return i === -1 ? undefined : argv[i + 1];
  };
  // Come nello strumento gemello (#565), con lo stesso controllo: un'opzione
  // scritta male non deve scalare sui posizionali e far partire lo stesso il
  // cambio di stato. `--help` è legittima: chiedere aiuto non è un errore.
  const uso = () => {
    console.error('Uso: node scripts/owner-feedback.mjs <numero|id> <status> "nota" [--branch <nome>] [--reason <slug>] [--frase "riga per chi ha segnalato"] [--priorita <0-3>] [--starred|--unstar] [--come-routine] [--dry-run]');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --frase "riga per chi ha segnalato"   (solo la frase, stato invariato)');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --priorita <0-3>              (solo la priorità, decisa a mano: stato invariato, anche nei Ricevuti)');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --solo-locale | --non-locale    (segno «solo in locale», stato invariato)');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --serve-locale ["perché"]       (feedback di un utente → Ricevuti, «richiede lavoro locale»)');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --aspetta-anche 676,663.2      (aggiunge attese a quelle che ci sono, stato invariato)');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --aspetta 676,663.2 [--sostituisci] | --aspetta-niente   (l’elenco intero delle attese, stato invariato; togliere attese non fuse vuole --sostituisci)');
    console.error('     node scripts/owner-feedback.mjs <numero|id> --ritira [--sostituito-da <numero>] [--dry-run]   (archivia un feedback aperto da questa sessione, finché nessuno l’ha preso; le attese passano al sostituto)');
    console.error(`     status ∈ ${ALLOWED.join(' | ')}`);
  };
  if (argv.includes('--help') || argv.includes('-h')) { uso(); process.exit(0); }
  // Prima delle credenziali e del controllo sulle opzioni, che la direbbe solo «sconosciuta»; npm se la mangia nell'ambiente.
  for (const [tolta, dove] of [
    ['approva-locale', SOLO_DA_GESTIONE], ['riconosci', SOLO_DA_GESTIONE_MIO],
    ['preapprova', SOLO_DA_GESTIONE_PREAPPROVA], ['chiedi-prima', SOLO_DA_GESTIONE_PREAPPROVA], ['segna-fidato', SOLO_DA_GESTIONE_MIO],
  ]) {
    if (argv.some((a) => new RegExp(`^--${tolta}(=|$)`).test(a)) || process.env[`npm_config_${tolta.replace(/-/g, '_')}`] !== undefined) {
      console.error(`RIFIUTATO: --${tolta} non c'è più. ${dove} Non ho toccato niente.`);
      process.exit(1);
    }
  }
  const { controllaArgomenti, argomentiDaNpm, espandiUguali, opzioneStorpiata } = await import('./lib/argomenti.mjs');
  const OPZ = {
    opzioni: ['--branch', '--reason', '--frase', '--priorita', '--dry-run', '--come-routine', '--starred', '--unstar',
      '--solo-locale', '--non-locale', '--serve-locale', '--aspetta', '--aspetta-anche', '--aspetta-niente', '--sostituisci',
      '--ritira', '--sostituito-da'],
    conValore: ['--branch', '--reason', '--frase', '--priorita', '--aspetta', '--aspetta-anche', '--sostituito-da'],
  };
  argv = espandiUguali(argv, OPZ.conValore);
  const storpiata = opzioneStorpiata(process.env, OPZ.opzioni);
  if (storpiata) {
    console.error(`RIFIUTATO: ${storpiata}`);
    uso();
    process.exit(1);
  }
  const daNpm = argomentiDaNpm(process.env, OPZ);
  if (daNpm.errore) {
    console.error(`RIFIUTATO: ${daNpm.errore}`);
    uso();
    process.exit(1);
  }
  if (daNpm.nota) { console.error(daNpm.nota); argv = [...argv, ...daNpm.args]; }
  const male = controllaArgomenti(argv, OPZ);
  if (male) {
    console.error(`RIFIUTATO: ${male}`);
    process.exit(1);
  }
  const branch = flag('branch');
  const reason = flag('reason');
  const frase = flag('frase');
  const dryRun = argv.includes('--dry-run');
  const attore = argv.includes('--come-routine') ? 'routine' : 'owner';
  let starred;
  if (argv.includes('--starred')) starred = true;
  else if (argv.includes('--unstar')) starred = false;

  // Per POSTO, non per valore: come nello strumento gemello (#565). Prima si
  // toglievano le parole «uguali al valore di un'opzione», e una nota scritta
  // identica alla frase per chi ha segnalato spariva senza dire niente.
  const CON_VALORE = new Set(OPZ.conValore);
  const posizionali = [];
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    // Per nome esatto: «-- vedi sotto» passa il controllo come testo, e qui non deve sparire (#878).
    if (OPZ.opzioni.includes(a)) { if (CON_VALORE.has(a)) i += 1; continue; }
    posizionali.push(a);
  }
  const [riferimento, status, ...nota] = posizionali;

  // Prima delle credenziali: un valore sbagliato o un'accoppiata che lascerebbe cadere la priorità non tocca niente.
  let priorita;
  if (argv.includes('--priorita')) {
    const p = prioritaDaScrivere(flag('priorita'));
    if (!p.ok) { console.error(`RIFIUTATO: ${p.motivo} — non ho toccato niente.`); process.exit(1); }
    priorita = p.valore;
    const conStato = ['--frase', '--branch', '--reason', '--starred', '--unstar', '--come-routine'];
    const altre = ['--solo-locale', '--non-locale', '--serve-locale', '--aspetta', '--aspetta-anche', '--aspetta-niente', ...(status ? [] : conStato)].filter((o) => argv.includes(o));
    if (altre.length) {
      console.error(`RIFIUTATO: --priorita ${status ? 'non va' : 'senza stato va da sola, non'} con ${altre.join(' ')}: lancia un comando per ciascuno — non ho toccato niente.`);
      process.exit(1);
    }
  }

  // Un comando senza stato fa una cosa sola: ogni altra opzione andrebbe persa in silenzio, quindi si rifiuta.
  // --serve-locale prende la posizione dello stato per il suo perché, e vale come comando senza stato.
  if (!status || argv.includes('--serve-locale')) {
    const soloConStato = ['--branch', '--reason', '--come-routine', '--starred', '--unstar'].filter((o) => argv.includes(o));
    if (soloConStato.length) {
      console.error(`RIFIUTATO: ${soloConStato.join(' ')} vale solo insieme a uno stato (<n> <stato> "nota"): senza, non lo scriverei — non ho toccato niente.`);
      process.exit(1);
    }
    const comandi = [['--frase'], ['--solo-locale', '--non-locale', '--serve-locale'], ['--aspetta', '--aspetta-anche', '--aspetta-niente']]
      .map((g) => g.find((o) => argv.includes(o))).filter(Boolean);
    if (comandi.length > 1) {
      console.error(`RIFIUTATO: ${comandi.join(' e ')} sono due comandi: lancia un comando per ciascuno — non ho toccato niente.`);
      process.exit(1);
    }
  }
  if (argv.includes('--sostituisci') && !argv.includes('--aspetta')) {
    console.error('RIFIUTATO: --sostituisci vale solo con --aspetta <numeri>, l’elenco intero — non ho toccato niente.');
    process.exit(1);
  }

  // #914: le routine non aprono lavoro locale; quello che si fa solo in locale lo rimandano dal canale.
  if (argv.includes('--solo-locale') && isRoutineInstance(ROOT)) {
    console.error('RIFIUTATO: una routine non segna lavoro locale. Se serve il server, passalo ai lavori server: node scripts/routine-channel.mjs deliver status --status design --reason locale --notes "perché" — non ho toccato niente.');
    process.exit(3);
  }

  // Il ritiro (#3137): da solo, senza stato né nota (la nota la compone lo strumento).
  const ritiro = argv.includes('--ritira');
  if (argv.includes('--sostituito-da') && !ritiro) { console.error('RIFIUTATO: --sostituito-da vale solo con --ritira — non ho toccato niente.'); process.exit(1); }
  if (ritiro) {
    const altre = OPZ.opzioni.filter((o) => argv.includes(o) && !['--ritira', '--sostituito-da', '--dry-run'].includes(o));
    if (status || altre.length) { console.error(`RIFIUTATO: --ritira va da solo, senza ${status ? 'stato né nota (la nota la scrive lo strumento)' : altre.join(' ')} — non ho toccato niente.`); process.exit(1); }
    if (!riferimento) { uso(); process.exit(1); }
    if (isRoutineInstance(ROOT)) { console.error('RIFIUTATO: una routine non ritira feedback: il ritiro è della sessione locale che l’ha aperto — non ho toccato niente.'); process.exit(3); }
    const sost = flag('sostituito-da');
    if (argv.includes('--sostituito-da') && !numeroDiFeedback(sost)) { console.error(`RIFIUTATO: --sostituito-da vuole un numero di feedback (--sostituito-da 3140), non «${String(sost || '').slice(0, 30)}» — non ho toccato niente.`); process.exit(1); }
  }

  let id = riferimento;
  let bearer;
  if (riferimento && numeroDiFeedback(riferimento)) {
    bearer = await acquireBearer();
    const r = await idDelFeedback(riferimento, { bearer });
    if (!r.ok) { console.error(`RIFIUTATO: ${r.motivo} — non ho toccato niente.`); process.exit(3); }
    id = r.id;
  }

  if (ritiro) {
    const r = await ritira(id, { bearer, dryRun, sostitutoDa: flag('sostituito-da') });
    if (!r.ok) { console.error(`RIFIUTATO: ${r.motivo}${r.passo ? '' : ' — non ho toccato niente'}.`); process.exit(3); }
    for (const riga of righeRitiro(riferimento, r)) (riga.startsWith('ATTENZIONE') ? console.error : console.log)(riga);
    process.exit(0);
  }

  // Le attese (#903): da sole, senza stato. Il valore è uno solo: «676,663.2» (o fra virgolette, con gli spazi).
  const attese = ['--aspetta', '--aspetta-anche', '--aspetta-niente'].filter((o) => argv.includes(o));
  if (attese.length) {
    if (!id) { uso(); process.exit(1); }
    if (attese.length > 1) { console.error(`RIFIUTATO: ${attese.join(' e ')} insieme — non ho toccato niente.`); process.exit(1); }
    const [cmd] = attese;
    if (status) {
      console.error(`RIFIUTATO: ${cmd} va da solo, senza stato né nota — non ho toccato niente.`);
      process.exit(1);
    }
    const valore = cmd === '--aspetta-niente' ? '' : String(flag(cmd.slice(2)) || '');
    if (cmd !== '--aspetta-niente' && !valore.trim()) { console.error(`RIFIUTATO: ${cmd} vuole i numeri (${cmd} 676,663.2); per toglierle --aspetta-niente.`); process.exit(1); }
    const r = await segnaAttese(id, valore, {
      dryRun, bearer, aggiungi: cmd === '--aspetta-anche',
      // «Niente» è già la richiesta esplicita di toglierle tutte.
      sostituisci: cmd === '--aspetta-niente' || argv.includes('--sostituisci'),
    });
    if (!r.ok && r.vive) {
      console.error(rifiutoSostituzione(riferimento, globalThis.SN_FB_ATTESE.leggiNumeri(valore).numeri, r));
      process.exit(3);
    }
    if (!r.ok) { console.error(`RIFIUTATO: ${r.motivo} — non ho toccato niente.`); process.exit(3); }
    console.log(rispostaAttese(riferimento, r));
    process.exit(0);
  }

  // Il segno «solo in locale» e il ritorno nei Ricevuti: da soli, senza stato.
  const locali = ['--solo-locale', '--non-locale', '--serve-locale'].filter((o) => argv.includes(o));
  if (locali.length > 1) { console.error(`RIFIUTATO: ${locali.join(' e ')} insieme — non ho toccato niente.`); process.exit(1); }
  if (locali.length === 1) {
    if (!id) { uso(); process.exit(1); }
    if (locali[0] === '--serve-locale') {
      const r = await serveLocale(id, [status, ...nota].filter(Boolean).join(' '), { dryRun, bearer });
      if (!r.ok) { console.error(`RIFIUTATO: ${r.motivo}`); process.exit(3); }
      console.log(r.dryRun
        ? `(prova a vuoto) ${r.from} → design, «richiede lavoro locale»; campi: ${r.campi.join(', ')}`
        : `OK: ${riferimento} torna nei Ricevuti (design, «richiede lavoro locale»): decide l'owner.`);
      process.exit(0);
    }
    if (status) { console.error(`RIFIUTATO: ${locali[0]} va da solo, senza stato né nota — non ho toccato niente.`); process.exit(1); }
    const valore = locali[0] === '--solo-locale';
    const r = await segnaLocale(id, valore, { dryRun, bearer });
    if (!r.ok) {
      console.error(rifiutoPratica(riferimento, r));
      process.exit(3);
    }
    if (valore && r.chiusa && !r.tieneScheda) {
      console.log(r.dryRun
        ? `[dry-run] ${riferimento}: è chiusa; la segnerei come lavoro locale e toglierei la sua scheda dalla bacheca pubblica`
        : `${riferimento}: segnata come lavoro locale${r.scheda ? `, ma ${r.scheda}` : ', fuori dalla bacheca pubblica'}.`);
      process.exit(r.scheda ? 3 : 0);
    }
    if (!valore && r.chiusa && !r.tieneScheda) {
      console.log(r.dryRun
        ? `[dry-run] ${riferimento}: è chiusa; toglierei il segno «solo in locale», e la sua scheda tornerebbe nella bacheca pubblica alla prossima sincronizzazione`
        : `${riferimento}: non è più un lavoro locale; la sua scheda torna nella bacheca pubblica alla prossima sincronizzazione.`);
      process.exit(0);
    }
    console.log(r.dryRun
      ? `[dry-run] ${riferimento}: ${valore ? 'metterei' : 'toglierei'} il segno «solo in locale»`
      : `${riferimento}: ${valore ? `da ora la lavora solo una sessione locale (segno di ${r.segno.by})` : 'da ora la possono prendere anche le routine'}`);
    process.exit(0);
  }

  // Solo la priorità, stato invariato: `<id> --priorita 3`.
  if (id && !status && priorita !== undefined) {
    const r = await scriviPriorita(id, priorita, { dryRun, bearer });
    if (!r.ok) { console.error(`RIFIUTATO: ${r.motivo} — non ho toccato niente.`); process.exit(3); }
    console.log(messaggioPriorita(riferimento, r));
    process.exit(0);
  }

  // Solo la frase per chi ha segnalato, stato invariato: `<id> --frase "…"`.
  if (id && !status && typeof frase === 'string') {
    const r = await scriviFrase(id, frase, { dryRun, bearer });
    if (!r.ok) { console.error(`RIFIUTATO: ${r.motivo} — non ho toccato niente.`); process.exit(3); }
    console.log(r.dryRun
      ? `[dry-run] ${riferimento}: scriverei la frase per chi ha segnalato, stato invariato`
      : `${riferimento}: frase per chi ha segnalato scritta; la bacheca la mostra alla prossima sincronizzazione.`);
    for (const riga of righeFraseUnite(r.unite, String(frase).trim())) (riga.startsWith('FRASE NON') ? console.error : console.log)(riga);
    process.exit(r.unite && r.unite.fallite.length ? 3 : 0);
  }

  if (!id || !status) {
    uso();
    process.exit(1);
  }

  const r = await scrivi(id, status, nota.join(' '), { branch, reason, frase, starred, priorita, dryRun, attore, bearer, rif: riferimento });
  if (!r.ok) {
    console.error(r.utente || r.senzaSegno ? rifiutoPratica(riferimento, r) : `RIFIUTATO: ${r.motivo}`);
    if (attore === 'owner' && /non è un passaggio permesso/.test(r.motivo || '')) {
      console.error('Se stai chiudendo a mano una pratica dell\'iter di lavorazione, aggiungi --come-routine.');
    }
    if (priorita !== undefined && r.from && partenzaVietata(r.from)) {
      console.error(`La sola priorità si cambia anche da lì, senza spostarla: npm run feedback -- ${String(riferimento).replace(/^#+/, '')} --priorita ${priorita}`);
    }
    process.exit(3);
  }
  console.log(r.dryRun
    ? `(prova a vuoto) ${r.from} → ${r.to}; campi che scriverei: ${campiLeggibili(r.campi, priorita)}`
    : `OK: ${riferimento} da "${r.from}" a "${r.to}"${priorita !== undefined ? `, priorità ${priorita} decisa a mano` : ''}${r.partiAzzerate ? '; le parti del lavoro già su main ripartono da zero' : ''}.`);
  if (r.dryRun && r.fiduciaTolta) console.log(avvisoFiduciaTolta(riferimento, r.fiduciaTolta, { dryRun: true }));
  if (r.notaNonFidata) console.log(`La nota resta non fidata (${r.notaNonFidata}): chi legge il feedback si sporca per lei.`);
  for (const riga of righeFraseUnite(r.unite, String(frase || '').trim())) (riga.startsWith('FRASE NON') ? console.error : console.log)(riga);
  if (r.to === 'archived' && r.from !== 'archived') {
    try {
      const b = bearer || await acquireBearer();
      const d = await getDoc(id, b, ['seq', 'subSeq']);
      const riga = rigaAttesiArchiviato(riferimento, await chiLoAspetta({ id, num: numeroDelDoc(d).slice(1) }, { bearer: b }));
      if (riga) console.error(riga);
    } catch (e) { console.error(`Non ho potuto controllare chi lo aspetta (${String((e && e.message) || e).slice(0, 160)}).`); }
  }
  // Come la chiusura di finish e di server:fondi (#913): la chiusura a mano è quella di un lavoro senza fusione.
  if (!r.dryRun && r.to === 'done' && !(typeof frase === 'string' && frase.trim())) {
    const promemoria = await fraseDaScrivere(id, riferimento, { bearer });
    if (promemoria) console.log(`\n${promemoria}`);
  }
}
