// Preferenze → la voce: lettura ad alta voce (del sistema e del modello, con le anteprime) e tempi della dettatura.
// Gli aiuti (`$`, `caselle`, `persist`) li passa preferences.js.
(function () {
  'use strict';

  const { dictationTimes } = window.SN_CONST;

  let $ = null;
  let MSG = null;
  let caselle = null;
  let persist = null;

  function ttsSupported() {
    return typeof window.speechSynthesis !== 'undefined'
      && typeof window.SpeechSynthesisUtterance === 'function';
  }

  // getVoices() può tornare [] al primo giro e popolarsi dopo (voiceschanged): si richiama
  // anche da lì, mantenendo la scelta corrente se ancora disponibile.
  function populateVoices(selected) {
    const sel = $('ttsVoice');
    if (!sel || !ttsSupported()) return;
    const want = selected !== undefined ? selected : sel.value;
    const voices = window.speechSynthesis.getVoices() || [];
    sel.innerHTML = '<option value="">Voce predefinita del sistema</option>';
    for (const v of voices) {
      const o = document.createElement('option');
      o.value = v.voiceURI || v.name;
      o.textContent = `${v.name} (${v.lang})${v.default ? ' — predefinita' : ''}`;
      sel.appendChild(o);
    }
    if (want && [...sel.options].some((o) => o.value === want)) sel.value = want;
  }

  // Le voci sono quelle del MODELLO di lettura in uso. «Altra voce» apre un campo libero, e
  // una voce salvata fuori elenco finisce lì invece di sparire.
  const CUSTOM_VOICE = '__custom__';
  function currentModelVoice() {
    const sel = $('ttsModelVoice');
    if (!sel) return '';
    if (sel.value === CUSTOM_VOICE) return ($('ttsModelVoiceCustom').value || '').trim();
    return sel.value || '';
  }
  function syncCustomVoiceField() {
    const sel = $('ttsModelVoice');
    const input = $('ttsModelVoiceCustom');
    if (!sel || !input) return;
    input.hidden = sel.value !== CUSTOM_VOICE;
  }
  async function populateModelVoices(selected) {
    const sel = $('ttsModelVoice');
    const input = $('ttsModelVoiceCustom');
    const where = $('ttsModelVoiceModel');
    if (!sel) return;
    const want = selected !== undefined ? selected : currentModelVoice();
    let info = null;
    try { info = await chrome.runtime.sendMessage({ type: MSG.TTS_VOICES }); } catch (_) { info = null; }
    const groups = (info && info.ok && Array.isArray(info.groups)) ? info.groups : [];
    const required = info && info.ok ? info.required !== false : true;
    sel.innerHTML = '';
    const auto = document.createElement('option');
    auto.value = '';
    auto.textContent = groups.length
      ? 'Automatica: segue la lingua del testo'
      : (required ? 'Automatica' : 'Automatica: la sceglie il modello');
    sel.appendChild(auto);
    for (const g of groups) {
      const og = document.createElement('optgroup');
      og.label = g.label.charAt(0).toUpperCase() + g.label.slice(1);
      for (const v of g.voices) {
        const o = document.createElement('option');
        o.value = v.id;
        o.textContent = v.label;
        og.appendChild(o);
      }
      sel.appendChild(og);
    }
    const custom = document.createElement('option');
    custom.value = CUSTOM_VOICE;
    custom.textContent = 'Altra voce: scrivi il nome…';
    sel.appendChild(custom);
    if (where) {
      const model = info && info.model ? info.model : '';
      where.textContent = model ? `Modello: ${model}` : (info && info.error ? 'Nessun modello di lettura impostato' : '');
      where.title = info && info.catalogName ? `Voci di ${info.catalogName}` : '';
    }
    const V = window.SN_TTS_VOICES;
    if (want && [...sel.options].some((o) => o.value === want && o.value !== CUSTOM_VOICE)) {
      sel.value = want;
      if (input) input.value = '';
    } else if (want && V && V.catalogOfVoice(want)) {
      // Voce di un ALTRO modello, rimasta da prima: la lettura la ignora e va con la lingua del
      // testo, quindi la pagina dice lo stesso (mostrarla come «altra voce» sarebbe una bugia).
      sel.value = '';
      if (input) input.value = '';
    } else if (want) {
      sel.value = CUSTOM_VOICE;
      if (input) input.value = want;
    } else {
      sel.value = '';
      if (input) input.value = '';
    }
    syncCustomVoiceField();
  }

  const MODEL_VOICE_SAMPLES = window.SN_TTS_VOICES.FRASI_DI_PROVA;

  // PCM 16 bit mono → WAV in un blob URL (stesso incapsulamento del content script).
  function pcmBase64ToWavUrl(base64, sampleRate) {
    const bin = atob(base64);
    const n = bin.length;
    const buffer = new ArrayBuffer(44 + n);
    const view = new DataView(buffer);
    let off = 0;
    const writeStr = (s) => { for (let i = 0; i < s.length; i++) view.setUint8(off++, s.charCodeAt(i)); };
    const writeU32 = (v) => { view.setUint32(off, v, true); off += 4; };
    const writeU16 = (v) => { view.setUint16(off, v, true); off += 2; };
    writeStr('RIFF'); writeU32(36 + n); writeStr('WAVE');
    writeStr('fmt '); writeU32(16); writeU16(1); writeU16(1);
    writeU32(sampleRate); writeU32(sampleRate * 2); writeU16(2); writeU16(16);
    writeStr('data'); writeU32(n);
    for (let i = 0; i < n; i++) view.setUint8(off++, bin.charCodeAt(i) & 0xff);
    return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
  }

  let modelPreviewAudio = null;
  // Il tasto della pagina che la frase nomina (Uso di Filo, Opzioni); `pagina` null lo toglie.
  function mostraRimedioVoce(pagina) {
    const btn = $('ttsModelPreviewRimedio');
    if (!btn) return;
    btn.hidden = !pagina;
    if (!pagina) return;
    btn.textContent = pagina.label;
    btn.title = pagina.title || '';
    btn.onclick = () => chrome.runtime.sendMessage({ type: MSG.OPEN_URL, url: pagina.url });
  }
  async function previewModelVoice() {
    const btn = $('ttsModelPreview');
    const status = $('ttsModelPreviewStatus');
    const V = window.SN_TTS_VOICES;
    const voice = currentModelVoice();
    const lang = ((voice && V) ? V.langOfVoice(voice) : '') || (navigator.language || 'it').split('-')[0];
    const text = MODEL_VOICE_SAMPLES[lang] || MODEL_VOICE_SAMPLES.en;
    if (modelPreviewAudio) { try { modelPreviewAudio.pause(); } catch (_) {} modelPreviewAudio = null; }
    btn.disabled = true;
    status.textContent = '…';
    mostraRimedioVoce(null);
    try {
      const res = await chrome.runtime.sendMessage({ type: MSG.TTS_SYNTH, text, lang, voice });
      if (!res || !res.ok) {
        // La frase e il tasto di «Leggi» (#1344.2): mai il motivo grezzo del servizio.
        const CE = window.SN_CHAT_ERRORS;
        const { frase, rimedio } = CE && res ? CE.sintesiNonRiuscita(res) : { frase: '', rimedio: null };
        status.textContent = frase || 'Voce naturale non disponibile in questo momento';
        mostraRimedioVoce(rimedio && CE ? CE.rimedioPagina(rimedio) : null);
        return;
      }
      const m = /rate=(\d+)/.exec(String(res.mimeType || ''));
      const url = pcmBase64ToWavUrl(res.audioBase64, m ? parseInt(m[1], 10) : 24000);
      const audio = new Audio(url);
      modelPreviewAudio = audio;
      audio.onended = () => { URL.revokeObjectURL(url); if (modelPreviewAudio === audio) modelPreviewAudio = null; };
      await audio.play();
      status.textContent = '';
    } catch (e) {
      status.textContent = (e && e.message) || 'Errore';
    } finally {
      btn.disabled = false;
    }
  }

  function previewTts() {
    if (!ttsSupported()) return;
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(window.SN_TTS_VOICES.FRASE_DI_PROVA_SISTEMA);
    u.rate = parseFloat($('ttsRate').value) || 1;
    u.pitch = parseFloat($('ttsPitch').value) || 1;
    const voiceId = $('ttsVoice').value;
    if (voiceId) {
      const v = (synth.getVoices() || []).find((vo) => vo.voiceURI === voiceId || vo.name === voiceId);
      if (v) { u.voice = v; u.lang = v.lang; }
    }
    synth.speak(u);
  }

  function scriviTempiVoce() {
    const sec = (n) => `${String(n).replace('.', ',')} s`;
    $('dictationSilenceVal').textContent = sec(parseFloat($('dictationSilence').value) || 0);
    $('dictationCancelVal').textContent = sec(parseFloat($('dictationCancel').value) || 0);
    $('dictationLungoVal').textContent = sec(parseFloat($('dictationLungo').value) || 0);
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'tts.voice': return $('ttsVoice').value || '';
      case 'tts.rate': return parseFloat($('ttsRate').value) || 1;
      case 'tts.pitch': return parseFloat($('ttsPitch').value) || 1;
      case 'tts.modelVoice': return currentModelVoice();
      case 'dictation.autoSend': return $('dictationAutoSend').value !== 'no';
      case 'dictation.silenceSec': return dictationTimes({ silenceSec: $('dictationSilence').value }).silenceSec;
      case 'dictation.cancelSec': return dictationTimes({ cancelSec: $('dictationCancel').value }).cancelSec;
      case 'dictation.ripulisci': return $('dictationRipulisci').checked;
      case 'dictation.lungoSec': return dictationTimes({ lungoSec: $('dictationLungo').value }).lungoSec;
      case 'dictation.suonoFine': return $('dictationSuono').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    const tts = s.tts || {};
    switch (k) {
      case 'tts.voice': return tts.voice || '';
      case 'tts.rate': return Number(tts.rate) || 1;
      case 'tts.pitch': return Number(tts.pitch) || 1;
      case 'tts.modelVoice': return tts.modelVoice || '';
      case 'dictation.autoSend': return !(s.dictation && s.dictation.autoSend === false);
      case 'dictation.silenceSec': return dictationTimes(s.dictation).silenceSec;
      case 'dictation.cancelSec': return dictationTimes(s.dictation).cancelSec;
      case 'dictation.ripulisci': return !(s.dictation && s.dictation.ripulisci === false);
      case 'dictation.lungoSec': return dictationTimes(s.dictation).lungoSec;
      case 'dictation.suonoFine': return !(s.dictation && s.dictation.suonoFine === false);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('dictation.autoSend')) {
      $('dictationAutoSend').value = settings.dictation && settings.dictation.autoSend === false ? 'no' : 'si';
    }
    const tempiVoce = dictationTimes(settings.dictation);
    if (vuole('dictation.silenceSec')) $('dictationSilence').value = String(tempiVoce.silenceSec);
    if (vuole('dictation.cancelSec')) $('dictationCancel').value = String(tempiVoce.cancelSec);
    if (vuole('dictation.ripulisci')) $('dictationRipulisci').checked = !(settings.dictation && settings.dictation.ripulisci === false);
    if (vuole('dictation.lungoSec')) $('dictationLungo').value = String(tempiVoce.lungoSec);
    if (vuole('dictation.suonoFine')) $('dictationSuono').checked = !(settings.dictation && settings.dictation.suonoFine === false);
    scriviTempiVoce();

    const tts = settings.tts || {};
    if (vuole('tts.modelVoice')) populateModelVoices(tts.modelVoice || '');
    if (ttsSupported()) {
      if (vuole('tts.rate')) {
        const rate = Number(tts.rate) || 1;
        $('ttsRate').value = String(rate);
        $('ttsRateVal').textContent = rate.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '×';
      }
      if (vuole('tts.pitch')) {
        const pitch = Number(tts.pitch) || 1;
        $('ttsPitch').value = String(pitch);
        $('ttsPitchVal').textContent = pitch.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 1 });
      }
      if (vuole('tts.voice')) populateVoices(tts.voice || '');
    }
  }

  function preparaLettura() {
    if (!ttsSupported()) {
      const u = $('ttsUnsupported');
      if (u) u.hidden = false;
      ['ttsVoice', 'ttsRate', 'ttsPitch', 'ttsPreview'].forEach((id) => {
        const el = $(id);
        if (el) el.disabled = true;
      });
    }
  }

  function ascolta() {
    // Lettura ad alta voce: la lista voci può popolarsi in ritardo.
    if (ttsSupported() && typeof window.speechSynthesis.addEventListener === 'function') {
      window.speechSynthesis.addEventListener('voiceschanged', () => populateVoices());
    }
    $('ttsVoice').addEventListener('change', persist);
    $('ttsRate').addEventListener('input', (e) => {
      $('ttsRateVal').textContent = (parseFloat($('ttsRate').value) || 1).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '×';
      caselle.cambiato('pref', e);
    });
    $('ttsPitch').addEventListener('input', (e) => {
      $('ttsPitchVal').textContent = (parseFloat($('ttsPitch').value) || 1).toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: 1, maximumFractionDigits: 1 });
      caselle.cambiato('pref', e);
    });
    $('ttsPreview').addEventListener('click', previewTts);
    $('ttsModelPreview').addEventListener('click', previewModelVoice);
    $('ttsModelVoice').addEventListener('change', () => {
      syncCustomVoiceField();
      if ($('ttsModelVoice').value === CUSTOM_VOICE) $('ttsModelVoiceCustom').focus();
      else persist();
    });
    $('ttsModelVoiceCustom').addEventListener('input', (e) => caselle.cambiato('pref', e));
    $('ttsModelVoiceCustom').addEventListener('change', persist);

    $('dictationAutoSend').addEventListener('change', persist);
    $('dictationRipulisci').addEventListener('change', persist);
    $('dictationSuono').addEventListener('change', persist);
    for (const id of ['dictationSilence', 'dictationCancel', 'dictationLungo']) {
      $(id).addEventListener('input', (e) => { scriviTempiVoce(); caselle.cambiato('pref', e); });
    }
  }

  window.SN_PREF_VOCE = {
    init(deps) { ({ $, MSG, caselle, persist } = deps); },
    preparaLettura, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
