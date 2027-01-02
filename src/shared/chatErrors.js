// Errore tecnico → frase per l'utente, in chat (#331, #360).
//
// PERCHÉ ESISTE
//   Una chat non è un log. Quando una chiamata fallisce, il messaggio grezzo
//   dell'eccezione ("fetch failed", "OpenRouter 400: …", "ETIMEDOUT") non dice
//   NIENTE all'utente: gli va mostrata una frase che spiega cosa non ha
//   funzionato e cosa può fare, mentre il dettaglio tecnico resta nei log del
//   main. La logica era nata dentro la chat dei mazzi (#331) e la chat della
//   home continuava a mostrare "fetch failed" nudo (#360): ora vive qui, una
//   sola volta, per tutte le chat.
//
// API
//   SN_CHAT_ERRORS.friendly(err, { dataSource })
//     → PROPOSIZIONE con iniziale minuscola, pensata per essere incastonata in
//       una frase ("Non ha funzionato: <…>"), come fa la chat dei mazzi.
//   SN_CHAT_ERRORS.sentence(err, { dataSource })
//     → la stessa cosa come FRASE A SÉ (iniziale maiuscola), per chi mostra
//       l'errore da solo nella bolla, come la chat della home.
//
//   `dataSource` è il nome (per l'utente) dell'archivio esterno che quella chat
//   interroga oltre al servizio AI, es. { dataSource: 'Scryfall (l\'archivio
//   delle carte)' }. Serve per attribuire correttamente un errore HTTP "nudo"
//   (senza marcatore di provider AI). Se la chat non interroga nient'altro,
//   ometti l'opzione: l'errore diventa una frase generica.
//
//   `offline` (opzionale, bool) dice se il computer è senza rete; senza, lo si
//   chiede al lettore del sistema nel main o al browser in una pagina.
//
//   SN_CHAT_ERRORS.fromResponse(res, fallback)
//     → la risposta d'errore dell'IPC ({ error, code, status }) ricomposta in un
//       Error che le due funzioni qui sopra sanno leggere.
//
//   SN_CHAT_ERRORS.isTransientNetwork(err) → bool
//     Vero per i guasti di rete PASSEGGERI (connessione caduta, DNS, timeout,
//     socket chiusa): quelli per cui vale la pena riprovare da soli.
//
//   SN_CHAT_ERRORS.rimedio(code) → 'crediti' | 'opzioni' | 'preferenze' | 'voce' | ''
//     La pagina dove l'utente può togliere l'ostacolo, per chi affianca un
//     collegamento al «Riprova» (che su questi codici non porta da nessuna
//     parte finché non si cambia qualcosa).
//   SN_CHAT_ERRORS.rimedioPagina(code) → { dove, url, label } | null
//     La stessa cosa già pronta da mostrare: ogni superficie usa questa, così
//     l'indirizzo e l'etichetta non vengono riscritti uno per riquadro.
//   SN_CHAT_ERRORS.fraseNessunHost({ modello, funzione, motivo, rimedio })
//     → la frase di un modello che nessun host ammesso serve (#828), la stessa ovunque; anche quella di un modello
//       che con la chiave di Filo non si usa (#830: motivoChiaveDiFilo, rimedioChiaveDiFilo).
//
// Logica PURA: niente I/O, niente Electron → unit-testabile.

(function (global) {
  'use strict';

  // Nessuna risposta HTTP è arrivata, quindi ritentare ha senso: un 400 tornerebbe uguale.
  // Due forme: «failed to fetch» nel renderer, «fetch failed» nel main. Stessa classifica.
  const TRANSIENT_NETWORK_RE =
    /fetch failed|failed to fetch|load failed|network error|networkerror|ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ECONNABORTED|EPIPE|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|ENETDOWN|socket hang up|other side closed|timed out|timeout/i;

  function messageOf(e) {
    if (!e) return '';
    if (typeof e === 'string') return e;
    // Il vero motivo sta spesso nella `cause`: «fetch failed» ← «ENOTFOUND».
    const own = String(e.message || '');
    const causeMsg = e.cause ? String(e.cause.message || e.cause.code || e.cause) : '';
    return causeMsg ? `${own} ${causeMsg}` : own;
  }

  function isTransientNetwork(e) {
    if (!e) return false;
    // Annullato da noi (cambio pagina, reinvio): non è un guasto, e ritentare sarebbe
    // sbagliato.
    if (e.name === 'AbortError' || e.code === 'ABORT_ERR') return false;
    // Un errore con status HTTP è una RISPOSTA del server, non un guasto di rete:
    // ritentarlo alla cieca non serve.
    if (Number(e.status) > 0) return false;
    const code = String(e.code || (e.cause && e.cause.code) || '');
    if (code && TRANSIENT_NETWORK_RE.test(code)) return true;
    return TRANSIENT_NETWORK_RE.test(messageOf(e));
  }

  // Offline davvero, non una chiamata andata storta (#873): nel main lo dice il lettore del sistema, in una
  // pagina il browser. `opts.offline` vince su entrambi.
  function pareOffline(o) {
    if (typeof o.offline === 'boolean') return o.offline;
    try {
      const M = global.SN_SISTEMA_MAIN;
      if (M && typeof M.offline === 'function') return M.offline() === true;
    } catch (_) {}
    try { return !!(global.navigator && global.navigator.onLine === false); } catch (_) { return false; }
  }

  // I codici il cui messaggio è GIÀ scritto per l'utente e dice dove si
  // rimedia: passano invariati. La lista sta qui una volta sola e una
  // sentinella la confronta con gli errori che il main solleva, perché un
  // codice nuovo dimenticato qui diventa «qualcosa è andato storto» (#663).
  const CODICI_GIA_SCRITTI = [
    'NO_API_KEY', 'LIMIT_REACHED', 'NO_MODEL_FOR_ACTION', 'NO_OPEN_WEIGHTS_MODEL',
    'NO_ALLOWED_HOST', 'FEEDBACK_READ_DENIED',
    // La trascrizione di un audio intero (#1815): il messaggio dice il numero del tetto o cosa non si legge.
    'NO_TRANSCRIBE_HOST', 'MEDIA_TROPPO', 'MEDIA_ILLEGGIBILE', 'MEDIA_SCADUTO', 'MEDIA_STREAMING',
    // «Non mandare ai modelli» nel lettore audio (#3492): dice chi l'ha chiesto e dove si toglie.
    'VIETATO',
  ];

  // Dove chi usa Filo cambia il modello di una funzione. «Modelli predefiniti» è una scheda della Gestione: chi non
  // gestisce Filo non ce l'ha (#1344.1).
  const DOVE_ALTRO_MODELLO = 'in Opzioni → Modelli per azione';

  // Un rifiuto del servizio che nessun codice del router nomina (#3444): il credito finito detto con un 400 (Anthropic
  // dietro una chiave collegata), un parametro che il modello non accetta, o un altro 4xx. 401, 402, 403, 408 e 429
  // hanno già la loro frase. Prove: tests/unit/rifiutoDelFornitore.test.mjs.
  const CREDITO_FORNITORE_RE = /credit balance|insufficient[_ ](?:credits?|funds|balance|quota)|out of credits?|purchase (?:more )?credits|plans (?:&|and) billing|billing details|payment required/i;
  const PARAMETRO_RIFIUTATO_RE = new RegExp([
    '\\b(?:unsupported|unknown|unrecognized|invalid|unexpected) (?:request )?(?:parameter|param|argument|field|value)',
    'extra inputs are not permitted', '\\bis not supported (?:with|by|for) this model', '\\bcannot be disabled',
    '\\bis mandatory\\b', '\\bmay only be set\\b',
    '(?:^|[\\s"\'`(])(?:reasoning|thinking|temperature|top_[pk]|tool_choice|response_format|effort|verbosity|stop|seed|'
      + '(?:frequency|presence)_penalty|logit_bias|logprobs|parallel_tool_calls|max_completion_tokens)(?:\\.[\\w.]+)?:\\s',
  ].join('|'), 'i');
  const RIFIUTI_DEL_FORNITORE = Object.freeze(['CREDITO_FORNITORE', 'PARAMETRO_RIFIUTATO', 'RICHIESTA_RIFIUTATA']);
  const STATI_CON_FRASE = new Set([401, 402, 403, 408, 429]);
  function rifiutoDelFornitore(status, testo) {
    const st = Number(status) || 0;
    const t = String(testo || '');
    if (STATI_CON_FRASE.has(st) || st >= 500 || (st && st < 400)) return '';
    if (CREDITO_FORNITORE_RE.test(t)) return 'CREDITO_FORNITORE';
    if (!st) return '';
    return PARAMETRO_RIFIUTATO_RE.test(t) ? 'PARAMETRO_RIFIUTATO' : 'RICHIESTA_RIFIUTATA';
  }
  const FRASE_CREDITO_FORNITORE = 'l\'azienda che fa girare questo modello dice che il credito con cui Filo lo paga è finito, '
    + `e finché non viene ricaricato non risponde. Riprova più tardi, o scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
  const FRASE_PARAMETRO_RIFIUTATO = 'Filo ha mandato una richiesta che il servizio non accetta. Non dipende da te: riprova più tardi.';
  // Un modello che non lascia spegnere il ragionamento (#3445: Claude Opus 5.5 risponde 400 a `thinking` disabled).
  // Lo dice il testo del rifiuto, non un elenco di modelli. Prove: tests/unit/ragionamentoSempre.test.mjs.
  const NOMINA_RAGIONAMENTO_RE = /\b(?:reasoning|thinking)\b/i;
  const RIFIUTA_RE = /disabl|mandatory|required|not (?:be )?(?:supported|allowed|permitted)|unsupported|cannot|can't|always on|does not match|invalid|expected|only/i;
  function spegnimentoRifiutato(status, testo) {
    if (![400, 404, 422].includes(Number(status))) return false;
    const t = String(testo || '');
    return NOMINA_RAGIONAMENTO_RE.test(t) && RIFIUTA_RE.test(t);
  }
  const FRASE_NON_RIUSCITO = 'Filo non è riuscito a rispondere. Riprova tra poco.';
  const FRASE_CONTESTO_PIENO = 'c\'è più testo di quanto il modello riesca a leggere insieme: chiedimi meno pagine alla volta, '
    + 'accorcia il messaggio o ricomincia in una chat nuova.';
  // #1596.1 — la frase nomina quello che il turno ha letto davvero: `letture` è { pagine, documenti } (i file dell'Editor
  // contano fra i documenti); con letture ma senza né pagine né documenti resta il messaggio da accorciare.
  function fraseContestoPieno(letture) {
    const p = Number(letture && letture.pagine) || 0;
    const d = Number(letture && letture.documenti) || 0;
    if (!letture || (p && !d)) return FRASE_CONTESTO_PIENO;
    const cosa = p && d ? 'meno pagine e documenti' : d ? 'meno documenti' : '';
    return `c'è più testo di quanto il modello riesca a leggere insieme: ${cosa ? `chiedimi ${cosa} alla volta, ` : ''}`
      + 'accorcia il messaggio o ricomincia in una chat nuova.';
  }

  // Il tipo di contenuto che il modello non legge (#1345), dal testo del rifiuto: il 404 del router («No endpoints found
  // that support image input») o un host che dice di non accettarlo. '' per ogni altro rifiuto, «troppe immagini» compreso.
  const INGRESSI = [['immagini', /imag|vision/i], ['audio', /audio/i], ['video', /video/i], ['pdf', /pdf|file|document/i]];
  const ROUTER_INGRESSO = /no endpoints? found that supports? ([^.,;]+)/i;
  // Un host che rifiuta il TIPO lo nomina nudo («does not support images», «image input is not supported by this model»).
  // Appena la frase lo precisa (un formato, una misura, «this image», «: decoding failed») parla di QUEL file: il modello
  // il tipo lo legge, e cambiarlo non serve. Per questo si elenca cosa può stare accanto al tipo, non cosa non può.
  const TIPO = '(image_url|input_image|input_audio|input_file|images?|vision|audio|videos?|pdfs?|files?|documents?)';
  const NOMI = '(?:[ _-](?:inputs?|contents?|modalit(?:y|ies)|parts?|blocks?|messages?|attachments?|uploads?|understanding|analysis|files?|documents?)\\b)*';
  const AL_MODELLO = '\\s+(?:by|for|with|on|in|from|via)\\s+(?:(?:[\\w/.:-]+\\s+){0,5}?["\'`\\\\]*(?:models?|endpoints?|providers?|deployments?|hosts?|apis?|servers?|backends?)\\b'
    + '|["\'`\\\\]*(?!(?:image|audio|video|application)/)[\\w.-]+/[\\w.:-]+|["\'`\\\\]*[a-z][\\w.]*-[\\w.-]*\\d)';
  // Dopo una barra ci va un altro tipo («image/video»): un formato («image/gif») parla di quel file.
  const FINE = `(?=\\s*(?:$|[.,;)\\]}"'\`\\\\!?]|&\\s*[a-z]|/\\s*(?:input[ _-]|${TIPO.replace('(', '(?:')}\\b|pictures?\\b|photos?\\b|text\\b)|(?:and|or|but|so|because|since|yet|currently|at)\\b)|${AL_MODELLO})`;
  // Il formato che ogni modello capace legge vale per il tipo intero.
  const FORMATO_DI_TUTTI = '(?:\\b(image)/(?:png|jpe?g|\\*)|application/(pdf)\\b|\\b(audio)/(?:wav|mpeg|mp3)\\b|\\b(video)/mp4\\b)';
  const APICI = '["\'`\\\\]*';
  const PARTE = '(?:(?:user|message|input|content|part|block|chunk|media|mime|file)[ _])*';
  // Il tipo detto come valore di un campo («type: image_url»): chi lo rifiuta non accetta quel tipo, qualunque sia il file.
  const CAMPO_TIPO = `(?:(?:unsupported|invalid|unknown|unexpected|unrecogni[sz]ed) ${PARTE}(?:types?|value|variant|modality)|input tag)\\b(?: for ${APICI}[\\w.[\\]]+${APICI}(?=[:\\s]))?`;
  const NON = '(?:does ?n[o\'’]t|do ?n[o\'’]t|can ?not|can[\'’]t|(?:un|not )able to)(?: currently)?';
  const ANNUNCIO = '(?:any |an? |the (?=input))?(?:input )?';
  const HOST_INGRESSO = [
    `${NON} (?:support|accept)s? ${ANNUNCIO}${TIPO}\\b${NOMI}(?:${FINE}|(?=:(?!\\s*["'\\\\]*(?:image|audio|video|application)/)))`,
    // «Leggere» lo dice anche chi non apre un file («Cannot read image file»): vale col modello per soggetto, o al plurale.
    `\\b(?:model|endpoint|provider|deployment|host)\\b[^.:;]{0,60}?${NON} (?:process|handle|read|see|view|understand) ${ANNUNCIO}${TIPO}\\b${NOMI}${FINE}`,
    `can ?not (?:process|handle|read) ((?:image|audio|video|pdf) files|images|videos|pdfs|files|documents)${FINE}`,
    `(?:^|[.:;,!?("'\`\\\\n{\\[/]\\s*|\\b(?:input|any|and|or|that|but|because|since|as|sorry|currently|with|model)\\s+)(?:input )?${TIPO}\\b${NOMI} (?:is|are)(?: currently| yet)? (?:not (?:currently |yet )?(?:supported|accepted)${FINE}|only supported${AL_MODELLO})`,
    `unsupported (?:content[ _]type|content|input(?:[ _]type)?|modality|media[ _]type|file[ _]type)\\b[:\\s='"\`\\\\(]*[^."{}/,:;]{0,30}?(?:\\b(image_url|input_image|input_audio|input_file)\\b|\\b${TIPO}\\b(?![/-])${NOMI}${FINE}|${FORMATO_DI_TUTTI})`,
    `${CAMPO_TIPO}[:\\s='"\`\\\\(]*(?:${TIPO}\\b(?![/-])${NOMI}${FINE}|${FORMATO_DI_TUTTI})`,
    `(?:expected|only) (?:one of )?${APICI}(?:input_)?text\\b[^{}]{0,40}?\\b(?:got|received|found) ${APICI}${TIPO}\\b(?![/-])`,
    `(?:${NON} (?:support|accept)s? ${APICI}${FORMATO_DI_TUTTI}|${FORMATO_DI_TUTTI}${APICI} (?:is|are) not (?:supported|accepted))`,
    `\\b${TIPO}${APICI} (?:(?:is|are) not (?:an? )?(?:valid|supported|accepted|recogni[sz]ed)|(?:is|are) (?:an? )?(?:invalid|unsupported|unknown)) ${PARTE}(?:types?|value|variant|modality)\\b`,
    // Fra apici è il nome del campo, non la foto di chi scrive.
    `["'\`]${TIPO}["'\`\\\\]+(?: ${PARTE}(?:types?|parts?|blocks?))? (?:is|are) not (?:supported|accepted)${FINE}`,
  ].map((r) => new RegExp(r, 'i'));
  // Come sta quel file: detto nella stessa frase del rifiuto, il rifiuto è del file.
  const STATO_DEL_FILE = 'decod|corrupt|damaged|malformed|truncated|unreadable|encrypt|password|too (?:large|big|small|long)|(?:larg|bigg|small|long)er than|exceed';
  const STATO_RE = new RegExp(STATO_DEL_FILE, 'i');
  function tipoNominato(parola) {
    const hit = parola ? INGRESSI.find(([, re]) => re.test(parola)) : null;
    return hit ? hit[0] : '';
  }
  function ingressoRifiutato(testo) {
    const t = String(testo || '');
    const router = ROUTER_INGRESSO.exec(t);
    if (router) return /tool|parameter/i.test(router[1]) ? '' : tipoNominato(router[1]);
    for (const re of HOST_INGRESSO) {
      const m = re.exec(t);
      if (m && !STATO_RE.test(t.slice(m.index + m[0].length).split(/[.;"]/)[0])) return tipoNominato(m.slice(1).find(Boolean));
    }
    return '';
  }

  // Il file che il servizio non ha voluto o saputo aprire: il tipo nominato vicino a un segno del suo stato, del suo
  // formato o della lettura fallita. Una frase che parla di parametri o di strumenti non è di un file.
  const FORMATI_IMMAGINE = 'gif|svg|jpe?g|png|webp|bmp|hei[cf]|avif|tiff?';
  const FILE = '\\b(?:images?|image_url|input_image|pictures?|photos?|input_file|input_audio|audio|videos?|pdfs?|files?|documents?)\\b';
  const GUASTO_DEL_FILE = `(?:${STATO_DEL_FILE}|dimensions?\\b|resolution|pixels?\\b|\\d\\s?mb\\b|\\bformats?\\b|image/\\w|media[ _]type|\\bmime|\\b(?:${FORMATI_IMMAGINE})\\b|animated|base64`
    + '|(?:can ?not|can[\'’]t|could ?n[o\'’]t|unable to|failed to|error) (?:be )?(?:process|handl|read|open|load|pars|download|fetch|identif|recogni[sz])|failed)';
  // «Non valido» prima del file vale solo se parla di lui: oltre una pausa («Invalid request: …») è di un'altra cosa.
  const NON_VALIDO = '(?:\\binvalid\\b|not (?:represent )?(?:a )?valid\\b)';
  // Il formato per esteso nomina da sé il file e la causa.
  const FORMATO_NOMINATO = `(?<![\\w/.-])(?:image|audio|video)/(?!(?:${TIPO.slice(1, -1)}|text)\\b)[a-z]|unsupported (?:input )?(?:image|audio|video)(?: file)?[ _]types?\\b`
    + `|\\b(?:${FORMATI_IMMAGINE})s?(?: files?)? (?:is|are) not (?:supported|accepted)`;
  const FILE_RIFIUTATO_RE = new RegExp(`${FILE}[^{}]{0,80}?(?:${GUASTO_DEL_FILE}|${NON_VALIDO})|${GUASTO_DEL_FILE}[^{}]{0,80}?${FILE}`
    + `|${NON_VALIDO}(?:(?![:;,.]\\s)[^{}]){0,80}?${FILE}|${FORMATO_NOMINATO}`, 'i');
  const NON_UN_FILE_RE = /\bparam(?:eter)?s?\b|\btools?\b|\bfunctions?\b|\bschema\b/i;
  // «File» da solo non dice di che tipo: lo dice il formato nella stessa frase. Oltre il punto stanno quelli consigliati.
  const FORMATO_IMMAGINE_RE = new RegExp(`image/|\\b(?:${FORMATI_IMMAGINE})\\b`, 'i');
  function tipoDelFile(t, m) {
    if (!/\bfiles?\b/i.test(m[0]) || /pdf|document/i.test(m[0])) return tipoNominato(m[0]) || 'immagini';
    const frase = t.slice(m.index, m.index + 200).split(/[;"{}]|\.(?!\w)/)[0];
    return FORMATO_IMMAGINE_RE.test(frase) ? 'immagini' : tipoNominato(m[0]);
  }
  // Il rifiuto del contenuto con la sua classe, per chi compone l'errore e per chi lo racconta: { code, ingresso } o null.
  function rifiutoDelContenuto(status, testo) {
    const st = Number(status) || 0;
    const t = String(testo || '');
    const tipo = [400, 404, 415, 422].includes(st) ? ingressoRifiutato(t) : '';
    if (tipo) return { code: 'INGRESSO_NON_LETTO', ingresso: tipo };
    if (![400, 413, 415, 422].includes(st) || CREDITO_FORNITORE_RE.test(t) || NON_UN_FILE_RE.test(t)) return null;
    const m = FILE_RIFIUTATO_RE.exec(t);
    return m ? { code: 'FILE_NON_LETTO', ingresso: tipoDelFile(t, m) } : null;
  }
  const FRASI_FILE = {
    immagini: 'il servizio AI non è riuscito a leggere un\'immagine di questa richiesta: rimandala come PNG o JPEG, o più piccola.',
    audio: 'il servizio AI non è riuscito a leggere l\'audio di questa richiesta: rimandalo come MP3 o WAV, o più corto.',
    pdf: 'il servizio AI non è riuscito a leggere un documento di questa richiesta: se ha una password toglila, o rimandalo più piccolo.',
    video: 'il servizio AI non è riuscito a leggere un video di questa richiesta: rimandalo come MP4, o più corto.',
  };
  const FRASE_FILE_IGNOTO = 'il servizio AI non è riuscito a leggere un file di questa richiesta: rimandalo in un altro formato, o più piccolo.';
  const FRASI_INGRESSO = {
    immagini: `il modello scelto non legge le immagini, e questa richiesta ne porta: scegline uno che le legga ${DOVE_ALTRO_MODELLO}.`,
    audio: `il modello scelto non ascolta l'audio, e questa richiesta ne porta: scegline uno che lo ascolti ${DOVE_ALTRO_MODELLO}.`,
    pdf: `il modello scelto non legge i PDF, e questa richiesta ne porta: scegline uno che li legga ${DOVE_ALTRO_MODELLO}.`,
    video: `il modello scelto non guarda i video, e questa richiesta ne porta: scegline uno che li guardi ${DOVE_ALTRO_MODELLO}.`,
  };
  const FRASE_INGRESSO_IGNOTO = `il modello scelto non legge un tipo di contenuto che questa richiesta porta: scegline un altro ${DOVE_ALTRO_MODELLO}.`;

  // Dove si rimedia, per chi mostra l'errore: «Riprova» da solo, su questi
  // codici, è un vicolo cieco (la risposta sarà identica finché non si cambia
  // qualcosa), quindi accanto ci va il collegamento al posto giusto.
  const RIMEDIO = {
    NO_API_KEY: 'crediti',
    NO_MODEL_FOR_ACTION: 'opzioni',
    NO_OPEN_WEIGHTS_MODEL: 'opzioni',
    NO_ALLOWED_HOST: 'opzioni',
    LIMIT_REACHED: 'opzioni',
    // Errori la cui cura è un altro modello: la frase dice DOVE_ALTRO_MODELLO, il tasto porta lì.
    NO_TOOL_HOST: 'opzioni',
    NO_TRANSCRIBE_HOST: 'opzioni',
    MODEL_UNAVAILABLE: 'opzioni',
    DATA_POLICY: 'opzioni',
    NO_PROVIDER_ALLOWED: 'opzioni',
    PARAMETRI_HOST: 'opzioni',
    INGRESSO_NON_LETTO: 'opzioni',
    ALTRO_MODELLO: 'opzioni',
    TETTO_RISPOSTA: 'preferenze',
    RISPOSTA_TAGLIATA: 'preferenze',
    // Il modello di lettura vuole il nome di una voce, o non conosce quello scritto: si scrive in Preferenze.
    TTS_VOICE_REQUIRED: 'voce',
    TTS_VOICE_UNKNOWN: 'voce',
  };
  // L'audio col divieto (#3492): il suo id nel lettore, che è anche la coda dell'indirizzo.
  const AUDIO = /^[0-9a-f]{32}$/;
  // Accetta il codice da solo o la risposta intera. Con la risposta si sa anche
  // se il servizio ha rifiutato la CHIAVE (credito finito compreso): lì la
  // strada è la pagina dell'uso, e il codice da solo non lo direbbe.
  function rimedio(x) {
    if (x && typeof x === 'object') {
      if (x.keyRefused) return 'crediti';
      // La configurazione dei modelli non è arrivata (#3305): in Opzioni non c'è niente da scegliere, rimedia «Riprova».
      if (x.configAssente) return '';
      if (x.code === 'NO_TOOL_HOST' && Number(x.maxTokens) > 0) return 'preferenze';
      // Un modello che la chiave di Filo non paga (#830): la frase propone prima la chiave propria.
      if (x.code === 'NO_ALLOWED_HOST' && x.reason === 'crediti') return 'crediti';
      if (x.code === 'RISPOSTA_TAGLIATA' && x.finishReason === 'error') return '';
      if (x.code === 'VIETATO') return AUDIO.test(String(x.audio || '')) ? 'divieto' : '';
      return RIMEDIO[String(x.code || '')] || '';
    }
    return RIMEDIO[String(x || '')] || '';
  }

  // La stessa richiesta può andare al secondo tentativo? No, se rimedia una pagina; sì per ciò che passa da sé, come il
  // limite della settimana o un produttore che adesso non risponde.
  function riprovareServe(e) {
    if (!e || e.code === 'LIMIT_REACHED' || (e.code === 'NO_ALLOWED_HOST' && e.reason === 'produttore')) return true;
    const W = globalThis.SN_WALLET;
    if (W && W.isTettoRaggiunto(e)) return true;
    return !(rimedio(e) || (W && W.keyRefusalOf(e)));
  }
  // `friendly` dice la causa o dove si rimedia: chi ha una frase propria per gli altri errori (il disegno di
  // un'immagine) lo chiede qui, invece di tenere un elenco suo.
  function haFraseSua(e) {
    const W = globalThis.SN_WALLET;
    return Boolean(e && (CODICI_GIA_SCRITTI.includes(e.code) || rimedio(e) || e.code === 'CREDITO_FORNITORE' || (W && W.keyRefusalOf(e))));
  }

  // La pagina che toglie l'ostacolo, già pronta da mostrare. Sta qui e non in
  // ogni superficie perché una frase che nomina una pagina e non ci porta è
  // muta per chi la legge da un sito qualunque (#663).
  const RIMEDIO_PAGINE = {
    // Vero con e senza chiave propria (#830.3): chi non ce l'ha qui la mette.
    crediti: { url: 'filo://credits/credits.html', label: 'Apri Uso di Filo', title: 'Metti o controlla la chiave OpenRouter' },
    opzioni: { url: 'filo://options/options.html', label: 'Apri Opzioni', title: 'Scegli il modello per questa funzione' },
    preferenze: { url: 'filo://preferences/preferences.html#sec-lunghezza', label: 'Apri Preferenze', title: 'Cambia quanto può essere lunga una risposta' },
    voce: { url: 'filo://preferences/preferences.html#sec-lettura', label: 'Apri Preferenze', title: 'Scegli o scrivi la voce di lettura' },
  };
  function rimedioPagina(x) {
    const dove = rimedio(x);
    if (dove === 'divieto') return { dove, audio: x.audio, url: `filo://audio/audio.html#${x.audio}`, label: 'Apri l\'audio', title: 'Da lì si toglie «Non mandare ai modelli»' };
    return dove ? { dove, ...RIMEDIO_PAGINE[dove] } : null;
  }

  // «Nessun host ammesso per questo modello» (#828): la frase la compone solo fraseNessunHost, e chi ha un altro
  // motivo o un altro posto dove si rimedia li passa. Senza «riprova»: finché il modello resta quello, non cambia niente.
  const NESSUN_HOST_MOTIVO = 'nessun fornitore ammesso lo ospita';
  const RIMEDI_NESSUN_HOST = {
    opzioni: 'Scegline un altro in Opzioni → Modelli per azione.',
    predefiniti: 'Per sceglierne un altro togli «Usa modelli predefiniti» in Opzioni e impostalo in Modelli per azione.',
    gestione: 'Scegline un altro in Gestione → Automazioni, fra i Modelli di supporto.',
    // In coda agli altri quando la richiesta l'ha pagata la chiave propria con l'interruttore spento (#962).
    chiavePropria: 'Visto che paghi con la tua chiave, puoi anche accendere «Con la mia chiave, usa anche i fornitori esclusi» in Opzioni.',
  };
  const NOMI_MOSTRATI = 5;
  const breve = (s, max = 120) => {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > max ? `${t.slice(0, max)}…` : t;
  };
  function elencoNomi(nomi) {
    const visti = [];
    for (const n of Array.isArray(nomi) ? nomi : []) {
      const b = breve(n, 60);
      if (b && !visti.some((v) => v.toLowerCase() === b.toLowerCase())) visti.push(b);
    }
    const mostrati = visti.slice(0, NOMI_MOSTRATI);
    const altri = visti.length - mostrati.length;
    if (altri > 0) mostrati.push(altri === 1 ? 'un altro' : `altri ${altri}`);
    if (mostrati.length < 2) return { testo: mostrati.join(''), quanti: visti.length };
    return { testo: `${mostrati.slice(0, -1).join(', ')} e ${mostrati[mostrati.length - 1]}`, quanti: visti.length };
  }
  function motivoHostEsclusi(hosts) {
    const { testo, quanti } = elencoNomi(hosts);
    if (!quanti) return NESSUN_HOST_MOTIVO;
    return `${NESSUN_HOST_MOTIVO}. ${quanti > 1 ? 'Lo servono' : 'Lo serve'} solo ${testo}, che Filo esclude`;
  }
  // Con la chiave di Filo si chiedono solo host a ritenzione zero (#831): quando sono loro a mancare il motivo è questo.
  const NESSUN_HOST_ZDR = 'nessun fornitore ammesso lo ospita senza conservare i dati, e con la chiave di Filo è una condizione';
  // Voce e dettatura sanno anche quali host conservano, e se il router potrebbe sceglierne uno fra altri che no.
  function motivoNessunHost(err) {
    const reason = err && err.reason;
    if (reason === 'crediti') return motivoChiaveDiFilo(!!err.chiaveRifiutata);
    const { testo, quanti } = elencoNomi(err && err.hosts);
    const loro = quanti > 1 ? ['Lo servono', 'si impegnano', 'loro'] : ['Lo serve', 'si impegna', 'lui'];
    if (reason === 'zdr') return quanti ? `${NESSUN_HOST_ZDR}. ${loro[0]} solo ${testo}, che non ${loro[1]} a non conservarli` : NESSUN_HOST_ZDR;
    if (reason === 'zdrmixed') {
      return quanti ? `${loro[0].toLowerCase()} anche ${testo}, che non ${loro[1]} a non conservare i dati, e con l'audio non posso impedire che tocchi a ${loro[2]}. Con la chiave di Filo è una condizione` : NESSUN_HOST_ZDR;
    }
    if (reason === 'zdrunknown') return 'non so quali dei suoi fornitori si impegnano a non conservare i dati, e con la chiave di Filo è una condizione';
    return motivoHostEsclusi(err && err.hosts);
  }
  // Un modello da comprare solo dal produttore (#904) che il produttore adesso non serve (#829): nessun altro host lo può.
  function motivoProduttoreGiu(nome) {
    const n = breve(nome, 60);
    return `questo modello lo serve solo ${n || 'il suo produttore'}, e adesso non risponde`;
  }
  // Con la chiave di Filo girano solo i modelli della politica (#830): `ripiego` quando la chiave propria è stata
  // rifiutata e quella di Filo non può subentrare. Il rimedio offre prima la chiave, poi un altro modello.
  const MOTIVO_CHIAVE_DI_FILO = 'con la chiave di Filo questo modello non si usa';
  function motivoChiaveDiFilo(ripiego) {
    return ripiego ? `OpenRouter ha rifiutato la tua chiave, e ${MOTIVO_CHIAVE_DI_FILO}` : MOTIVO_CHIAVE_DI_FILO;
  }
  const ALTRO_MODELLO_CHIAVE_DI_FILO = {
    opzioni: ', o scegline un altro in Opzioni → Modelli per azione.',
    predefiniti: '; per sceglierne un altro togli «Usa modelli predefiniti» in Opzioni e impostalo in Modelli per azione.',
    gestione: ', o scegline un altro in Gestione → Automazioni, fra i Modelli di supporto.',
  };
  function rimedioChiaveDiFilo(dove, ripiego) {
    const chiave = ripiego ? 'Controlla la tua chiave nella pagina Uso di Filo' : 'Per usarlo metti una tua chiave OpenRouter nella pagina Uso di Filo';
    return chiave + (ALTRO_MODELLO_CHIAVE_DI_FILO[dove] || ALTRO_MODELLO_CHIAVE_DI_FILO.opzioni);
  }
  // Il rimedio per dove si sceglie il modello ('opzioni' | 'predefiniti' | 'gestione'); se l'ha pagata la chiave
  // propria con l'interruttore dei fornitori esclusi spento (#962), anche la strada di accenderlo.
  function rimedioNessunHost(dove, err, effettive) {
    if (err && err.reason === 'crediti') return rimedioChiaveDiFilo(dove, !!err.chiaveRifiutata);
    const base = RIMEDI_NESSUN_HOST[dove] || RIMEDI_NESSUN_HOST.opzioni;
    // Il vincolo del produttore vale anche con la chiave propria: accendere i fornitori esclusi non lo scioglie. Se
    // accenderlo toglie qualcuno lo dice solo SN_CONST.ownKeyFreedProviders (#1800.1).
    const e = effettive || {};
    const spento = Boolean(err && err.keySource === 'own') && err.reason !== 'produttore'
      && !Array.isArray(e.excludedProvidersOwnKey)
      && globalThis.SN_CONST.ownKeyFreedProviders(e.openWeightsOnly === true, e.excludedProviders, e.excludedProviderReasons).length > 0;
    return spento ? `${base} ${RIMEDI_NESSUN_HOST.chiavePropria}` : base;
  }
  function fraseNessunHost({ modello, funzione, motivo, rimedio: dove } = {}) {
    const m = breve(modello);
    const f = breve(funzione);
    const chi = f ? `La funzione «${f}»` : 'Filo';
    const perche = String(motivo == null ? '' : motivo).trim().replace(/[.\s]+$/, '') || NESSUN_HOST_MOTIVO;
    let cosaFare = String(dove == null ? '' : dove).trim() || RIMEDI_NESSUN_HOST.opzioni;
    if (!/[.!?]$/.test(cosaFare)) cosaFare += '.';
    return `${chi} non può usare ${m ? `«${m}»` : 'il modello scelto'} perché ${perche}. ${cosaFare}`;
  }

  // Chi mostra un errore venuto dall'IPC lo ricompone da qui: un `new Error`
  // a mano perde il codice, e la frase già scritta torna generica (#663).
  // Quello che di un errore viaggia verso le pagine perché fromResponse ricomponga frase e tasto: un posto solo, per
  // ogni canale (ipc, chat della home).
  function dettagliDelTetto(err) {
    if (!err) return {};
    return {
      ...(Number(err.maxTokens) > 0 ? { maxTokens: Number(err.maxTokens) } : {}),
      ...(Number(err.finestra) > 0 ? { finestra: Number(err.finestra) } : {}),
      ...(err.memoria ? { memoria: true } : {}),
      ...(err.code === 'RISPOSTA_TAGLIATA' ? { finishReason: err.finishReason || null, vuota: !!err.vuota } : {}),
      ...(err.reason === 'crediti' ? { reason: 'crediti' } : {}),
      ...(err.code === 'CONTESTO_PIENO' && err.letture ? { letture: { pagine: Number(err.letture.pagine) || 0, documenti: Number(err.letture.documenti) || 0 } } : {}),
      // Lo status di un rifiuto del servizio: la frase e il contatore distinguono i 4xx (#3444).
      ...(err.provider && Number(err.status) > 0 ? { status: Number(err.status), provider: String(err.provider) } : {}),
      // Il messaggio viaggia accorciato: il tipo letto dal testo intero va con lui.
      ...(err.ingresso ? { ingresso: String(err.ingresso) } : {}),
      ...(err.modelloScelto ? { modelloScelto: true } : {}),
      ...(err.audio ? { audio: String(err.audio) } : {}),
    };
  }

  function fromResponse(res, fallbackMessage) {
    const e = new Error(String((res && res.error) || fallbackMessage || ''));
    if (res && res.code && res.code !== 'UNKNOWN') e.code = res.code;
    if (res && Number(res.status) > 0) e.status = Number(res.status);
    if (res && res.provider) e.provider = res.provider;
    // La frase che il main ha già scritto sapendo quale chiave ha pagato e
    // quando si riparte: vale più di qualsiasi ricostruzione.
    if (res && typeof res.userMessage === 'string' && res.userMessage) e.userMessage = res.userMessage;
    if (res && res.keyRefused) e.keyRefused = true;
    if (res && res.reason === 'crediti') e.reason = 'crediti';
    if (res && Number(res.maxTokens) > 0) e.maxTokens = Number(res.maxTokens);
    if (res && Number(res.finestra) > 0) e.finestra = Number(res.finestra);
    if (res && res.memoria) e.memoria = true;
    if (res && typeof res.finishReason === 'string' && res.finishReason) e.finishReason = res.finishReason;
    if (res && res.vuota) e.vuota = true;
    if (res && res.letture && typeof res.letture === 'object') e.letture = res.letture;
    if (res && typeof res.ingresso === 'string' && res.ingresso) e.ingresso = res.ingresso;
    if (res && res.modelloScelto) e.modelloScelto = true;
    if (res && res.audio) e.audio = String(res.audio);
    return e;
  }

  // #4309 — senza Internet il modello non può dire perché: lo dice ciò che Filo ha misurato. Solo nel main; '' se non sa.
  function diagnosiDiRete(e) {
    try {
      const M = global.SN_RETE_MIGLIORE_MAIN;
      return M && isTransientNetwork(e) ? M.senzaInternet() : '';
    } catch (_) { return ''; }
  }

  // Errore → proposizione per l'utente. Mai un codice HTTP nudo, mai un nome di
  // endpoint.
  function friendly(e, opts) {
    const o = opts || {};
    const raw = String((e && e.message) || (typeof e === 'string' ? e : ''));
    if (e && CODICI_GIA_SCRITTI.includes(e.code)) return raw;

    if (e && e.code === 'RISPOSTA_TAGLIATA') return fraseTagliata(e.finishReason, { vuota: !!e.vuota });
    // #1596 — la chat ha già accorciato pagine e conversazione e ancora non ci sta: cambiare modello non è il rimedio.
    if (e && e.code === 'CONTESTO_PIENO') return fraseContestoPieno(e.letture);
    // Guasto di rete: la prima cosa da controllare è la connessione. Va PRIMA
    // dell'analisi HTTP perché qui non c'è nessuna risposta da interpretare.
    if (isTransientNetwork(e)) {
      const vista = diagnosiDiRete(e);
      if (vista) return vista;
      if (pareOffline(o)) return 'il computer è offline, non è collegato a nessuna rete. Riprova quando torna la connessione.';
      return 'problema di rete: non sono riuscito a raggiungere il servizio. Controlla la connessione e riprova.';
    }

    // Errore del SERVIZIO AI, riconosciuto dal marcatore `err.provider` o, per quelli non
    // marcati, dalla forma del messaggio.
    const pm = /^(OpenRouter|Gemini)(?:\s+\S+)?\s+(\d{3})\b/.exec(raw);
    if ((e && e.provider) || pm) {
      const st = Number(e && e.status) || (pm ? Number(pm[2]) : 0);
      // #700: gli host li ha scartati la politica sui dati dell'account OpenRouter, non gli strumenti.
      // Con la chiave dell'utente la rimedia lui; con quella di Filo resta solo un altro modello.
      if ((e && e.code === 'DATA_POLICY') || (st === 404 && /data policy/i.test(raw))) {
        return e && e.keySource === 'own'
          ? `nessun fornitore di questo modello rispetta le impostazioni sulla privacy del tuo account OpenRouter: allentale su openrouter.ai/settings/privacy, o scegli un altro modello ${DOVE_ALTRO_MODELLO}.`
          : `nessun fornitore di questo modello rispetta le regole sulla privacy dei dati: scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      // #1345: non è la politica sui fornitori, è il modello che non legge quel contenuto.
      const contenuto = !e || !e.code || e.code === 'RICHIESTA_RIFIUTATA' ? rifiutoDelContenuto(st, raw)
        : ['INGRESSO_NON_LETTO', 'FILE_NON_LETTO'].includes(e.code)
          ? { code: e.code, ingresso: e.ingresso || (rifiutoDelContenuto(st, raw) || {}).ingresso } : null;
      if (contenuto && contenuto.code === 'FILE_NON_LETTO') return FRASI_FILE[contenuto.ingresso] || FRASE_FILE_IGNOTO;
      if (contenuto) return FRASI_INGRESSO[contenuto.ingresso] || FRASE_INGRESSO_IGNOTO;
      // #700: gli altri «nessun host» del router hanno ciascuno il suo rimedio, e nessuno riguarda gli strumenti.
      if (e && e.code === 'NO_PROVIDER_ALLOWED') {
        return e.keySource === 'own'
          ? `nessun fornitore di questo modello è fra quelli ammessi, dalle regole sui fornitori di Filo o dalle impostazioni del tuo account OpenRouter: allarga i fornitori ammessi nel tuo account, o scegli un altro modello ${DOVE_ALTRO_MODELLO}.`
          : `nessun fornitore di questo modello è fra quelli ammessi dalle regole sui fornitori: scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      // #1097.3: fra gli host ammessi nessuno regge il tetto di lunghezza della risposta di questa funzione.
      if (e && e.code === 'TETTO_RISPOSTA') {
        const n = Number(e.maxTokens);
        const tetto = Number.isFinite(n) && n > 0 ? ` di ${n.toLocaleString('it-IT', { useGrouping: true })} token` : '';
        // Testo più tetto oltre la memoria del modello: il testo da solo ci stava, o il fornitore non dà le misure.
        const f = Number(e.finestra);
        if ((Number.isFinite(f) && f > 0) || e.memoria) {
          const misura = Number.isFinite(f) && f > 0 ? ` (${f.toLocaleString('it-IT', { useGrouping: true })} token)` : '';
          return `la richiesta, insieme al tetto${tetto} per la risposta, supera la memoria del modello scelto${misura}: accorcia il testo, abbassa il tetto in Preferenze, «Quanto può essere lunga una risposta», o scegli un modello con più memoria ${DOVE_ALTRO_MODELLO}.`;
        }
        return `nessun fornitore ammesso per il modello scelto regge risposte lunghe quanto il tetto${tetto}: abbassalo in Preferenze, «Quanto può essere lunga una risposta», o scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      // #1302: un host regge strumenti e tetto, eppure il router non ne trova uno per questa richiesta.
      if (e && e.code === 'PARAMETRI_HOST') {
        return `nessun fornitore ammesso per il modello scelto accetta tutte le opzioni di questa richiesta (il tetto di lunghezza non c'entra): scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      if (e && e.code === 'MODEL_UNAVAILABLE') {
        return `il modello scelto non è più disponibile sul servizio AI: scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      // #700: fra gli host ammessi per quel modello nessuno regge gli strumenti, e riprovare non serve.
      if (e && e.code === 'NO_TOOL_HOST') {
        const n = Number(e.maxTokens);
        if (Number.isFinite(n) && n > 0) {
          return `per il modello scelto nessun fornitore ammesso regge insieme gli strumenti della chat (cercare, leggere, impostare) e risposte lunghe quanto il tetto di ${n.toLocaleString('it-IT', { useGrouping: true })} token: abbassa il tetto in Preferenze, «Quanto può essere lunga una risposta», o scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
        }
        return `per il modello scelto nessun fornitore ammesso sa usare gli strumenti (cercare, leggere, impostare), e la chat di Filo ne ha bisogno. Scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      // Il router non ha trovato un host che accetti gli strumenti (tool
      // calling) per il modello scelto: la chat della home non funziona senza.
      // Non è un guasto passeggero, è una scelta di modello da cambiare.
      if (/tool/i.test(raw) && (st === 404 || st === 400)) {
        return `il modello scelto nelle Impostazioni non sa usare gli strumenti (cercare, leggere, impostare): la chat di Filo ne ha bisogno. Scegli un altro modello ${DOVE_ALTRO_MODELLO}.`;
      }
      // Chiave rifiutata (#629): se c'era una chiave personale, il ripiego
      // su quella è già scattato prima di arrivare qui; se l'errore arriva in
      // chat non c'è, e la strada è la pagina dell'uso (dove la chiave
      // propria si mette, si vede e si toglie).
      // Un 403 di moderazione non è la chiave: è il testo della richiesta,
      // che il modello scelto fa passare da una moderazione (secondo giro di
      // verifica del ramo: dava la colpa alla chiave, che era a posto).
      const W = globalThis.SN_WALLET;
      if (st === 403 && W && W.isModerationBlock(raw)) {
        return `OpenRouter ha bloccato questa richiesta per la moderazione dei contenuti (la tua chiave è a posto): cambia il testo, o scegli un modello senza moderazione ${DOVE_ALTRO_MODELLO}.`;
      }
      if (st === 401 || st === 403) {
        return 'il servizio AI ha rifiutato la tua chiave API: controlla che sia giusta (e ancora valida) nella pagina Uso di Filo.';
      }
      // 402: con la chiave personale è il limite della settimana (#3148), con una chiave propria il conto OpenRouter
      // dell'utente. Non si ritenta: OpenRouter rifiuta fino all'azzeramento o a una ricarica. Chi tiene le chiavi
      // (nel main) lascia la frase già scritta sull'errore (userMessage); senza, si ragiona con quello che l'errore porta.
      if (st === 402) {
        if (e && typeof e.userMessage === 'string' && e.userMessage) return e.userMessage;
        const fb = e && e.keyFallback;
        if (W && typeof W.tettoRaggiuntoMessage === 'function') {
          return W.tettoRaggiuntoMessage({ usingOwnKey: (e && e.keySource) === 'own', fallbackFailed: Boolean(fb && fb.failed) });
        }
        return 'hai raggiunto il limite di questa settimana. Si riparte lunedì. Intanto puoi usare una tua chiave OpenRouter.';
      }
      if (st === 429 || st === 408 || st >= 500) {
        return 'il servizio AI è momentaneamente sovraccarico o non disponibile. Riprova tra qualche minuto.';
      }
      const rifiuto = e && RIFIUTI_DEL_FORNITORE.includes(e.code) ? e.code : rifiutoDelFornitore(st, raw);
      if (rifiuto === 'CREDITO_FORNITORE') return FRASE_CREDITO_FORNITORE;
      if (rifiuto === 'PARAMETRO_RIFIUTATO') return FRASE_PARAMETRO_RIFIUTATO;
      // Il modello lo nomina solo chi l'ha scelto: col predefinito in uso non c'è niente da cambiare (#3444).
      if (!(e && e.modelloScelto)) return FRASE_NON_RIUSCITO;
      return 'il servizio AI non è riuscito a rispondere: potrebbe esserci un problema con il modello scelto nelle Impostazioni. Riprova, o prova con un altro modello.';
    }

    // Errore HTTP nudo, senza marcatore di provider AI: se la chat interroga anche un archivio
    // esterno, quasi sempre è lui.
    const status = Number(e && e.status);
    if (Number.isFinite(status) && status > 0) {
      const src = String(o.dataSource || '').trim();
      if (src) {
        return status >= 500 || status === 429
          ? `${src} al momento non risponde. Riprova tra qualche minuto.`
          : `${src} ha rifiutato la ricerca. Riprova riformulando la richiesta con parole diverse.`;
      }
      return status >= 500 || status === 429
        ? 'il servizio non risponde al momento. Riprova tra qualche minuto.'
        : 'la richiesta non è stata accettata. Riprova riformulandola con parole diverse.';
    }

    // Ogni altro errore è tecnico e non aiuterebbe: frase generica in chat, dettaglio nei log.
    return 'qualcosa è andato storto. Riprova.';
  }

  function sentence(e, opts) {
    const s = friendly(e, opts);
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  }

  // Una risposta che il modello ha dovuto fermare al tetto di lunghezza (finish_reason 'length', #1097.3): non è un
  // errore, ma chi la legge deve sapere che non è intera. La stessa frase su ogni superficie; '' se la risposta è intera.
  // Un 'error' a metà flusso è lo stesso taglio con un'altra causa: mai in cache, mai presentato come intero.
  // `tetto_ragionamento`: il tetto è finito quasi tutto nel ragionamento (#1302). La frase non promette più spazio: compare
  // anche dove «Continua» non c'è, e un host già al suo massimo fa ripartire il seguito col tetto di prima.
  const FRASI_INTERROTTA = {
    length: 'La risposta si è interrotta qui: ha raggiunto la lunghezza massima.',
    tetto_ragionamento: 'La risposta si è interrotta qui: il modello ha speso quasi tutta la lunghezza massima ragionando.',
    error: 'La risposta si è interrotta qui: il servizio AI si è fermato a metà.',
  };
  const troncata = (finishReason) => Object.prototype.hasOwnProperty.call(FRASI_INTERROTTA, String(finishReason || ''));
  // Il motivo della fine come lo legge Filo: un 'length' speso per più di metà nel ragionamento lo dice a parte.
  function motivoFine(finishReason, usage) {
    if (finishReason !== 'length') return finishReason || null;
    const u = usage || {};
    const pensati = Number(u.reasoningTokens);
    const scritti = Number(u.completionTokens);
    return Number.isFinite(pensati) && pensati > 0 && Number.isFinite(scritti) && scritti > 0 && pensati >= scritti / 2
      ? 'tetto_ragionamento' : 'length';
  }
  function rispostaInterrotta(finishReason) {
    return troncata(finishReason) ? FRASI_INTERROTTA[finishReason] : '';
  }
  // Una risposta interrotta dentro un blocco di codice: il blocco si chiude, o la frase che lo dice finisce nel codice.
  function chiudiRecinto(t) {
    const s = String(t || '');
    return (s.match(/^\s*```/gm) || []).length % 2 ? `${s.replace(/\s+$/, '')}\n\`\`\`` : s;
  }
  // Le righe di un lavoro fermato col quadrato, uguali nella chat della home e nell'Aiuto (#578.1).
  const FERMATO_QUI = 'Fermato qui';
  const FERMATO_PRIMA = 'Fermato prima della risposta.';
  // Il messaggio con cui ogni chat chiede il seguito di una risposta interrotta.
  const CHIEDI_SEGUITO ='Continua da dove ti sei interrotto, senza ripetere quello che hai già scritto.';
  // La home lo chiede con un messaggio interno, che l'utente non vede.
  const CHIEDI_SEGUITO_HOME = '[L\'utente ti ha chiesto di continuare la tua ultima risposta, che si è interrotta perché era più lunga del '
    + 'tetto. Riprendi esattamente da dove si è fermata, senza ripetere quello che hai già scritto.]';
  // L'ultima domanda dell'utente in `messages` è la richiesta del seguito: il giro ha più spazio (#1302).
  function chiedeIlSeguito(messages) {
    const lista = Array.isArray(messages) ? messages : [];
    for (let i = lista.length - 1; i >= 0; i--) {
      const m = lista[i];
      if (!m || m.role !== 'user') continue;
      const c = m.content;
      const testo = typeof c === 'string' ? c : (Array.isArray(c) ? c.map((p) => (p && typeof p.text === 'string' ? p.text : '')).join('\n') : '');
      return testo.includes(CHIEDI_SEGUITO) || testo.includes(CHIEDI_SEGUITO_HOME);
    }
    return false;
  }
  // Il tetto ha tagliato i dati di un'azione della chat (#1302): la frase resta nella risposta salvata, e al turno dopo il
  // modello sa che l'azione non è partita e come rifarla, invece di ripeterla uguale a ogni «Continua».
  const FRASE_AZIONE_TAGLIATA = 'La risposta si è interrotta qui: i dati di un\'azione erano più lunghi della lunghezza massima, '
    + 'e l\'azione non è partita. Continuando la rifaccio più corta, o divisa in più parti.';
  const eFraseInterrotta = (s) => [...Object.values(FRASI_INTERROTTA), FRASE_AZIONE_TAGLIATA].includes(String(s || '').trim());
  // Per chi legge la risposta come dati (JSON, memoria riscritta, un nome): un pezzo non si usa, si dice.
  // `vuota`: il tetto è finito prima di una sola parola da mostrare, di solito nel ragionamento.
  function fraseTagliata(finishReason, { vuota = false } = {}) {
    if (finishReason === 'error') return 'il servizio AI si è fermato a metà della risposta, e un pezzo non basta a questa funzione. Riprova.';
    return vuota || finishReason === 'tetto_ragionamento'
      ? 'il modello ha speso tutta la lunghezza massima prima di scrivere la risposta, di solito ragionando: alza il tetto in Preferenze, «Quanto può essere lunga una risposta», e riprova.'
      : 'la risposta del modello ha raggiunto la lunghezza massima prima di finire, e un pezzo non basta a questa funzione: alza il tetto in Preferenze, «Quanto può essere lunga una risposta», e riprova.';
  }
  function erroreTagliata(finishReason, { vuota = false } = {}) {
    const f = fraseTagliata(finishReason, { vuota });
    const e = new Error(f.charAt(0).toUpperCase() + f.slice(1));
    e.code = 'RISPOSTA_TAGLIATA';
    e.finishReason = finishReason;
    if (vuota) e.vuota = true;
    return e;
  }
  // Una risposta tagliata che non si può mostrare: chi la legge come dati (`intera`) non ne usa un pezzo, e un taglio
  // senza testo né azioni non ha niente da mostrare. Salvo il tetto finito nel ragionamento dove c'è «Continua»: la nota
  // e il seguito, che riparte con un tetto più largo, sono la strada (#1302); `senzaSeguito` dice che lì non c'è.
  function erroreDelTaglio(r, { intera = false, senzaSeguito = false } = {}) {
    if (!r || !troncata(r.finishReason)) return null;
    const vuota = !String(r.text || '').trim() && !(Array.isArray(r.toolCalls) && r.toolCalls.length);
    if (intera) return erroreTagliata(r.finishReason, { vuota });
    if (!vuota || (r.finishReason === 'tetto_ragionamento' && !senzaSeguito)) return null;
    return erroreTagliata(r.finishReason, { vuota });
  }

  // Il testo di un campo di una risposta JSON tagliata a metà (l'involucro dell'Aiuto o dei mazzi): quello che il
  // modello aveva scritto, senza graffe né sequenze di escape. null se il campo non c'è.
  function campoDaJsonTagliato(raw, campi) {
    const s = String(raw || '');
    let inizio = -1;
    for (const c of campi || []) {
      const m = new RegExp(`"${c}"\\s*:\\s*"`).exec(s);
      if (m && (inizio < 0 || m.index + m[0].length < inizio)) inizio = m.index + m[0].length;
    }
    if (inizio < 0) return null;
    const ESC = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', '"': '"', '\\': '\\', '/': '/' };
    // Una " non escapata chiude il campo solo se dopo vengono la fine, una graffa o la chiave seguente: altrimenti è
    // una citazione scritta male («Clicca su "Salva" in alto») e fa parte del testo.
    const CHIUDE = /^\s*(?:$|[}\]]|,\s*(?:$|"[A-Za-z_$][\w$]*(?:"\s*(?::|$)|$)))/;
    let out = '';
    for (let i = inizio; i < s.length; i++) {
      const ch = s[i];
      if (ch === '"') {
        if (CHIUDE.test(s.slice(i + 1, i + 80))) break;
        out += ch;
        continue;
      }
      if (ch !== '\\') { out += ch; continue; }
      const nx = s[i + 1];
      if (nx === undefined) break;
      if (nx === 'u') {
        const hex = s.slice(i + 2, i + 6);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) break;
        out += String.fromCharCode(parseInt(hex, 16));
        i += 5;
      } else {
        out += Object.prototype.hasOwnProperty.call(ESC, nx) ? ESC[nx] : nx;
        i += 1;
      }
    }
    return out;
  }

  // Il blocco di codice dentro cui una risposta interrotta si era fermata, da riaprire in testa al seguito (#1302): la
  // riga d'apertura (```js), o ''. `prima` è la risposta com'era, o com'è salvata nella home: chiusa da chiudiRecinto e
  // con la frase dell'interruzione in fondo.
  function recintoDaRiaprire(prima) {
    let s = String(prima || '').replace(/\s+$/, '');
    const paragrafi = s.split(/\n{2,}/);
    const conNota = paragrafi.length > 1 && eFraseInterrotta(paragrafi[paragrafi.length - 1]);
    if (conNota) s = paragrafi.slice(0, -1).join('\n\n').replace(/\s+$/, '');
    let recinti = s.match(/^[ \t]*```.*$/gm) || [];
    if (conNota && recinti.length && recinti.length % 2 === 0 && /\n[ \t]*```[ \t]*$/.test(s)) recinti = recinti.slice(0, -1);
    return recinti.length % 2 ? recinti[recinti.length - 1].trim() : '';
  }
  function seguitoNelRecinto(prima, seguito) {
    const r = recintoDaRiaprire(prima);
    const t = String(seguito == null ? '' : seguito);
    return r && !/^\s*```/.test(t) ? `${r}\n${t}` : t;
  }

  // Dove si chiude l'oggetto che comincia in `da` (indice della graffa di chiusura), -1 se arriva in fondo aperto.
  function fineOggetto(s, da) {
    let prof = 0; let inStringa = false;
    for (let i = da; i < s.length; i++) {
      const ch = s[i];
      if (inStringa) {
        if (ch === '\\') i += 1;
        else if (ch === '"') inStringa = false;
      } else if (ch === '"') inStringa = true;
      else if (ch === '{') prof += 1;
      else if (ch === '}' && --prof === 0) return i;
    }
    return -1;
  }

  // L'involucro JSON di una risposta (Aiuto, mazzi): da solo, su righe sue o in un recinto ```json, anche con una frase
  // attorno («Certo!\n```json\n{…}\n```»). Un oggetto in mezzo a una frase è un esempio, e la risposta è prosa (#1302).
  // Con una frase sulla stessa riga da un lato solo («Certo! {…}», «{…} Spero ti sia utile!») è l'involucro se porta
  // uno dei `campi` della superficie: un esempio qualunque in coda a una frase resta prosa (#1302.2).
  function involucroIntero(raw, campi = []) {
    let s = String(raw || '').trim();
    const recinto = /```(?:json)?[ \t]*\n([\s\S]*?)\n?[ \t]*```/i.exec(s);
    if (recinto) s = recinto[1].trim();
    const a = s.indexOf('{');
    const b = s.lastIndexOf('}');
    if (a < 0 || b < a) return null;
    const prima = s.slice(0, a);
    const dopo = s.slice(b + 1);
    const primaInRiga = !!prima.trim() && !/\n[ \t]*$/.test(prima);
    const dopoInRiga = !!dopo.trim() && !/^[ \t]*\n/.test(dopo);
    if (primaInRiga && dopoInRiga) return null;
    s = s.slice(a, b + 1);
    let o = null;
    try { o = JSON.parse(s); } catch (_) { return null; }
    if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
    if ((primaInRiga || dopoInRiga) && !(Array.isArray(campi) && campi.some((k) => Object.prototype.hasOwnProperty.call(o, k)))) return null;
    return o;
  }

  // Il testo da mostrare di una risposta che doveva essere un involucro JSON e non si legge (#1302). Solo se il tetto
  // l'ha fermata dentro l'involucro: una risposta intera ma scritta male, o della prosa con un esempio fra graffe chiuso,
  // si mostra com'è (null). Fermata prima del campo del testo: niente da mostrare (''), mai la graffa.
  function testoDaInvolucro(raw, campi, finishReason) {
    if (!troncata(finishReason)) return null;
    const s = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '');
    const graffa = s.indexOf('{');
    if (graffa < 0) return null;
    const prima = s.slice(0, graffa).trim();
    if (!prima) {
      const t = campoDaJsonTagliato(s, campi);
      return t == null ? '' : t;
    }
    // Una frase prima dell'involucro aperto («Ecco la risposta: {"text":"…»): la frase e il testo, mai la graffa.
    if (fineOggetto(s, graffa) >= 0) return null;
    const t = campoDaJsonTagliato(s.slice(graffa), campi);
    return [prima, t].filter(Boolean).join(' ');
  }

  // Da un errore del main, quello che serve a rimedioPagina: viaggia nella risposta al posto dell'errore.
  function perIlRimedio(e) {
    const W = global.SN_WALLET;
    const rifiutata = Boolean(e && (e.keyRefused || (W && typeof W.keyRefusalOf === 'function' && W.keyRefusalOf(e))));
    return { code: (e && e.code) || '', keyRefused: rifiutata, ...(e && e.reason === 'crediti' ? { reason: 'crediti' } : {}), ...(e && e.audio ? { audio: String(e.audio) } : {}) };
  }
  // Tutto quello che di un errore del main viaggia in una risposta `{ ok: false }` verso una pagina: il rimedio e i
  // dettagli del tetto, senza i campi vuoti. Chi ne tiene una copia resta indietro alla prossima aggiunta (#1302.2).
  function rimedioDellErrore(e) {
    const r = perIlRimedio(e);
    return { ...(r.code ? { code: r.code } : {}), ...(r.keyRefused ? { keyRefused: true } : {}), ...dettagliDelTetto(e) };
  }

  // La voce naturale che non risponde (#1344.1, #1344.2): la frase già scritta per l'utente o quella della chiave
  // rifiutata; '' per un guasto qualunque, che ogni superficie dice a modo suo. `rimedio` dà il tasto della pagina.
  const CODICI_SINTESI_SCRITTI = [...CODICI_GIA_SCRITTI, 'TTS_VOICE_REQUIRED', 'TTS_VOICE_UNKNOWN'];
  function sintesiNonRiuscita(res) {
    const r = res || {};
    const rimedio = { code: r.errorCode || '', keyRefused: !!r.keyRefused, ...(r.reason === 'crediti' ? { reason: 'crediti' } : {}) };
    if (CODICI_SINTESI_SCRITTI.includes(r.errorCode) && r.error) return { frase: String(r.error), rimedio };
    if (r.keyRefused) {
      const e = fromResponse({ error: r.error, status: r.status, provider: r.provider, userMessage: r.userMessage, keyRefused: true }, '');
      return { frase: sentence(e), rimedio };
    }
    return { frase: '', rimedio };
  }

  global.SN_CHAT_ERRORS = {
    perIlRimedio, rimedioDellErrore, sintesiNonRiuscita,
    friendly, sentence, fromResponse, diagnosiDiRete, dettagliDelTetto, isTransientNetwork, rimedio, riprovareServe, haFraseSua, rimedioPagina, rispostaInterrotta, troncata, motivoFine, eFraseInterrotta, fraseTagliata, erroreTagliata, erroreDelTaglio, campoDaJsonTagliato, testoDaInvolucro, involucroIntero, chiudiRecinto, recintoDaRiaprire, seguitoNelRecinto, FRASE_AZIONE_TAGLIATA, FERMATO_QUI, FERMATO_PRIMA, CHIEDI_SEGUITO, CHIEDI_SEGUITO_HOME, chiedeIlSeguito, CODICI_GIA_SCRITTI,
    fraseNessunHost, motivoHostEsclusi, motivoNessunHost, motivoProduttoreGiu, NESSUN_HOST_MOTIVO, NESSUN_HOST_ZDR, RIMEDI_NESSUN_HOST, rimedioNessunHost,
    MOTIVO_CHIAVE_DI_FILO, motivoChiaveDiFilo, rimedioChiaveDiFilo, DOVE_ALTRO_MODELLO, ingressoRifiutato, rifiutoDelContenuto,
    rifiutoDelFornitore, RIFIUTI_DEL_FORNITORE, spegnimentoRifiutato,
  };

})(typeof globalThis !== 'undefined' ? globalThis : self);
