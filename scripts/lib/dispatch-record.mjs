// Dispatch, le registrazioni: i --record-* verso il canale e i testi delle risposte del server.
// Non sceglie il lavoro né compone la consegna: quello sta in dispatch-run e dispatch-payload.
// Il contratto di dispatch sta nell'intestazione di scripts/dispatch.mjs, che riesporta ogni nome di qui.

import { clearExpectation, clearRejects, escalationNote, guardTransition, headSha, withCheckpoint } from './branch-integrity.mjs';
import { readMarker, readRole } from './routine-role.mjs';
import { fileRiscritti } from './su-main.mjs';
import { baseDelConfronto, controllaCasiDellaPulizia, controllaProveTolte, controllaPulizia, esceInOgniEsito, numeraRilievi, proveDaToglierePrimaDelVerdetto, proveDeiGiriPassatiCambiate, proveScritteDa, puliziaDelPass, rigaGiriPassati, rigaNumerata, rilieviMessiDaParte, riferimentoPrincipale, ROSSO_ATTESO_CHIUSO, testiDelleProve, testoProvePrimaDelVerdetto } from './prove-tolte.mjs';
import { PROVE_GIRO, testoProveUscite, togliProveDelGiro } from './solo-tolte.mjs';
import { cosaRestaAperto } from './resta-aperto.mjs';
import { registraContestazioni, testoContestate, USO_CONTESTA } from './dichiarazioni-del-giro.mjs';
import { rigaPerGuasto } from './riga-del-guasto.mjs';
import { readTicket as readRoutineTicket } from './routine-ticket.mjs';
import { causaDelLimite, limiteDiGithub, testoVerificaAzzerata } from './motivi-del-server.mjs';
import { dirtyTreeLines, dirtyTreeText, statoDirectory, statoIllegibileText } from './dirty-tree.mjs';
import { codiceCambiatoDallAvvio, testoCodiceCambiato } from './codice-fermo.mjs';
import { criticaTroppoLunga, reportTroppoLungo } from './tetto-critica.mjs';
import { conGiriPassati, rinvioInSospeso } from './rinvio-critica.mjs';
import { cartellaDelServer, statoRamoServer, testoServerSporco } from './ramo-server.mjs';
import { leggiRicevuta, leggiRichiesta, letturaMancante, letturaPerIlServer, ramoCorrente } from './lettura-diff.mjs';
import { reportDelRiallineamento } from './verifier-scope.mjs';
import { ROOT, VERIFIER_ROUND } from './dispatch-config.mjs';
import { applyFixed, applyPulizia, applySecaudit, applyVerifierVerdict, avvioDellaCritica, clearState, defaultState, esitoRiallineamento, fixedPayload, puntaDellaCartella, rilieviConDomanda, secauditPayload, secauditSenzaNota, VERIFIER_OUTCOMES, writeState } from './dispatch-stato.mjs';
import { HALT_RAMO_PERSO } from './dispatch-payload.mjs';

// ─── Sotto-comandi --record-* (li chiamano i ruoli) ──────────────────────────

// (Qui viveva il ripiego sulla coda su git. È sparito con la coda: adesso o la
// decisione la registra il server, o non è stata registrata — e chi lavora lo
// sa, invece di credere che sia andata.)

/**
 * Consegna una decisione al canale del server (#477.2). È la strada
 * PRINCIPALE: il server legge il feedback dal biglietto, controlla ruolo, ramo
 * e macchina a stati sullo stato VERO, e scrive lui.
 *
 * Ritorna l'esito così com'è, perché la differenza fra i tre casi cambia cosa
 * si fa dopo:
 *   'ok'       → fatto, e NON si scrive anche sulla coda su git (sarebbe la
 *                stessa decisione due volte, con la seconda non controllata);
 *   'refused'  → il server ha guardato e ha detto no. Ci si FERMA, e si legge
 *                il motivo: era proprio scrivere lo stesso a dispetto del
 *                controllo il buco da cui nasce tutta questa spec;
 *   'fault'    → il server non risponde. Anche qui ci si ferma: non esiste più
 *                una seconda strada su cui posare la decisione, e dirlo ad alta
 *                voce è l'unica cosa onesta;
 *   'absent'   → nessun biglietto: non c'è un lavoro a cui riferire la consegna.
 */
/**
 * Il motivo di un rifiuto del server, per chi lo legge a schermo: il codice e,
 * se il server l'ha detta, la frase («malformed: critica vuota …»). Prima
 * arrivava il solo codice e «leggi il motivo» era un invito a leggere niente
 * (verifica del giro 4 su #561). PURA.
 */
/**
 * La riga di una consegna non registrata per un guasto. Con la frase del server il guasto è suo e dice cosa fare
 * (#2805: GitHub che non risponde non è «il server non risponde»). PURA.
 */
export function testoGuasto(cosa, sent) {
  const detail = String((sent && sent.detail) || '').trim();
  return detail ? `${cosa}: guasto che passa (${motivoRifiuto(sent)})` : `${cosa}: il server non risponde (${String((sent && sent.reason) || '')})`;
}

export function motivoRifiuto(r) {
  const reason = String((r && r.reason) || '');
  const detail = String((r && r.detail) || '').trim();
  const azzerata = testoVerificaAzzerata(r);
  return `${detail ? `${reason}: ${detail}` : reason}${azzerata ? `. ${azzerata}` : ''}`;
}

// I no che parlano del biglietto o dello stato vero, non della richiesta: un tetto o una forma no.
const NO_CHE_RISPONDONO = new Set(['branch_mismatch', 'illegal_transition', 'bad_ticket', 'dead_ticket', 'bad_passphrase', 'role_forbids', 'routines_off']);

/**
 * Cosa fa dispatch dopo la presa in carico (#2674): un no del server vuol dire che il ruolo non regge lo stato vero, e
 * non si consegna. L'eccezione è la ripresa di un lavoro in verifica (rossi del ramo, risposta di processo, ramo vecchio
 * sbloccato): lì `working` non si raggiunge per tabella, e la consegna in revisione il server la accetta. PURA.
 * Un no sul biglietto o sullo stato vero risponde anche dopo una richiesta forse arrivata (#2810.2): la presa ripetuta
 * non lo produce da sé (working → working passa, e il ramo legato è lo stesso). Vale anche per il no che il server porta
 * dentro l'esito perso della stessa presa partita prima senza esito (#2810.3).
 * @returns {{ azione: 'lavora', statoVero?: string } | { azione: 'ferma', messaggio: string }}
 */
export function esitoDellaPresa(presa, { branch = '', ripresa = false } = {}) {
  const no = noDellaPresa(presa);
  if (!no) return { azione: 'lavora' };
  const motivo = rigaPerGuasto(motivoRifiuto(no));
  if (no.reason === 'branch_mismatch') {
    return { azione: 'ferma', messaggio: `il server ha legato questo biglietto a un altro ramo e rifiuta la presa in carico su ${branch} (${motivo}): la consegna da qui verrebbe rifiutata, non si lavora` };
  }
  const daVerifica = /^(revision_capability|revision_security) → working$/.exec(String(no.detail || '').trim());
  if (ripresa && no.reason === 'illegal_transition' && daVerifica) return { azione: 'lavora', statoVero: daVerifica[1] };
  return { azione: 'ferma', messaggio: `il server rifiuta la presa in carico (${motivo}): il ruolo che dispatch consegnerebbe non regge lo stato vero del feedback, non si lavora` };
}

/** Il no che risponde alla presa: il rifiuto secco, o dopo una richiesta forse arrivata uno di NO_CHE_RISPONDONO. PURA. */
function noDellaPresa(presa) {
  if (!presa) return null;
  if (presa.outcome === 'refused') return presa;
  if (!presa.esitoIgnoto) return null;
  const no = presa.noDentro || (presa.ultimoNo ? presa : null);
  return no && NO_CHE_RISPONDONO.has(String(no.reason || '')) ? no : null;
}

export async function deliverToChannel(intent, data, { rifiutoAtteso = null } = {}) {
  const ticket = readRoutineTicket(ROOT);
  // Senza biglietto il server non viene nemmeno chiamato: dirlo con le parole
  // di un server giù ha già mandato un worker a diagnosticare per mezz'ora un
  // guasto di rete che non esisteva (25 agosto, verifica di #444).
  if (!ticket) {
    process.stderr.write('[dispatch] nessun biglietto trovato (né promemoria né --ticket): il server NON è stato chiamato\n');
    return { outcome: 'absent', reason: 'biglietto non trovato' };
  }
  try {
    const ch = await import('../routine-channel.mjs');
    const r = await ch.deliver(ticket, intent, data);
    // Esito ignoto e GitHub che non risponde al server: la riga dell'esito vale per ogni consegna, anche quelle di
    // stato; l'istruzione sola (#2806.1, #2809) la stampa per ultima chi esce con la consegna non registrata.
    const sospesa = ch.testoConsegnaSospesa(r);
    if (sospesa) {
      r.sospesa = sospesa;
      process.stderr.write(`[dispatch] ${rigaConsegnaSospesa(r)}\n`);
    } else if (r.outcome === 'fault') {
      process.stderr.write(`[dispatch] canale non raggiungibile (${r.reason}): la decisione NON è stata registrata\n`);
    } else if (r.outcome === 'refused' && !(rifiutoAtteso && rifiutoAtteso(r))) {
      process.stderr.write(`[dispatch] consegna RIFIUTATA dal server (${motivoRifiuto(r)}): non ripiego, la decisione non viene registrata\n`);
    }
    return r;
  } catch (e) {
    process.stderr.write(`[dispatch] canale non utilizzabile (${e?.message || e}): la decisione NON è stata registrata\n`);
    return { outcome: 'fault', reason: String(e?.message || e) };
  }
}

/** La riga d'esito di una consegna di dispatch rimasta senza esito o fermata da GitHub. PURA. */
export function rigaConsegnaSospesa(r) {
  return r && r.guastoGithub
    ? `${limiteDiGithub(r.reason) ? causaDelLimite(r) : 'GitHub non risponde al server'} (${motivoRifiuto(r)}): la decisione NON è stata registrata`
    : `esito ignoto (${motivoRifiuto(r) || 'nessuna risposta'}): la decisione può essere registrata o no`;
}

/** Come chiude la riga di un passaggio di stato chiesto da dispatch: avvenuto solo se il server l'ha registrato. PURA. */
export function esitoDelPassaggio(r, stato) {
  if (r && r.outcome === 'ok') return `→ ${stato}`;
  if (r && (r.esitoIgnoto || r.guastoGithub)) return `→ ${stato} non confermato: ${rigaConsegnaSospesa(r)}`;
  return `→ ${stato} NON registrato (${(r && motivoRifiuto(r)) || 'nessuna risposta'})`;
}

/**
 * La fermata di un lavoro il cui ramo non c'è più (`positionOnBranch` permanent): `design` col motivo `branch` e la
 * domanda per l'owner, che il server vuole da chi si ferma (#1790). La fermata slega il ramo sparito, così «riprendi»
 * riparte da capo come primo lavoro (#2960). PURA.
 */
export function fermataRamoSparito(bucket, messaggio) {
  const id = String((bucket && bucket.id) || '');
  const ramo = String((bucket && bucket.branch) || '');
  return {
    status: 'design', reason: 'branch',
    notes: "La lavorazione automatica non può proseguire: il lavoro già fatto su questa modifica non si trova più, quindi non c'è niente da cui ripartire.",
    domanda: {
      titolo: 'Il lavoro già fatto non si trova più',
      priorita: 'importante',
      contesto: 'Il lavoro su questa richiesta era stato salvato, ma adesso non si trova più: la lavorazione automatica non ha niente da cui ripartire.',
      problema: 'Si può rifare il lavoro da capo, oppure lasciar perdere la richiesta. Scegli quale strada prendere.',
      opzioni: [
        { testo: 'Rifarlo da capo', pro: 'La richiesta arriva comunque agli utenti.', contro: 'Si paga di nuovo il lavoro già fatto una volta.', azione: { tipo: 'riprendi', feedbackId: id } },
        { testo: 'Archiviarlo', pro: 'Non costa altro lavoro.', contro: 'La richiesta non arriva agli utenti; si può ripristinare dagli archiviati.', azione: { tipo: 'archivia', feedbackId: id } },
      ],
      consiglio: { opzione: 0, perche: 'La richiesta era già stata giudicata da fare: rifarla costa un primo lavoro e la porta agli utenti.' },
      collegamenti: [{ tipo: 'feedback', id }],
      notePerAgenti: `dispatch non trova il ramo ${ramo || '(nessuno)'}: ${String(messaggio || '').slice(0, 600)}. `
        + 'Un ramo mai spinto lo slega da sé il server alla presa del lavoro (#2960); qui arriva un ramo sparito dopo delle spinte, '
        + 'o uno che il server non ha potuto controllare. Alla fermata il server toglie il ramo dal feedback e lo tiene in ramoSlegato: '
        + 'con «riprendi» il lavoro riparte da main come primo lavoro, che dice la ripartenza persa (#2516).',
    },
  };
}

/**
 * Il halt dopo la fermata del ramo sparito: registrata non è un guasto (il lavoro aspetta l'owner); non registrata lo è,
 * e il perché del rifiuto entra nel messaggio del guasto, che arriva al feedback e al manutentore (#2960). PURA.
 */
export function haltDelRamoSparito(esito, messaggio) {
  const riga = `${messaggio} ${esitoDelPassaggio(esito, 'design')}`;
  return esito && esito.outcome === 'ok'
    ? { kind: HALT_RAMO_PERSO, message: String(messaggio), riga }
    : { kind: 'permanent', message: rigaPerGuasto(riga, 480), riga };
}

/** Una consegna di `--record-*` non registrata per un guasto, con l'istruzione sola dei casi che ce l'hanno. PURA. */
export function consegnaNonRegistrata(cosa, sent) {
  return { rejected: true, serverDown: true, message: testoGuasto(cosa, sent), sospesa: (sent && sent.sospesa) || '' };
}

/**
 * C — ogni scrittura nella macchina a stati RICALCOLA l'identità della directory
 * e rifiuta la transizione se non corrisponde al branch assegnato. Non chiede
 * all'istanza dove si trova: lo guarda.
 *
 * Un rifiuto lascia il feedback dov'era (nessuna scrittura di stato, nessuno
 * status accodato) e lo fa ripescare al giro dopo. Ma un ambiente che produce
 * disallineamenti a ripetizione non deve girare a vuoto all'infinito: al terzo
 * rifiuto il feedback va in `design`, come per i reset `working`→`todo`.
 *
 * La regola vive in `guardTransition` (branch-integrity.mjs), che è anche la
 * versione coperta dagli unit test: qui si attacca solo la consegna al canale.
 *
 * @returns {{ok:true, state:object|null}|{ok:false, message:string}}
 */
function guardIdentity(id) {
  return guardTransition(ROOT, id, {
    escalate: () => {
      deliverToChannel('status', { status: 'design', reason: 'loop', notes: escalationNote() })
        .catch(() => { /* se il server non risponde il feedback resta dov'è: lo ripesca il giro dopo */ });
    },
    clear: () => clearState(id),
  });
}

/**
 * Una transizione ACCETTATA lascia un punto fermo: l'identità del contenuto in
 * quel momento. È il valore a cui D riporta il branch dopo un'interruzione.
 * Rilascia anche l'identità attesa: dopo la consegna non c'è più niente da
 * proteggere su questo branch.
 */
function sealTransition(state, by) {
  const sealed = clearRejects(withCheckpoint(state, headSha(ROOT), by));
  writeState(sealed);
  clearExpectation(ROOT);
  return sealed;
}

/**
 * La critica del verificatore, registrata sul server (feedback #561).
 *
 * Il testo si legge col formato dei livelli (`[2i] …`, una riga per rilievo,
 * `[1?]` = chiede una decisione dell'owner; le righe prima del primo rilievo
 * sono il riassunto). Al server arrivano i rilievi STRUTTURATI, il riassunto,
 * la critica intera e il commit su cui è stata fatta la prova: il pass vale
 * per quel commit. L'ESITO lo calcola il server e torna nella risposta, che
 * si stampa intera e resta in un file della consegna (lib/risposta-critica.mjs).
 */
export async function recordVerifier(id, testoScritto, domande = []) {
  const guard = guardIdentity(id);
  if (!guard.ok) return { rejected: true, rebase: !!guard.rebase, altrove: !!guard.altrove && !guard.escalated, message: guard.message };
  // Prima dei controlli sulla cartella: chi ha perso la risposta sta già correggendo.
  const persa = rinvioInSospeso(guard.state, testoScritto);
  if (persa) return rimandaCritica(guard.state, persa, domande);
  const avvio = avvioDellaCritica(guard.state);
  // Chi verifica e cambia prove dei giri passati lo dichiara in una riga sua: la consegna non lo controlla (#1553).
  const critiqueText = conGiriPassati(rigaGiriPassati(proveDeiGiriPassatiCambiate(avvio, ROOT)), testoScritto);
  // Un livello fra parentesi quadre che non apre una riga («Rilievo [2]: …»)
  // non è un rilievo, e mandarlo così faceva passare un [2] in silenzio: si
  // ferma qui, prima del server, con la riga da sistemare.
  const brutte = typeof VERIFIER_ROUND.testoRilieviNonRiconosciuti === 'function' ? VERIFIER_ROUND.testoRilieviNonRiconosciuti(critiqueText) : '';
  if (brutte) {
    // Un rifiuto di FORMATO, non della guardia d'identità: il testo di quella
    // («la directory non corrisponde al branch») mandava il verificatore a
    // controllare ramo e cartella invece della riga (verifica del giro 4).
    return { rejected: true, formatRejected: true, message: `critica non registrata: ${brutte}` };
  }
  // Stesso tetto del server, detto QUI prima del viaggio e col numero: mai un
  // taglio silenzioso (CLAUDE.md § Limiti).
  const troppo = criticaTroppoLunga(critiqueText);
  if (troppo) return { rejected: true, formatRejected: true, message: `critica non registrata: ${troppo}` };
  // Il pass vale per il commit dichiarato qui sotto. Se nella directory ci sono
  // file non registrati (di solito le spec temporanee della verifica), il
  // salvataggio automatico li committerà DOPO la registrazione, la punta si
  // sposterà e il cancello dirà «la verifica vale per un altro commit» (#256:
  // le spec tolte tredici secondi dopo il pass, e il lavoro fermo due giorni).
  // Si rifiuta PRIMA, con l'elenco: si pulisce e si riprova.
  const stato = statoDirectory(ROOT);
  if (!stato.ok) {
    return { rejected: true, formatRejected: true, message: statoIllegibileText(stato.motivo) };
  }
  if (stato.lines.length) {
    return { rejected: true, formatRejected: true, message: dirtyTreeText(stato.lines) };
  }
  const gemello = ramoGemello(guard.state?.branch);
  const sporcoServer = testoServerSporco(gemello, 'la critica vale per i commit');
  if (sporcoServer) return { rejected: true, formatRejected: true, message: `critica non registrata: ${sporcoServer}` };
  const senzaLettura = letturaMancante(ROOT, headSha(ROOT));
  if (senzaLettura) return { rejected: true, nonSpedito: true, message: senzaLettura };
  // Il verdetto della lettura sul manutentore, in forma chiusa: il server lo tiene per l4 e l5 (#3251).
  const lettura = leggiRichiesta(ROOT, { ramo: ramoCorrente(ROOT) }) ? letturaPerIlServer(leggiRicevuta(ROOT)) : null;
  if (avvio) {
    const fermo = codiceCambiatoDallAvvio(avvio, ROOT);
    if (fermo.cambiati.length) return { rejected: true, formatRejected: true, message: testoCodiceCambiato(fermo.cambiati, avvio) };
  }
  const parsed = VERIFIER_ROUND.parseFindings(critiqueText);
  const conDomande = rilieviConDomanda(parsed.findings, domande);
  if (!conDomande.ok) return { rejected: true, formatRejected: true, message: `critica non registrata: ${conDomande.errore}` };
  // La pulizia che non dipende dall'esito esce col commit della critica (#1555; il perché: routines/roles/_critica-e-livelli.md).
  const scritte = avvio ? proveScritteDa(avvio, ROOT) : [];
  const primaDelVerdetto = scritte.length ? proveDaToglierePrimaDelVerdetto(scritte, conDomande.findings, testiDelleProve(scritte, ROOT)) : [];
  if (primaDelVerdetto.length) return { rejected: true, formatRejected: true, message: testoProvePrimaDelVerdetto(primaDelVerdetto, conDomande.findings) };
  const base = { ...defaultState(id, ''), ...(guard.state || {}), id };

  // PRIMA il server, POI lo stato locale. L'ordine non è un dettaglio: lo stato
  // locale finisce su git, e se lo si scrivesse prima, una critica RIFIUTATA
  // lascerebbe scritto "verificato" da una parte e niente dall'altra — con i
  // due cammini che divergono nella direzione più permissiva, che è
  // esattamente quella da cui questa spec viene a togliere l'autorità.
  // Il testo parte con gli a capo veri (una barra-n scritta come a capo vale
  // come a capo): è quello che il server conserva per il verificatore dopo.
  const critiqueNorm = typeof VERIFIER_ROUND.normalizeCritique === 'function' ? VERIFIER_ROUND.normalizeCritique(critiqueText) : String(critiqueText || '');
  // Il commit PROVATO: va al server col verdetto e resta scritto nello stato
  // locale accanto all'esito. Uno solo, letto una volta: leggerlo due volte
  // vorrebbe dire poter mandare al server uno sha e scriverne un altro qui.
  const shaProvato = headSha(ROOT) || '';
  const sent = await deliverToChannel('verdict', {
    // Ogni rilievo col «?» porta la sua domanda (#1790): il server la adotta com'è, e non ne compone.
    findings: conDomande.findings,
    summary: parsed.summary,
    // Intero, non tosato: il server legge i rilievi dal TESTO e li confronta
    // con l'elenco (verifica del giro 6 su #561); un testo mozzato a 4000
    // caratteri perdeva i rilievi in coda e la consegna veniva respinta come
    // «elenco che non combacia». Tosa lui, per la storia, dopo aver letto.
    critique: critiqueNorm.trim(),
    branch: base.branch || '',
    sha: shaProvato,
    ...(lettura ? { lettura } : {}),
  });
  if (sent.outcome === 'refused') {
    return { rejected: true, fromChannel: true, message: `critica non accettata (${motivoRifiuto(sent)})` };
  }
  if (sent.outcome === 'absent') {
    // Biglietto introvabile ≠ server giù: sono due frasi diverse perché sono
    // due rimedi diversi (ripassare il biglietto vs fermarsi).
    return { rejected: true, ticketMissing: true, message: 'critica non registrata: nessun biglietto trovato' };
  }

  if (sent.outcome !== 'ok') {
    // Il server non risponde. Non c'è più una seconda strada su cui posare la
    // critica: dirlo è l'unica cosa onesta, perché una critica che nessuno ha
    // registrato ma che il ramo dà per data è peggio di una mancante.
    return consegnaNonRegistrata('critica non registrata', sent);
  }
  const reply = numeraRisposta(sent.reply && typeof sent.reply === 'object' ? sent.reply : {}, parsed.findings);
  // Un «ok» senza esito non è un pass: l'esito lo calcola il server, e se non
  // l'ha detto nessuno l'ha calcolato. Darlo per superato stampava «rilascia
  // il biglietto» anche con un rilievo di livello 2 nella critica (verifica
  // del giro 3 su questo lavoro).
  const outcome = VERIFIER_OUTCOMES.includes(reply.outcome) ? reply.outcome : 'non comunicato';
  const next = applyVerifierVerdict(base, outcome, critiqueText, shaProvato);
  next.id = id;
  // I rilievi messi da parte su QUESTO commit, col loro posto nella critica: la pulizia toglie solo le loro prove.
  const daParte = messiDaParte(reply.phase2 ? reply.phase2.derived : reply.derived, reply.phase2 && reply.phase2.findings);
  next.messiDaParteGiro = outcome === 'fix'
    ? { sha: shaProvato, n: daParte.reduce((k, d) => k + d.rilievi.length, 0), numeri: daParte.flatMap((d) => d.rilievi.map((f) => f.n)).filter(Number.isInteger), avvio: avvio || '' }
    : null;
  next.criticaNelGiro = true;
  // Un server che non lo dice: le prove rimaste si rilanciano alla consegna, nel dubbio.
  next.unaVerificaSola = reply.phase2 ? reply.phase2.unaVerificaSola : undefined;
  next.verifierShaServer = (gemello && gemello.sha) || '';
  sealTransition(next, `verifier:${outcome}`);
  next.reply = reply;
  // Con una risposta dell'owner arrivata intanto un'altra verifica c'è, e le rilancia (#1577.1).
  if (outcome === 'pass' && reply.rispostaArrivata !== true) next.proveDelGiro = togliProveDi(base.num);
  return next;
}

/** Le prove del giro escono quando nessuna verifica le rilancia più: dopo un pass, o una correzione che va al controllo di sicurezza. */
const togliProveDi = (num) => togliProveDelGiro({
  root: ROOT, cartella: num ? `${PROVE_GIRO}${String(num).replace(/^#/, '')}` : '', principale: riferimentoPrincipale(ROOT),
});

/** Il ramo gemello nel clone del server (statoRamoServer), null se non c'è: una correzione può stare solo lì. */
const ramoGemello = (ramo) => statoRamoServer(ramo, { cartellaServer: cartellaDelServer(ROOT) });

/**
 * La fase 2 persa per strada: si rimanda la critica com'era registrata, col suo commit, senza i controlli sulla cartella,
 * che intanto porta la correzione. Lo stato locale non si riscrive: rifarlo sposterebbe la base della consegna.
 */
async function rimandaCritica(state, { critica, sha }, domande) {
  const parsed = VERIFIER_ROUND.parseFindings(critica);
  const conDomande = rilieviConDomanda(parsed.findings, domande);
  if (!conDomande.ok) return { rejected: true, formatRejected: true, message: `critica non registrata: ${conDomande.errore}` };
  const sent = await deliverToChannel('verdict', {
    findings: conDomande.findings, summary: parsed.summary, critique: critica, branch: state.branch || '', sha,
  });
  if (sent.outcome === 'refused') return { rejected: true, fromChannel: true, message: `critica non accettata (${motivoRifiuto(sent)})` };
  if (sent.outcome === 'absent') return { rejected: true, ticketMissing: true, message: 'critica non registrata: nessun biglietto trovato' };
  if (sent.outcome !== 'ok') return consegnaNonRegistrata('critica non registrata', sent);
  return { ...state, reply: numeraRisposta(sent.reply && typeof sent.reply === 'object' ? sent.reply : {}, parsed.findings) };
}

/**
 * La lettura del diff che il server ha chiesto prima di aprire una decisione sul manutentore (#3251, ambito `lettura`):
 * niente critica, solo il verdetto in forma chiusa sul commit letto. Il seguito lo decide il server.
 */
export async function recordLettura(id) {
  const guard = guardIdentity(id);
  if (!guard.ok) return { rejected: true, message: guard.message };
  const stato = statoDirectory(ROOT);
  if (!stato.ok) return { rejected: true, formatRejected: true, message: statoIllegibileText(stato.motivo) };
  if (stato.lines.length) return { rejected: true, formatRejected: true, message: dirtyTreeText(stato.lines) };
  const ramo = ramoCorrente(ROOT);
  if (!leggiRichiesta(ROOT, { ramo })) {
    return { rejected: true, nonSpedito: true, message: 'lettura non registrata: la richiesta per la lettura non c\'è (la scrive dispatch quando il server chiede l\'ambito «lettura»): è un guasto, dichiaralo nel rilascio' };
  }
  const head = headSha(ROOT) || '';
  const manca = letturaMancante(ROOT, head, { ramo });
  if (manca) return { rejected: true, nonSpedito: true, message: manca.replace(/^critica non registrata/, 'lettura non registrata') };
  const sent = await deliverToChannel('verdict', { soloLettura: true, lettura: letturaPerIlServer(leggiRicevuta(ROOT)), sha: head, branch: ramo });
  if (sent.outcome === 'refused') return { rejected: true, fromChannel: true, message: `lettura non accettata (${motivoRifiuto(sent)})` };
  if (sent.outcome === 'absent') return { rejected: true, ticketMissing: true, message: 'lettura non registrata: nessun biglietto trovato' };
  if (sent.outcome !== 'ok') return consegnaNonRegistrata('lettura non registrata', sent);
  sealTransition({ ...defaultState(id, ''), ...(guard.state || {}), id }, 'verifier:lettura');
  return { reply: sent.reply && typeof sent.reply === 'object' ? sent.reply : {} };
}

/**
 * La risposta del server alla critica, come si stampa a schermo. PURA.
 * Quando c'è da correggere stampa i rilievi, quelli messi da parte, i bilanci
 * residui e la coda che arriva dal server; senza, l'esito e basta.
 */
// I file che il salvataggio automatico committerebbe DOPO la registrazione
// della critica, e il rifiuto con l'elenco: stanno in lib/dirty-tree.mjs,
// perché la stessa regola vale sulla strada locale (verify-local critica).
// Ri-esportati da qui per chi li importava da dispatch.
export { dirtyTreeLines, dirtyTreeText, statoDirectory, statoIllegibileText };

// Il testo della fase 2 lo scrive l'owner e può non nominarla: la regola che
// ferma la dice lo strumento, o chi corregge non la scopre mai.
export const FERMA_NOTE = [
  'Se un rilievo non si può correggere senza una decisione dell\'owner (l\'elenco chiuso di',
  'SPEC-DOMANDE § 3.1), scrivi la domanda in JSON (titolo, almeno due opzioni con pro e contro, consiglio) e consegna',
  'quello che hai fatto:',
  '  node scripts/dispatch.mjs --record-fixed <id> "<report>" --domanda <file.json>',
  'Una domanda che blocca FERMA il lavoro: non torna in verifica, aspetta l\'owner, e riprende da lì quando ha',
  'risposto. Senza domanda il lavoro prosegue da sé. Un difetto non è una domanda.',
].join('\n');

// Il testo della fase 2 sta sul server e può non nominarla: senza, chi trova una prova sbagliata resta fermo (#1553).
export const CONTESTA_NOTE = [
  'Se una prova del giro controlla la cosa sbagliata e non la porta del rilievo, non toglierla e non cambiarla: lasciala',
  `com'era e contestala alla consegna con ${USO_CONTESTA} (ripetibile, solo per le prove della cartella del giro`,
  'di questo feedback). Non ferma la consegna, che però torna sempre in verifica: la giudica chi verifica dopo, e se la porta',
  'era ancora aperta torna rilievo.',
].join('\n');

// Un 2 col «?» da correggere: la regola la dice lo strumento, perché il testo della fase 2 può essere dell'owner.
export const DECISIONE_IN_CORREZIONE_NOTE = [
  'I rilievi col «?» nell\'elenco da correggere chiedono una decisione dell\'owner che non ferma il lavoro:',
  'applica l\'opzione che il verificatore consiglia nel testo del rilievo. La domanda è già nel suo feedback',
  'derivato, qui sotto: se l\'owner sceglie diversamente, sarà quel feedback a cambiare il codice già fuso.',
].join('\n');

/**
 * I feedback derivati aperti dal server per questo giro, uno per feedback: il
 * numero, la priorità, il tipo del gruppo (derivedGroups) e i rilievi che
 * contiene. Il server manda un rilievo per voce, e quelli di un feedback
 * accorpato portano lo stesso numero; qui si rimettono insieme. Accetta anche
 * voci già raggruppate (`findings`) e la forma di un server vecchio (un
 * oggetto solo, col numero). PURA.
 */
export function derivatiAperti(derived) {
  const list = Array.isArray(derived) ? derived : (derived && derived.num ? [derived] : []);
  const voci = [];
  const perNumero = new Map();
  for (const f of list) {
    if (!f || typeof f !== 'object') continue;
    const rilievi = Array.isArray(f.findings) ? f.findings.filter((x) => x && typeof x === 'object') : [f];
    const num = String(f.num || '').trim();
    // Un esterno nasce senza livello né priorità (#2339): Number(null) varrebbe 0, una priorità inventata.
    const numero = (v) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
    const priorita = numero(f.priority) ?? numero(f.level);
    const gia = num ? perNumero.get(num) : null;
    // Aperto da un tentativo prima della stessa critica (#2814): il server lo ritrova, non lo riapre.
    const giaNato = rilievi.length > 0 && rilievi.every((x) => x.giaNato === true);
    if (gia) {
      gia.rilievi.push(...rilievi);
      if (priorita != null && (gia.priority == null || priorita > gia.priority)) gia.priority = priorita;
      if (!giaNato) gia.giaNato = false;
      continue;
    }
    const primo = rilievi[0] || {};
    const tipo = ['esterno', 'decisione', 'rimasti'].includes(f.tipo) ? f.tipo
      : primo.sede === 'e' ? 'esterno' : primo.decision === true ? 'decisione' : 'rimasti';
    const voce = { rilievi, num, priority: priorita, tipo, esterno: tipo === 'esterno', frase: frase(primo), giaNato };
    voci.push(voce);
    if (num) perNumero.set(num, voce);
  }
  return voci;
}

/** I derivati del giro coi soli rilievi davvero messi da parte: la regola è rilieviMessiDaParte (lib/prove-tolte.mjs). PURA. */
export function messiDaParte(derived, fix) {
  return derivatiAperti(derived)
    .map((d) => ({ ...d, rilievi: rilieviMessiDaParte(d.rilievi, fix) }))
    .filter((d) => d.rilievi.length);
}

function frase(f) {
  return VERIFIER_ROUND.primaFrase ? VERIFIER_ROUND.primaFrase(f && f.text) : String((f && f.text) || '').split('\n')[0];
}

function derivatiRighe(list) {
  if (!list.length) return '  (nessuno)';
  return list.map((d) => {
    const gruppo = { tipo: d.tipo, priority: d.priority, decision: d.rilievi.some((f) => f.decision === true), findings: d.rilievi };
    const etichetta = d.priority != null ? `, priorità ${d.priority}, ${VERIFIER_ROUND.groupLabel(gruppo)}`
      : d.esterno ? `, ${VERIFIER_ROUND.groupLabel(gruppo)}, senza livello: lo classifica chi classifica ogni feedback` : '';
    const dove = `feedback ${d.num || '(numero non comunicato)'}${etichetta}${d.giaNato ? ', già aperto da un tentativo precedente di questa critica: non ne è nato un altro' : ''}`;
    const conTesto = d.rilievi.filter((f) => f.text);
    return conTesto.length ? `${conTesto.map((f) => rigaNumerata(f, VERIFIER_ROUND.formatFinding)).join('\n')}\n  → ${dove}` : `- ${dove}`;
  }).join('\n');
}

/**
 * La risposta del server coi rilievi numerati come nella critica mandata (`n`, da 1): il server li rimanda col
 * testo, e il numero è quello che le prove del giro portano nel nome. PURA.
 */
export function numeraRisposta(reply, critica) {
  const r = { ...(reply || {}) };
  const numera = (l) => (Array.isArray(l) ? numeraRilievi(critica, l) : l);
  if (r.phase2 && typeof r.phase2 === 'object') r.phase2 = { ...r.phase2, findings: numera(r.phase2.findings), derived: numera(r.phase2.derived) };
  for (const k of ['derived', 'blocking', 'sospesi']) if (Array.isArray(r[k])) r[k] = numera(r[k]);
  return r;
}

/** La riga che dice dove sta la risposta intera; un file non scritto si dice, la stampa resta. */
export function rispostaSuFile(scrivi) {
  try {
    return `\n(La risposta intera è anche nel file ${scrivi()}: rileggila da lì, non si ristampa.)`;
  } catch (e) {
    return `\n(Non ho potuto salvare la risposta in un file: ${e.message}. Vale quella stampata qui sopra.)`;
  }
}

export function verifierReplyText(reply, id = '<id>', proveDelGiro = null) {
  const r = reply && typeof reply === 'object' ? reply : {};
  const fmt = (list) => (Array.isArray(list) && list.length ? list.map((f) => rigaNumerata(f, VERIFIER_ROUND.formatFinding)).join('\n') : '  (nessuno)');
  const b = (r.phase2 && r.phase2.budgets) || r.budgets;
  // I bilanci come li manda il server, nell'ordine dei livelli: uno che il
  // server non manda (un server vecchio) non si inventa.
  const capKeys = Array.isArray(VERIFIER_ROUND.CAP_KEYS) ? VERIFIER_ROUND.CAP_KEYS : ['cap3', 'cap2', 'cap1'];
  const budgets = b && typeof b === 'object'
    ? capKeys.map((k) => (b[k] ? `${k}: ${b[k].left} giri residui su ${b[k].cap}` : null)).filter(Boolean).join(' · ')
    : '';
  const derivati = derivatiAperti(r.phase2 ? r.phase2.derived : r.derived);
  // La domanda con «blocca»: false (#1577) non ferma il giro: va detto, o chi verifica crede di aspettare l'owner.
  const provvRiga = typeof r.domandaProvvisoria === 'string' && r.domandaProvvisoria
    ? `La domanda ${r.domandaProvvisoria} non ferma il lavoro: vale la consigliata finché l'owner non risponde.` : null;
  // I 2 interni messi da parte non fermano il lavoro: il server li ha già messi nel feedback dei rimasti.
  const dueRiga = VERIFIER_ROUND.dueDaParteRiga(derivati.filter((d) => d.tipo === 'rimasti').flatMap((d) => d.rilievi)) || null;
  // Un rilievo diventato un feedback suo non lascia una prova rossa nel ramo:
  // il testo vive nel feedback, e la cartella del giro si svuota invece di
  // crescere. Le righe sono pronte da spuntare, col numero di ciascuno.
  // Quelle dei rilievi che escono in ogni esito sono già uscite prima della critica (#1555): qui restano le altre.
  const daParte = messiDaParte(r.phase2 ? r.phase2.derived : r.derived, r.phase2 && r.phase2.findings);
  const daTogliere = daParte.flatMap((d) => d.rilievi.filter((f) => !esceInOgniEsito(f)).map((f) => `  · ${Number.isInteger(f.n) ? `le prove con r${f.n} nel nome` : 'nessuna prova (il rilievo non si ritrova nella critica)'}, per ${d.num || '(numero non comunicato)'}: ${frase(f)}`)).join('\n');
  if (r.outcome === 'fix' && r.phase2) {
    const conDomanda = Array.isArray(r.phase2.findings) && r.phase2.findings.some((f) => f && f.decision === true);
    return [
      '══ RISPOSTA DEL SERVER: c\'è da correggere ══',
      provvRiga,
      'Rilievi interni da correggere in questo giro (con la loro famiglia: le altre porte della stessa causa):',
      fmt(r.phase2.findings),
      conDomanda ? DECISIONE_IN_CORREZIONE_NOTE : null,
      'Feedback derivati aperti dal server (esterni e messi da parte: non li correggi tu; una domanda su un rilievo che correggi ha qui il suo feedback):',
      derivatiRighe(derivati),
      daTogliere ? 'Prove del giro da TOGLIERE adesso, PRIMA di ogni correzione, in un commit che toglie solo queste (quelle degli esterni e delle domande sono già uscite col commit della critica). Una prova che porta anche il numero di un rilievo da correggere resta: le si toglie solo il caso di questi, e il suo caso resta rosso (la registrazione la rilancia, e anche quelle che usano un aiuto a cui hai tolto righe).' : null,
      daTogliere || null,
      daTogliere ? `  Se ne hai tolte, poi \`git add -A && git commit -m "pulizia del giro"\` e \`node scripts/dispatch.mjs --record-pulizia ${id}\`: da quel commit parte il confronto della consegna.` : null,
      'Una prova del giro ancora rossa non si toglie e non si cambia mai: la consegna la rilancia com\'era e si ferma. Si toglie solo verde, se la prova durevole che la sostituisce c\'è; se no resta, ed esce da sé quando il lavoro passa.',
      CONTESTA_NOTE,
      ROSSO_ATTESO_CHIUSO,
      dueRiga,
      budgets ? `Bilanci: ${budgets}` : null,
      '',
      String(r.phase2.instructions || ''),
      '',
      FERMA_NOTE,
      '',
      'A giro chiuso, rilascia il biglietto.',
    ].filter((l) => l !== null).join('\n');
  }
  if (r.outcome === 'stop') {
    // Fermo per la domanda allegata, o per un rilievo che decide l'owner:
    // in tutti e due i casi i rilievi non bloccanti restano davanti a chi riprende.
    const perSegnalazione = r.motivo === 'segnalazione' || r.motivo === 'domanda';
    const sospesi = Array.isArray(r.sospesi) ? r.sospesi : [];
    return [
      '══ RISPOSTA DEL SERVER: il lavoro si ferma ══',
      provvRiga,
      perSegnalazione
        ? 'La domanda è consegnata all\'owner: il lavoro aspetta la sua risposta, poi riprende da qui.'
        : VERIFIER_ROUND.RILIEVI_CHE_FERMANO,
      perSegnalazione ? null : fmt(r.blocking),
      // Il destinatario lo calcola il server (destinatarioDelFermo, #2339): qui si dice a chi è andata la domanda.
      !perSegnalazione && Array.isArray(r.blocking) && r.blocking.some((f) => f && f.destinatario === 'manutentore')
        ? 'La scelta difficile da disfare va al manutentore: risponde lui con una nota, o la porta all\'owner.' : null,
      sospesi.length ? `Rilievi interni che restano davanti a chi riprende dopo la risposta:\n${fmt(sospesi)}` : null,
      derivati.length ? `Feedback derivati aperti dal server (esterni: escono comunque):\n${derivatiRighe(derivati)}` : null,
      budgets ? `Bilanci: ${budgets}` : null,
      'Non c\'è niente da correggere adesso: rilascia il biglietto.',
    ].filter((l) => l !== null).join('\n');
  }
  if (r.outcome === 'pass') {
    return [
      '══ RISPOSTA DEL SERVER: verifica superata ══',
      provvRiga,
      derivati.length ? `Rilievi non corretti, diventati feedback derivati (esterni e domande uno per rilievo, gli altri insieme nel feedback dei rimasti):\n${derivatiRighe(derivati)}` : 'Nessun rilievo da mettere da parte.',
      dueRiga,
      budgets ? `Bilanci: ${budgets}` : null,
      // Il commit che le toglie lo spedisce il rilascio, che registra la punta (#1555, #2021).
      testoProveUscite(proveDelGiro),
      r.rispostaArrivata === true ? `${RISPOSTA_ARRIVATA} Rilascia il biglietto.`
        : 'Il lavoro prosegue verso il controllo di sicurezza, o la fusione se non gli serve: rilascia il biglietto.',
    ].filter((l) => l !== null).join('\n');
  }
  // Il server ha accettato la critica ma non ha detto l'esito: non è un pass,
  // e non lo si inventa qui.
  return [
    '══ RISPOSTA DEL SERVER: critica registrata, esito non comunicato ══',
    'Il server ha accettato la critica ma non ha detto se il lavoro passa, si corregge o si ferma (server vecchio?).',
    'L\'esito vero sta in dashboard, nella chat del feedback: leggilo lì prima di rilasciare il biglietto.',
  ].join('\n');
}
/** L'owner ha risposto mentre si lavorava (#1577.1): dirlo, o chi rilascia crede il lavoro andato avanti. */
export const RISPOSTA_ARRIVATA = 'Mentre lavoravi l\'owner ha risposto a una domanda: il lavoro torna in verifica con la sua risposta.';
/**
 * Cosa si stampa a consegna accettata: il lavoro si è fermato, torna in
 * verifica o va al controllo di sicurezza. `conDomanda` = la consegna portava una domanda (o il
 * vecchio --ferma), quindi DOVEVA fermarsi. PURA.
 */
export function fixedReplyText(id, reply, conDomanda = false, proveDelGiro = null) {
  const fermato = reply && reply.outcome === 'stop';
  if (fermato) return `stato ${id}: lavoro FERMATO, in attesa dell'owner (la domanda è consegnata). Rilascia il biglietto.`;
  if (reply && reply.chiuso) return `stato ${id}: consegnato; il lavoro non porta più niente su main e il server l'ha chiuso. Rilascia il biglietto.`;
  if (reply && reply.rispostaArrivata === true) return `stato ${id}: consegnato. ${RISPOSTA_ARRIVATA}`;
  // Lavoro visibile o nascosto (#4245): la verifica era una sola, e lo decide il server sulla classe ricalcolata.
  if (reply && reply.controlloUnico) {
    const domanda = reply.outcome === 'provvisoria' ? ` La domanda ${reply.domanda || ''} non ferma il lavoro: vale la consigliata finché l'owner non risponde.`
      : conDomanda ? ' ATTENZIONE: la consegna portava una domanda ma il server non ha fermato il lavoro; la domanda è consegnata lo stesso.' : '';
    return [`stato ${id}: consegnato, va avanti senza un'altra verifica: al controllo di sicurezza, o alla fusione se non gli serve.${domanda}`, testoProveUscite(proveDelGiro)].filter(Boolean).join('\n');
  }
  // «blocca»: false (#1577): la domanda è aperta e la correzione va in verifica con la consigliata.
  if (reply && reply.outcome === 'provvisoria') return `stato ${id}: consegnato, torna in coda per la verifica. La domanda ${reply.domanda || ''} non ferma il lavoro: vale la consigliata finché l'owner non risponde.`;
  // Un server che non ferma su una domanda che blocca rimette in coda: dirlo, o chi ha chiesto crede di essersi fermato.
  if (conDomanda) return `stato ${id}: ATTENZIONE, la consegna portava una domanda ma il server non ha fermato il lavoro: è tornato in coda per la verifica. La domanda è consegnata lo stesso.`;
  // Dopo un riallineamento decide il server, non la riga stampata prima della consegna: si dice la sua decisione.
  if (reply && reply.giro === 'nessuno') return `stato ${id}: consegnato; il server non chiede un giro nuovo di verifica, il lavoro passa al controllo di sicurezza o alla fusione`;
  if (reply && reply.giro === 'pieno') return `stato ${id}: consegnato; il server chiede la verifica del riallineamento, torna in coda per la verifica`;
  return `stato ${id}: consegnato, torna in coda per la verifica`;
}
export async function recordFixed(id, scritto = '', frase = '', ferma = false, domanda = null, motivo = null, cartellaProva = '', consegna = null, contestate = [], riverifica = false) {
  let report = scritto;
  const guard = guardIdentity(id);
  if (!guard.ok) return { rejected: true, rebase: !!guard.rebase, altrove: !!guard.altrove && !guard.escalated, message: guard.message };
  const lungo = reportTroppoLungo(report);
  if (lungo) return { rejected: true, formatRejected: true, message: `consegna non registrata: ${lungo}` };
  // La consegna vale per un commit, come la critica (stessa regola, stessa
  // fonte: lib/dirty-tree.mjs). Con modifiche non salvate il server segnerebbe
  // «corretto» su una correzione che non sta in nessun commit, e la verifica
  // dopo proverebbe il ramo senza di essa: un giro sprecato. In locale
  // «verify-local.mjs corretto» la respinge già; qui si respinge allo stesso
  // modo, PRIMA del server e con l'elenco.
  const stato = statoDirectory(ROOT);
  if (!stato.ok) {
    return { rejected: true, formatRejected: true, message: statoIllegibileText(stato.motivo, 'consegna') };
  }
  if (stato.lines.length) {
    return { rejected: true, formatRejected: true, message: dirtyTreeText(stato.lines, 'consegna') };
  }
  const gemello = ramoGemello(guard.state?.branch);
  const sporcoServer = testoServerSporco(gemello, 'la consegna vale per i commit');
  if (sporcoServer) return { rejected: true, formatRejected: true, message: `consegna non registrata: ${sporcoServer}` };
  // Stessa guardia di «verify-local.mjs corretto»: una prova del giro cancellata ancora rossa è
  // una porta aperta che la verifica dopo non rilancerebbe più (#679).
  const shaCritica = String(guard.state?.verifierSha || '');
  // Dopo un «pass» la pulizia non si registra: senza questa base il riallineamento rilancia le prove dei
  // rilievi diventati feedback, rosse per costruzione, e non si consegna mai (#880).
  const puliziaPass = guard.state?.verifierVerdict === 'pass' ? puliziaDelPass(shaCritica, guard.state?.checkpoints, ROOT) : '';
  const baseTolte = baseDelConfronto(shaCritica, guard.state?.puliziaSha || puliziaPass, ROOT);
  if (puliziaPass && baseTolte === puliziaPass) {
    process.stderr.write(`Dopo la verifica superata le prove del giro tolte in ${puliziaPass.slice(0, 8)} sono la pulizia: il confronto parte da lì.\n`);
  }
  const contese = Array.isArray(contestate) ? contestate : [];
  if (contese.length && !baseTolte) {
    return { rejected: true, formatRejected: true, message: `consegna non registrata: ${USO_CONTESTA} vale per chi corregge dopo una critica, e qui nessuna critica è registrata.` };
  }
  const num = String(guard.state?.num || '');
  if (baseTolte && (baseTolte !== headSha(ROOT) || contese.length)) {
    const md = guard.state?.messiDaParteGiro && guard.state.messiDaParteGiro.sha === shaCritica ? guard.state.messiDaParteGiro : null;
    const tolte = controllaProveTolte({
      shaPrima: baseTolte, root: ROOT,
      cartella: num ? `tests/verifica/${num}` : '',
      contestate: contese,
      conPulizia: baseTolte !== shaCritica,
      messi: md ? Number(md.n) || 0 : 0,
      shaCritica,
      // Il numero nel nome dice quali rosse sono di un rilievo messo da parte: quelle escono con la pulizia (#747).
      numeri: md && Array.isArray(md.numeri) ? md.numeri : undefined,
      avvio: md ? md.avvio || '' : '',
      pulizieDopo: guard.state?.pulizieDopo,
      comando: `node scripts/dispatch.mjs --record-pulizia ${id}`,
      log: (m) => process.stderr.write(`${m}\n`),
    });
    if (tolte.ferma) return { rejected: true, formatRejected: true, message: tolte.testo };
    if (tolte.testo) process.stderr.write(`${tolte.testo}\n`);
    // Il report va all'owner; a chi verifica dopo il report non arriva, e le contestazioni le porta un commit vuoto (#1553).
    if (tolte.contestate?.length) {
      report = `${report}\n\n${testoContestate(tolte.contestate)}`;
      const scritte = registraContestazioni(tolte.contestate, ROOT);
      if (!scritte.sha) return { rejected: true, formatRejected: true, message: `consegna non registrata: il commit che porta le contestazioni a chi verifica dopo non si è scritto (${scritte.motivo}).` };
    }
  }
  // Una consegna che si ferma con la sua domanda può non avere niente di corretto: la domanda è il lavoro.
  if (guard.state?.verifierVerdict === 'fix-pending' && baseTolte && !ferma && !(domanda && domanda.blocca !== false)) {
    const niente = VERIFIER_ROUND.consegnaSenzaCommit({
      partenza: baseTolte, punta: headSha(ROOT), partenzaServer: guard.state.verifierShaServer, puntaServer: gemello && gemello.sha,
    });
    if (niente) return { rejected: true, formatRejected: true, message: `consegna non registrata: ${niente}` };
  }
  const siFerma = ferma || !!(domanda && domanda.blocca !== false);
  if (!riverifica && !contese.length && !siFerma && !readMarker(ROOT)?.dal) {
    const aperto = cosaRestaAperto({ cartella: num ? `${PROVE_GIRO}${num.replace(/^#/, '')}` : '', base: baseTolte, root: ROOT, rilancia: guard.state?.unaVerificaSola !== false });
    if (aperto) {
      riverifica = true;
      report = `${report}\n\nServe un'altra verifica: ${aperto}.`;
      process.stderr.write(`La consegna chiede un'altra verifica: ${aperto}.\n`);
    }
  }
  const next = applyFixed({ ...(guard.state || defaultState(id, '')), id });
  next.id = id;

  // Il server prima dello stato locale: vedi il commento in recordVerifier.
  // Due testi, due destinatari: il report lo cifra il server per l'owner, la
  // frase resta leggibile per chi ha mandato il feedback (spec §8).
  // La domanda viaggia nello stesso payload: il server la apre e la lega al lavoro.
  // In un riallineamento dispatch ha scritto nel marcatore la punta ricevuta: si confronta la modifica del ramo di
  // allora con quella di adesso (regola 3), e lo si dice prima che decida il server.
  const marcatore = readMarker(ROOT);
  const riallinea = !!(marcatore && marcatore.role === 'fixer' && marcatore.dal);
  const ch = riallinea ? await import('../routine-channel.mjs') : null;
  const spedisce = !!(ch && ch.consegnaDiRiallineamento(marcatore, { ferma, domanda }));
  // Prima del confronto: le novità riportate in cima (#2057) fanno parte della punta che il server confronta.
  if (spedisce) await ch.novitaPrimaDiSpedire(ROOT, (r) => process.stderr.write(`${r}\n`));
  const confronto = riallinea ? fileRiscritti(ROOT, { prima: marcatore.dal }) : null;
  const esito = esitoRiallineamento(confronto, motivo);
  if (esito.riga) process.stderr.write(`${esito.riga}\n`);
  // Il server rifà il confronto sulla punta presa da GitHub, e chi verifica dopo legge il ramo da lì: prima la spedizione.
  if (spedisce) {
    const sped = ch.spedisciRiallineamento(ROOT, { presa: marcatore.mainAllaPresa });
    if (!sped.ok) return { rejected: true, nonSpedito: true, message: ch.testoRiallineamentoNonSpedito(sped) };
    if (sped.avviso) process.stderr.write(`${sped.avviso}\n`);
    process.stderr.write(`Ramo '${sped.branch}' su origin a ${sped.punta.slice(0, 9)}, sopra origin/main ${sped.main.slice(0, 9)}.\n`);
    report = reportDelRiallineamento(report, { dal: marcatore.dal, punta: sped.punta });
  } else {
    // Il ramo prima su origin: chi riprende una fermata lo prende da lì (#2516), e il server ci legge cosa tocca la
    // correzione, da cui dipende se serve un'altra verifica (#4245).
    const canale = ch || await import('../routine-channel.mjs');
    const { readTicket } = await import('./routine-ticket.mjs');
    const sped = canale.spedisciPrimaDellaFermata(ROOT, readTicket(ROOT));
    for (const riga of sped.righe || []) process.stderr.write(`${riga}\n`);
    if (!sped.ok) return { rejected: true, nonSpedito: true, message: `consegna non registrata: ${siFerma ? 'si ferma, e ' : ''}il ramo${sped.branch ? ` '${sped.branch}'` : ''} non è su origin (${sped.reason}). ${siFerma ? 'Chi riprende' : 'Chi lavora dopo'} cercherebbe il lavoro su un ramo che non lo ha: sistema la causa e rilancia lo stesso comando, o dichiaralo come guasto nel rilascio.` };
  }
  // Per ultima, come sul canale: le schermate salgono nel deposito solo per una consegna che parte.
  const pa = cartellaProva ? await import('./prova-allegata.mjs') : null;
  const prova = pa ? await pa.provaDaAllegare(cartellaProva) : null;
  if (prova && !prova.ok) return { rejected: true, formatRejected: true, message: prova.errore };
  const sent = await deliverToChannel('fixed', fixedPayload({
    report, frase, branch: next.branch || '', ferma, sha: puntaDellaCartella(), domanda, motivo, riallineamento: esito.riallineamento,
    prova: prova && prova.prova, consegna, riverifica, contestate: contese,
  }));
  if (prova && sent.outcome === 'ok') process.stderr.write(`${pa.testoProvaConsegnata(prova.prova, sent.prova)}\n`);
  if (sent.outcome === 'refused') {
    return { rejected: true, fromChannel: true, message: `consegna non accettata (${motivoRifiuto(sent)})` };
  }
  if (sent.outcome === 'absent') {
    return { rejected: true, ticketMissing: true, message: 'consegna non registrata: nessun biglietto trovato' };
  }

  if (sent.outcome !== 'ok') {
    return consegnaNonRegistrata('consegna non registrata', sent);
  }
  // Il marcatore locale del ruolo dice chi sta consegnando; il server lo sa
  // dal biglietto, ed è lui che ha accettato o rifiutato.
  const reply = sent.reply && typeof sent.reply === 'object' ? sent.reply : {};
  if (reply.outcome === 'stop') next.verifierVerdict = 'stop';
  sealTransition(next, `${readRole(ROOT) || 'fixer'}:${reply.outcome === 'stop' ? 'ferma' : 'consegna'}`);
  next.reply = reply;
  if (reply.controlloUnico) next.proveDelGiro = togliProveDi(num);
  return next;
}
export async function recordPulizia(id) {
  const guard = guardIdentity(id);
  if (!guard.ok) return { rejected: true, message: guard.message };
  const stato = statoDirectory(ROOT);
  if (!stato.ok) return { rejected: true, formatRejected: true, message: statoIllegibileText(stato.motivo) };
  if (stato.lines.length) return { rejected: true, formatRejected: true, message: dirtyTreeText(stato.lines, 'pulizia') };
  const st = { ...(guard.state || defaultState(id, '')), id };
  const avvio = st.messiDaParteGiro && st.messiDaParteGiro.sha === st.verifierSha ? st.messiDaParteGiro.avvio : '';
  const controllo = st.verifierSha ? controllaPulizia({
    shaCritica: st.verifierSha, root: ROOT, avvio, base: baseDelConfronto(st.verifierSha, st.puliziaSha, ROOT), pulizieDopo: st.pulizieDopo,
  }) : null;
  const r = applyPulizia(st, controllo);
  if (!r.ok) return { rejected: true, formatRejected: true, message: r.message };
  const numeri = Array.isArray(st.messiDaParteGiro?.numeri) ? st.messiDaParteGiro.numeri : undefined;
  const casi = controllaCasiDellaPulizia({
    shaCritica: controllo.prima || st.verifierSha, sha: controllo.sha, root: ROOT, messi: numeri, dopo: !!controllo.dopo,
    log: (m) => process.stderr.write(`${m}\n`),
  });
  if (casi.ferma) return { rejected: true, formatRejected: true, message: casi.testo };
  // Un punto fermo sul commit della pulizia: un ripristino non deve riportare il ramo alla critica.
  sealTransition(r.state, 'pulizia');
  return { ...r.state, files: r.files, sha: controllo.sha, dopo: !!controllo.dopo };
}
export async function recordSecaudit(id, verdict, testo = '', motivi = []) {
  const guard = guardIdentity(id);
  if (!guard.ok) return { rejected: true, rebase: !!guard.rebase, altrove: !!guard.altrove && !guard.escalated, message: guard.message };
  // Un pass senza nota si ferma QUI, prima del server (che comunque lo
  // respingerebbe): la riga di comando lo controlla già, questa è la guardia
  // per chi chiama la funzione da un altro strumento.
  const ferma = secauditSenzaNota(verdict, testo);
  if (ferma) return { rejected: true, formatRejected: true, message: ferma };
  // Il verdetto vale per il commit che il controllo ha letto (stessa regola,
  // stessa fonte della critica e della consegna: lib/dirty-tree.mjs). Era
  // l'unico dei tre a non guardare la directory: con file fuori dai commit il
  // salvataggio automatico li committa DOPO la registrazione, la punta si
  // sposta, e quello che verrebbe fuso contiene righe mai controllate
  // (feedback #485).
  const stato = statoDirectory(ROOT);
  if (!stato.ok) {
    return { rejected: true, formatRejected: true, message: statoIllegibileText(stato.motivo, 'verdetto') };
  }
  if (stato.lines.length) {
    return { rejected: true, formatRejected: true, message: dirtyTreeText(stato.lines, 'verdetto') };
  }
  const shaControllato = headSha(ROOT) || '';
  const next = applySecaudit({ ...(guard.state || defaultState(id, '')), id }, verdict, shaControllato);
  next.id = id;

  // Il server prima dello stato locale: vedi il commento in recordVerifier.
  // La nota (L4) va nel payload: il server la cifra in `livelli.l4`, anche su
  // pass, così il pentagono in dashboard ha qualcosa da mostrare.
  const sent = await deliverToChannel('secaudit', secauditPayload({ verdict, branch: next.branch || '', testo, sha: shaControllato, motivi }));
  if (sent.outcome === 'refused') {
    return { rejected: true, fromChannel: true, message: `verdetto non accettato (${motivoRifiuto(sent)})` };
  }
  if (sent.outcome === 'absent') {
    return { rejected: true, ticketMissing: true, message: 'verdetto non registrato: nessun biglietto trovato' };
  }
  if (sent.outcome !== 'ok') {
    // Simmetria con recordVerifier/recordFixed, che qui mancava: sigillare lo
    // stato locale con un verdetto che il server non ha mai ricevuto è la
    // divergenza permissiva che questa spec toglie — e il cancello di fusione
    // legge il verdetto REGISTRATO, quindi un secaudit "sigillato ma non
    // consegnato" bloccherebbe comunque la fusione, solo più tardi e senza dire
    // perché.
    return consegnaNonRegistrata('verdetto non registrato', sent);
  }

  sealTransition(next, `secaudit:${verdict}`);
  // Su fail il server porta già in `design`; su pass fonde e chiude lui.
  return next;
}
