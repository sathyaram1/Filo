// Le chiamate ai modelli: buildMessages, handleAIRequest, handleStream, la trascrizione, lezioni e compattazione.
// Libreria nata da handlers.js: niente registrazioni di messaggi qui.

const Defaults = require('./defaultsStore');
const { settingsForOwnerAction } = require('./resolveSupportModel');
const ContatoriServizio = require('./contatoriServizio');
const ContestoFilo = require('./contestoFilo');
const Compattazione = require('./compattazioneFilo');
const Foto = require('./fotoDellaPagina');
const { conLeFoto } = require('./fotoPerAssistente');
const Trascrizione = require('./trascrizioneYoutube');
const { SN_CONST } = globalThis;
const { ACTIONS, PROMPTS } = SN_CONST;
const History = globalThis.SN_HISTORY;
const AICache = globalThis.SN_AI_CACHE;
const Fx = globalThis.SN_FX;
const Paths = globalThis.SN_PATHS;
const LlmsTxt = globalThis.SN_LLMS_TXT;
const FiloMem = globalThis.SN_FILO_MEMORY;
const { unUsoContato } = require('./handlersComuni');
const { Gate, getEffectiveSettings, modelForAction, modelloSceltoDallUtente, buildAttemptChain } = require('./impostazioniEffettive');
const AnticipiSospesi = require('./anticipiSospesi').condivisa;
const { lettureDellAiuto, storiaAiutoConLetture, notaDeiGettoni } = require('./osservazioniPerModello');

// ─── helpers (identici al background.js originale) ──────────────────────────

// I percorsi condivisi li impacchetta SN_PATHS_SAFETY (src/shared/pathsSafety.js):
// li ripulisce di nuovo in lettura e li chiude fra le due marcature che il
// prompt dichiara «contenuto esterno». Il perché sta lì in testa (#585).
function formatKnownPathsForPrompt(rawPaths) {
  return globalThis.SN_PATHS_SAFETY.formatKnownPathsForPrompt(rawPaths);
}

// Le risposte che non scorrono nella pagina (l'Aiuto, la chat dell'editor, «Spiega» senza stream) escono coi conti
// fatti: la bolla e la cronologia che torna al modello leggono numeri, mai «[[calc: …]]» (#724.5, #1260).
// Se il modello ha letto i cambi di riserva, la conversione lo dice.
const CONTI_RISOLTI_QUI = new Set([ACTIONS.HELP, ACTIONS.EXPLAIN, ACTIONS.EXPLAIN_DEEP]);
// Quello che chi risolve i marker deve sapere dei messaggi che il modello ha letto: anche il riquadro che li risolve
// mentre il testo scorre (handleStream). Le parole dell'utente sono la domanda e la storia dell'Aiuto, e in Spiega le
// domande dopo la prima; pagina, istruzioni e risposte il modello le ha solo lette (#1801.3). In Spiega la prima
// domanda è la richiesta con la pagina, anche quando davanti c'è lo stile dell'utente (#1801.4).
function letturaDeiConti(messages, action, payload) {
  const Calc = globalThis.SN_CALC;
  const p = payload || {};
  const utente = action === ACTIONS.HELP
    ? [String(p.userMessage || ''), ...(Array.isArray(p.history) ? p.history : []).filter((m) => m && m.role === 'user')]
    : (Array.isArray(p.messages) ? p.messages.filter((m) => m && m.role === 'user').slice(1) : []);
  return {
    cambiStimati: Fx.tassiStimatiIn(messages),
    numeriScritti: Calc.numeriDellaConversazione(utente, messages || []),
  };
}
function conIContiFatti(action, messages, text, payload) {
  const Calc = globalThis.SN_CALC;
  if (!Calc || !CONTI_RISOLTI_QUI.has(action) || typeof text !== 'string') return text;
  return Calc.resolveCalcMarkers(text, letturaDeiConti(messages, action, payload));
}

// L'esito del controllo locale delle etichette di origine delle immagini allegate (#711).
// La nota è voce di Filo, la frase del file viaggia imbustata: i nomi li scrive chi ha fatto l'immagine.
async function noteProvenienzaImmagini(dataUrls) {
  const P = globalThis.SN_PROVENIENZA;
  const E = globalThis.SN_ESTERNO;
  if (!P || !E || !Array.isArray(dataUrls) || !dataUrls.length) return '';
  const { analizzaImmagine, origineDellaCopia } = require('./firmatariC2pa');
  const blocchi = [];
  for (let i = 0; i < dataUrls.length; i++) {
    const m = /^data:[^,]*;base64,(.*)$/s.exec(String(dataUrls[i] || ''));
    if (!m) continue;
    let nota;
    try {
      const byte = Buffer.from(m[1], 'base64');
      const res = await analizzaImmagine(byte);
      const copia = res.trovato ? null : origineDellaCopia(byte);
      nota = P.notaPerModello(copia || res, { daCopia: !!copia });
    } catch (_) { continue; }
    const quale = dataUrls.length > 1 ? ` (immagine ${i + 1})` : '';
    const testa = `(Sistema${quale}: ${E.perCanaleSistema(nota.sistema)}.)`;
    blocchi.push(nota.etichetta
      ? `${testa}\n${E.imbusta({ tipo: 'ETICHETTA_FILE', testo: nota.etichetta, conIntestazione: true, unaRiga: true })}`
      : testa);
  }
  return blocchi.join('\n\n');
}

// Le etichette di origine stanno nel file, non nei pixel che tornano al modello: senza, «ed è fatta con l'AI?» al
// messaggio seguente non aveva più l'esito (#946).
const MAX_CHAT_CON_ORIGINE = 200;
const MAX_ESITI_PER_CHAT = 20;
const origineDelleChat = new Map();
function ricordaOrigineInChat(chatId, blocco) {
  if (!chatId || !blocco) return;
  const lista = origineDelleChat.get(chatId) || [];
  lista.push(blocco);
  if (lista.length > MAX_ESITI_PER_CHAT) lista.shift();
  origineDelleChat.delete(chatId);
  origineDelleChat.set(chatId, lista);
  while (origineDelleChat.size > MAX_CHAT_CON_ORIGINE) origineDelleChat.delete(origineDelleChat.keys().next().value);
}
function origineGiaLettaInChat(chatId) {
  return chatId ? PROMPTS.origineGiaLettaInChat(origineDelleChat.get(chatId)) : '';
}

// #593 — IL TURNO AUTOMATICO DELL'AGENTE AIUTO, E LE DUE COSE CHE CI STANNO
// DENTRO.
//
// Dopo un'azione (un click dell'utente, una ricerca web, un comando eseguito)
// l'agente riparte da solo, e il turno che gli arriva ha due parti che non
// vanno confuse:
//
//   • LA NOTA DI FILO — «l'utente ha cliccato», «ho eseguito la ricerca che
//     avevi chiesto». È la voce di Filo, e il modello la legge come tale:
//     arriva come «(Sistema: …)», e le istruzioni gli dicono che quello è il
//     canale fidato. Ci passa SOLO testo che nasce qui dentro. Non lo dà per
//     scontato: `perCanaleSistema` la riduce a una riga sola e le toglie
//     qualunque marcatura, così una nota scritta domani interpolandoci
//     qualcosa non può forgiare una recinzione.
//
//   • IL CONTENUTO ESTERNO — i risultati della ricerca, l'etichetta di un
//     elemento. Prima veniva impastato dentro la nota, e chi controllava una
//     pagina fra i primi risultati parlava all'agente con l'autorità del canale
//     di Filo, senza bisogno di nessuna chiave. Adesso viaggia a parte e entra
//     imbustato: intestazione che lo dichiara dati, due marcature, e la
//     pulizia che gli impedisce di scriversele da sé.
//
// A comporre il testo è `SN_CONST.PROMPTS.turnoAutomaticoAiuto`, e non questo
// file: la sidebar scrive la stessa cosa nella propria cronologia, che tornerà
// al modello nei turni dopo, e due composizioni a mano divergerebbero in
// silenzio. La cronologia è proprio il posto dove un testo avvelenato
// resterebbe per tutta la sessione.
function testoDelTurnoAutomatico(payload) {
  return PROMPTS.turnoAutomaticoAiuto({
    nota: payload.userAction || '',
    dati: payload.esterno || null,
  });
}

// `sender`: la scheda per conto della quale si legge quello che serve al prompt (l'llms.txt dell'Aiuto).
async function buildMessages(action, payload, { sender = null, settings = null, origin = '' } = {}) {
  if (payload && Array.isArray(payload.messages) && payload.messages.length) {
    return payload.messages;
  }
  // Le domande dopo una risposta del riquadro (#592.3): il primo turno lo ricompone il main dai dati, come la prima
  // volta; dalla pagina arrivano solo i turni dopo, domande e risposte.
  if (payload && Array.isArray(payload.turniDopo)) {
    const { turniDopo, trascrizione, ...primo } = payload;
    const base = trascrizione === true
      ? [{ role: 'user', content: PROMPTS.domandeSullaTrascrizione(globalThis.SN_ESTERNO.perCanaleSistema(origin)) }]
      : await buildMessages(action, primo, { sender, settings, origin });
    const turni = turniDopo.filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .map((m) => ({ role: m.role, content: m.content }));
    return [...base, ...turni];
  }
  if (action === ACTIONS.EXPLAIN) {
    const fx = await Fx.get().catch(() => null);
    const fxLine = fx ? Fx.formatForPrompt(fx) : '';
    return [{ role: 'user', content: PROMPTS.explain({ selection: payload.selection, sentence: payload.sentence || payload.selection, fxLine }) }];
  }
  if (action === ACTIONS.EXPLAIN_DEEP) {
    const fx = await Fx.get().catch(() => null);
    const fxLine = fx ? Fx.formatForPrompt(fx) : '';
    return [{ role: 'user', content: PROMPTS.explainDeep({ selection: payload.selection, sentence: payload.sentence || payload.selection, fxLine }) }];
  }
  if (action === ACTIONS.TRANSLATE_SELECTION) {
    return [{ role: 'user', content: PROMPTS.translateSelection({ selection: payload.selection }) }];
  }
  if (action === ACTIONS.TRANSLATE_PAGE) {
    return [{ role: 'user', content: PROMPTS.translatePageChunk({ chunk: payload.chunk }) }];
  }
  if (action === ACTIONS.HELP) {
    // L'llms.txt e i percorsi condivisi sono dei siti: una pagina di Filo (filo://editor) non ne ha.
    const domain = (() => {
      try { const u = new URL(payload.url || ''); return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : ''; }
      catch (_) { return ''; }
    })();
    const [llmsRes, pathsRes, video, cambi] = await Promise.all([
      domain ? LlmsTxt.get(domain, { sender }).catch(() => null) : Promise.resolve(null),
      // Dove il livello di privacy chiede prima (#1589) il sito non va al server.
      domain && payload.percorsiNoti !== false ? Paths.listByDomain(domain, { onlySuccess: true }).catch(() => []) : Promise.resolve([]),
      // #1977 — su un video di YouTube la trascrizione: l'indirizzo è quello della scheda, non quello che dice la pagina.
      Trascrizione.perLAiuto(sender && sender.wc).catch(() => ''),
      // #724.5 — i cambi del giorno come nella chat della home, in parallelo al resto per non allungare l'attesa.
      Fx.get().then((fx) => Fx.formatForPrompt(fx)).catch(() => ''),
    ]);
    const siteKnowledge = (llmsRes && llmsRes.present && llmsRes.text) ? llmsRes.text : '';
    const knownPaths = formatKnownPathsForPrompt(pathsRes || []);
    // #1098 — sistema e cronologia restano uguali fra un passo e l'altro (la cache dell'host regge): ciò che cambia a
    // ogni passo apre l'ultimo messaggio. Sentinella: tests/unit/promptStaticPrefix.test.mjs.
    const sys = { role: 'system', content: PROMPTS.helpSistema({
      siteKnowledge, knownPaths,
      valuta: payload.valuta === true ? await memoriaPerValuta() : null,
    }) };
    const indirizzoScheda = (() => {
      try { return sender && sender.wc && !sender.wc.isDestroyed() ? sender.wc.getURL() : String(payload.url || ''); } catch (_) { return ''; }
    })();
    const conCommenti = (c) => c && {
      ...c, tutti: globalThis.SN_CONST.modoCommentiTutti(settings && settings.commentiTutti && settings.commentiTutti.modo) !== globalThis.SN_CONST.COMMENTI_TUTTI.SPENTO,
    };
    const parts = [{ type: 'text', text: PROMPTS.helpPasso({
      url: payload.url, title: payload.title, outline: payload.outline, viewport: payload.viewport,
      apertaIl: payload.schedaApertaIl, paginaDal: payload.paginaDal, paginaIgnota: payload.paginaIgnota === true,
      adesso: Date.now(), documento: payload.documento || null, cambi,
      // #3018 — spento in Preferenze, i commenti letti nella pagina non partono. Se è un video di YouTube lo dice
      // l'indirizzo della scheda, con la regola della trascrizione (dirette comprese), non la pagina.
      commenti: settings && settings.aiutoCommenti && settings.aiutoCommenti.enabled === false
        ? null : conCommenti(globalThis.SN_COMMENTI_PAGINA.perModello(payload.commenti, { youtube: !!Trascrizione.idVideo(indirizzoScheda) })),
    }) }];
    // Il messaggio dell'utente, con le sue immagini e col testo del campo di «Valuta», sta già in cronologia (#1717.1).
    const userText = payload.userMessage || testoDelTurnoAutomatico(payload);
    if (userText) parts.push({ type: 'text', text: userText });
    if (video) parts.push({ type: 'text', text: video });
    // #2085 — le schede lasciate nel messaggio, lette come LEGGI_PAGINA.
    const G = globalThis.SN_SCHEDE_IN_CHAT;
    if (G && payload.userMessage && Array.isArray(payload.schede) && payload.schede.length) {
      const nota = notaDeiGettoni(await lettureDellAiuto(G.allinea(String(payload.userMessage), payload.schede).filter(Boolean), sender));
      if (nota) parts.push({ type: 'text', text: nota });
    }
    const origine = PROMPTS.origineImmaginiAiuto(payload.origineImmagini);
    if (origine) parts.push({ type: 'text', text: origine });
    if (payload.screenshot) parts.push({ type: 'image_url', image_url: { url: payload.screenshot } });
    else if (Foto.perche(payload.fotoMancante)) parts.push({ type: 'text', text: PROMPTS.fotoMancanteAiuto(Foto.perche(payload.fotoMancante)) });
    // Senza immagini il messaggio resta un testo solo: un modello che non legge le parti non lo rifiuta.
    const userMsg = parts.every((p) => p.type === 'text')
      ? { role: 'user', content: parts.map((p) => p.text).join('\n\n') }
      : { role: 'user', content: parts };
    return [sys, ...await storiaAiutoConLetture(payload.history, sender), userMsg];
  }
  if (action === ACTIONS.DESCRIBE_IMAGE) {
    return [{ role: 'user', content: [
      { type: 'text', text: PROMPTS.describeImage() },
      { type: 'image_url', image_url: { url: payload.dataUrl } },
    ] }];
  }
  if (action === ACTIONS.TRANSCRIBE_IMAGE) {
    return [{ role: 'user', content: [
      { type: 'text', text: PROMPTS.transcribeImage() },
      { type: 'image_url', image_url: { url: payload.dataUrl } },
    ] }];
  }
  if (action === ACTIONS.PHOTO_DATA || action === ACTIONS.PHOTO_EDIT) {
    // Dentro la foto può esserci qualunque scritta: le istruzioni stanno nel sistema, la foto è solo materiale.
    if (!/^data:image\/(png|jpe?g|webp);base64,/i.test(String(payload.dataUrl || ''))) throw new Error('foto non leggibile');
    return [
      { role: 'system', content: action === ACTIONS.PHOTO_DATA ? PROMPTS.fotoDati() : PROMPTS.fotoStrumenti() },
      { role: 'user', content: [
        { type: 'text', text: action === ACTIONS.PHOTO_DATA ? 'La foto da controllare.' : PROMPTS.fotoRichiesta(payload) },
        { type: 'image_url', image_url: { url: payload.dataUrl } },
      ] },
    ];
  }

  // I due controlli del correttore (#1446): il rapido trova gli errori, il ragionato i suggerimenti e i fatti. Le regole
  // nel messaggio di sistema, che va in cache (#1580); il testo che cambia in quello dell'utente.
  if (action === ACTIONS.SPELLCHECK_SEMANTIC) {
    return [
      { role: 'system', content: PROMPTS.spellcheckErroriSistema() },
      { role: 'user', content: PROMPTS.spellcheckErrori(payload || {}) },
    ];
  }
  if (action === ACTIONS.SPELLCHECK_CONTEXT) {
    const p = payload || {};
    // La data la dà l'orologio di qui, non la pagina. Le fonti di un segnaposto (#1448) le mette il main, mai la pagina.
    if (p.segnaposto) return [{ role: 'user', content: PROMPTS.spellcheckSegnaposto({ ...p, oggi: new Date() }) }];
    return [
      {
        role: 'system',
        content: PROMPTS.spellcheckSuggerimentiSistema({ ripetizioni: p.ripetizioni !== false, segnaposti: !!p.segnaposti, soloSegnaposti: !!p.soloSegnaposti }),
      },
      { role: 'user', content: PROMPTS.spellcheckSuggerimenti({ ...p, oggi: new Date() }) },
    ];
  }
  if (action === ACTIONS.EDIT_TEXT) {
    return [{ role: 'user', content: PROMPTS.editText({ original: payload.original, instruction: payload.instruction }) }];
  }
  if (action === ACTIONS.EXPLAIN_LINK) {
    return [{ role: 'user', content: PROMPTS.explainLink({
      url: payload.url, anchorText: payload.anchorText,
      ogTitle: payload.ogTitle, ogDescription: payload.ogDescription,
      suspiciousFlags: payload.suspiciousFlags,
    }) }];
  }
  if (action === ACTIONS.HELP_INTENT_GUESS) {
    return [{ role: 'user', content: PROMPTS.helpIntentGuess({
      domain: payload.domain, initialUrl: payload.initialUrl, steps: payload.steps,
    }) }];
  }
  if (action === ACTIONS.HELP_INTENT_JUDGE) {
    // domain, initialUrl e steps li guarda solo il giudice prima che finiscano in una raccolta
    // pubblica: la pulizia per forme non li ripulisce fino in fondo (#584).
    return [{ role: 'user', content: PROMPTS.helpIntentJudge({
      proposedIntent: payload.proposedIntent, userMessages: payload.userMessages,
      domain: payload.domain, initialUrl: payload.initialUrl, steps: payload.steps,
    }) }];
  }
  if (action === ACTIONS.FILO_CHAT) {
    // SPEC-CONTESTO § La richiesta: la parte fissa, uguale per tutti, poi il CONTESTO dell'utente che il turno ha
    // fotografato (src/main/services/contestoFilo.js), poi il tratto vivo che finisce con la domanda, poi il giro.
    const FC = globalThis.SN_FILO_CONTESTO;
    const sistema = `${PROMPTS.filoChatStatic()}${payload.parteUtente || ''}`;
    // Le foto stanno sempre dopo la domanda: `indiceDomanda` resta giusto.
    const giro = conLeFoto(payload.threadMessages, payload.fotoGuardate);
    if (!Array.isArray(payload.filoTratto)) {
      // Senza filo la domanda non ha l'ora in testa: il turno la dice in fondo al system, con l'intervista.
      return [
        { role: 'system', content: `${sistema}\n\n${PROMPTS.filoChatContext({ ...payload, adesso: FC.quando(Date.now()) })}` },
        ...giro,
      ];
    }
    const i = Math.max(0, Math.min(giro.length, Number(payload.indiceDomanda) || 0));
    return FC.richiesta({ sistema, tratto: payload.filoTratto, scheda: giro.slice(0, i), domanda: giro[i] || null, giro: giro.slice(i + 1) });
  }
  if (action === ACTIONS.FILO_DASHBOARD) {
    return [{ role: 'user', content: PROMPTS.filoDashboard(payload) }];
  }
  // I messaggi li compone src/shared/filoCompattazione.js (o memorie.js, per il riordino): righe scritte dal codice.
  if (action === ACTIONS.FILO_COMPATTAZIONE) {
    return (Array.isArray(payload.daCompattare) ? payload.daCompattare : []).map((m) => ({ role: m.role, content: String(m.content || '') }));
  }
  throw new Error(`Action sconosciuta: ${action}`);
}

// ─── Dettatura ───────────────────────────────────────────────────────────────
// Non è una chat: l'audio va all'endpoint di trascrizione, che risponde col
// testo. Stessa catena di modelli, stesso limite di spesa, stesso riscontro su
// chi ha servito. `payload`: { audioBase64, format, lang, interim } — oppure,
// nella forma vecchia, { dataUrl, lang }.
function handleTranscription(args) {
  return unUsoContato(ACTIONS.TRANSCRIBE_AUDIO, async () => conRipulitura(args, await trascrivi(args)));
}

// La dettatura ripulita (#1369): la frase definitiva passa dal modello piccolo prima di tornare al campo. Oltre questo
// tempo la frase entra com'è trascritta: chi detta non aspetta un modello lento.
const RIPULITURA_MAX_MS = 8000;
// Solo la configurazione del modello della ripulitura non passa da sé e non l'ha già detta la trascrizione (chiave
// rifiutata e crediti finiti fermano prima lei): si dice una volta per dettatura. Rete e tempo scaduto restano zitti, la
// frase è già entrata; zitto anche il modello mancante, che finché l'owner non lo sceglie avviserebbe chiunque detti.
const RIPULITURA_DA_DIRE = ['NO_OPEN_WEIGHTS_MODEL', 'NO_ALLOWED_HOST', 'NO_API_KEY'];

async function conRipulitura({ settings, payload, origin, signal }, r) {
  const p = payload || {};
  const q = p.ripulisci && typeof p.ripulisci === 'object' ? p.ripulisci : null;
  if (p.interim || !q || !r || !r.text || (settings.dictation && settings.dictation.ripulisci === false)) return r;
  const Pulita = require('./dettaturaPulita');
  let nomi = [];
  const DIZ = SN_CONST.STORAGE_KEYS.PERSONAL_DICT;
  try { nomi = (await globalThis.chrome.storage.local.get(DIZ))[DIZ] || []; } catch (_) {}
  let memoria = {};
  try { memoria = await memoriaPerModello(); } catch (_) {}
  const ctrl = new AbortController();
  const fermaTutto = () => ctrl.abort();
  if (signal) { if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', fermaTutto, { once: true }); }
  const tetto = setTimeout(fermaTutto, RIPULITURA_MAX_MS);
  // Il tetto vale anche per un fornitore che non ascolta l'interruzione: la frase entra comunque allo scadere.
  const scaduto = new Promise((_, rifiuta) => {
    const ferma = () => rifiuta(Object.assign(new Error('ripulitura interrotta'), { name: 'AbortError' }));
    if (ctrl.signal.aborted) ferma();
    else ctrl.signal.addEventListener('abort', ferma, { once: true });
  });
  scaduto.catch(() => {});
  let servita = null;
  const chiama = async (messages) => {
    const c = await Promise.race([Gate.complete({ action: ACTIONS.DICTATION_CLEANUP, messages, signal: ctrl.signal }), scaduto]);
    const CE = globalThis.SN_CHAT_ERRORS;
    if (c && CE && CE.troncata(c.finishReason)) throw CE.erroreTagliata(c.finishReason);
    servita = c;
    return (c && c.text) || '';
  };
  let esito;
  try {
    esito = await Pulita.ripulisci({ dettato: r.text, campo: q.campo, prima: q.prima, nomi, memoria, chiama, lang: p.lang });
  } finally {
    clearTimeout(tetto);
    if (signal) signal.removeEventListener('abort', fermaTutto);
  }
  if (servita) {
    // In Cronologia la frase com'era e com'è entrata, con chi l'ha servita: la riscrittura si rilegge.
    History.append({
      action: ACTIONS.DICTATION_CLEANUP, provider: servita.provider, model: servita.model, servedBy: servita.servedBy,
      policyViolation: servita.violation, input: { dettato: r.text, scartata: esito.fonte !== 'modello' ? esito.motivo || '' : '' },
      output: esito.testo, origin, costEur: servita.costEur, usage: servita.usage,
    }).catch(() => {});
  }
  const e = esito.errore;
  if (e && e.name !== 'AbortError') console.warn('[Filo] dettatura ripulita saltata:', e.message || e);
  const avviso = e && RIPULITURA_DA_DIRE.includes(e.code) ? { code: e.code, error: String(e.message || '') } : null;
  return { ...r, text: esito.testo, grezzo: r.text, ripulita: esito.fonte === 'modello', ...(avviso ? { avvisoRipulitura: avviso } : {}) };
}

// I tentativi che sanno trascrivere, o l'errore che dice cosa manca: la trascrizione di un audio intero (#1815) lo
// chiede prima di scaricare e decodificare, la dettatura a ogni spezzone.
async function catenaDiTrascrizione(settings) {
  const model = modelForAction(settings, ACTIONS.TRANSCRIBE_AUDIO);
  const attempts = buildAttemptChain(settings, model, ACTIONS.TRANSCRIBE_AUDIO);
  await Gate.ensureUnderLimit(settings);
  const utili = attempts.filter((a) => Gate.supports(a.provider, 'transcribe') && a.model);
  if (!utili.length) {
    // Il rimedio dipende da dove si sceglie il modello: coi predefiniti accesi, Modelli per azione non si cambia (#828).
    const Eff = require('./impostazioniEffettive');
    const e = new Error(globalThis.SN_CHAT_ERRORS.fraseNessunHost({
      modello: model, funzione: Eff.funzioneDi(ACTIONS.TRANSCRIBE_AUDIO),
      motivo: 'nessun fornitore ammesso sa trascrivere con lui', rimedio: Eff.rimedioDi(settings, ACTIONS.TRANSCRIBE_AUDIO),
    }));
    e.code = 'NO_TRANSCRIBE_HOST';
    throw e;
  }
  return { attempts, model: utili[0].model, provider: utili[0].provider };
}

async function controllaTrascrizione() {
  return catenaDiTrascrizione(await settingsForOwnerAction(await getEffectiveSettings(), ACTIONS.TRANSCRIBE_AUDIO));
}

async function trascrivi({ settings, payload, origin, signal }) {
  const p = payload || {};
  const { attempts } = await catenaDiTrascrizione(settings);
  ContatoriServizio.misura('catena', ACTIONS.TRANSCRIBE_AUDIO, attempts);
  let audioBase64 = typeof p.audioBase64 === 'string' ? p.audioBase64 : '';
  let format = typeof p.format === 'string' && p.format ? p.format : 'wav';
  if (!audioBase64 && typeof p.dataUrl === 'string') {
    const m = /^data:audio\/([a-z0-9.+-]+)(?:;[^,]*)?;base64,(.*)$/i.exec(p.dataUrl);
    if (m) {
      const sub = m[1].toLowerCase();
      format = sub === 'mpeg' ? 'mp3' : (sub === 'x-wav' || sub === 'wave' ? 'wav' : sub);
      audioBase64 = m[2];
    }
  }
  if (!audioBase64) {
    const e = new Error('Audio mancante');
    e.code = 'NO_AUDIO';
    throw e;
  }
  const Voices = globalThis.SN_TTS_VOICES;
  const language = Voices ? Voices.langOf(p.lang) : '';
  let lastErr = null;
  for (const a of attempts) {
    if (!Gate.supports(a.provider, 'transcribe') || !a.model) continue;
    try {
      // Chi ha servito può arrivare dopo la voce di cronologia: la si marchia allora.
      let historyId = null;
      const r = await Gate.call({
        action: ACTIONS.TRANSCRIBE_AUDIO, settings, attempt: a, method: 'transcribe',
        args: { audioBase64, format, language: language || undefined, signal },
        onLateServedBy: ({ servedBy, violation }) => (historyId
          ? History.patch(historyId, { servedBy, policyViolation: violation }) : null),
      });
      const text = String(r.text || '').trim();
      const { servedBy, violation, costEur } = r;
      // Le trascrizioni PROVVISORIE della dettatura in diretta non vanno in
      // cronologia: ne arriverebbe una al secondo, tutte sostituite dalla
      // definitiva. Il costo però si registra sempre.
      if (!p.interim) {
        try {
          const h = await History.append({
            action: ACTIONS.TRANSCRIBE_AUDIO, provider: a.provider, model: a.model, servedBy,
            policyViolation: violation,
            input: { lang: p.lang || '', seconds: (r.usage && r.usage.seconds) || 0 },
            output: text, origin, costEur, usage: r.usage,
          });
          historyId = h && h.id;
        } catch (_) {}
      }
      return { text, model: a.model, provider: a.provider, costEur, usage: r.usage };
    } catch (e) {
      if (e && e.code === 'LIMIT_REACHED') throw e;
      lastErr = e;
      console.warn(`[SN] dettatura ${a.provider}/${a.model} fallita:`, e.message || e);
    }
  }
  throw lastErr || new Error('Nessun modello di dettatura disponibile');
}

// Il campo «text» dentro il JSON è il formato vecchio: chi risponde in prosa — il caso
// normale con gli strumenti nativi — va passato com'è. Decide la prima riga: { o recinto.
function createAnswerStreamer(onText) {
  const StreamJson = globalThis.SN_STREAM_JSON;
  let mode = null; // null = indeciso, 'json' | 'plain'
  let held = '';
  let jsonStreamer = null;
  const decide = (force) => {
    const t = held.replace(/^\s+/, '');
    if (!t && !force) return;
    if (/^(```(?:json)?\s*)?\{/.test(t)) {
      mode = 'json';
      jsonStreamer = StreamJson ? StreamJson.createTextStreamer('text') : null;
    } else if (t.length >= 8 || force || !/^(`{1,3}(j(s(o(n)?)?)?)?\s*)?$/.test(t)) {
      mode = 'plain';
    } else {
      return; // potrebbe essere l'inizio di un recinto: aspetta
    }
    const buf = held;
    held = '';
    emit(buf);
  };
  const emit = (chunk) => {
    if (!chunk) return;
    if (mode === 'json') {
      if (!jsonStreamer) return;
      try {
        const { delta } = jsonStreamer.push(chunk);
        if (delta) onText({ delta });
      } catch (_) {}
    } else {
      onText({ delta: chunk });
    }
  };
  return {
    push(chunk) {
      if (mode) { emit(chunk); return; }
      held += chunk;
      decide(false);
    },
    // Fine dello stream: quello che era rimasto in attesa esce comunque.
    flush() { if (!mode) decide(true); },
    reset() { mode = null; held = ''; jsonStreamer = null; },
  };
}

// Gli strumenti si passano all'istante e i tempi si MISURANO (idee «Latenza
// della chat», punto 1): senza numeri per turno ogni scelta sui modelli è a
// occhio. `timing` finisce nella cronologia AI accanto al costo.
// `intera`: chi legge la risposta come dati (JSON, memoria, etichette) non riceve mai un pezzo tagliato, ma un errore.
// Un taglio senza niente da mostrare è un errore, salvo `conSeguito` (la superficie ha «Continua») col tetto finito nel
// ragionamento: «qualcosa è andato storto» non direbbe del tetto, la nota col seguito sì (#1302).
async function handleAIRequest({ intera = false, conSeguito = false, ...opts }) {
  let r;
  try {
    r = await chiamaIlModello(opts);
  } catch (e) {
    // Chiave, modello o margine di spesa mancanti fermano la chiamata prima del cancello: la conta chi l'ha chiesta (#1472).
    ContatoriServizio.misura('maiPartita', opts.action, e);
    throw e;
  }
  const taglio = globalThis.SN_CHAT_ERRORS.erroreDelTaglio(r, { intera, senzaSeguito: !conSeguito });
  if (taglio) throw taglio;
  return r;
}

// `daUnSito`: la chiamata l'ha chiesta il codice di Filo dentro un sito, e lo stile dell'utente non entra (#592.3).
async function chiamaIlModello({ action, payload, origin, sender = null, onReasoning = null, onText = null, onToolCall = null, tools = null, toolChoice = null, signal = null, noCache = false, tempiPrima = null, modelloDi = null, modelloScelto = null, senzaRagionamento = false, daUnSito = false }) {
  let settings = await settingsForOwnerAction(await getEffectiveSettings(), action);
  if (action === ACTIONS.TRANSCRIBE_AUDIO) return handleTranscription({ settings, payload, origin, signal });
  // NIENTE payload.modelOverride: il modello di una funzione viene SOLO dalla configurazione
  // effettiva, o un chiamante potrebbe imporne uno scritto nel codice. `modelloDi` nomina
  // un'altra funzione di cui prendere il modello («Valuta» usa quello della chat, #1449): lo decide il main.
  // Uniche eccezioni la chat pura (#1381) e l'avversario di Scacchissimi (#1378): lì il modello lo sceglie l'utente, e
  // passa dagli stessi cancelli (politica, esclusione, pesi aperti) di una voce del registro.
  const sceglieLUtente = action === ACTIONS.CHAT_PURA || action === ACTIONS.SCACCHISSIMI;
  const scelta = sceglieLUtente && modelloScelto
    ? globalThis.SN_CHAT_PURA.registroCon(modelloScelto, settings.modelRegistry) : null;
  if (modelloScelto && !scelta) {
    throw Object.assign(new Error(`modello sconosciuto: ${String(modelloScelto).slice(0, 120)}`), { code: 'MODELLO_SCONOSCIUTO', action });
  }
  if (scelta) settings = { ...settings, modelRegistry: scelta.registro };
  const configurata = modelloDi || (SN_CONST.CON_RIPIEGO_IMMAGINI.includes(action) ? SN_CONST.funzioneDelModello(settings, action) : action);
  const model = scelta ? scelta.ref : modelForAction(settings, configurata);
  // Nome CONCRETO del modello primario, non il nickname: l'assistente deve poter dire che
  // modello è (#158). Un problema di configurazione invece ferma tutto subito.
  let modelName = model;
  try {
    const ch = buildAttemptChain(settings, model, configurata);
    if (ch[0] && ch[0].model) modelName = ch[0].model;
  } catch (e) {
    if (e && e.code === 'NO_MODEL_FOR_ACTION') throw e;
  }
  let messages = await buildMessages(action, { ...payload, modelName }, { sender, settings, origin });
  if (!daUnSito) messages = SN_CONST.injectAgentStyle(messages, action, settings.agentStyle);

  // `noCache` salta la LETTURA, non la scrittura: serve ai ritentativi sul JSON illeggibile,
  // dove la chiave è identica. Con gli strumenti la cache si salta: conserva solo il testo.
  const hasTools = Array.isArray(tools) && tools.length > 0;
  const skipCache = hasTools || AICache.esclusa(action);
  const cached = (noCache || skipCache) ? null : await AICache.get({ provider: settings.provider, model, messages, action });
  if (cached) {
    try { globalThis.SN_CONTATORI_MAIN?.servitaDaCache(action); } catch (_) {}
    return { text: conIContiFatti(action, messages, cached.text, payload), toolCalls: [], reasoningDetails: [], model, provider: settings.provider, costEur: 0, usage: cached.usage || {}, cached: true };
  }

  // La corsia veloce (#1376) ha riconosciuto una risposta da una frase: lo stesso modello, senza ragionamento.
  const catena = buildAttemptChain(settings, model, configurata);
  const attempts = senzaRagionamento ? catena.map((a) => ({ ...a, reasoning: 'off' })) : catena;

  const inCronologia = action !== ACTIONS.TRANSLATE_PAGE
    && action !== ACTIONS.SPELLCHECK_SEMANTIC && action !== ACTIONS.SPELLCHECK_CONTEXT
    && action !== ACTIONS.HELP_INTENT_GUESS && action !== ACTIONS.HELP_INTENT_JUDGE
    // Passaggio interno di una ricerca, non una richiesta dell'utente: fuori dalla cronologia.
    && action !== ACTIONS.MANAGE_SEARCH
    // Il giudice delle carte è il passaggio interno di una ricerca nel deck builder, fino a venti chiamate a ricerca
    // col prompt intero: in cronologia buttava fuori tutto il resto in una dozzina di ricerche (#382).
    && action !== ACTIONS.DECKS_SEARCH_FILTER
    // Fino a dodici pezzi da 60.000 caratteri a raccolta (#3063): la domanda è già nella voce della chat o dell'Aiuto.
    && action !== ACTIONS.COMMENTI_RIASSUNTO;
  const voce = voceDelTurno(inCronologia ? History : null);

  // Col ragionamento o la risposta in diretta si usa lo streaming: la risposta finale è
  // identica, accumulata dai delta. I tempi del turno si contano dalla partenza.
  const { timing, mark, fine } = cronometro();
  // La chat pura mostra la risposta com'è: una che comincia con «{» non è il formato vecchio di Filo.
  const textStreamer = !onText ? null
    : action === ACTIONS.CHAT_PURA ? { push: (d) => onText({ delta: d }), flush() {}, reset() {} }
      : createAnswerStreamer(onText);
  let result;
  try {
    result = (onReasoning || onText || onToolCall)
      ? await (async () => {
          let acc = '';
          const r = await Gate.stream({
            action, settings, attempts, messages, tools, toolChoice, signal, onCostoTardivo: voce.costo,
            onDelta: (d) => {
              acc += d;
              mark('firstTextMs');
              if (textStreamer) textStreamer.push(d);
            },
            onReasoning: (t) => { mark('firstReasoningMs'); try { onReasoning && onReasoning(t); } catch (_) {} },
            onToolCall: (c) => { mark('firstToolMs'); try { onToolCall && onToolCall(c); } catch (_) {} },
            // Provider caduto a metà stream: il buffer ha testo parziale del tentativo fallito e va
            // azzerato, e anche il testo già in chat va riscritto, non accodato: si segnala il reset.
            onReset: () => {
              acc = '';
              if (textStreamer) { textStreamer.reset(); try { onText({ reset: true }); } catch (_) {} }
            },
          });
          if (textStreamer) textStreamer.flush();
          return { ...r, text: r.text != null ? r.text : acc };
        })()
      : await Gate.complete({ action, settings, attempts, messages, tools, toolChoice, signal });
  } catch (e) {
    fine();
    voce.fallito({ action, provider: settings.provider, model: modelName, input: payload, output: `[${(e && e.message) || 'nessuna risposta'}]`, origin, timing });
    if (e && typeof e === 'object' && (scelta || modelloSceltoDallUtente(settings, configurata))) e.modelloScelto = true;
    throw e;
  }
  AnticipiSospesi.riuscita();
  fine(result);
  // Quanto il turno ha aspettato prima di chiamare il modello (stato del computer, settimana, contesto): `preparazioneMs`.
  if (tempiPrima && typeof tempiPrima === 'object') Object.assign(timing, tempiPrima);
  const toolCalls = Array.isArray(result.toolCalls) ? result.toolCalls : [];
  const reasoningDetails = Array.isArray(result.reasoningDetails) ? result.reasoningDetails : [];
  const { provider: usedProvider, model: concreteModel, servedBy, violation, costEur } = result;

  if (inCronologia) {
    // Un giro fatto solo di chiamate non è una risposta vuota: le azioni entrano nell'output.
    const calledOut = toolCalls.length
      ? `${result.text ? `${result.text}\n\n` : ''}[Azioni: ${toolCalls.map((c) => c.name).join(', ')}]`
      : result.text;
    await voce.scrivi({
      action, provider: usedProvider, model: concreteModel, servedBy,
      policyViolation: violation,
      input: payload, output: calledOut, origin, costEur, usage: result.usage, timing,
    });
  }

  // Una risposta tagliata (tetto o errore a metà flusso) non si rilegge dalla cache: chi riprova deve poterla avere intera (#1097.3).
  if (!skipCache && !globalThis.SN_CHAT_ERRORS.troncata(result.finishReason)) AICache.set({ provider: settings.provider, model, messages, text: result.text, usage: result.usage, action }).catch(() => {});
  return {
    text: conIContiFatti(action, messages, result.text, payload), toolCalls, reasoningDetails, finishReason: result.finishReason || null,
    model: concreteModel, provider: usedProvider, servedBy: servedBy || null, costEur, usage: result.usage, timing,
    // La chiave propria è stata rifiutata e ha risposto la personale (#629):
    // chi mostra la risposta lo dice all'utente.
    keyFallback: ripiegoDaDire(result.keyFallback),
  };
}

// I tempi di un turno, contati dalla partenza. `ritentativiMs`: i tentativi andati a vuoto prima di quello che ha
// risposto, che chi misura gli host toglie (#1371).
function cronometro() {
  const t0 = Date.now();
  const timing = { firstReasoningMs: null, firstTextMs: null, firstToolMs: null, totalMs: 0 };
  return {
    timing,
    mark(k) { if (timing[k] == null) timing[k] = Date.now() - t0; },
    fine(result) {
      timing.totalMs = Date.now() - t0;
      if (result && result.ritentativiMs) timing.ritentativiMs = result.ritentativiMs;
    },
  };
}

// La voce di Cronologia di un turno coi costi che il router dice dopo (tentativi rotti, risposta senza conto, #1302):
// entrano nella voce già scritta; un turno finito senza risposta ha la sua voce solo se qualcosa si è pagato.
function voceDelTurno(H) {
  let base = 0;
  let tardivi = 0;
  let scritta = null;
  let daScrivere = null;
  const scrivi = (entry) => {
    base = Number(entry.costEur) || 0;
    scritta = Promise.resolve(H.append({ ...entry, costEur: base + tardivi })).catch(() => null);
    return scritta;
  };
  return {
    costo(eur) {
      tardivi += Number(eur) || 0;
      if (scritta) scritta.then((h) => (h && h.id ? H.patch(h.id, { costEur: base + tardivi }) : null)).catch(() => {});
      else if (daScrivere) scrivi(daScrivere);
    },
    scrivi: (entry) => (H ? scrivi(entry) : Promise.resolve(null)),
    fallito(entry) {
      if (!H) return;
      if (tardivi > 0) scrivi(entry);
      else daScrivere = entry;
    },
  };
}

// Il ripiego dalla chiave propria ai crediti di Filo, con la riga già scritta:
// ogni superficie che mostra una risposta la mette sotto, uguale a quella della chat (#662).
function ripiegoDaDire(kf) {
  if (!kf || kf.failed) return null;
  const W = global.SN_WALLET;
  return { ...kf, line: W ? W.ownKeyFallbackLine(kf.status) : '' };
}

// ─── Streaming via Electron IPC ─────────────────────────────────────────────
// L'API è simile a Chrome port: il renderer invia "start" via ipcRenderer.invoke
// e riceve delta/done/error via ipcRenderer.on('ai-stream:<requestId>', ...).
// Il main side è in src/main/ipc.js, qui esponiamo handleStream.

async function handleStream({ action, payload, origin, onDelta, onMeta, onReset, signal, daUnSito = false }) {
  // «Trascrivi» su un audio (#1660): il riquadro della risposta riceve la trascrizione a pezzi, non una chat.
  if (action === ACTIONS.TRANSCRIBE_AUDIO) return require('./trascriviMedia').inStreaming({ payload, origin, signal, onDelta, onMeta });
  const settings = await getEffectiveSettings();
  const model = modelForAction(settings, action);
  let messages = await buildMessages(action, payload, { settings, origin });
  if (!daUnSito) messages = SN_CONST.injectAgentStyle(messages, action, settings.agentStyle);
  // Quando il prompt l'ha composto il main (chi chiama ha mandato il dato
  // grezzo, non i messaggi) glielo si restituisce: è l'unico che ha i cambi del
  // giorno, e le domande successive devono partire dallo stesso testo. #724
  const compostoQui = !(payload && Array.isArray(payload.messages) && payload.messages.length);
  // `cambiStimati` (i tassi di riserva letti): il riquadro risolve i marker da sé mentre il testo scorre, e la nota
  // sulla stima la deve mettere anche lui (#1260); vale anche per le domande dopo, che rimandano gli stessi messaggi.
  if (onMeta) onMeta({ model, provider: settings.provider, messages: compostoQui ? messages : null, ...letturaDeiConti(messages, action, payload) });

  const cached = await AICache.get({ provider: settings.provider, model, messages, action });
  if (cached) {
    try { globalThis.SN_CONTATORI_MAIN?.servitaDaCache(action); } catch (_) {}
    if (onDelta) onDelta(cached.text);
    return { costEur: 0, usage: cached.usage || {}, cached: true, provider: settings.provider, model };
  }

  const voce = voceDelTurno(History);
  const { timing, mark, fine } = cronometro();
  let result;
  try {
    result = await Gate.stream({
      action, settings, messages, signal, onCostoTardivo: voce.costo,
      onDelta: (delta) => { mark('firstTextMs'); if (onDelta) onDelta(delta); },
      // Provider caduto dopo i primi delta: il renderer butta il parziale prima del ripiego.
      onReset: (info) => { if (onReset) onReset(info); },
    });
  } catch (e) {
    fine();
    voce.fallito({ action, provider: settings.provider, model, input: payload, output: `[${(e && e.message) || 'nessuna risposta'}]`, origin, timing });
    if (e && typeof e === 'object' && modelloSceltoDallUtente(settings, action)) e.modelloScelto = true;
    throw e;
  }
  AnticipiSospesi.riuscita();
  fine(result);
  const { provider: usedProvider, model: concreteModel, servedBy, violation, costEur } = result;

  await voce.scrivi({
    action, provider: usedProvider, model: concreteModel, servedBy,
    policyViolation: violation,
    input: payload, output: result.text, origin, costEur, usage: result.usage, timing,
  });

  if (!globalThis.SN_CHAT_ERRORS.troncata(result.finishReason)) AICache.set({ provider: settings.provider, model, messages, text: result.text, usage: result.usage, action }).catch(() => {});
  const taglio = globalThis.SN_CHAT_ERRORS.erroreDelTaglio(result);
  if (taglio) throw taglio;
  return {
    costEur, usage: result.usage, provider: usedProvider, model: concreteModel, keyFallback: ripiegoDaDire(result.keyFallback),
    finishReason: result.finishReason || null,
  };
}

function extractJson(text) {
  if (!text) return null;
  let t = String(text).trim();
  if (t.startsWith('```')) {
    t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  }
  try { return JSON.parse(t); } catch (_) {}
  const first = t.indexOf('{');
  const last = t.lastIndexOf('}');
  if (first >= 0 && last > first) {
    try { return JSON.parse(t.slice(first, last + 1)); } catch (_) {}
  }
  return null;
}

// I tetti del contesto come li vede la chat: dell'utente, poi dell'owner, poi del codice.
async function tettiDelContesto() {
  const settings = await getEffectiveSettings();
  return globalThis.SN_FILO_CONTESTO.tetti(settings.contestoFilo, Defaults.get().contestoFilo);
}

// La memoria come la vede il modello della chat (SPEC-CONTESTO § Le memorie): chi è l'utente e le preferenze interi, delle
// memorie per argomento l'indice, entro il suo tetto. `intera`: anche il testo delle memorie per argomento, per
// memoria(leggi) senza argomento (#2536.1) e per «Valuta» (#1449), che non ha lo strumento per leggerle.
async function memoriaPerModello({ intera = false } = {}) {
  const mem = await FiloMem.getMemory();
  const { profilo, preferenze, espansioni } = FiloMem.renderMemoryForPrompt(mem);
  if (intera) return { profilo, preferenze, espansioni };
  let tetto = Infinity;
  try { tetto = (await tettiDelContesto()).indice; } catch (_) {}
  return { profilo, preferenze, espansioni: globalThis.SN_MEMORIE.indice(mem, { tetto }).testo };
}

// Senza memoria il parere di «Valuta» parte lo stesso.
async function memoriaPerValuta() {
  try {
    return await memoriaPerModello({ intera: true });
  } catch (e) {
    console.warn('[Filo] memoria per «Valuta»:', e?.message || e);
    return {};
  }
}

// Il riordino delle memorie (SPEC-CONTESTO § Le memorie): quando chi è l'utente più le preferenze, o l'indice, passano il
// loro tetto, il modello della compattazione sposta i dettagli in memorie per argomento. Sposta righe intere, non le
// riscrive: niente si perde. `forza`, anche sotto i tetti, serve alle prove. Torna { spostate, unite } o null.
async function riordinaMemoria({ forza = false } = {}) {
  try {
    const M = globalThis.SN_MEMORIE;
    const memory = await FiloMem.getMemory();
    const tetti = await tettiDelContesto();
    if (!forza && !M.oltre(memory, tetti)) return null;
    const { testo, rif, righe, argomenti } = M.perRiordino(memory);
    if (!righe && argomenti < 2) return null;
    const settings = await getEffectiveSettings();
    const di = modelloCheCompatta(settings);
    const r = await handleAIRequest({
      action: ACTIONS.FILO_COMPATTAZIONE,
      payload: { daCompattare: M.richiestaRiordino({ testo, conti: M.conti(memory), tetti }), motivo: 'riordino' },
      origin: 'filo:riordino',
      intera: true,
      modelloDi: di === ACTIONS.FILO_COMPATTAZIONE ? null : di,
    });
    const mosse = M.leggiRiordino(r && r.text, rif);
    const fatto = mosse ? await FiloMem.applicaRiordino(mosse) : { spostate: 0, unite: 0 };
    try { globalThis.SN_CONTATORI_MAIN?.attivita('compattazioni', { esito: !mosse ? 'rimandata' : (fatto.spostate || fatto.unite) ? 'applicata' : 'nessuna', nonRimesse: 0 }); } catch (_) {}
    return fatto;
  } catch (e) {
    console.warn('[Filo] riordino della memoria non riuscito:', e?.message || e);
    return null;
  }
}

// Fermo da più della durata della cache, col tratto grande, il tratto si compatta senza aspettare il prossimo messaggio:
// la cache è comunque fredda, e riscriverlo costa uguale (SPEC-CONTESTO § La compattazione).
function compattaDaFermo(incognito, tetti) {
  if (!tetti) return;
  const cacheMs = ContestoFilo.durataMs(tetti.cache);
  Compattazione.programmaFermo(async () => {
    const l = await Compattazione.limiti(incognito, { tetti });
    const motivo = globalThis.SN_FILO_COMPATTAZIONE.motivo({
      soglia: tetti.soglia, base: l.base, turno: l.turno, tokenTratto: l.tokenTratto, ultimoUso: Date.now() - cacheMs - 1, cacheMs,
    });
    if (motivo === 'fermo') await Compattazione.compatta({ incognito, motivo, tetti });
  }, cacheMs + 60 * 1000, incognito);
}

const parteFissaChat = (tools, parteUtente) => globalThis.SN_FILO_COMPATTAZIONE.parteFissa(tools, parteUtente || '');
// La parte fissa prima che il turno la misuri: quella dell'ultimo turno; prima del primo, gli stessi pezzi con la parte
// dell'utente fotografata (o quella tipica, se non c'è ancora). Soglia e tetto del tratto partono da qui.
function baseDellaChat(incognito) {
  const foto = ContestoFilo.ultimaFotografia(incognito);
  return Compattazione.base(incognito) || globalThis.SN_FILO_COMPATTAZIONE.parteFissaDiOggi(foto ? foto.testo : null);
}

// La frase accanto alla soglia: costo al mese e attesa, coi prezzi di OpenRouter di adesso per i modelli scelti.
async function stimaSogliaCompattazione(valore) {
  const FC = globalThis.SN_FILO_CONTESTO;
  const S = globalThis.SN_STIMA_COSTO;
  const settings = await getEffectiveSettings();
  const tetti = FC.tetti(settings.contestoFilo, Defaults.get().contestoFilo);
  const soglia = FC.numeroIn(valore, FC.LIMITI.soglia) ?? tetti.soglia;
  const ctxCosto = await require('./costoModelli').contesto({ Defaults });
  const primo = (action) => {
    try { return (buildAttemptChain(settings, modelForAction(settings, action), action)[0] || {}).model || ''; } catch (_) { return ''; }
  };
  const chat = primo(ACTIONS.FILO_CHAT);
  const comp = primo(modelloCheCompatta(settings));
  const base = baseDellaChat(false);
  const r = globalThis.SN_FILO_COMPATTAZIONE.stimaSoglia({
    soglia, base, prezzoChat: S.prezzoDi(ctxCosto.listino, chat), prezzoCompattazione: S.prezzoDi(ctxCosto.listino, comp), prezzoPer: S.prezzoPer,
  });
  return r ? r.testo : 'Il listino di OpenRouter adesso non dice il prezzo dei modelli scelti: Filo non stima il costo senza.';
}

// La frase accanto al budget di un turno e al tetto di un esito, coi prezzi di adesso del modello della chat.
async function stimaBudgetDelTurno(budget, esito) {
  const FC = globalThis.SN_FILO_CONTESTO;
  const S = globalThis.SN_STIMA_COSTO;
  const settings = await getEffectiveSettings();
  const tetti = FC.tetti(settings.contestoFilo, Defaults.get().contestoFilo);
  const ctxCosto = await require('./costoModelli').contesto({ Defaults });
  let chat = '';
  try { chat = (buildAttemptChain(settings, modelForAction(settings, ACTIONS.FILO_CHAT), ACTIONS.FILO_CHAT)[0] || {}).model || ''; } catch (_) {}
  const r = globalThis.SN_FILO_COMPATTAZIONE.stimaBudget({
    budget: FC.numeroDelTetto('budget', budget) ?? tetti.budget, esito: FC.numeroDelTetto('esito', esito) ?? tetti.esito,
    soglia: tetti.soglia, base: baseDellaChat(false), prezzoChat: S.prezzoDi(ctxCosto.listino, chat), prezzoPer: S.prezzoPer,
  });
  return r ? r.testo : 'Il listino di OpenRouter adesso non dice il prezzo del modello della chat: Filo non stima il costo senza.';
}

// La frase accanto ai tetti di chi sei e preferenze e dell'indice delle memorie, coi prezzi di adesso della chat.
async function stimaMemoriaDelContesto(memoria, indice) {
  const FC = globalThis.SN_FILO_CONTESTO;
  const S = globalThis.SN_STIMA_COSTO;
  const settings = await getEffectiveSettings();
  const tetti = FC.tetti(settings.contestoFilo, Defaults.get().contestoFilo);
  const ctxCosto = await require('./costoModelli').contesto({ Defaults });
  let chat = '';
  try { chat = (buildAttemptChain(settings, modelForAction(settings, ACTIONS.FILO_CHAT), ACTIONS.FILO_CHAT)[0] || {}).model || ''; } catch (_) {}
  const r = globalThis.SN_FILO_COMPATTAZIONE.stimaMemoria({
    memoria: FC.numeroDelTetto('memoria', memoria) ?? tetti.memoria, indice: FC.numeroDelTetto('indice', indice) ?? tetti.indice,
    prezzoChat: S.prezzoDi(ctxCosto.listino, chat), prezzoPer: S.prezzoPer,
  });
  return r ? r.testo : 'Il listino di OpenRouter adesso non dice il prezzo del modello della chat: Filo non stima il costo senza.';
}

// La compattazione del filo (SPEC-CONTESTO fase 4) chiama il modello scelto per lei, o quello della chat se nessuno l'ha
// scelto: lo stesso modello che legge il tratto lo riassume. La stima accanto alla soglia prende il prezzo dallo stesso.
function modelloCheCompatta(settings) {
  return SN_CONST.funzioneDelModello(settings, ACTIONS.FILO_COMPATTAZIONE);
}
Compattazione.imposta({
  chiama: async ({ messages, motivo }) => {
    const settings = await getEffectiveSettings();
    const di = modelloCheCompatta(settings);
    const r = await handleAIRequest({
      action: ACTIONS.FILO_COMPATTAZIONE, payload: { daCompattare: messages, motivo }, origin: 'filo:compattazione', intera: true,
      modelloDi: di === ACTIONS.FILO_COMPATTAZIONE ? null : di,
    });
    return r && r.text;
  },
  applicaMemoria: async (testo, fonti) => {
    const w = await FiloMem.scriviLezione(testo, fonti);
    // Una memoria scritta dal riassunto si annuncia in chat con la sua × (#1835.1): sotto la risposta al messaggio che il
    // riassunto indica in `annuncio` ({ chat, ts }).
    const dove = fonti && fonti.annuncio;
    if (w.scritta && w.riga && dove && typeof dove.chat === 'string' && dove.chat && typeof dove.ts === 'string') {
      require('./archivioChat').annunciaLezioniImparate({ chat: dove.chat, righe: [w.riga], dopo: dove.ts }).catch(() => {});
    }
    return w;
  },
  riordina: () => riordinaMemoria(),
});

// La riflessione (#3450): il modello scelto per lei, o quello della chat. Non entra in Cronologia: la richiesta è una copia
// della giornata, e resterebbe lì dopo che l'utente ha cancellato le pagine. Il costo lo registra il cancello.
async function modelloDaSolo(action) {
  const settings = await settingsForOwnerAction(await getEffectiveSettings(), action);
  const di = SN_CONST.funzioneDelModello(settings, action);
  return { settings, attempts: buildAttemptChain(settings, modelForAction(settings, di), di) };
}
// Il cerca bonus (#3452) porta dati sensibili: solo host a ritenzione zero, anche con la chiave dell'utente. Se il modello
// scelto non si compra lì, si prende il primo adatto fra quelli delle altre funzioni di testo.
const TESTI_DI_RISERVA = [ACTIONS.FILO_CHAT, ACTIONS.HELP, ACTIONS.EXPLAIN, ACTIONS.EDIT_TEXT, ACTIONS.FILO_CHAT_TRIAGE];
async function modelloRiservato(action) {
  let primo = null;
  for (const a of [action, ...TESTI_DI_RISERVA]) {
    let m;
    try { m = await modelloDaSolo(a); } catch (e) { primo = primo || e; continue; }
    const attempts = m.attempts.filter((x) => x.provider === 'openrouter' && SN_CONST.ritenzioneZeroRichiesta(x.model))
      .map((x) => ({ ...x, providerRouting: { ...x.providerRouting, zdr: true } }));
    if (attempts.length) return { settings: m.settings, attempts };
  }
  if (primo) throw primo;
  throw Object.assign(new Error('Nessuno dei modelli impostati è venduto da chi si impegna a non conservare i dati. Scegline un altro per «Compiti ricorrenti» nei modelli.'), { code: 'NO_ALLOWED_HOST' });
}
const daSola = (action) => ({
  chiama: async ({ messages, tools, signal, riservata = false }) => {
    let m;
    try { m = await (riservata ? modelloRiservato : modelloDaSolo)(action); } catch (e) { ContatoriServizio.misura('maiPartita', action, e); throw e; }
    const r = await Gate.complete({ action, ...m, messages, tools, signal });
    return { text: r.text || '', toolCalls: r.toolCalls || [], reasoningDetails: r.reasoningDetails || [], usd: Number(r.usage && r.usage.costUsd) || 0 };
  },
  // Il costo in dollari di una richiesta grande `token` (senza, di quella tipica), coi prezzi di adesso; null senza listino.
  stima: async (token, { riservata = false } = {}) => {
    const { attempts } = await (riservata ? modelloRiservato : modelloDaSolo)(action);
    const s = globalThis.SN_STIMA_COSTO.stima(action, { provider: attempts[0].provider, model: attempts[0].model }, { ...(await require('./costoModelli').contesto({ Defaults })), prompt: token });
    return s && s.ok && s.usd > 0 ? s.usd : null;
  },
});
require('./riflessione').imposta(daSola(ACTIONS.RIFLESSIONE));
require('./compitiRicorrenti').imposta(daSola(ACTIONS.COMPITO_RICORRENTE));
require('./postaGiro').imposta({ chiama: daSola(ACTIONS.POSTA_GIRO).chiama });

module.exports = {
  noteProvenienzaImmagini,
  ricordaOrigineInChat,
  origineGiaLettaInChat,
  buildMessages,
  handleAIRequest,
  handleStream,
  controllaTrascrizione,
  extractJson,
  memoriaPerModello,
  riordinaMemoria,
  compattaDaFermo,
  parteFissaChat,
  baseDellaChat,
  stimaSogliaCompattazione,
  stimaBudgetDelTurno,
  stimaMemoriaDelContesto,
};
