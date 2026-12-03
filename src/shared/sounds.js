// Suoni dell'interfaccia (toni sintetici, nessun file audio).
// Punto unico: Preferenze (anteprima), notifiche della shell e suoneria di
// timer e sveglie suonano gli stessi motivi. Chi lo carica trova `SN_SOUNDS`.
(function (global) {
  'use strict';

  // Sequenze [frequenzaHz, durataMs, timbro?]; freq 0 = pausa. Il timbro 'campana' (#1267) è il «din-don» di un
  // campanello di casa: armoniche morbide in un oscillatore solo, che si spengono piano lungo tutta la nota.
  const TONES = {
    default: [[880, 150], [0, 80], [880, 150], [0, 80], [880, 150], [0, 400]],
    gentle:  [[523, 200], [0, 100], [659, 200], [0, 100], [784, 300], [0, 600]],
    urgent:  [[1047, 80], [0, 50], [1047, 80], [0, 50], [1047, 80], [0, 50],
              [1047, 80], [0, 50], [1047, 80], [0, 300]],
    chime:   [[1046, 120], [0, 60], [1318, 120], [0, 60], [1568, 120], [0, 60],
              [2093, 200], [0, 700]],
    bell:    [[659, 900, 'campana'], [523, 2600, 'campana']],
  };
  const TONE_IDS = Object.keys(TONES);

  const TONE_LABELS = {
    default: 'Standard',
    gentle: 'Delicata',
    urgent: 'Urgente',
    chime: 'Carillon',
    bell: 'Campanello',
  };
  // Le armoniche della campana (fondamentale, 2ª, 3ª…): poche e basse, perché suoni caldo e non elettronico.
  const CAMPANA = [0, 1, 0.45, 0.2, 0.1, 0.05];
  const _onde = new WeakMap();
  function onda(c, timbro) {
    if (timbro !== 'campana' || typeof c.createPeriodicWave !== 'function') return null;
    if (!_onde.has(c)) {
      const reale = new Float32Array(CAMPANA.length);
      _onde.set(c, c.createPeriodicWave(reale, Float32Array.from(CAMPANA)));
    }
    return _onde.get(c);
  }

  // Volume come percentuale 0-100 (100 = il livello di sempre), scelto
  // dall'utente in Preferenze. A 0 la suoneria resta muta di proposito.
  const GUADAGNO_PIENO = 0.35;
  const VOLUME_PIENO = 100;
  function guadagno(volume) {
    const v = Number.isFinite(Number(volume)) ? Number(volume) : VOLUME_PIENO;
    return GUADAGNO_PIENO * Math.min(1, Math.max(0, v / VOLUME_PIENO));
  }

  let _ctx = null;
  function ctx() {
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    if (!_ctx) _ctx = new AC();
    return _ctx;
  }

  // Note già programmate sulla linea del tempo dell'AudioContext: tenerne il
  // riferimento è l'unico modo di zittire SUBITO quando l'utente preme Ferma.
  let _live = [];
  let _ringTone = null;
  let _ringVolume = VOLUME_PIENO;
  let _ringTimer = null;

  function durataMs(toneId) {
    const notes = TONES[toneId] || TONES.default;
    let ms = 0;
    for (const [, d] of notes) ms += d;
    return ms;
  }

  // Programma `ripetizioni` giri del motivo in CODA a quanto già programmato
  // (`daQuando`), mai da adesso: un lotto che ricomincia da capo mentre il
  // precedente non è finito fa suonare due copie della stessa suoneria insieme.
  // Ritorna il momento in cui la coda finisce.
  function programma(c, toneId, ripetizioni, daQuando, volume) {
    const notes = TONES[toneId] || TONES.default;
    const picco = guadagno(volume);
    // A volume zero non si programma niente: un guadagno 0 farebbe esplodere la
    // rampa esponenziale, che di zero non sa che farsene.
    if (picco <= 0) {
      let fine = Math.max(c.currentTime, Number(daQuando) || 0);
      for (let i = 0; i < ripetizioni; i++) for (const [, d] of notes) fine += d / 1000;
      return fine;
    }
    let t = Math.max(c.currentTime, Number(daQuando) || 0);
    for (let i = 0; i < ripetizioni; i++) {
      for (const [freq, durMs, timbro] of notes) {
        if (freq > 0) {
          if (timbro === 'campana') {
            for (const [r, peso, coda] of CAMPANA) nota(c, freq * r, picco * peso, t, coda);
          } else {
            nota(c, freq, picco, t, durMs / 1000);
          }
        }
        t += durMs / 1000;
      }
    }
    return t;
  }

  function nota(c, freq, picco, t, sec) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(picco, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + sec - 0.01);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(t);
    osc.stop(t + sec);
    _live.push(osc);
    osc.onended = () => { const i2 = _live.indexOf(osc); if (i2 >= 0) _live.splice(i2, 1); };
  }

  // Un bip solo: la prima nota del motivo, per la suoneria che si è calmata (#1267). Non tocca la suoneria.
  function bip(toneId, volume) {
    const notes = TONES[toneId] || TONES.default;
    const prima = notes.find((n) => n[0] > 0);
    if (!prima) return false;
    try {
      const c = ctx();
      if (!c) return false;
      if (guadagno(volume) <= 0) return true;
      const suona = () => {
        if (prima[2] === 'campana') for (const [r, peso, coda] of CAMPANA) nota(c, prima[0] * r, guadagno(volume) * peso, c.currentTime, coda);
        else nota(c, prima[0], guadagno(volume), c.currentTime, prima[1] / 1000);
      };
      if (c.state === 'suspended') c.resume().then(suona).catch(() => {});
      else suona();
      return true;
    } catch (_) {
      return false;
    }
  }

  // Riproduce un tono una volta. Non lancia mai (audio non disponibile/headless =
  // no-op silenzioso). Ritorna true se la riproduzione è stata avviata.
  function play(toneId, volume) {
    try {
      const c = ctx();
      if (!c) return false;
      const start = () => { programma(c, toneId, 1, 0, volume); };
      if (c.state === 'suspended') c.resume().then(start).catch(() => {});
      else start();
      return true;
    } catch (_) {
      return false;
    }
  }

  // Quanta suoneria programmiamo in un colpo solo. Un timer che scade con Filo
  // ridotto a icona suona in una pagina NASCOSTA, dove i setTimeout vengono
  // strozzati a uno al minuto: la linea del tempo dell'AudioContext no, quindi
  // un lotto lungo continua a suonare anche se il rifornimento arriva tardi.
  const LOTTO_MS = 60000;

  // Suoneria insistente: va avanti finché non si chiama silence(). Idempotente
  // sullo stesso tono (la ripetizione del broadcast non la fa ripartire da capo).
  function ring(toneId, volume) {
    const id = TONES[toneId] ? toneId : 'default';
    const vol = Number.isFinite(Number(volume)) ? Number(volume) : VOLUME_PIENO;
    // Il volume entra nel confronto: cambiarlo mentre suona deve sentirsi, e
    // senza questo la ripetizione del broadcast lo ignorerebbe.
    if (_ringTone === id && _ringVolume === vol) return true;
    silence();
    try {
      const c = ctx();
      if (!c) return false;
      _ringTone = id;
      _ringVolume = vol;
      const giro = Math.max(1, durataMs(id));
      const ripetizioni = Math.max(1, Math.ceil(LOTTO_MS / giro));
      let fine = 0;
      const lotto = () => {
        if (_ringTone !== id) return;
        fine = programma(c, id, ripetizioni, fine, vol);
        _ringTimer = global.setTimeout(lotto, Math.round(giro * ripetizioni * 0.8));
      };
      if (c.state === 'suspended') c.resume().then(lotto).catch(() => {});
      else lotto();
      return true;
    } catch (_) {
      _ringTone = null;
      return false;
    }
  }

  // Zittisce la suoneria adesso, comprese le note già programmate.
  function silence() {
    _ringTone = null;
    _ringVolume = VOLUME_PIENO;
    if (_ringTimer) { try { global.clearTimeout(_ringTimer); } catch (_) {} }
    _ringTimer = null;
    for (const osc of _live.slice()) { try { osc.stop(); } catch (_) {} }
    _live = [];
  }

  // Stato dell'AudioContext ('running', 'suspended', null se non c'è audio):
  // è l'unico modo, in un test, di distinguere "suona" da "ho chiamato play".
  function state() { return _ctx ? _ctx.state : null; }

  const isRinging = () => _ringTone !== null;

  global.SN_SOUNDS = {
    TONES, TONE_IDS, TONE_LABELS, VOLUME_PIENO, play, bip, ring, silence, isRinging, state,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
