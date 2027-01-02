// I messaggi della Gestione: contatori, modelli predefiniti, automazioni e routine, fusioni, domande, fiducia, compiti,
// interruttori dell'owner. Una parte di SN_MSG: la compone messages.js.

(function (global) {
  'use strict';
  const P = global.SN_MSG_PARTI || (global.SN_MSG_PARTI = {});

  P.gestione = {
    // ACCOUNT_ANONIMI (#2067, solo owner): il censimento degli account anonimi e la loro pulizia, dal server.
    //   { op: 'stato' } | { op: 'cancella', attesi } | { op: 'ferma' } → { ok, censimento, pulizia } | { ok:false, error }
    ACCOUNT_ANONIMI: 'account_anonimi',
    // CONTATORI_INSTALLAZIONI (#969): quante copie di Filo hanno spedito i contatori giornalieri di ieri e del mese in
    //   corso, cioè gli pseudonimi distinti. Solo pagine di Filo e solo owner, col token dell'account Google.
    //   { } → { ok, installazioni: { ieri: { giorno, n, completo }, mese: { mese, n, completo } } }; sotto le cinque
    //   copie `n` è null e `sotto` è vero.
    CONTATORI_INSTALLAZIONI: 'contatori_installazioni',
    // CONTATORI_SOMME (#1462): le somme della scheda Contatori di Gestione per un intervallo di giorni, una versione e un
    //   sistema ('' per tutti). Solo pagine di Filo e solo owner; alla pagina escono solo somme, e una cella con meno di
    //   cinque copie esce come { sotto: true }. `forza`: rilegge invece di usare la lettura di pochi minuti fa.
    //   { dal, al, app, os, forza } → { ok, somme } (forma: src/main/services/contatoriSomme.js)
    CONTATORI_SOMME: 'contatori_somme',
    // CONTATORI_TEMPI (#3181): i tempi di risposta per elemento della stessa scheda, con la classe del PC ('ram:g8',
    //   'core:c4' o '') e una versione di confronto. Stesse porte e stessa soglia di CONTATORI_SOMME.
    //   { dal, al, app, os, classe, confronto, forza } → { ok, tempi } (forma: src/main/services/contatoriTempiSomme.js)
    CONTATORI_TEMPI: 'contatori_tempi',
    // STATISTICHE_GIORNI_GET (#3115): le fotografie del giorno del server fra due giorni, per le Statistiche feedback.
    //   Solo pagine di Filo e solo owner. { dal, al } → { ok, giorni: [fotografia], letti } (forma: shared/feedbackAndamento.js)
    STATISTICHE_GIORNI_GET: 'statistiche_giorni_get',
    // CONTATORI_USO (#969): la persona ha visto la risposta di una chiamata partita prima che la chiedesse (una
    //   spiegazione preparata alla selezione, la correzione di una parola già pronta): l'uso lo conta chi la mostra.
    //   `anticipata`: la risposta era stata preparata in anticipo, e questa è la sua apertura (#1461).
    //   { action, attesaMs, anticipata } → { ok }
    CONTATORI_USO: 'contatori_uso',
    // CONTATORI_EVENTO (#1461): un gesto contato dove la persona lo fa (un'azione misurata, un'icona, una ricerca in un
    //   pannello, una proposta del correttore, un annullo in pagina, una risposta chiesta, un avviso d'errore, una
    //   scelta dell'intervista). Solo nomi da elenchi chiusi e numeri; il main rifiuta il resto.
    //   { misura, ... } → { ok }
    CONTATORI_EVENTO: 'contatori_evento',
    // Config «modelli predefiniti» condivisa (admin-only, propaga via Firestore). GET non
    // espone le chiavi vere, solo se ci sono; UPDATE scrive provider/models/registry/apiKeys.
    DEFAULTS_GET: 'defaults_get',                  // → { ok, config } | { ok:false, error }
    DEFAULTS_UPDATE: 'defaults_update',            // { config } → { ok, config } | { ok:false, error }
    // Modelli predefiniti EFFETTIVI (registry + modello per funzione), senza chiavi. Leggibili
    // da chiunque: Opzioni mostra i modelli che l'app userà DAVVERO, non quelli nel codice.
    DEFAULT_MODELS_PUBLIC: 'default_models_public',
    // Broadcast alle pagine filo:// quando la config condivisa letta in sottofondo è cambiata (#1094): si richiede la PUBLIC.
    DEFAULT_MODELS_CHANGED: 'default_models_changed',
    // Il classificatore della corsia veloce in uso, come lo nomina la pagina sulla privacy. → { ok, nome }
    CORSIA_NOME_IN_USO: 'corsia_nome_in_uso',
    // Config «modelli di supporto» (admin-only): un campo per slot, valore = stringa catena, più
    // `judgeRegistry`. La chiave OpenRouter dei giudici è separata: GET dice solo se c'è.
    SUPPORT_MODELS_GET: 'support_models_get',      // → { ok, models } | { ok:false, error }
    SUPPORT_MODELS_UPDATE: 'support_models_update',// { models, judgeRegistry?, openrouterKey? } → { ok, models } | { ok:false, error }
    // Impostazioni della tab Automazioni. Owner-only. Due interruttori distinti:
    //   `enabled` (doc config/automation) → chi entra in coda da solo (filo-security
    //     DESIGN §2);
    //   `routinesEnabled` (doc config/routines) → se le routine autonome lavorano.
    // Insieme viaggiano `autoApprove` e `lavoriServer`.
    AUTOMATION_GET: 'automation_get',              // → { ok, enabled, autoApprove, routinesEnabled, lavoriServer } | { ok:false, error }
    AUTOMATION_SET: 'automation_set',              // { enabled?, autoApprove?, routinesEnabled?, lavoriServer? } → { ok, … } | { ok:false, error }
    // I bilanci dei giri di correzione, uno per livello (doc config/routines,
    // campi `cap3`, `cap2`, `cap1` — feedback #561, tre dal #2339) e il testo della
    // fase 2 (`fixInstructions`, vuoto = quello del server):
    //   cap3/cap2/cap1  giri per i rilievi di livello 3/2/1 (come si
    //         spendono: decideRound in verifierRound.js).
    // Li applica il SERVER quando registra la critica. Owner-only.
    AUTOMATION_CAPS_GET: 'automation_caps_get',
    AUTOMATION_CAPS_SET: 'automation_caps_set',    // { cap3?, cap2?, cap1?, fixInstructions?, tettoVerifiche? }
    // Per classe di rischio (#2506, config/routines.classiVerifica): una foglia per scrittura. Owner-only.
    AUTOMATION_CLASSI_GET: 'automation_classi_get',
    AUTOMATION_CLASSI_SET: 'automation_classi_set', // { classe, campo, valore }
    // Come partono le sessioni delle routine (doc config/routines):
    //   maxSessions      il freno d'emergenza: il massimo di sessioni insieme
    //                    (intero 1–40; campo assente = 20), sopra la N del manutentore;
    //   priorityAccount  da quale account si parte sempre finché regge:
    //                    'A', 'B', oppure '' = si alternano (campo assente);
    //   accountAOff / accountBOff  account escluso: da lì non parte nessuna
    //                    sessione nuova (campo assente = in uso);
    //   riservatiOff / riservatiTetto  la routine riservati di ogni account (#2069):
    //                    spenta, e quante sessioni sue insieme (1–40; assente = 20).
    // Le legge il SERVER quando accende le sessioni. Owner-only.
    //   manutentoreAcceso il pacemaker accende il manutentore (campo assente = spento).
    AUTOMATION_SESSIONS_GET: 'automation_sessions_get', // → { ok, maxSessions, priorityAccount, accountAOff, accountBOff, manutentoreAcceso, riservatiOff, riservatiTetto } | { ok:false, error }
    AUTOMATION_SESSIONS_SET: 'automation_sessions_set', // { maxSessions?, priorityAccount?, accountAOff?, accountBOff?, manutentoreAcceso?, riservatiOff?, riservatiTetto? } → come sopra | { ok:false, error }
    // I numeri dell'owner sui crediti delle routine (ownerCrediti sul server, regole in src/shared/routineCrediti.js):
    // riserva di A, tetto di B, taratura, rinnovi; `null` toglie un numero. Lo stato dice per account percentuale,
    // limite, passo del giorno e rinnovo. Owner-only.
    // `freni`: 'attivi', o 'numeri_assenti' (senza riserva di A né tetto di B i crediti non frenano niente).
    // Il recap del manutentore, un foglio al giorno dal più nuovo, e la sua N sotto il freno (ownerManutentore,
    // SPEC-MANUTENTORE § 9). Sola lettura, owner-only. `stato: null` = N non letta (il recap resta).
    MANUTENTORE_RECAP_GET: 'manutentore_recap_get', // → { ok, recap: [{ giorno, testo, at }], stato: { parallelismo, parallelismoEffettivo, freno, ordine } | null } | { ok:false, error }
    // La stima del conto Google che il server scrive ogni mattina (#2824). Un numero che non si sa è null. Owner-only.
    COSTI_GOOGLE_GET: 'costi_google_get', // → { ok, stima: { giorno, euro, piuCare:[{ nome, euro }], trenta:{ euro, giorni }, raccoltaMs, errori:[{ cosa, motivo, comando }] } } | { ok:false, error }
    // Gli strumenti dell'owner che vivevano solo da terminale (#1926), owner-only, regole in src/shared: l'ordine del
    // manutentore (ownerManutentore), le parole d'ordine (routineKeys), la domanda di fine sessione
    // (routineClosingAdmin), lo storico dei giri, «segna fidati» in blocco (ownerFiducia, uno per feedback).
    MANUTENTORE_ORDINE_SET: 'manutentore_ordine_set', // { ordine:['812','815.2'] } ([] lo svuota) → { ok, ordine } | { ok:false, error }
    ROUTINE_CHIAVI_ELENCO: 'routine_chiavi_elenco', // → { ok, keys:[{ slug, scope, label, revoked, lastUsedAt, account, rete, lavori, ambiente }] } | { ok:false, error }
    ROUTINE_CHIAVE_CREA: 'routine_chiave_crea',     // { slug, scope, label? } → { ok, slug, scope, passphrase } (la parola si vede solo qui) | { ok:false, error }
    ROUTINE_CHIAVE_REVOCA: 'routine_chiave_revoca', // { slug } → { ok } | { ok:false, error }
    ROUTINE_CHIAVE_IMPOSTA: 'routine_chiave_imposta', // { op:'account'|'rete'|'lavori'|'ambiente', slug, valore } → { ok } | { ok:false, error }
    ROUTINE_CHIUSURA_GET: 'routine_chiusura_get',   // → { ok, slots:[{ slot, testo }], ripiego, risposte:[{ t, chi, durata, domanda, answered, risposta }] } | { ok:false, error }
    ROUTINE_CHIUSURA_SET: 'routine_chiusura_set',   // { slot, testo } (testo vuoto toglie lo slot) → { ok } | { ok:false, error }
    STORICO_GIRI_GET: 'storico_giri_get',           // { da, a } (ms) → { ok, lavori:[…], troncato } | { ok:false, error }
    FIDUCIA_SEGNA_BLOCCO: 'fiducia_segna_blocco',   // { feedbackIds:[…] } → { ok, esiti:[{ feedbackId, ok, error?, rimessoInCoda? }] } | { ok:false, error }
    // Quanto manca a ogni aperto nella fila (SPEC-FILA § 2.10, `quanto` di ownerManutentore). Sola lettura, owner-only.
    FILA_QUANTO_GET: 'fila_quanto_get', // → { ok, accesa, voci: { [id]: { numero, posto, davanti?, giorni?, lettiPrima?, motivo?, su? } } } | { ok:false, error }
    // I cambi ai modelli predefiniti, del manutentore e dell'owner (#3180, `modelli.*` di ownerManutentore), e «Torna a
    // prima» su una funzione. Owner-only. `campo`: models.<funzione> | profiloLeggero.<funzione>.
    MODELLI_CAMBI_GET: 'modelli_cambi_get', // → { ok, righe: [{ id, campo, tipo, chi, atMs, prima, dopo, motivo, misura }] } | { ok:false, error }
    MODELLI_CAMBI_ANNULLA: 'modelli_cambi_annulla', // { campo } → { ok, campo, prima, dopo } | { ok:false, error }
    // Quanto ha speso il server coi modelli, per slot (#3431). Owner-only. Un periodo: { chiamate, spesa|null, senzaCosto }.
    COSTI_MODELLI_GET: 'costi_modelli_get', // → { ok, righe: [{ slot, nome, ieri, settimana, prima, modelli }] } | { ok:false, error }
    // Le partenze delle altre impostazioni (#3072). Owner-only, solo pagine di Filo (handlers/partenze.js).
    PARTENZE_GET: 'partenze_get', // { inMemoria? } →{ ok, gruppi, scartate } | { ok:false, error }
    PARTENZE_CAMBIA: 'partenze_cambia', // { voce, valore } (senza `valore`: quello del codice) → { ok, id?, invariato? } | { ok:false, error }
    PARTENZE_REGISTRO: 'partenze_registro', // { pagina? } → { ok, righe, dopo } | { ok:false, error }
    PARTENZE_ANNULLA: 'partenze_annulla', // { id } → { ok, id?, invariato? } | { ok:false, error }
    // Il taccuino che il manutentore fidato non legge (#3016): il testo di adesso se non è fidato, quello messo da
    // parte, le indicazioni mandate con una chiave. L'owner lo rimette dal suo canale (fidato) o scarta le indicazioni.
    MANUTENTORE_TACCUINO_GET: 'manutentore_taccuino_get', // → { ok, attuale: { testo, at, vuotoArrivatoAt?, versione } | null, messoDaParte: { testo, il, fiducia, segno } | null, indicazioniNonFidate: [{ id, giorno, testo }] } | { ok:false, error }
    // Porta quello che la pagina mostrava; se intanto è cambiato il rifiuto torna con la rilettura in `taccuino`.
    MANUTENTORE_TACCUINO_RIMETTI: 'manutentore_taccuino_rimetti', // { quale: 'attuale', versione } | { quale: 'messoDaParte', segno } | { quale: 'indicazioni', ids } → come GET | { ok:false, error, taccuino? }
    MANUTENTORE_INDICAZIONI_SCARTA: 'manutentore_indicazioni_scarta', // { ids: ['I-3'] } → come GET | { ok:false, error }
    ROUTINE_CREDITI_GET: 'routine_crediti_get', // → { ok, numeri, accounts: { A, B }, freni } | { ok:false, error }
    ROUTINE_CREDITI_SET: 'routine_crediti_set', // { riservaA?, tettoB?, usdPer100?, rinnovoA?, rinnovoB?, provaFino? } → { ok, numeri, accounts?, freni? } | { ok:false, error }
    ROUTINE_CREDITI_RESET: 'routine_crediti_reset', // { account: 'A'|'B', annulla? } → { ok, numeri, accounts, freni } | { ok:false, error } (#2884)
    // Le pause in corso di A, B, delle routine server e di quelle riservati, col motivo del rifiuto (#996), e
    // l'ultima decisione del pacemaker sulla riservati (#2069): sola lettura, dal server (routineLog op:'pause').
    // Owner-only, solo pagine di Filo.
    AUTOMATION_PAUSE_GET: 'automation_pause_get', // → { ok, pause: { A?, B?, serverA?, serverB?, riservatiA?, riservatiB? }, voci: { riservati?, server?: { fermo? } }, oraMs } | { ok:false, error }
    // Toglie a mano la pausa di una voce (#2560): colpi a zero, riprova al giro dopo. `gia` = non era più in pausa.
    AUTOMATION_PAUSE_TOGLI: 'automation_pause_togli', // { voce: 'A'|'serverB'|… } → { ok, voce, gia? } | { ok:false, error }
    // I lavori server che restano locali, dall'indice che scrive il server (#2826). Owner-only, solo pagine di Filo.
    ROUTINE_LOCALI_GET: 'routine_locali_get', // → { ok, lavori: { <id>: { motivi, ruolo, atMs, cause } } | null (indice assente) } | { ok:false, error }
    // Modello e sforzo del worker per fase (doc config/routines, campo
    // `roleModels` = { ruolo: { model?, effort? } }; regole in
    // src/shared/routineModelli.js). Una scrittura tocca UNA foglia; valore
    // vuoto = vale la definizione dell'agente. Le legge il SERVER quando
    // consegna un biglietto. Owner-only.
    AUTOMATION_ROLE_MODELS_GET: 'automation_role_models_get', // → { ok, roleModels } | { ok:false, error }
    AUTOMATION_ROLE_MODELS_SET: 'automation_role_models_set', // { ruolo, campo, valore } → { ok, letto, scritto, roleModels? } | { ok:false, error }
    // Il tetto di spesa dei giudici per i non fidati e la lunghezza che ricevono (config/automation, #1515; regole in
    // src/shared/spesaGiudici.js), con la spesa di oggi (`spesa: null` = non letta). Owner-only.
    AUTOMATION_JUDGE_BUDGET_GET: 'automation_judge_budget_get', // → { ok, tettoUsd, maxCaratteri, spesa, oraMs } | { ok:false, error }
    AUTOMATION_JUDGE_BUDGET_SET: 'automation_judge_budget_set', // { tettoUsd?, maxCaratteri? } → come sopra, `letto:false` se non riletto | { ok:false, error }
    // Log dei worker delle routine (doc config/automation, campo `workerLog`):
    // elenco degli ultimi worker spawnati, con ruolo e istante di avvio. Lo
    // scrive il server al rilascio di ogni biglietto; lo legge la tab "Log" della
    // dashboard Gestione. Owner-only, sola lettura dal client.
    WORKER_LOG_GET: 'worker_log_get',              // → { ok, entries:[{role,startedAt,num,motivo?}] } | { ok:false, error }
    // Registri del canale autenticato delle routine (spec docs/ROUTINE-AUTH-SPEC.md):
    // i RIFIUTI (una richiesta fuori dal perimetro del biglietto è il segnale
    // che qualcuno ha manipolato un lavoratore) e i CONFRONTI fra la scelta del
    // cammino su git e quella del server. Vivono in collezioni che nessun client
    // può leggere: si passa dalla callable owner-only del backend di sicurezza.
    ROUTINE_LOG_GET: 'routine_log_get',            // → { ok, rejections:[…], comparisons:[…], letture:[…], stabile:[…] } | { ok:false, error }
    // Fusioni bloccate dai controlli di sicurezza del server, in attesa
    // dell'owner: il server apre una richiesta che
    // aspetta il suo sì in Gestione (un lavoro locale provato non la apre: #908).
    // Vivono in una collezione che nessun client può leggere: si passa dalla
    // callable owner-only del backend di sicurezza.
    //
    // ORIGINE: solo pagine `filo://`. Un sito visitato non deve poter né sapere
    // che c'è una fusione in attesa (dice cosa sta facendo l'owner) né tentare
    // di approvarla o scartarla.
    MERGE_APPROVALS_GET: 'merge_approvals_get',        // → { ok, pending:[…], failed:[…], recent:[…], ttlMs } | { ok:false, error }
    MERGE_APPROVAL_APPROVE: 'merge_approval_approve', // { id } → { ok, result:'merged'|'conflict'|'stale', … } | { ok:false, error }
    MERGE_APPROVAL_DISCARD: 'merge_approval_discard',  // { id } → { ok, result:'discarded' } | { ok:false, error }
    // Una pratica ferma al cancello (design/l5) senza una richiesta viva: se la punta è ancora la versione esaminata, il server rifà L5 e la riapre legata a lei.
    MERGE_APPROVAL_RIAPRI: 'merge_approval_riapri',    // { feedbackId } → { ok, esito:'aperta'|'conflitto'|'senza_ramo'|'non_ferma'|'usata'|'lavoro_server'|'mosso'|'senza_controllo', requestId? } | { ok:false, error }
    // L'owner ha letto la bocciatura dell'audit di sicurezza (L4) e decide di
    // andare avanti lo stesso. Non è un via libera cieco: il cancello di
    // fusione (L5) resta, e parte subito dopo — l'esito dice se il ramo è
    // entrato in main o se si è aperta una richiesta da approvare.
    // Stessa origine e stesso cancello delle approvazioni di fusione: solo
    // pagine `filo://`, solo il proprietario. `mosso`/`senza_controllo`: la punta non è la versione letta da
    // verifica e audit, o non si sa quale fosse (#1040.1): niente fusione, niente richiesta.
    LIVELLO4_SALTA: 'livello4_salta',  // { feedbackId, sha } → { ok, esito:'riverifica'|'ricontrollo'|'fuso'|'bloccato'|'conflitto'|'ramo_assente'|'attesa_server'|'attesa_domanda'|'server_al_pc'|'rimandato'|'all_owner'|'mosso'|'senza_controllo', requestId? } | { ok:false, error }
    // Le domande all'owner (#1149, SPEC-DOMANDE.md §3), dalla callable ownerDomande: le azioni le applica il server,
    // che decide anche chi ha scritto ogni turno. Solo pagine `filo://`, solo il proprietario.
    DOMANDE_ELENCO: 'domande_elenco',       // { dopo?:<ms>, tutte?:bool } → { ok, domande:[…], riferimenti:{}, adesso } | { ok:false, error }
    DOMANDA_MOSTRA: 'domanda_mostra',       // { id:'D-n' } → { ok, domanda, riferimenti } | { ok:false, error }
    DOMANDA_RISPONDI: 'domanda_rispondi',   // { id, scelta?:<indice>, testo? } → { ok, domanda, esito } | { ok, inAttesa:true } (server in manutenzione, #2825: parte da sola) | { ok:false, error }
    // { ripresa?:'D-n', ritira?:'D-n' } → { ok, voci:[{ id, testo, scelta?, consiglio?, errore? }], ritirata? } (con `errore` il server
    // l'ha rifiutata: `ripresa` la toglie; `ritira` toglie una che aspetta, e `ritirata` dice se era ancora qui)
    DOMANDE_IN_ATTESA: 'domande_in_attesa',
    DOMANDA_ATTESA_FINITA: 'domanda_attesa_finita', // broadcast { id, ok, testo, errore? } | { id, ritirata:true } alle pagine di Filo: una risposta in attesa è partita, è stata rifiutata o ritirata
    // { ids:['D-n'…] } → { ok, esiti:[{ id, ok, etichetta?, esito?, nota?, errore?, inAttesa? }] } (esito come DOMANDA_RISPONDI; inAttesa: parte
    // da sola a manutenzione finita) | { ok:false, error }
    DOMANDE_CONSIGLIO: 'domande_consiglio',
    DOMANDA_ARCHIVIA: 'domanda_archivia',   // { id } → { ok, domanda } (chiusa senza azioni) | { ok:false, error }
    DOMANDA_RIAPRI: 'domanda_riapri',       // { id } → { ok, domanda } (un'archiviata senza azioni o una risposta automatica) | { ok:false, error }
    DOMANDA_ANNULLA: 'domanda_annulla',     // { id } → { ok, domanda } (una risposta registrata da una sessione: riaperta, feedback com'erano prima) | { ok:false, error }
    DOMANDA_FIDUCIA: 'domanda_fiducia',     // { id, fidata?: false per toglierla } → { ok, fiducia, domanda } (aperta o chiusa, #2078, #2982) | { ok:false, error }
    // Il link di un passo (`passi`, #1972) nel browser del computer: solo dalla Gestione, solo http e https.
    DOMANDA_APRI_PASSO: 'domanda_apri_passo', // { link } → { ok } | { ok:false, error }
    // Il rimedio di #2982: le domande abbassate solo dal guasto della fiducia, e il gesto che le segna fidate.
    DOMANDE_RIMEDIO: 'domande_rimedio',     // {} → { ok, voci: [{ id, titolo, stato, cause, principi, nonConfermati, lavori }] } | { ok:false, error }
    DOMANDE_RIMEDIO_SANA: 'domande_rimedio_sana', // { ids } → { ok, sanate, saltate: [{ id, perche }] } | { ok:false, error }
    // La parola d'ordine «owner non fidato» che «Discutiamone» copia (SPEC-SEDI §4.5): resta nel main, alla pagina
    // arriva solo se c'è. Solo dalla Gestione (services/parolaOwner.js).
    PAROLA_OWNER_STATO: 'parola_owner_stato', // {} → { ok, salvata, suDisco }
    PAROLA_OWNER_SALVA: 'parola_owner_salva', // { parola } → { ok, salvata, suDisco } | { ok:false, error }
    PAROLA_OWNER_TOGLI: 'parola_owner_togli', // {} → { ok, salvata:false } | { ok:false, error }
    DISCUTIAMONE_COPIA: 'discutiamone_copia', // { id:'D-n' } → { ok, conParola, riga } negli appunti di sistema | { ok:false, error }
    PAROLA_OWNER_CAMBIATA: 'parola_owner_cambiata', // broadcast { salvata } alle pagine di Filo, mai la parola
    // «Segna fidato» (#1148, SPEC-DOMANDE.md §1.5): la fiducia la scrive solo il server (callable ownerFiducia).
    // Solo pagine `filo://`, solo il proprietario. Callable non ancora pubblicata → errore che lo dice.
    FIDUCIA_SEGNA: 'fiducia_segna', // { feedbackId | radice (#1918), fidato?: false per toglierla } → { ok, fiducia?, cambiati? } | { ok:false, error }
    FIDUCIA_RADICI: 'fiducia_radici', // { feedbackId | domandaId } → { ok, fiducia, radici:[{ radice, tipo, valore, timbrata, testoUtente, daLeggere, timbrabile }] } | { ok:false, error }
    // Ramo e note di un lavoro dichiarati fidati com'erano (#2258): `prova` dice cosa, `visto` è la sua risposta.
    FIDUCIA_DICHIARA: 'fiducia_dichiara', // { feedbackId, prova?:true } → { ok, rami, stato, visto } | { ok, niente } ; { feedbackId, visto } → { ok } | { ok:false, error }
    // I non fidati di prima di #4388 (SPEC-DOMANDE.md §1.9), un gesto solo che si annulla: li giudica e li scrive il server.
    FIDUCIA_ARRETRATO: 'fiducia_arretrato', // { op:'elenco' } → { ok, fidati:[{ id, impronta, perche:[…] }], ignoti:[…] } ; { op:'segna', righe:[{ id, impronta }] } → { ok, il, segnati:[id], saltati:[{ id, perche }] } ; { op:'annulla', ids, il } → { ok, annullati:[id] } | { ok:false, error }
    // I compiti delle routine (SPEC-DOMANDE.md §6), dalla callable ownerCompiti: quelli delle fasi li scrive solo il
    // server; a mano se ne crea e annulla uno senza feedback. Solo pagine `filo://`, solo il proprietario.
    COMPITI_ELENCO: 'compiti_elenco',   // { storico?:<n>, prima?:<ms> } → { ok, aperti:[…], storico:[…], altri, adesso } | { ok:false, error }
    COMPITO_CREA: 'compito_crea',       // { compito:{ titolo, istruzioni?, urgenza, modello?, sforzo?, ambito? } } → { ok, id } | { ok:false, error }
    COMPITO_ANNULLA: 'compito_annulla', // { id:'C-n' } → { ok, id } | { ok:false, error }
    COMPITO_SBLOCCA: 'compito_sblocca', // un compito fermo per guasto: { id:'C-n' } → { ok, id } | { ok:false, error }
    // I compiti ricorrenti (SPEC-DOMANDE.md §4.1), dalla stessa callable: li scrive solo l'owner.
    RICORRENTI_ELENCO: 'ricorrenti_elenco', // {} → { ok, adesso, ricorrenti:[…], ambiti:[…] } | { ok:false, error }
    RICORRENTE_SALVA: 'ricorrente_salva',   // { ricorrente:{ id?, nome, testo, giorni, ora, ambito, urgenza, modello, sforzo, attivo, domandaFineTurno } } → { ok, id } | { ok:false, error }
    RICORRENTE_TOGLI: 'ricorrente_togli',   // { id } → { ok, id } (chiude anche l'istanza in attesa) | { ok:false, error }
    RICORRENTE_AVVIA: 'ricorrente_avvia',   // { id } → { ok, id, compitoId } | { ok:false, error }
    AMBITO_TOGLI: 'ambito_togli',           // { nome } → { ok, nome } (solo uno approvato dall'owner, non in uso) | { ok:false, error }
    // BROADCAST (main → pagine): l'elenco è cambiato, eccolo. Non è un
    // handler: nessuno lo "chiama", lo manda il main quando `npm run finish`
    // suona il campanello (services/mergeApprovalSignal.js) o quando l'owner
    // rientra nella finestra. Serve perché una pagina di gestione GIÀ APERTA se
    // ne accorga: prima l'elenco si leggeva solo all'apertura, e l'avviso di cui
    // parla il terminale non compariva mai sotto gli occhi di chi lo stava
    // aspettando. Porta il dato con sé (una lettura sola per tutte le pagine
    // aperte, invece di una per pagina) e va SOLO alle pagine filo://: dentro
    // ci sono nomi di rami e percorsi di file.
    MERGE_APPROVALS_CHANGED: 'merge_approvals_changed', // { pending:[…], failed:[…], recent:[…], ttlMs }

    // Bacheca e Deck builder dei Mazzi in pausa per chi non è owner (#1592), `nome` 'bacheca' | 'mazzi'.
    // IN_PAUSA_STATO (solo da Filo): { attendi? } → { ok, bacheca: stato, mazzi: stato },
    //   stato = { visible, owner, openToAll, letto }. `attendi` aspetta la prima lettura dell'interruttore.
    IN_PAUSA_STATO: 'in_pausa_stato',
    // Broadcast main → shell e pagine di Filo: { nome, visible } quando cambia chi la vede.
    IN_PAUSA_CAMBIATO: 'in_pausa_cambiato',
    // Gli interruttori di Gestione (SOLO owner, solo da Filo).
    //   GET { nome } → { ok, openToAll, letto } · SET { nome, openToAll } → { ok, openToAll } | { ok:false, error }.
    IN_PAUSA_GET: 'in_pausa_get',
    IN_PAUSA_SET: 'in_pausa_set',
    // Le app di Gestione scritte da un modello (#4302, SOLO owner, solo da filo://manage). `op` e cosa torna: il gestore,
    //   src/main/services/handlers/gestione/app.js. Il codice dell'app non arriva mai alla pagina.
    GESTIONE_APP: 'gestione_app',
    // Broadcast main → pagine di Filo: un'app è cambiata, o i suoi conti. Senza dati: chi ascolta richiede l'elenco.
    GESTIONE_APP_CAMBIATA: 'gestione_app_cambiata',
    // Broadcast main → pagine di Filo: { id } apri questa app di Gestione (dalla chat).
    GESTIONE_APP_APRI: 'gestione_app_apri',
    // Broadcast main → pagine di Filo: { scheda } dopo un'impostazione di Gestione cambiata dalla chat (#2249).
    GESTIONE_CAMBIATA: 'gestione_cambiata',
    // Le versioni di Filo ritirate (#2120, SOLO owner, solo da Filo).
    //   GET { } → { ok, ritirate:[v], pubblicate:[v]|null } · SET { versione, ritirata } → { ok, versione, ritirate, ultima }
    //   (`ultima`: è l'ultima pubblicata) | { ok:false, error }.
    VERSIONI_RITIRATE_GET: 'versioni_ritirate_get',
    VERSIONI_RITIRATE_SET: 'versioni_ritirate_set',
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
