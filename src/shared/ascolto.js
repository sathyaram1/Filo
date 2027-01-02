// Il microfono di Filo: ascolta, spezza in frasi (SN_DICTATION_SEGMENTER), le fa trascrivere dal main e le consegna.
// Lo usano «Detta» (src/content/tts.js) e il tasto microfono delle chat (voceChat.js); ogni guasto lo dice qui, mai in silenzio.
// Regole: patterns/voce-dettatura-e-vettori-passano-dal-router-come-le-chat.md.

(function (global) {
  'use strict';
  // Caricato sia dalla pagina sia dal preload: la seconda volta non deve dimenticare la sessione aperta.
  if (global.SN_ASCOLTO) return;

  // Al modello basta la voce a 16 kHz, e gli spezzoni restano piccoli (~32 KB al secondo).
  const RATE = 16000;
  // Nessuna durata massima: si chiude dopo tanto silenzio (`silenzioLungoMs`), mai mentre si parla.
  const SILENZIO_LUNGO_MS = 60 * 1000;
  // Errori di configurazione dei modelli: arrivano già scritti per l'utente e dicono cosa fare.
  const SPIEGATI = ['NO_MODEL_FOR_ACTION', 'NO_OPEN_WEIGHTS_MODEL', 'NO_ALLOWED_HOST'];

  let attiva = null;
  // Chi vuole sapere quando il microfono si apre e si chiude (l'icona «Detta» della barra laterale).
  const interessati = new Set();
  const cambiato = () => { for (const f of interessati) { try { f(); } catch (_) {} } };

  function t(k, ...a) {
    const I = global.SN_I18N;
    return I ? I.t(k, ...a) : k;
  }

  function supportato() {
    if (global.SN_MICROFONO_CORNICE) return Boolean(global.SN_DICTATION_SEGMENTER);
    return typeof window !== 'undefined'
      && Boolean(navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
      && Boolean(window.AudioContext || window.webkitAudioContext)
      && Boolean(global.SN_DICTATION_SEGMENTER);
  }

  // `rimedio`: la risposta d'errore del main, quando la frase nomina dove si rimedia (l'avviso porta il tasto, #663).
  function avvisa(frase, rimedio = null) {
    if (!frase) return;
    try { global.SN_POPUP.showToast(frase, { duration: 9000, rimedio }); } catch (_) { console.warn('[Filo voce]', frase); }
  }

  // Il posto dove si dà il permesso cambia col sistema.
  function fraseMicrofono(err) {
    const nome = String((err && err.name) || '');
    if (['NotFoundError', 'DevicesNotFoundError', 'OverconstrainedError'].includes(nome)) return t('voce_err_mic_assente');
    if (['NotReadableError', 'TrackStartError', 'AbortError'].includes(nome)) return t('voce_err_mic_occupato');
    const sistema = global.SN_TASTI ? global.SN_TASTI.piattaforma() : '';
    const dove = sistema === 'darwin' ? t('voce_dove_mac') : sistema === 'win32' ? t('voce_dove_windows') : t('voce_dove_linux');
    return t('voce_err_mic_negato', dove);
  }

  function suonaChiusura() {
    try {
      const r = chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.DETTATURA_CHIUSA });
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch (_) {}
  }

  // `interrotta`: a metà dettatura, chi parla deve sapere che Filo non ascolta più e cosa è rimasto.
  function fraseTrascrizione(res, interrotta = false) {
    const spiegato = res && res.error && SPIEGATI.includes(res.code) ? res.error : '';
    if (spiegato && !interrotta) return spiegato;
    const E = global.SN_CHAT_ERRORS;
    // Ricomposta come ogni altra risposta d'errore: col solo codice si perdevano il rifiuto della chiave e la frase
    // che il main scrive sui crediti finiti.
    const motivo = spiegato || (E ? E.friendly(E.fromResponse(res, '')) : '') || t('voce_riprova');
    return t(interrotta ? 'voce_err_interrotta' : 'voce_err_trascrizione', motivo);
  }

  function chiama(fn, ...a) {
    if (typeof fn !== 'function') return;
    try { fn(...a); } catch (e) { console.error('[Filo voce]', e); }
  }

  // Il microfono di questo documento: le pagine di Filo, che non sono un sito a cui dare un permesso.
  async function microfonoQui() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const Ctx = window.AudioContext || window.webkitAudioContext;
    let ctx; let source; let proc;
    try {
      ctx = new Ctx();
      source = ctx.createMediaStreamSource(stream);
      // ScriptProcessor: un AudioWorklet vorrebbe un modulo caricato da un URL, che un content script non ha.
      proc = ctx.createScriptProcessor(4096, 1, 1);
      // Un contesto nato «sospeso» (politica di autoplay) non manderebbe nessun campione.
      try { if (ctx.state === 'suspended' && ctx.resume) ctx.resume(); } catch (_) {}
    } catch (_) {
      try { stream.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
      try { if (ctx) ctx.close(); } catch (_) {}
      throw Object.assign(new Error('microfono occupato'), { occupato: true });
    }
    return {
      rate: ctx.sampleRate,
      collega(suCampioni) {
        proc.onaudioprocess = (e) => suCampioni(e.inputBuffer.getChannelData(0));
        source.connect(proc);
        // Lo ScriptProcessor lavora solo collegato all'uscita; non scrivendo nel buffer, dalle casse non esce niente.
        proc.connect(ctx.destination);
      },
      chiudi() {
        try { proc.onaudioprocess = null; proc.disconnect(); source.disconnect(); } catch (_) {}
        try { stream.getTracks().forEach((tr) => tr.stop()); } catch (_) {}
        try { ctx.close(); } catch (_) {}
      },
    };
  }

  // Su una pagina web ascolta la cornice di Filo e qui arrivano solo i campioni: il sito non riceve mai il microfono,
  // nemmeno durante una dettatura, e Detta funziona anche dove l'utente gliel'ha negato (#586; preload/page-preload.js).
  async function microfonoDellaCornice(cornice) {
    let suCampioni = null; let suChiusa = null;
    const f = await cornice.apri({
      suDati: (x) => { if (suCampioni) suCampioni(x); },
      suFine: () => { if (suChiusa) suChiusa(); },
    });
    return {
      rate: f.rate,
      collega(fn, chiusa) { suCampioni = fn; suChiusa = chiusa; },
      chiudi: f.chiudi,
    };
  }

  // op: provvisorie (frasi a metà, costano), fineDaSola ({ silenceMs, waitMs }: chi ha finito di parlare),
  //     silenzioLungoMs (senza parole per tanto: si chiude e lo si dice), lang, suLivello(0..1),
  //     suProvvisoria(testo), suFrase(testo), suStato('trascrive'), suFine({ frasi, errore, motivo }).
  // → la sessione ({ ferma(motivo) }) o null se non è partita (e l'utente sa già perché).
  // motivo: 'utente' | 'finito' | 'muto' | 'tempo' (silenzio lungo) | 'errore' | 'altro' (ne parte un'altra, o il microfono
  // se n'è andato) | 'annulla' (butta il resto).
  async function avvia(op = {}) {
    if (attiva) attiva.ferma('altro');
    if (!supportato()) { avvisa(t('menu_dictate_not_supported')); return null; }
    const { ACTIONS } = global.SN_CONST;
    const { MSG } = global.SN_MSG;
    let mic;
    try {
      mic = global.SN_MICROFONO_CORNICE ? await microfonoDellaCornice(global.SN_MICROFONO_CORNICE) : await microfonoQui();
    } catch (e) {
      avvisa(e && e.occupato ? t('voce_err_mic_occupato') : fraseMicrofono(e));
      return null;
    }
    if (attiva) attiva.ferma('altro');
    const Seg = global.SN_DICTATION_SEGMENTER;

    const lang = op.lang || navigator.language || 'it-IT';
    const s = { fermata: false, frasi: 0, errore: false, annullata: false, inVolo: false, conParoleA: 0, coda: Promise.resolve(), fine: null };
    // Per i contatori (#1467): finché ascolta, il main sa cosa contare se la scheda si chiude. `invioSeLasciata`:
    // l'invio di una dettatura rimasta a metà con delle frasi (di serie nessuno: Detta scrive in un campo).
    const id = `d${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const inCorso = () => segnaSessione({ frasi: s.frasi, motivo: 'altro', provvisorie: !!op.provvisorie, id },
      s.frasi > 0 ? op.invioSeLasciata || 'nessuno' : 'nessuno');
    // `op.ripulisci()`: dove andrà la frase definitiva ({ campo, prima }), chiesto a ogni frase perché il cursore si muove (#1369).
    const doveVa = () => {
      if (typeof op.ripulisci !== 'function') return null;
      try { return op.ripulisci() || null; } catch (_) { return null; }
    };
    const manda = (seg, interim) => chrome.runtime.sendMessage({
      type: MSG.AI_REQUEST,
      action: ACTIONS.TRANSCRIBE_AUDIO,
      payload: {
        audioBase64: Seg.bytesToBase64(Seg.pcm16ToWav(Seg.floatToInt16(seg.samples), seg.sampleRate)),
        format: 'wav', lang, interim,
        ...(interim ? {} : { ripulisci: doveVa() || undefined }),
      },
    });
    const sessione = {};
    // Il primo guasto ferma tutto e si dice una volta: le frasi dopo non avrebbero dove andare.
    const guasto = (res) => {
      if (s.errore || s.annullata) return;
      s.errore = true;
      avvisa(fraseTrascrizione(res, s.frasi > 0 && !s.fermata), res);
      if (!s.fermata) suonaChiusura();
      sessione.ferma('errore');
    };
    const lungo = op.silenzioLungoMs || SILENZIO_LUNGO_MS;

    const segmenter = Seg.createSegmenter({
      sampleRate: RATE,
      interimEveryMs: op.provvisorie ? 1200 : Number.POSITIVE_INFINITY,
      onInterim: op.provvisorie ? (seg) => {
        if (s.inVolo || s.fermata || s.errore) return;
        s.inVolo = true;
        manda(seg, true)
          .then((res) => {
            if (res && res.ok) { if (!s.fermata) chiama(op.suProvvisoria, String(res.text || '').trim()); }
            // Un errore di configurazione non passa da sé: si dice subito, non a fine frase.
            else if (res && SPIEGATI.includes(res.code)) guasto(res);
          })
          .catch(() => {})
          .finally(() => { s.inVolo = false; });
      } : null,
      // In coda, una alla volta: il testo entra nell'ordine in cui è stato detto.
      onFinal: (seg) => {
        s.coda = s.coda.then(async () => {
          if (s.errore || s.annullata) return;
          let res = null;
          try { res = await manda(seg, false); } catch (_) { res = null; }
          if (s.annullata) return;
          if (!res || !res.ok) { guasto(res); return; }
          // La frase è entrata com'era trascritta: perché non è stata ripulita si dice una volta per dettatura.
          if (res.avvisoRipulitura && !s.ripulituraDetta) {
            s.ripulituraDetta = true;
            const a = res.avvisoRipulitura;
            avvisa(t('voce_ripulitura_saltata', String(a.error || t('voce_riprova'))), SPIEGATI.includes(a.code) ? a : null);
          }
          const testo = String(res.text || '').trim();
          // Un rumore continuo passa per voce e il silenzio non arriva mai: contano le parole, non i suoni.
          const ora = segmenter.state().elapsedMs;
          if (!testo) { if (ora - s.conParoleA >= lungo) sessione.ferma('tempo'); return; }
          s.conParoleA = ora;
          s.frasi++;
          chiama(op.suProvvisoria, '');
          chiama(op.suFrase, testo);
          inCorso();
        });
      },
    });

    mic.collega((campioni) => {
      if (s.fermata) return;
      try {
        segmenter.push(Seg.downsample(campioni, mic.rate, RATE));
        const st = segmenter.state();
        chiama(op.suLivello, st.level);
        const fine = op.fineDaSola ? Seg.endOfSpeech(st, op.fineDaSola) : '';
        if (fine) sessione.ferma(fine === 'done' ? 'finito' : 'muto');
        else if (st.quietMs >= lungo) sessione.ferma('tempo');
      } catch (_) {}
    }, () => {
      // La cornice ha smesso di ascoltare (finestra chiusa, microfono staccato): si dice, non si tace.
      if (s.fermata) return;
      avvisa(t('voce_err_mic_occupato'));
      suonaChiusura();
      sessione.ferma('altro');
    });

    sessione.ferma = (motivo = 'utente') => {
      if (s.fine) return s.fine;
      s.fermata = true;
      if (motivo === 'annulla') s.annullata = true;
      if (motivo === 'tempo') { avvisa(t('voce_silenzio')); suonaChiusura(); }
      try { mic.chiudi(); } catch (_) {}
      cambiato();
      // L'ultima frase è definitiva anche senza pausa.
      if (!s.annullata && motivo !== 'errore') { try { segmenter.flush(); } catch (_) {} }
      chiama(op.suLivello, 0);
      chiama(op.suStato, 'trascrive');
      s.fine = s.coda.then(() => {
        if (attiva === sessione) attiva = null;
        if (!s.frasi && !s.errore && !s.annullata && !['altro', 'tempo'].includes(motivo)) {
          avvisa(t(motivo === 'muto' ? 'voce_err_muto' : 'voce_vuoto'));
        }
        const esito = { frasi: s.frasi, errore: s.errore, motivo, provvisorie: !!op.provvisorie, id };
        chiama(op.suFine, esito);
        return esito;
      });
      return s.fine;
    };
    sessione.ascolta = () => !s.fermata;
    attiva = sessione;
    cambiato();
    inCorso();
    return sessione;
  }

  function mandaConto(esito, invio, misura) {
    try {
      const r = chrome.runtime.sendMessage({
        type: global.SN_MSG.MSG.CONTATORI_EVENTO, misura, cosa: 'dettatura', motivo: esito.motivo, frasi: esito.frasi,
        invio: String(invio || ''), provvisorie: !!esito.provvisorie, id: esito.id,
      });
      if (r && typeof r.catch === 'function') r.catch(() => {});
    } catch (_) {}
  }
  // Le sessioni non ancora contate, per id, con quello che conterebbero adesso: una pagina che se ne va nella stessa scheda
  // (ricaricata, un'altra pagina) non distrugge la scheda, e allora le conta lei, come il main a scheda chiusa.
  const inSospeso = new Map();
  const contate = new Set();
  // Una sessione si conta una volta (#1467), da chi sa che fine ha fatto il testo: `invio` dall'elenco dei contatori
  // (SN_CONTATORI.INVII_DETTATURA). Escono il motivo, quante frasi e l'invio, mai le parole.
  function contaSessione(esito, invio) {
    if (!esito || esito.contata || (esito.id && contate.has(esito.id))) return;
    esito.contata = true;
    if (esito.id) { inSospeso.delete(esito.id); contate.add(esito.id); }
    mandaConto(esito, invio, 'dettatura');
  }
  // Quello che si conterebbe se la pagina se ne andasse adesso, col testo ancora da mandare.
  function segnaSessione(esito, invio) {
    if (!esito || esito.contata || !esito.id || contate.has(esito.id)) return;
    inSospeso.set(esito.id, { esito, invio });
    mandaConto(esito, invio, 'in-corso');
  }
  function congeda() {
    for (const { esito, invio } of [...inSospeso.values()]) contaSessione(esito, invio);
  }
  try { if (typeof global.addEventListener === 'function') global.addEventListener('pagehide', congeda); } catch (_) {}

  global.SN_ASCOLTO = {
    avvia, supportato, fraseMicrofono, fraseTrascrizione, contaSessione, segnaSessione,
    attiva: () => attiva,
    // Il microfono è aperto adesso: a dettatura fermata non lo è più, anche se l'ultima frase si sta ancora trascrivendo.
    ascolta: () => !!attiva && attiva.ascolta(),
    suCambio(f) { interessati.add(f); },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
