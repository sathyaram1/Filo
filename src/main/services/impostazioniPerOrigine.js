// Cosa passa il confine fra Filo e una pagina che non è filo:// (i content script di un sito): liste di
// ciò che è AMMESSO, mai di ciò che si toglie: canali, domande, spinte, impostazioni, magazzino, azioni.
// Regole e sentinelle: tests/unit/impostazioniPerOrigine.test.mjs e tests/unit/domandeDaiSiti.test.mjs.
'use strict';

const OGNI_VOCE = '*';

// I canali del main su cui parla il preload delle pagine web (src/main/ipc.js li dichiara 'sito'): ognuno guarda da sé
// il frame che chiede. Gli altri rispondono solo alla barra e alle pagine di Filo (#589.1, #1527).
const CANALI_WEB = Object.freeze(new Set([
  'filo:message', 'ai-stream:start', 'ai-stream:abort',
  'filo:avvio-pagina', 'filo:fp-config', 'filo:gpc', 'filo:youtube-canale', 'filo:adblock-css', 'filo:permessi-stato', 'filo:adblock-tokens',
  'filo:youtube-regole', 'filo:youtube-rotto', 'filo:riquadro-mostra', 'filo:permessi-si', 'filo:permessi-scrittura',
  'filo:presenza', 'filo:immesso-utente', 'filo:immessi-in-attesa', 'filo:gesto-pagina', 'filo:gesto-di-filo',
  'filo:schermo-vecchio', 'filo:ripresa', 'filo:passkey-diagnosi', 'filo:apertura-scelta', 'filo:collegamento-a-file', 'filo:scaricamento-scelto',
  'filo:senza-rete', 'filo:trascino-immagine', 'filo:rilascio-riquadro', 'filo:rilascio-audio', 'filo:audio-diretto',
  'filo:gesto-trascinamento', 'filo:pdf-lasciati',
  'filo:dizionario-sbagliate', 'filo:dizionario-proposte', 'filo:dizionario-non-indirizzi', 'filo:menu-di-riserva', 'filo:finestra-davanti',
  'filo:chiudi-pagina', 'filo:cmd-freccia', 'filo:trascina-bordo', 'filo:conferma', 'filo:conferma-ritira',
  'filo:documento-riscritto', 'filo:esc-usato', 'filo:pezzi-aperti',
  'filo:volume-lettore', 'filo:volume-uscite', 'filo:volume-legge', 'filo:volume-fatto',
  'filo:pagina-al-buio', 'filo:pagina-al-buio-scarta', 'filo:memoria-locale', 'filo:memoria-locale-cambia',
]));

// Le domande (tipi di filo:message) che il codice di Filo dentro le pagine fa davvero: da un sito ogni altra si
// rifiuta. Chi ne aggiunge una in un content script la mette qui, col suo confine qui sotto.
const DOMANDE_WEB = Object.freeze(new Set([
  '_storage:get', '_storage:set', '_storage:remove', 'get_settings', 'update_settings',
  'accesso_credenziali', 'ad_skip_click', 'ad_skip_config', 'ad_skip_here', 'ai_request',
  'aiuto_alla_pagina', 'aiuto_allo_strato', 'aiuto_apri_file', 'aiuto_cerca_documenti', 'aiuto_commenti', 'aiuto_copia_pronta', 'aiuto_documenti_ferma',
  'aiuto_esito', 'aiuto_ferma', 'aiuto_mostra_file', 'aiuto_stato', 'aiuto_trascina_file',
  'appunti_di_filo', 'apri_collegamento_filo', 'apri_comunque', 'audio_host_check', 'auth_signin_clic', 'auth_status',
  'avvisi_zone', 'barra_etichette', 'barra_trascina', 'campi_delicati', 'chat_accanto',
  'capture_feedback_topbar', 'capture_visible_tab', 'clear_clipboard_history', 'close_other_menus', 'close_tab', 'combinazioni_stato', 'contagocce',
  'contatori_evento', 'contatori_uso', 'controlla_campo', 'cookies_accesso', 'cookies_answer_base', 'cookies_banner_tokens',
  'credenziali_inviate', 'credenziali_sito', 'credenziali_stato', 'cookies_config', 'cookies_frame_banner', 'cookies_outcome', 'cookies_rule', 'copy_image_to_clipboard',
  'copy_text_to_clipboard', 'correttore_impara', 'download_image', 'download_link',
  'download_media', 'eccezione_sito', 'eccezioni_sito_stato', 'esc_chiedi_tasto', 'esc_consumato', 'exit_fullscreen',
  'feedback_annotate', 'feedback_clear_draw', 'feedback_diagnosi', 'feedback_l0_anticipa', 'fetch_link_meta', 'fila_finestra',
  'fila_finestra_esegui', 'filo_aiuto_nuovo', 'filo_confirm_action',
  'filo_confirm_rifiutata', 'filo_conversazione_app', 'filo_run_action', 'filo_spento_imposta',
  'foto_apri', 'frame_translate_done', 'fullscreen_state', 'geo_propose_accept', 'geo_propose_dismiss', 'get_clipboard_history',
  'gettone_scheda', 'icon_layout_drop', 'icon_layout_get', 'icona_del_sito', 'icona_usata', 'image_bytes', 'image_copied',
  'image_provenance', 'immagine_trascinata', 'key_fallback_shown', 'lettore_audio_apri', 'lettore_video', 'lettore_video_apri', 'link_esame', 'link_fermato', 'menu_del_sito_imposta',
  'menu_del_sito_scelto', 'menu_in_un_riquadro', 'nav_back', 'open_home', 'open_new_tab', 'open_options', 'open_spellcheck_page', 'open_url',
  'path_collectable', 'pdf_dal_riquadro', 'precarico_giudica', 'precarico_pagina', 'precarico_stato', 'proposta_email', 'push_clipboard_entry', 'put_back_clipboard_entry', 'redteam_submit', 'redteam_visibility',
  'remove_clipboard_entry', 'replace_misspelling', 'riquadri_per_testo', 'riquadri_prepara', 'riquadro_apri', 'riquadro_cookie_cambia',
  'riquadro_cookie_risposta', 'riquadro_cookie_segnala', 'riquadro_cookie_stato', 'riquadro_nascondi', 'riquadro_segreti_qui',
  'risposta_in_attesa', 'run_in_top_frame', 'safebrowse_get', 'safebrowse_links', 'save_link', 'save_page',
  'save_path', 'save_streaming_video', 'scheda_nel_riquadro', 'set_saved_page_thumb', 'share_address', 'shell_action',
  'shortcut_receipt', 'strato_menu_aggiorna', 'strato_menu_apri',
  'strato_menu_chiudi', 'strumenti_ispeziona', 'submit_feedback', 'tab_activity', 'tab_dominant_color', 'tab_identity_color', 'testo_campi',
  'toggle_fullscreen', 'translate_frames', 'trascrivi_media_prepara', 'tts_reading_state', 'tts_reading_status',
  'tts_stop_reading', 'tts_synth', 'update_clipboard_description', 'wallet_invite_open', 'web_search',
]));

// Le fotografie: da un sito le chiede solo la scheda in primo piano, che inquadra sé stessa;
// una di sfondo avrebbe la pagina che l'utente sta guardando.
const DOMANDE_WEB_IN_VISTA = Object.freeze(new Set(['capture_visible_tab', 'capture_feedback_topbar']));

// Quelle che cambiano ciò che l'utente guarda (barra, schermo intero, schede e finestre davanti, l'ombra del
// feedback, la lettura altrove): da un sito solo la scheda in primo piano, da ogni suo riquadro.
const DOMANDE_WEB_SCHEDA_IN_VISTA = Object.freeze(new Set([
  'shell_action', 'toggle_fullscreen', 'exit_fullscreen', 'open_url', 'open_new_tab', 'open_home', 'open_options',
  'open_spellcheck_page', 'auth_signin_clic', 'filo_run_action', 'filo_confirm_action', 'feedback_annotate',
  'feedback_clear_draw', 'tts_stop_reading', 'apri_collegamento_filo', 'apri_comunque', 'wallet_invite_open',
  'aiuto_apri_file', 'aiuto_mostra_file', 'fila_finestra_esegui', 'gettone_scheda', 'strumenti_ispeziona', 'share_address',
  'chat_accanto', 'foto_apri', 'contagocce', 'lettore_audio_apri', 'lettore_video_apri', 'pdf_dal_riquadro',
]));
// Spegnere l'ombra e nascondere la carta di una scheda restano liberi: li chiede anche una pagina che va in secondo piano.
const vuoleLaScheda = (type, msg) => DOMANDE_WEB_SCHEDA_IN_VISTA.has(type)
  && !(type === 'feedback_annotate' && !(msg && msg.on))
  && !(type === 'gettone_scheda' && msg && msg.op === 'nascondi');

// La barra in alto porta i titoli delle altre schede: a un sito la si fotografa solo mentre
// l'utente ci ha disegnato sopra, l'unico motivo per cui il riquadro del feedback la chiede.
const DOMANDE_WEB_COL_DISEGNO = Object.freeze(new Set(['capture_feedback_topbar']));

// Il «Ha funzionato?» dell'Aiuto pubblica i passi per chi userà Filo su quel sito: da un sito vale solo per
// l'indirizzo della pagina che lo chiede, o un sito scriverebbe i percorsi di un altro.
const INDIRIZZO_DELLA_DOMANDA = new Map([['save_path', (msg) => msg && msg.payload && msg.payload.session && msg.payload.session.rawUrl]]);
function sulSitoDelMittente(type, msg, indirizzi) {
  const leggi = INDIRIZZO_DELLA_DOMANDA.get(type);
  if (!leggi) return true;
  const host = hostDi(leggi(msg));
  return Boolean(host) && (indirizzi || []).some((u) => hostDi(u) === host);
}

// `inVista`: il frame principale di ciò che l'utente vede (le foto); `schedaInVista`: chi chiede sta in ciò che l'utente
// guarda e usa, da qualunque suo riquadro. Le calcola il main con la regola di appuntiDaiSiti.js.
function domandaAmmessaDaUnSito(type, { inVista = false, schedaInVista = false, disegnoSullaBarra = false, indirizzi = [] } = {}, msg = null) {
  if (typeof type !== 'string' || !DOMANDE_WEB.has(type)) return false;
  if (DOMANDE_WEB_IN_VISTA.has(type) && inVista !== true) return false;
  if (vuoleLaScheda(type, msg) && schedaInVista !== true) return false;
  if (!sulSitoDelMittente(type, msg, indirizzi)) return false;
  return !DOMANDE_WEB_COL_DISEGNO.has(type) || disegnoSullaBarra === true;
}

// Quelle che il codice di Filo nelle pagine fa solo dopo un gesto dell'utente (Salva per dopo, l'invio di un
// feedback, gli scaricamenti, un altro paese, il «Ha funzionato?», l'invito, le voci del menu) e gli scomparti che scrive solo
// così (dizionario, correzioni): da un sito vogliono un gesto vero e recente su quella scheda.
const DOMANDE_WEB_COL_GESTO = Object.freeze(new Set([
  'save_page', 'save_link', 'set_saved_page_thumb', 'update_settings', 'submit_feedback',
  'redteam_submit', 'download_image', 'download_media', 'download_link', 'save_streaming_video', 'geo_propose_accept',
  'save_path', 'icon_layout_drop', 'icona_usata', 'eccezione_sito', 'feedback_l0_anticipa', 'fila_finestra_esegui',
  'riquadro_nascondi', 'trascrivi_media_prepara', 'wallet_invite_open', 'strumenti_ispeziona', 'share_address',
  'credenziali_sito', 'lettore_audio_apri', 'pdf_dal_riquadro',
  // Il contagocce copre lo schermo e su un Mac chiede il permesso di registrarlo: mai senza il clic dell'utente.
  'contagocce',
]));
const CHIAVI_STORAGE_WEB_COL_GESTO = Object.freeze(['sn_personal_dict', 'sn_autocorrect']);
// Un gesto, una scrittura: la lista tiene le ultime mille, e un «Ha funzionato?» costa due chiamate al modello.
const DOMANDE_WEB_UNA_PER_GESTO = Object.freeze(new Set(['save_page', 'save_link', 'save_path', 'contagocce']));

/** La domanda di un sito vuole un gesto dell'utente? PURA. */
function vuoleUnGesto(type, msg = null) {
  if (DOMANDE_WEB_COL_GESTO.has(type)) return true;
  let chiavi = [];
  if (type === '_storage:set') chiavi = msg && msg.obj && typeof msg.obj === 'object' ? Object.keys(msg.obj) : [];
  else if (type === '_storage:remove') chiavi = msg ? [].concat(msg.keys) : [];
  return chiavi.some((k) => CHIAVI_STORAGE_WEB_COL_GESTO.includes(k));
}

// Ciò che i content script leggono davvero, campo per campo anche dentro le sezioni
// (`true` solo per valori tutti dell'utente): un segreto aggiunto domani resta a casa.
const CAMPI_WEB = Object.freeze({
  theme: true,
  themeTokens: true,
  tabColor: Object.freeze({
    soglia_saturazione: true, peso_centralita: true, bucket_tinta: true,
    saturazione_tab: true, luminosita_tab: true, opacita_tab: true,
  }),
  blocklist: true,
  // I siti dove il tasto destro apre il loro menu (#975): come i siti esclusi, arriva solo la voce del frame che chiede.
  menuDelSito: Object.freeze({ siti: true }),
  // Il tasto destro a icone (#2555): grandezza e colonne, due numeri dell'utente.
  menuIcone: true,
  // L'Aiuto spento (#841) toglie la sua voce dal tasto destro anche sui siti.
  featureFlags: Object.freeze({ spellcheck: true, spellcheckContext: true, help: true }),
  // «Ispeziona» nel tasto destro solo con gli strumenti per sviluppatori accesi (#981).
  strumentiSviluppo: Object.freeze({ enabled: true }),
  // Il correttore (#1446): la parte del modello, le ripetizioni e i tempi dei due controlli; la correzione automatica e
  // quante volte serve per imparare (#1447); i segnaposti (#1448).
  correttore: Object.freeze({
    modelloErrori: true, ripetizioni: true, pausaRapidoMs: true, ogniRapidoMs: true, pausaRagionatoMs: true, segnaposti: true,
    automatica: true, accettiPerImparare: true, annulliPerImparare: true, riscrittePerImparare: true,
  }),
  // La spiegazione che parte da sola alla selezione (#818): spenta, la pagina aspetta il tasto destro.
  spiegaAnticipata: true,
  // Le sezioni nascoste della pagina: tradotte subito o quando si aprono (#1290).
  traduzionePagina: true,
  // I tasti di Spiega e Aiuto scelti dall'utente (#842): il menu del tasto destro li scrive accanto alle voci.
  scorciatoie: true,
  // Le combinazioni delle icone (#2556): senza nessuna, la pagina non segue né fuoco né puntatore.
  combinazioni: true,
  tts: Object.freeze({ voice: true, rate: true, pitch: true }),
  // Quanto restano gli avvisi di Filo dentro la pagina: la durata delle Preferenze vale anche lì, con quelle proprie
  // delle conferme brevi e degli avvisi con un pulsante (#1289).
  notifications: Object.freeze({ durationSec: true, breviSec: true, pulsanteSec: true }),
  // Il microfono dell'Aiuto su una pagina: finito di parlare, la richiesta parte da sola o resta da correggere.
  dictation: Object.freeze({ autoSend: true, silenceSec: true, cancelSec: true }),
  models: Object.freeze({ transcribe_audio: true }),
  // Voci aperte (le scrive anche l'owner dalla config condivisa): di ognuna
  // passa solo quanto serve al menu della dettatura per scegliere il modello.
  modelRegistry: Object.freeze({
    [OGNI_VOCE]: Object.freeze({ provider: true, model: true, openrouter: true, label: true, inputs: true, outputs: true }),
  }),
});

// Ciò che un content script SCRIVE nelle impostazioni: la voce della dettatura
// scelta dal menu. Tutto il resto (proxy, protezioni, spesa, stile…) solo da Filo.
const CAMPI_WEB_SCRITTURA = Object.freeze({
  models: Object.freeze({ transcribe_audio: true }),
});

// I messaggi spinti a tutte le schede che il codice di Filo dentro le pagine
// ascolta. Un tipo nuovo non raggiunge i siti finché non lo si aggiunge qui: ogni
// spinta a più schede passa da messaggioPerDestinazione (sentinella nei test unit).
const SPINTE_WEB = Object.freeze(new Set([
  'settings_updated',
  'cookies_config_update',
  'ad_skip_config_update',
  'feedback_draw_state',
  'show_toast',
  'tts_global_reading',
  'tts_stop',
  'fullscreen_changed',
  'form_recheck',
  'form_sent',
  // Dizionario, correzioni e parole da non correggere del correttore (#1447): correttoreSpinte.js.
  'correttore_memorie',
  // Dove stanno le icone, per la fila del tasto destro (#1434): solo id di Filo, niente della persona.
  'icon_layout_changed',
  // «Rileggi la voce Invia attacco» (#991): nessun dato, la risposta la chiede il content script.
  'redteam_verificato_changed',
  // «Questa segnalazione è partita» (#1681.1): porta il testo, e chi la manda la tiene al sito dove è stato scritto.
  'feedback_bozza_partita',
]));

// Quelli che si mostrano una volta sola, nella pagina in vista: a un sito vanno
// solo al frame principale della scheda in primo piano, che è l'unico a mostrarli.
const SPINTE_WEB_IN_VISTA = Object.freeze(new Set(['show_toast']));

// Gli scomparti del magazzino che i content script usano. `settings` si legge
// (ritagliato) ma non si scrive mai da un sito. Il segno dei feedback no: uguale su ogni sito,
// riconoscerebbe l'utente ovunque; al feedback mandato da un sito lo mette il main (#589.1).
const CHIAVI_STORAGE_WEB = Object.freeze([
  'settings',
  'sn_personal_dict',
  'sn_autocorrect',
]);
const CHIAVI_STORAGE_WEB_SCRITTURA = Object.freeze(CHIAVI_STORAGE_WEB.filter((k) => k !== 'settings'));

// Le bozze dei riquadri (feedback, attacco red-team) scritte in un sito restano a quel sito (#1071): ognuno legge e
// scrive solo le chiavi che portano la SUA origine, quella del riquadro che chiede e non della scheda (un riquadro
// incorporato è un altro sito). Un documento senza origine (sandbox, data:) non ne ha: «null» è di tutti.
const BOZZE_PER_SITO = Object.freeze(['sn_feedback_draft_text', 'sn_feedback_rimessa', 'sn_redteam_attack_draft', 'sn_redteam_desc_draft']);
const chiaveDelSito = (k, origineRiquadro) => typeof k === 'string' && typeof origineRiquadro === 'string'
  && origineRiquadro !== '' && origineRiquadro !== 'null'
  && BOZZE_PER_SITO.some((b) => k === `${b}@${origineRiquadro}`);

// Le azioni di Filo che il codice dentro un sito chiede: la barra d'aiuto propone un
// feedback e apre i link («apri in una nuova scheda»). Il resto no, nemmeno confermato:
// la conferma nella pagina la dà anche il sito.
const AZIONI_WEB = Object.freeze(new Set(['INVIA_FEEDBACK', 'NAVIGA']));

// Le funzioni AI che il codice di Filo dentro un sito chiede (#592.3): spiega, traduci, descrivi e trascrivi, la
// modifica di un testo, il correttore, l'Aiuto. Il prompt lo compone il main dai dati: da un sito un elenco di messaggi
// già fatto non vale (ignorato su filo:message, rifiutato sul canale a pezzi), e lo stile dell'utente non entra.
// Sentinella: tests/unit/aiDaUnSito.test.mjs (ogni azione che i content script chiedono sta qui).
const AI_WEB = Object.freeze(new Set([
  'explain', 'explain_deep', 'explain_link', 'translate_selection', 'translate_page', 'describe_image',
  'transcribe_image', 'transcribe_audio', 'edit_text', 'help', 'spellcheck_semantic', 'spellcheck_context',
]));
// La cronologia dell'Aiuto la scrive la pagina: domande e risposte, mai un messaggio di sistema. Le domande dopo una
// risposta del riquadro (`turniDopo`) le ripulisce chi compone il prompt (chiamateModello.js), da ogni origine.
const RUOLI_DEI_TURNI = new Set(['user', 'assistant']);
const soloTurni = (turni) => (Array.isArray(turni) ? turni.filter((m) => m && RUOLI_DEI_TURNI.has(m.role)) : turni);

/** La richiesta AI di un sito come la lascia passare il main: null se si rifiuta, se no il payload ripulito. PURA. */
function richiestaAIDaUnSito(action, payload, { aPezzi = false } = {}) {
  if (typeof action !== 'string' || !AI_WEB.has(action)) return null;
  const p = payload && typeof payload === 'object' && !Array.isArray(payload) ? { ...payload } : {};
  if (own(p, 'messages')) {
    if (aPezzi) return null;
    delete p.messages;
  }
  if (own(p, 'history')) p.history = soloTurni(p.history);
  return p;
}

// Da un sito NAVIGA apre solo indirizzi web, che il sito sa già aprire da sé; le
// pagine di Filo no. Un indirizzo senza schema lo completa l'apertura con https.
function indirizzoWeb(url) {
  const s = String(url ?? '').trim();
  if (!s) return false;
  try { return ['http:', 'https:'].includes(new URL(s).protocol.toLowerCase()); } catch (_) { return true; }
}

const isFilo = (url) => String(url || '').startsWith('filo://');

// Un destinatario vale come Filo solo se lo è anche la scheda che lo contiene:
// l'indirizzo di un riquadro lo sceglie la pagina, e un sito può puntarlo su filo://.
const destinazioneFilo = (url, pagina) => isFilo(url) && (pagina === undefined || isFilo(pagina));

const hostDi = (url) => { try { return new URL(String(url || '')).hostname; } catch (_) { return ''; } };

const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

function proietta(valore, regola) {
  if (regola === true) return valore;
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) return undefined;
  const out = {};
  const chiavi = own(regola, OGNI_VOCE) ? Object.keys(valore) : Object.keys(regola).filter((k) => own(valore, k));
  for (const k of chiavi) {
    if (k === '__proto__') continue;
    const sotto = proietta(valore[k], own(regola, OGNI_VOCE) ? regola[OGNI_VOCE] : regola[k]);
    if (sotto !== undefined) out[k] = sotto;
  }
  return out;
}

// Ogni campo di `valore`, a ogni livello, è previsto dalla regola?
function dentroLaRegola(valore, regola) {
  if (regola === true) return true;
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) return false;
  return Object.keys(valore).every((k) => {
    if (k === '__proto__') return false;
    const sotto = own(regola, OGNI_VOCE) ? regola[OGNI_VOCE] : (own(regola, k) ? regola[k] : undefined);
    return sotto !== undefined && dentroLaRegola(valore[k], sotto);
  });
}

// Dei siti esclusi arriva solo la voce che tocca `indirizzi` (il riquadro e la
// scheda che lo contiene), con lo stesso confronto del content script.
function esclusiDelSito(elenco, indirizzi) {
  if (!Array.isArray(elenco)) return [];
  const host = (indirizzi || []).map(hostDi).filter(Boolean);
  return elenco.filter((d) => typeof d === 'string' && d && host.some((h) => h === d || h.endsWith(`.${d}`)));
}

function impostazioniPerWeb(settings, indirizzi = []) {
  if (!settings || typeof settings !== 'object') return settings;
  const out = proietta(settings, CAMPI_WEB);
  if (own(out, 'blocklist')) out.blocklist = esclusiDelSito(out.blocklist, indirizzi);
  if (out.menuDelSito && own(out.menuDelSito, 'siti')) out.menuDelSito.siti = esclusiDelSito(out.menuDelSito.siti, indirizzi);
  // Un token delle sole pagine di Filo (l'immagine della home, #2649) non arriva ai siti: il suo nome è un segno di chi sei.
  if (out.themeTokens && typeof out.themeTokens === 'object') {
    if (!globalThis.SN_THEME_TOKENS) require('../../shared/themeTokens.js');
    const T = globalThis.SN_THEME_TOKENS;
    out.themeTokens = Object.fromEntries(Object.entries(out.themeTokens).filter(([n]) => T.get(n) && !T.get(n).soloFilo));
  }
  return out;
}

// Le risposte che portano l'elenco di tutti i siti: a un sito torna solo la sua voce, come nella lettura delle
// impostazioni. Una domanda ammessa che risponde con dati degli altri siti si ritaglia qui (#589.1).
const RISPOSTE_WEB = new Map([
  ['filo_spento_imposta', (r, indirizzi) => ({ ...r, siti: esclusiDelSito(r.siti, indirizzi) })],
  ['menu_del_sito_imposta', (r, indirizzi) => ({ ...r, siti: esclusiDelSito(r.siti, indirizzi) })],
]);
function rispostaPerUnSito(type, risposta, indirizzi = []) {
  const ritaglia = RISPOSTE_WEB.get(type);
  if (!ritaglia || !risposta || typeof risposta !== 'object' || !own(risposta, 'siti')) return risposta;
  return ritaglia(risposta, indirizzi);
}

function impostazioniPerOrigine(settings, origine, indirizzi = [origine]) {
  return isFilo(origine) ? settings : impostazioniPerWeb(settings, indirizzi);
}

// Il riquadro che chiede e la scheda che lo contiene: i due indirizzi che il
// content script confronta coi siti esclusi.
function indirizziDelMittente(sender) {
  let riquadro = '';
  try { riquadro = String(sender?.frame?.url || ''); } catch (_) { riquadro = ''; }
  return [riquadro, String(sender?.tab?.url || sender?.url || '')];
}

// #843 — dall'Aiuto di un sito si spegne o si riaccende Filo solo lì: si aggiunge il nome del sito, si tolgono le voci
// che lo coprono. Mai un altro sito, che il testo della pagina potrebbe far nominare.
function filoSulSitoStesso(action, origine) {
  const N = globalThis.SN_NOMI_SITO || require('../../shared/nomiSito.js');
  const D = globalThis.SN_PAGINE_DELICATE || require('../../shared/pagineDelicate.js');
  if (!globalThis.SN_PREF) require('../../shared/preferences.js');
  const P = globalThis.SN_PREF;
  const chiave = action.chiave ?? action.key ?? action.nome ?? action.name ?? action.preferenza;
  const setter = P.setterDellaChiave(chiave);
  if (!setter || setter.scrive.length !== 1 || setter.scrive[0] !== 'blocklist') return false;
  const host = hostDi(origine);
  const sito = N.daScritto(host);
  if (!sito) return false;
  const r = D.risolviSchede(action.valore ?? action.value ?? action.valoreNuovo ?? action.val, { schede: [], attiva: origine });
  const b = r.rifiuto ? null : P.buildPreferencePartial(chiave, r.valore);
  const e = b && !b.rifiuto && b.elenco;
  if (!e || !e.voci.length) return false;
  if (e.op === 'aggiungi') return e.voci.every((v) => v === sito);
  return e.op === 'togli' && e.voci.every((v) => N.copre(v, host));
}

function azioneAmmessaDa(action, origine) {
  if (isFilo(origine)) return true;
  if (!action || typeof action !== 'object') return false;
  const type = String(action.type || '').toUpperCase();
  if (type === 'IMPOSTA_PREFERENZA') {
    try { return filoSulSitoStesso(action, origine); } catch (_) { return false; }
  }
  if (!AZIONI_WEB.has(type)) return false;
  return type !== 'NAVIGA' || indirizzoWeb(action.url ?? action.href ?? action.link);
}

// Un salvataggio di preferenze chiesto da un sito passa solo se tocca soltanto
// i campi di CAMPI_WEB_SCRITTURA: altrimenti si rifiuta intero.
function scritturaImpostazioniAmmessa(incoming, origine) {
  if (isFilo(origine)) return true;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) return false;
  return dentroLaRegola(incoming, CAMPI_WEB_SCRITTURA);
}

// Per le spinte: `null` = «a questo destinatario non si manda». Verso un sito passano i
// tipi di SPINTE_WEB con le impostazioni ritagliate; `pagina` è la scheda che contiene
// il riquadro, `dove` dice se la scheda è in primo piano e se chi riceve è un riquadro.
function messaggioPerDestinazione(message, url, pagina, dove = {}) {
  if (destinazioneFilo(url, pagina) || !message || typeof message !== 'object') return message;
  if (!SPINTE_WEB.has(message.type)) return null;
  if (SPINTE_WEB_IN_VISTA.has(message.type) && (dove.inVista !== true || dove.riquadro)) return null;
  if (!own(message, 'settings')) return message;
  return { ...message, settings: impostazioniPerWeb(message.settings, [url, pagina]) };
}

// L'avviso breve che Filo manda alle pagine entra nel filo una volta, per quante schede lo ricevano (#1561).
function avvisoNelFilo(message) {
  const M = globalThis.SN_MSG && globalThis.SN_MSG.MSG;
  if (!message || !M || message.type !== M.SHOW_TOAST) return;
  try { require('./accaduti').avviso(message.text, 'pagina', { messaggio: message }); } catch (_) {}
}

// Una spinta a una scheda, frame per frame (#405: i content script girano anche nei
// riquadri), ognuno col messaggio ritagliato sul suo indirizzo e su `inVista` (la
// scheda in primo piano della finestra). Ogni spinta a più schede passa da qui.
// `soloFrame(url)` restringe la spinta ai frame che lo meritano (un dato di un sito solo ai suoi).
function spingiAllaScheda(wc, message, { inVista = false, soloFrame = null } = {}) {
  if (!wc || wc.isDestroyed?.()) return;
  avvisoNelFilo(message);
  let pagina = '';
  try { pagina = String(wc.getURL() || ''); } catch (_) { pagina = ''; }
  let frames = null;
  try { frames = wc.mainFrame && wc.mainFrame.framesInSubtree; } catch (_) { frames = null; }
  if (!frames || !frames.length) {
    if (soloFrame && !soloFrame(pagina)) return;
    try { const m = messaggioPerDestinazione(message, pagina, undefined, { inVista }); if (m) wc.send('filo:broadcast', m); } catch (_) {}
    return;
  }
  for (const f of frames) {
    try {
      if (f.detached || (soloFrame && !soloFrame(f.url))) continue;
      const m = messaggioPerDestinazione(message, f.url, pagina, { inVista, riquadro: Boolean(f.parent) });
      if (m) f.send('filo:broadcast', m);
    } catch (_) {}
  }
  // I riquadri di Filo sopra la pagina (#1509.1) ricevono quello che riceve lei, ritagliato per lei; gli avvisi li
  // mostra la pagina.
  let strato = null;
  try { strato = require('../stratoDeiRiquadri').stratoDellaPagina(wc); } catch (_) { strato = null; }
  if (strato && (!soloFrame || soloFrame(pagina))) {
    try { const m = messaggioPerDestinazione(message, pagina, pagina, { inVista, riquadro: true }); if (m) strato.send('filo:broadcast', m); } catch (_) {}
  }
}

// Una finestra riceve solo nel frame principale: la shell, oppure una finestra
// aperta da un sito (i popup di accesso), che vale come sito.
function spingiAllaFinestra(win, message, { soloFrame = null } = {}) {
  avvisoNelFilo(message);
  try {
    const wc = win && win.webContents;
    if (!wc || wc.isDestroyed?.() || (soloFrame && !soloFrame(wc.getURL()))) return;
    const m = messaggioPerDestinazione(message, wc.getURL(), undefined, { inVista: Boolean(win.isFocused?.()) });
    if (m) wc.send('filo:broadcast', m);
  } catch (_) {}
}

// Le chiavi che un sito può chiedere al magazzino, nella stessa forma della
// richiesta (null = tutte le sue, stringa, elenco, oggetto coi valori di ripiego).
// Le chiavi che restano al main (SN_CONST.CHIAVI_STORAGE_SOLO_MAIN): nemmeno una pagina filo:// le legge o le scrive.
function chiaviSoloMain() {
  if (!globalThis.SN_CONST) require('../../shared/constants.js');
  return globalThis.SN_CONST.CHIAVI_STORAGE_SOLO_MAIN;
}

/** Il valore letto dal magazzino senza le chiavi del main: anche una lettura di tutto (`null`) le perde. */
function senzaChiaviSoloMain(valore) {
  if (!valore || typeof valore !== 'object') return valore;
  const via = chiaviSoloMain().filter((k) => own(valore, k));
  if (!via.length) return valore;
  const out = { ...valore };
  for (const k of via) delete out[k];
  return out;
}

function chiaviStoragePerOrigine(keys, origine, origineRiquadro) {
  if (isFilo(origine)) {
    const ammessa = (k) => !chiaviSoloMain().includes(k);
    if (typeof keys === 'string') return ammessa(keys) ? keys : [];
    if (Array.isArray(keys)) return keys.filter(ammessa);
    if (keys && typeof keys === 'object') {
      const out = {};
      for (const k of Object.keys(keys)) if (ammessa(k)) out[k] = keys[k];
      return out;
    }
    return keys;
  }
  const ammessa = (k) => typeof k === 'string' && (CHIAVI_STORAGE_WEB.includes(k) || chiaveDelSito(k, origineRiquadro));
  if (keys == null) return [...CHIAVI_STORAGE_WEB];
  if (typeof keys === 'string') return ammessa(keys) ? keys : [];
  if (Array.isArray(keys)) return keys.filter(ammessa);
  if (typeof keys === 'object') {
    const out = {};
    for (const k of Object.keys(keys)) if (ammessa(k)) out[k] = keys[k];
    return out;
  }
  return [];
}

// Scrivere o togliere scomparti da un sito: solo quelli dei content script.
function scritturaStorageAmmessa(keys, origine, origineRiquadro) {
  const elenco = Array.isArray(keys) ? keys : [keys];
  if (elenco.some((k) => chiaviSoloMain().includes(k))) return false;
  if (isFilo(origine)) return true;
  return elenco.every((k) => typeof k === 'string'
    && (CHIAVI_STORAGE_WEB_SCRITTURA.includes(k) || chiaveDelSito(k, origineRiquadro)));
}

// Letture dello storage grezzo (chrome.storage.local.get): la chiave `settings`
// segue la stessa regola delle risposte e delle spinte.
function storagePerOrigine(valore, origine, chiave = 'settings', indirizzi = [origine]) {
  if (isFilo(origine) || !valore || typeof valore !== 'object' || !own(valore, chiave)) return valore;
  return { ...valore, [chiave]: impostazioniPerWeb(valore[chiave], indirizzi) };
}

module.exports = {
  CANALI_WEB,
  DOMANDE_WEB,
  DOMANDE_WEB_IN_VISTA,
  DOMANDE_WEB_SCHEDA_IN_VISTA,
  DOMANDE_WEB_COL_DISEGNO,
  DOMANDE_WEB_COL_GESTO,
  CHIAVI_STORAGE_WEB_COL_GESTO,
  DOMANDE_WEB_UNA_PER_GESTO,
  domandaAmmessaDaUnSito,
  vuoleUnGesto,
  RISPOSTE_WEB,
  rispostaPerUnSito,
  CAMPI_WEB,
  CAMPI_WEB_SCRITTURA,
  SPINTE_WEB,
  SPINTE_WEB_IN_VISTA,
  CHIAVI_STORAGE_WEB,
  BOZZE_PER_SITO,
  AZIONI_WEB,
  AI_WEB,
  richiestaAIDaUnSito,
  isFilo,
  impostazioniPerWeb,
  impostazioniPerOrigine,
  indirizziDelMittente,
  azioneAmmessaDa,
  scritturaImpostazioniAmmessa,
  messaggioPerDestinazione,
  spingiAllaScheda,
  spingiAllaFinestra,
  chiaviStoragePerOrigine,
  scritturaStorageAmmessa,
  storagePerOrigine,
  senzaChiaviSoloMain,
};
