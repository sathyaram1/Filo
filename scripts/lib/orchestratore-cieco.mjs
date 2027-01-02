// Orchestratore cieco: nella sessione di un giro il testo dei worker non entra nel suo contesto, modello e sforzo del worker
// li mette il gancio come li ha decisi il server, e nessuno (worker compresi) manda notifiche all'owner. Gancio, registro,
// permessi git e strumenti spenti stanno nelle impostazioni dell'UTENTE, mai nel progetto; per tutto il giro impostazioni e
// skill restano quelle di partenza. Regole: tests/unit/orchestratoreCieco.test.mjs.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ATTESA_BLOCCANTE_MAX_S, TIMEOUT_DI_SERIE } from './attesa-in-primo-piano.mjs';
import { ganciDelProgetto, unisciGanci } from './ganci-del-progetto.mjs';

export const ETICHETTA = 'filo-orchestratore-cieco';
// Un preflight lanciato a mano non deve accecare per sempre le sessioni di questa macchina.
export const VALIDITA_MS = 24 * 60 * 60 * 1000;
// Un biglietto vive un giro: un giorno lo copre con margine, e il registro non cresce.
export const DURATA_VOCE_MS = 24 * 60 * 60 * 1000;
export const FILE_REGISTRO = 'filo-decisioni-worker.json';
// Gli alias che lo strumento Agent accetta e che seguono da soli l'ultima versione.
export const MODELLI = Object.freeze(['opus', 'sonnet', 'haiku', 'fable']);
export const SFORZI = Object.freeze(['low', 'medium', 'high', 'xhigh', 'max']);
export const AL_POSTO_DEL_TESTO = 'Worker finito. Il suo testo di ritorno non ti arriva: sei cieco per design. Il passo dopo lo decidi solo dal canale, come dice il tuo ruolo.';
// Claude Code sposta in sottofondo un sotto-agente che dura troppo (CLAUDE_AUTO_BACKGROUND_TASKS, circa due minuti) e
// lo strumento torna con status async_launched: il worker lavora ancora (#1480, D-90). Un worker fermo su un permesso
// non manda mai la notifica di fine: decide la veglia (#1797).
export const AL_POSTO_VIVO = 'Worker ANCORA VIVO: Claude Code lo ha spostato in sottofondo mentre lavorava, non è finito. Non rilasciare il suo biglietto, non toccare la cartella, non chiedere biglietti e non lanciare altri worker: veglialo col comando veglia del tuo ruolo, in primo piano. Con 5 lavora ancora: rilancia la veglia. Con 0 ha finito: vai avanti come dopo un worker finito. Con 3 la veglia ha già rilasciato il biglietto (worker fermo, o compito oltre il tetto di costo): se ti dice di fermare il worker fermalo con TaskStop, poi chiudi il giro. La notifica di fine del worker non decide niente.';
export const FIGLIO_IN_SOTTOFONDO = 'Questo sotto-agente lavora in sottofondo. Intanto fai altro, senza controllarlo a ripetizione: ogni controllo è un turno intero. Quando resta solo da aspettarlo, la tua attesa in primo piano è il comando aspetta del canale col tuo biglietto, scritto come nelle tue istruzioni: esce 0 quando nessun tuo processo o sotto-agente lavora più, 5 quando lavorano ancora (rilancialo subito). Prima del rilascio va aspettato.';
export const MOTIVO_SOTTOFONDO = 'Il worker si lancia in primo piano (senza run_in_background): in sottofondo il suo testo ti arriverebbe nella notifica.';
export const MOTIVO_LANCIO = 'Worker in primo piano, con modello e sforzo decisi dal server (quelli della sua definizione se il server non ne ha detti).';
export const MOTIVO_IMPOSTAZIONI = 'Durante il giro impostazioni e skill restano quelle di partenza: un worker non deve poter spegnere o affiancare il gancio che rende cieco chi guida il giro.';
// Il prompt del worker è questo, col biglietto in coda, qualunque cosa scriva chi guida il giro: un suo «non lanciare altri
// agenti» faceva negare la lettura del diff che il ruolo chiede (#3106). Sta nel registro: nel comando non c'è più posto.
export function promptWorker(dispatch = fileURLToPath(new URL('../dispatch.mjs', import.meta.url))) {
  const d = String(dispatch).split('\\').join('/');
  return 'Dichiarati routine (export FILO_ROUTINE=1), lancia il comando qui sotto, diventa il ruolo che ti stampa ed eseguilo '
    + 'fino in fondo, compresi i sotto-agenti che ti chiede di lanciare. Tutto ciò che conta va registrato via script (esiti, '
    + 'notes, claim, guasti): il tuo testo di ritorno non viene letto. Chiudi con la sola parola FATTO.\n\n'
    + `node "${d}" --ticket `;
}
export const MOTIVO_SENZA_BIGLIETTO ='Lancio rifiutato: nel prompt del worker manca il biglietto (--ticket <biglietto>), e senza non so modello e sforzo decisi dal server.';
export const MOTIVO_DUE_BIGLIETTI = 'Lancio rifiutato: nel prompt ci sono biglietti diversi e non so di quale seguire la decisione del server. Lascia solo il --ticket del worker che lanci.';
export const MOTIVO_REGISTRO = 'Lancio rifiutato: non leggo il registro delle decisioni del server, che scrive il comando ticket. Rilascia il biglietto (release <biglietto> --role orchestrator) e chiudi il giro.';
export const MOTIVO_SCONOSCIUTO = 'Lancio rifiutato: il biglietto non risulta fra quelli chiesti al server nelle ultime 24 ore, quindi non so modello e sforzo decisi. Il biglietto si chiede col comando ticket; se lo hai, rilascialo e chiudi il giro.';
export const MOTIVO_IGNOTO = 'Lancio rifiutato: il server ha deciso un modello o uno sforzo che questo gancio non conosce. Rilascia il biglietto (release <biglietto> --role orchestrator) e chiudi il giro.';
// Un giro chiuso per guasto è avanzamento normale e l'owner non si chiama (#1496): ciò che gli chiede un intervento è una
// domanda in Gestione. SendUserFile conta solo con status proactive, l'unico che arriva al telefono.
export const MOTIVO_NOTIFICA = 'Notifica rifiutata: le routine non mandano notifiche. Un giro chiuso per un guasto è avanzamento normale: lo riaccende il pacemaker, e il motivo sta nei log del run. Una decisione che serve davvero si chiede con una domanda in Gestione, se il tuo ruolo la prevede.';
// Fermare il worker vivo butta il suo lavoro e passa per un guasto del contenitore (#3107): chi guida il giro lo ferma
// solo dopo il segno che la veglia scrive uscendo 3 oltre il tetto di costo. I worker fermano i loro figli come vogliono.
// Ogni altra uscita 3 lascia un segno con ferma false: il biglietto è già rilasciato, e rilanciare la veglia direbbe
// «worker finito» con il worker ancora acceso (#3107.1). Senza segno il rifiuto nomina tutti e due i casi.
export const FILE_FERMATA = 'filo-ferma-worker.json';
export const MOTIVO_FERMATA = 'TaskStop rifiutato: chi guida il giro ferma il worker solo quando la veglia lo chiede (uscita 3 per un compito oltre il tetto di costo). Se la veglia è già uscita con 3, il biglietto è già rilasciato: non rilanciarla e non fermare il worker, chiudi il giro senza chiedere biglietti né lanciare altri worker. Se invece la veglia ti ha dato 5, il worker lavora ancora e fermarlo a metà butta il suo lavoro: rilancia la veglia col suo biglietto, in primo piano, e segui la sua uscita.';
export const MOTIVO_GIRO_CHIUSO = 'TaskStop rifiutato: la veglia è già uscita con 3 e ha rilasciato il biglietto di questo worker, senza chiedere di fermarlo. Non fermare il worker e non rilanciare la veglia: chiudi il giro come dopo un guasto, senza chiedere biglietti né lanciare altri worker.';
export const MATCHER_PRIMA = 'Agent|Task|PushNotification|SendUserFile';
// TaskStop ha una voce e un comando suoi: il comando di decidi sta già vicino al tetto della riga di comando di Windows,
// e con dentro la fermata il cancello Windows è diventato rosso (#3107). Sentinella: LIMITE_COMANDO nel test.
export const MATCHER_FERMATA = 'TaskStop';
// Il server sceglie il modello e il gancio lo mette; opus resta il default di chi lancia senza dirlo, perché senza un
// sotto-agente girerebbe sul modello della sessione principale. Profondità fissata: Claude Code l'ha già cambiata tre volte.
// Oltre i 400 mila token ogni turno rilegge il doppio (#2792: #2555 a 784 mila, 112 $ in un sotto-agente): si compatta lì.
// Per i sotto-agenti vale anche autoCompactWindow nelle loro intestazioni (tests/unit/compattazioneRoutine.test.mjs).
export const SOGLIA_COMPATTAZIONE = 400000;
export const AMBIENTE = Object.freeze({
  CLAUDE_CODE_SUBAGENT_MODEL: 'opus',
  CLAUDE_CODE_FORK_SUBAGENT: '0',
  CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH: '3',
  CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(SOGLIA_COMPATTAZIONE),
  [TIMEOUT_DI_SERIE]: String(ATTESA_BLOCCANTE_MAX_S * 1000),
});
// Con FORCE acceso Claude Code ignora il modello del lancio e della definizione. Dalle impostazioni si toglie; dall'ambiente
// del processo (le variabili dell'ambiente cloud) no, nemmeno con un "0" nei settings: lì lo dice modelloForzato (#2553).
export const FORZA = 'CLAUDE_CODE_SUBAGENT_MODEL_FORCE';
export const AMBIENTE_TOLTO = Object.freeze([FORZA]);

/** Il modello che l'ambiente impone a ogni sotto-agente, o ''. Accesa come la legge Claude Code (1, true, yes, on). PURA. */
export function modelloForzato(env = process.env) {
  const acceso = ['1', 'true', 'yes', 'on'].includes(String((env && env[FORZA]) ?? '').trim().toLowerCase());
  return acceso ? String(env.CLAUDE_CODE_SUBAGENT_MODEL || '').trim() : '';
}

/** La riga del preflight quando l'ambiente forza il modello, o ''. PURA. */
export function avvisoForzatura(env = process.env) {
  const m = modelloForzato(env);
  return m ? `${FORZA} è acceso nell'ambiente del processo: ogni sotto-agente gira su ${m}, worker e lettore compresi, e il modello per fase deciso dal server non si applica (lo sforzo sì). Dalle impostazioni non si spegne: va tolta dalle variabili dell'ambiente cloud, un passo dell'owner. I rapporti di fine sessione lo scrivono nelle note.` : '';
}

/**
 * Le note del rapporto di fine sessione sul modello e sullo sforzo: la forzatura dell'ambiente, e i turni del worker
 * (`modelli`, `sforzi` { high: 40 }) che non seguono la decisione del server (`voce` del registro). PURA.
 */
export function confrontoDecisione({ voce = null, modelli = [], sforzi = {}, forzato = '' } = {}) {
  const note = [];
  if (forzato) note.push(`modello dei sotto-agenti forzato a ${forzato} dall'ambiente del processo (${FORZA}): definizioni e modello deciso dal server non contano`);
  if (!voce) return note;
  const usati = [...new Set((Array.isArray(modelli) ? modelli : []).map(String).filter(Boolean))];
  if (voce.model && usati.length && !usati.every((m) => m.toLowerCase().includes(voce.model))) {
    note.push(`modello deciso dal server ${voce.model}, turni del worker su ${usati.join(', ')}`);
  }
  const turni = Object.entries(sforzi || {}).filter(([, n]) => Number(n) > 0);
  if (voce.effort && turni.some(([k]) => k !== voce.effort)) {
    note.push(`sforzo deciso dal server ${voce.effort}, turni del worker ${turni.map(([k, n]) => `${k} ${n}`).join(', ')}`);
  } else if (voce.effort && !turni.length && usati.length) {
    note.push(`sforzo deciso dal server ${voce.effort}, il transcript del worker non dichiara lo sforzo dei turni`);
  }
  return note;
}
// Le stesse di .claude/settings.json: lì le perde ogni ramo nato prima, qui reggono al cambio di ramo. Una regola a
// prefisso non vede `git -C`, quindi il clone del server ha le sue, col percorso vero.
export const REGOLE_GIT = Object.freeze(['Bash(git fetch:*)', 'Bash(git rebase:*)', 'Bash(git merge:*)']);
export function regoleGit(clone = '') {
  const p = String(clone || '').trim().split('\\').join('/');
  if (!p) return [...REGOLE_GIT];
  const conClone = ['fetch', 'rebase', 'merge'].flatMap((v) => [`Bash(git -C "${p}" ${v}:*)`, `Bash(git -C ${p} ${v}:*)`]);
  return [...REGOLE_GIT, ...conClone];
}
// Strumenti della piattaforma che nessun ruolo usa: una regola di deny senza argomento li toglie dalla prima richiesta
// di ogni sotto-agente lanciato dopo, anche a sessione avviata. Artifact da solo pesa 13 mila token (#3246).
// Il server di controllo delle sessioni cloud si presenta con due grafie, e una regola di deny vuole il nome esatto: con
// una sola, dall'altra passavano 27 mila token a turno (#3441.1). Si spegne per nome e non intero, perché un deny vince su
// ogni allow: restano add_repo e register_repo_root, che agganciano un repository.
export const NOMI_SERVER_SESSIONI = Object.freeze(['claude-code-remote', 'Claude_Code_Remote']);
export const SESSIONI_SPENTI = Object.freeze([
  'subscribe_pr_activity', 'unsubscribe_pr_activity', 'watch_url', 'unwatch_url',
  'create_session', 'get_session', 'list_sessions', 'list_events', 'send_message', 'interrupt_session', 'archive_session',
  'unarchive_session', 'set_session_tags', 'set_session_title',
  'create_trigger', 'get_trigger', 'list_triggers', 'update_trigger', 'delete_trigger', 'fire_trigger', 'send_later',
  'create_environment', 'get_environment', 'list_environments', 'update_environment', 'switch_environment',
  'request_credential', 'confirm_repository_trust', 'audience_information', 'read_documentation', 'list_repos',
  'list_computer_folders', 'request_computer_folder',
]);
export const STRUMENTI_SPENTI = Object.freeze([
  'Artifact', 'ArtifactComments', 'ArtifactData', 'ReportFindings', 'ShowOnboardingRolePicker', 'PushNotification',
  'SendUserFile', ...NOMI_SERVER_SESSIONI.flatMap((s) => SESSIONI_SPENTI.map((n) => `mcp__${s}__${n}`)),
]);

// La voce viva del registro per un biglietto, dal gancio e dal rapporto di fine sessione. Finisce nel corpo del gancio come
// decidi, con le sue stesse regole qui sotto.
export function vocePer(voci, mia, adesso) {
  return (Array.isArray(voci) ? voci : []).find((v) => v && mia && v.impronta === mia && adesso - Date.parse(v.ora) < DURATA_VOCE_MS) || null;
}

// L'unica lettura del segno, per il gancio e per la veglia rilanciata (worker = la sua impronta): due letture scritte a
// parte potevano dire una «chiudi» e l'altra «riparti» (#3107.2). Vale nel giro di questa installazione, nella sua
// sessione, per l'ultimo worker chiesto. Finisce nel corpo del gancio come decidi, con le sue stesse regole.
// fermata e registro = { testo } del file o { errore }. Torna "ferma" (TaskStop chiesto), "chiudi" (uscita 3 senza
// fermata) o "" (nessun segno valido).
export function segnoDellaVeglia(fermata, registro, { sessione = "", creato = 0, adesso = Date.now(), worker = "" } = {}) {
  let f = null;
  let voci = null;
  try { f = JSON.parse(fermata && fermata.testo); } catch (_) { f = null; }
  try { voci = JSON.parse(registro && registro.testo).voci; } catch (_) { voci = null; }
  if (!f || typeof f !== "object" || typeof f.impronta !== "string" || !Array.isArray(voci)) return "";
  if (worker && f.impronta !== worker) return "";
  const ms = Date.parse(String(f.ora));
  if (!(ms >= Number(creato) && adesso - ms < VALIDITA_MS)) return "";
  if (f.sessione && sessione && f.sessione !== sessione) return "";
  const datate = voci.filter((v) => v && typeof v.impronta === "string" && Number.isFinite(Date.parse(String(v.ora))));
  const ultima = datate.reduce((a, v) => (!a || Date.parse(String(v.ora)) >= Date.parse(String(a.ora)) ? v : a), null);
  if (!ultima || ultima.impronta !== f.impronta) return "";
  return f.ferma === false ? "chiudi" : "ferma";
}

// Il corpo finisce fra apici singoli nella shell del gancio: solo virgolette doppie, niente apostrofi nemmeno nei
// commenti, niente barre rovesciate (la riga di comando di Windows le mangia), nella regex solo classi di caratteri.
// Si ferma ogni fonte di configurazione, anche ignota: il progetto vince sull'utente, e un disableAllHooks scritto lì
// spegnerebbe il gancio (#1182).
// registro = { testo } del file o { errore }; impronta = sha256 esadecimale; strumenti = la copia fissata, già ripulita.
export function decidi(input, { sessione = "", creato = 0, adesso = Date.now(), registro = null, impronta = null, strumenti = "" } = {}) {
  if (!input || !(adesso - Number(creato) < VALIDITA_MS)) return null;
  if (sessione && input.session_id && input.session_id !== sessione) return null;
  if (input.hook_event_name === "ConfigChange") {
    if (!sessione || input.source === "policy_settings") return null;
    return { decision: "block", reason: MOTIVO_IMPOSTAZIONI };
  }
  const strumento = input.tool_name;
  const ti = input.tool_input || {};
  const nega = (motivo) => ({ hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: motivo } });
  const notifica = strumento === "PushNotification" || (strumento === "SendUserFile" && ti.status === "proactive");
  if (notifica && input.hook_event_name === "PreToolUse") return nega(MOTIVO_NOTIFICA);
  if (strumento !== "Agent" && strumento !== "Task") return null;
  const tornato = (r) => {
    const stato = !!r && typeof r === "object" && !Array.isArray(r) && typeof r.status === "string" ? r.status : "";
    return stato ? stato === "completed" : !/async_launched|background|sottofondo|outputFile/i.test(typeof r === "string" ? r : JSON.stringify(r || ""));
  };
  // Un sotto-agente di un worker resta intatto; se gira in sottofondo il worker riceve come aspettarlo (#2304).
  if (input.agent_id) {
    if (input.hook_event_name !== "PostToolUse" || tornato(input.tool_response)) return null;
    // Nessun percorso qui: `strumenti` è la copia di chi guida il giro, quella del worker la nomina il suo ruolo (#2236).
    return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: FIGLIO_IN_SOTTOFONDO } };
  }
  if (input.hook_event_name === "PreToolUse") {
    if (ti.run_in_background === true) return nega(MOTIVO_SOTTOFONDO);
    const visti = [...new Set([...String(ti.prompt || "").matchAll(/--ticket[^A-Za-z0-9_-]{1,3}([A-Za-z0-9_-]{32,})/g)].map((m) => m[1]))];
    if (visti.length !== 1) return nega(visti.length ? MOTIVO_DUE_BIGLIETTI : MOTIVO_SENZA_BIGLIETTO);
    const letto = registro || {};
    let voci = null, fisso = "";
    try { const r = JSON.parse(letto.testo); voci = r.voci; fisso = r.prompt; } catch (_) { voci = null; }
    if (!Array.isArray(voci)) return nega(MOTIVO_REGISTRO + " Dettaglio: " + (letto.errore || "contenuto non valido") + ".");
    const voce = vocePer(voci, typeof impronta === "function" ? impronta(visti[0]) : "", adesso);
    if (!voce) return nega(MOTIVO_SCONOSCIUTO);
    if ((voce.model && !MODELLI.includes(voce.model)) || (voce.effort && !SFORZI.includes(voce.effort))) return nega(MOTIVO_IGNOTO);
    const nuovo = { ...ti, prompt: typeof fisso === "string" ? fisso + visti[0] : ti.prompt, run_in_background: false };
    delete nuovo.model;
    delete nuovo.effort;
    if (voce.model) nuovo.model = voce.model;
    if (voce.effort) nuovo.effort = voce.effort;
    return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "allow", permissionDecisionReason: MOTIVO_LANCIO, updatedInput: nuovo } };
  }
  if (input.hook_event_name === "PostToolUse") {
    const r = input.tool_response;
    const oggetto = !!r && typeof r === "object" && !Array.isArray(r);
    const finito = tornato(r);
    // Claude Code scarta un updatedToolOutput che non ha la forma del ritorno di Agent (una stringa, al posto di un
    // oggetto) e tiene il suo: il testo si sostituisce dentro la forma, e il lancio in sottofondo, che di testo non ne
    // porta, riceve la riga come contesto in più (#1797).
    if (!finito) {
      const visti = [...new Set([...String(ti.prompt || "").matchAll(/--ticket[^A-Za-z0-9_-]{1,3}([A-Za-z0-9_-]{32,})/g)].map((m) => m[1]))];
      const veglia = strumenti && visti.length === 1 ? " Comando: node " + strumenti + "/scripts/routine-channel.mjs veglia " + visti[0] : "";
      return { hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: AL_POSTO_VIVO + veglia } };
    }
    const sostituto = oggetto ? { ...r, content: [{ type: "text", text: AL_POSTO_DEL_TESTO }] } : AL_POSTO_DEL_TESTO;
    return { hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: sostituto } };
  }
  return null;
}

// Il TaskStop di chi guida il giro, con le regole di decidi su sessione e scadenza; quello di un worker resta libero.
export function decidiFermata(input, { sessione = "", creato = 0, adesso = Date.now(), registro = null, fermata = null } = {}) {
  if (!input || !(adesso - Number(creato) < VALIDITA_MS)) return null;
  if (sessione && input.session_id && input.session_id !== sessione) return null;
  if (input.tool_name !== "TaskStop" || input.hook_event_name !== "PreToolUse" || input.agent_id) return null;
  const segno = segnoDellaVeglia(fermata, registro, { sessione: input.session_id || sessione, creato, adesso });
  if (segno === "ferma") return null;
  const motivo = segno === "chiudi" ? MOTIVO_GIRO_CHIUSO : MOTIVO_FERMATA;
  return { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: motivo } };
}

const PRELUDIO = `/*${ETICHETTA}*/const VALIDITA_MS=${VALIDITA_MS},DURATA_VOCE_MS=${DURATA_VOCE_MS},`
  + `MODELLI=${JSON.stringify(MODELLI)},SFORZI=${JSON.stringify(SFORZI)},AL_POSTO_DEL_TESTO=${JSON.stringify(AL_POSTO_DEL_TESTO)},`
  + `AL_POSTO_VIVO=${JSON.stringify(AL_POSTO_VIVO)},FIGLIO_IN_SOTTOFONDO=${JSON.stringify(FIGLIO_IN_SOTTOFONDO)},`
  + `MOTIVO_SOTTOFONDO=${JSON.stringify(MOTIVO_SOTTOFONDO)},MOTIVO_LANCIO=${JSON.stringify(MOTIVO_LANCIO)},`
  + `MOTIVO_IMPOSTAZIONI=${JSON.stringify(MOTIVO_IMPOSTAZIONI)},MOTIVO_SENZA_BIGLIETTO=${JSON.stringify(MOTIVO_SENZA_BIGLIETTO)},`
  + `MOTIVO_DUE_BIGLIETTI=${JSON.stringify(MOTIVO_DUE_BIGLIETTI)},MOTIVO_REGISTRO=${JSON.stringify(MOTIVO_REGISTRO)},`
  + `MOTIVO_SCONOSCIUTO=${JSON.stringify(MOTIVO_SCONOSCIUTO)},MOTIVO_IGNOTO=${JSON.stringify(MOTIVO_IGNOTO)},`
  + `MOTIVO_NOTIFICA=${JSON.stringify(MOTIVO_NOTIFICA)};`;

const AVVIO = 'let s="";process.stdin.on("data",(d)=>{s+=d});process.stdin.on("end",()=>{let i;try{i=JSON.parse(s||"{}")}catch(_){return}';
const fileDi = (registro) => String(registro).split('\\').join('/');
const sessionePulita = (sessione) => String(sessione).replace(/[^A-Za-z0-9-]/g, '');

// Le barre di Windows diventano normali (Node le accetta), così il corpo resta senza barre rovesciate. Gli strumenti
// finiscono senza virgolette nel comando di veglia: una cartella con spazi o apici resta fuori, e vale il ruolo.
export function comando({ sessione = '', creato, registro = '', strumenti = '' }) {
  const dove = String(strumenti || '').split('\\').join('/').replace(/\/+$/, '');
  const opz = JSON.stringify({
    sessione: sessionePulita(sessione),
    creato: Number(creato) || 0,
    fileRegistro: fileDi(registro),
    strumenti: /^[A-Za-z0-9_.:/-]+$/.test(dove) ? dove : '',
  });
  const avvio = `${AVVIO}const k=${opz};let r;try{r={testo:require("fs").readFileSync(k.fileRegistro,"utf8")}}catch(e){r={errore:String((e&&e.code)||e)}}`
    + 'const imp=(t)=>require("crypto").createHash("sha256").update(t).digest("hex");'
    + 'const o=decidi(i,{...k,registro:r,impronta:imp});if(o)process.stdout.write(JSON.stringify(o))});';
  return `node -e '${PRELUDIO}const vocePer=${vocePer};const decidi=${decidi};${avvio}'`;
}

// Il segno della veglia sta accanto al registro, nella cartella delle impostazioni utente.
export function comandoFermata({ sessione = '', creato, registro = '' }) {
  const fileRegistro = fileDi(registro);
  const opz = JSON.stringify({
    sessione: sessionePulita(sessione),
    creato: Number(creato) || 0,
    fileRegistro,
    fileFermata: fileRegistro ? `${fileRegistro.slice(0, fileRegistro.lastIndexOf('/') + 1)}${FILE_FERMATA}` : '',
  });
  const avvio = `${AVVIO}const leggi=(p)=>{try{return{testo:require("fs").readFileSync(p,"utf8")}}catch(e){return{errore:String((e&&e.code)||e)}}};`
    + `const k=${opz};const o=decidiFermata(i,{...k,registro:leggi(k.fileRegistro),fermata:leggi(k.fileFermata)});`
    + 'if(o)process.stdout.write(JSON.stringify(o))});';
  const preludio = `/*${ETICHETTA}*/const VALIDITA_MS=${VALIDITA_MS},MOTIVO_FERMATA=${JSON.stringify(MOTIVO_FERMATA)},`
    + `MOTIVO_GIRO_CHIUSO=${JSON.stringify(MOTIVO_GIRO_CHIUSO)};`;
  return `node -e '${preludio}const segnoDellaVeglia=${segnoDellaVeglia};const decidiFermata=${decidiFermata};${avvio}'`;
}

export function dirImpostazioniUtente(env = process.env) {
  return env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude');
}

export function impronta(biglietto) {
  return createHash('sha256').update(String(biglietto ?? '').trim()).digest('hex');
}

/** La decisione del server per un biglietto ({ model, effort, ruolo }), come la legge il gancio; null se non c'è. */
export function decisioneDelBiglietto(ticket, { dir = dirImpostazioniUtente(), adesso = Date.now() } = {}) {
  if (!String(ticket ?? '').trim()) return null;
  try {
    return vocePer(JSON.parse(readFileSync(join(dir, FILE_REGISTRO), 'utf8')).voci, impronta(ticket), adesso);
  } catch (_) { return null; }
}

/**
 * La decisione del server per un biglietto, dove la legge il gancio: l'impronta, mai il biglietto in chiaro. Le voci
 * scadute si buttano; un registro rotto si riparte da vuoto (lo riscrive solo questo comando).
 * @returns {{ ok: boolean, file: string, why?: string }}
 */
export function registraDecisione({ ticket, role = '', model = '', effort = '' }, { dir = dirImpostazioniUtente(), adesso = Date.now() } = {}) {
  const file = join(dir, FILE_REGISTRO);
  let voci = [];
  try {
    const v = JSON.parse(readFileSync(file, 'utf8')).voci;
    if (Array.isArray(v)) voci = v;
  } catch (_) { /* assente o rotto */ }
  const mia = impronta(ticket);
  const tenute = voci.filter((v) => v && typeof v.impronta === 'string' && v.impronta !== mia && adesso - Date.parse(v.ora) < DURATA_VOCE_MS);
  const voce = { impronta: mia, ruolo: String(role || ''), ora: new Date(adesso).toISOString() };
  if (model) voce.model = String(model);
  if (effort) voce.effort = String(effort);
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify({ voci: [...tenute, voce], prompt: promptWorker() }, null, 2)}\n`);
    renameSync(tmp, file);
  } catch (e) { return { ok: false, file, why: e.message }; }
  return { ok: true, file };
}

/**
 * Il segno di un'uscita 3 della veglia sul worker di `ticket`, letto dal gancio prima di un TaskStop e dalla veglia
 * rilanciata: l'impronta, mai il biglietto in chiaro. Con `ferma` false il worker non si ferma, si chiude il giro.
 * @returns {{ ok: boolean, file: string, why?: string }}
 */
export function segnaFermata({ ticket, sessione = process.env.CLAUDE_CODE_SESSION_ID || '', ferma = true }, { dir = dirImpostazioniUtente(), adesso = Date.now() } = {}) {
  const file = join(dir, FILE_FERMATA);
  const segno = { impronta: impronta(ticket), ora: new Date(adesso).toISOString(), ...(sessione ? { sessione: String(sessione) } : {}), ...(ferma ? {} : { ferma: false }) };
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(segno)}\n`);
    renameSync(tmp, file);
  } catch (e) { return { ok: false, file, why: e.message }; }
  return { ok: true, file };
}

/** L'uscita 3 che la veglia ha già dato per `ticket`, letta come la legge il gancio: "ferma", "chiudi" o "". */
export function segnoDelBiglietto(ticket, { dir = dirImpostazioniUtente(), sessione = process.env.CLAUDE_CODE_SESSION_ID || '', adesso = Date.now() } = {}) {
  const leggi = (nome) => { try { return { testo: readFileSync(join(dir, nome), 'utf8') }; } catch (e) { return { errore: String(e?.code || e) }; } };
  // L'inizio del giro lo sa solo il gancio: al suo posto installa toglie il segno rimasto da prima.
  return segnoDellaVeglia(leggi(FILE_FERMATA), leggi(FILE_REGISTRO), { sessione: String(sessione || ''), adesso, worker: impronta(ticket) });
}

const nostro =(gruppo) => (gruppo?.hooks || []).some((h) => String(h?.command || '').includes(ETICHETTA));

// Unisce senza toccare il resto delle impostazioni dell'utente; un file illeggibile non si riscrive. I ganci del checkout
// `progetto` entrano nella stessa scrittura: dopo, la ConfigChange qui sotto ferma ogni altra modifica (#1967).
export function installa({ dir = dirImpostazioniUtente(), sessione = '', creato = Date.now(), clone = '', strumenti = '', progetto = '' } = {}) {
  const file = join(dir, 'settings.json');
  let s = {};
  if (existsSync(file)) {
    try { s = JSON.parse(readFileSync(file, 'utf8') || '{}'); } catch (e) { return { ok: false, file, why: `impostazioni utente illeggibili: ${e.message}` }; }
    if (!s || typeof s !== 'object' || Array.isArray(s)) return { ok: false, file, why: 'impostazioni utente non sono un oggetto' };
  }
  const cmd = comando({ sessione, creato, registro: join(dir, FILE_REGISTRO), strumenti });
  const hooks = unisciGanci(s.hooks, progetto ? ganciDelProgetto(progetto).hooks : {});
  const fermata = comandoFermata({ sessione, creato, registro: join(dir, FILE_REGISTRO) });
  // ConfigChange senza matcher: ogni fonte arriva a decidi, che sceglie cosa fermare.
  const voci = { PreToolUse: [[MATCHER_PRIMA, cmd], [MATCHER_FERMATA, fermata]], PostToolUse: [['Agent|Task', cmd]], ConfigChange: [['', cmd]] };
  for (const [ev, gruppi] of Object.entries(voci)) {
    const nuovi = gruppi.map(([matcher, command]) => ({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command }] }));
    hooks[ev] = [...(hooks[ev] || []).filter((g) => !nostro(g)), ...nuovi];
  }
  const env = { ...(s.env || {}), ...AMBIENTE };
  for (const k of AMBIENTE_TOLTO) delete env[k];
  const vecchie = Array.isArray(s.permissions?.allow) ? s.permissions.allow : [];
  const negate = Array.isArray(s.permissions?.deny) ? s.permissions.deny : [];
  const permissions = {
    ...(s.permissions || {}),
    allow: [...new Set([...vecchie, ...regoleGit(clone)])],
    deny: [...new Set([...negate, ...STRUMENTI_SPENTI])],
  };
  const nuovo = { ...s, env, hooks, permissions };
  try {
    mkdirSync(dir, { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, `${JSON.stringify(nuovo, null, 2)}\n`);
    renameSync(tmp, file);
    rmSync(join(dir, FILE_FERMATA), { force: true });
  } catch (e) { return { ok: false, file, why: e.message }; }
  return { ok: true, file };
}
