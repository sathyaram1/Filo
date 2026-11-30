// «Trascrivi» su un audio o un video della pagina (#1660), e i lettori disegnati dal sito: caricato su richiesta, al
// primo tasto destro o al primo vocale suonato fuori dal documento, perché ogni pagina non lo paghi all'avvio (#1093).
// Gli aiuti del menu (isAudioEl, mediaSrc, politicheReferrer, l'ultimo mouse) li passa actions.js. Prove: tests/trascrivi-audio.spec.mjs.

(function (global) {
  'use strict';

  const { ACTIONS } = global.SN_CONST;
  const { MSG } = global.SN_MSG;
  const I18n = global.SN_I18N;
  const Popup = global.SN_POPUP;

  // I byte di un blob: li legge solo la pagina; un indirizzo lo scarica il main per conto della scheda. Il testo arriva
  // nel riquadro della risposta, pezzo dopo pezzo, dal main (src/main/services/trascriviMedia.js).
  function base64DelBlob(blob) {
    return new Promise((ok, no) => {
      const r = new FileReader();
      r.onload = () => { const s = String(r.result || ''); ok(s.slice(s.indexOf(',') + 1)); };
      r.onerror = () => no(r.error || new Error('lettura'));
      r.readAsDataURL(blob);
    });
  }

  function ancoraDelMedia(el, aiuti) {
    const vicino = (el && el.lettore) || el;
    try {
      if (vicino && vicino.isConnected && typeof vicino.getBoundingClientRect === 'function') {
        const r = vicino.getBoundingClientRect();
        if (r.width || r.height) return { x: r.left + r.width / 2, y: r.bottom, top: r.top, bottom: r.bottom };
      }
    } catch (_) {}
    const m = aiuti.ultimoMouse();
    return { x: m.clientX, y: m.clientY, top: m.clientY, bottom: m.clientY };
  }

  async function trascrivi(el, aiuti, link = null) {
    const audio = aiuti.isAudioEl(el);
    const src = aiuti.mediaSrc(el);
    let richiesta = null;
    if (/^(blob:|data:)/i.test(src)) {
      let blob = null;
      try {
        const r = await fetch(src);
        if (r.ok) blob = await r.blob();
      } catch (_) { blob = null; }
      if (blob && blob.size) {
        const T = global.SN_TRASCRIVI_MEDIA;
        if (T && blob.size > T.MAX_BYTE) { Popup.showToast(T.troppoGrande(blob.size).message, { duration: 9000 }); return; }
        try { richiesta = { base64: await base64DelBlob(blob) }; } catch (_) { richiesta = null; }
      } else if (/^blob:/i.test(src)) {
        // Un blob: di MediaSource arriva a segmenti e non è un file: lo prende il main dalla pagina (sottotitoli o yt-dlp).
        richiesta = { streaming: true, indirizzo: aiuti.indirizzoDelVideo(el, link) || '' };
      }
    } else if (/^https?:/i.test(src)) {
      richiesta = { url: src, politiche: aiuti.politicheReferrer(el) };
    }
    if (!richiesta) { Popup.toastErrore('toast_media_transcribe_failed'); return; }
    let res = null;
    try { res = await chrome.runtime.sendMessage({ type: MSG.TRASCRIVI_MEDIA_PREPARA, ...richiesta }); } catch (_) { res = null; }
    if (!res || !res.ok) {
      if (res && res.error) Popup.showToast(res.error, { duration: 9000 });
      else Popup.toastErrore('toast_media_transcribe_failed');
      return;
    }
    Popup.openStreaming({
      action: ACTIONS.TRANSCRIBE_AUDIO,
      payload: { mediaId: res.id },
      anchor: ancoraDelMedia(el, aiuti),
      title: I18n.t(audio ? 'popup_transcribe_audio_title' : 'popup_transcribe_video_title'),
    });
  }

  // La riga d'avanzamento del riquadro (popup.js): l'audio che scende dal sito (in percentuale solo se il peso è noto),
  // poi «Trascrivo: 2 di 5» con la durata. → { durata, riga?, meta? }
  function avanzamento(a, durata = '') {
    if (typeof a.durata === 'string' && a.durata) durata = I18n.t('popup_transcribe_duration', a.durata);
    if (a.fase === 'programma') return { durata, riga: I18n.t('streaming_fase_programma') };
    if (a.fase === 'scarico') {
      const pct = a.totale > 0 ? `${Math.min(100, Math.round((100 * (a.ricevuti || 0)) / a.totale))}%` : '';
      return { durata, riga: I18n.t('popup_transcribe_fetching', pct).trim() };
    }
    if (!(Number.isFinite(a.totale) && a.totale > 0)) return { durata };
    const riga = I18n.t('popup_transcribe_progress', String(a.fatti || 0), String(a.totale));
    return { durata, riga, meta: durata ? `${riga} • ${durata}` : riga };
  }

  // I lettori disegnati dal sito: il vocale di WhatsApp Web è un riquadro suo, con un <audio> nascosto o creato fuori dal
  // documento e suonato da lì. La sonda (preload/media-staccati.js) dice l'indirizzo di chi suona fuori dal documento;
  // il clic che l'ha fatto partire, entro CLIC_PRIMA_MS, dice a quale lettore appartiene.
  const STACCATI_MAX = 40;
  const CLIC_PRIMA_MS = 3000;
  const staccati = [];

  function suonato(detail, ultimoClic) {
    const src = typeof detail === 'string' ? detail : '';
    if (!src || !/^(blob:|https?:|data:audio\/)/i.test(src) || src.length > 4096) return;
    const clic = ultimoClic && Date.now() - ultimoClic.t < CLIC_PRIMA_MS ? ultimoClic.el : null;
    if (!clic) return;
    const audio = !/^data:video|\.(mp4|webm|mov|m4v)(?:$|[?#])/i.test(src);
    for (let i = staccati.length - 1; i >= 0; i--) if (staccati[i].src === src) staccati.splice(i, 1);
    staccati.push({ src, el: clic, audio });
    if (staccati.length > STACCATI_MAX) staccati.shift();
  }

  const sopra = (n) => n.parentElement || (n.parentNode && n.parentNode.host) || null;

  // Il media del riquadro che contiene `target`: un solo <audio>/<video> dentro, o un solo media staccato fatto partire
  // da lì. Il riquadro resta piccolo (un messaggio, un lettore): uno grande come la pagina non è «il lettore».
  const LETTORE_ALTO_MAX = 400;
  const LETTORE_AREA_MAX = 0.3;
  function mediaDelLettore(target, aiuti) {
    const vista = Math.max(1, window.innerWidth * window.innerHeight);
    let n = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    for (let i = 0; n && n !== document.body && n !== document.documentElement && i < 12; i++, n = sopra(n)) {
      let r;
      try { r = n.getBoundingClientRect(); } catch (_) { break; }
      if (r.height > LETTORE_ALTO_MAX || r.width * r.height > LETTORE_AREA_MAX * vista) break;
      const dentro = Array.from(n.querySelectorAll('audio, video')).filter((m) => aiuti.mediaSrc(m));
      const suonati = [...new Set(staccati.filter((s) => n.contains(s.el)).map((s) => s.src))];
      if (dentro.length + suonati.length > 1) break;
      if (dentro.length === 1) return dentro[0];
      if (suonati.length === 1) {
        const s = staccati.filter((x) => x.src === suonati[0]).pop();
        return { staccato: true, tagName: s.audio ? 'AUDIO' : 'VIDEO', currentSrc: s.src, src: s.src, lettore: n };
      }
    }
    return null;
  }

  global.SN_TRASCRIVI_MEDIA_PAGINA = { trascrivi, suonato, mediaDelLettore, avanzamento };
})(globalThis);
