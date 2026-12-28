// Preferenze → avvisi e suoneria: quanto restano, che suono fanno, a che volume, con le anteprime (#1267, #1289).
// Gli aiuti (`$`, `cifre`, `caselle`, `persist`) li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let cifre = null;
  let caselle = null;
  let persist = null;

  // I motivi stanno in SN_SOUNDS e basta: l'anteprima qui, le notifiche della
  // shell e la suoneria di timer e sveglie devono suonare gli stessi.
  const Sounds = window.SN_SOUNDS;

  // Le due tendine (avvisi e suoneria) prendono gli stessi motivi da SN_SOUNDS: non devono divergere.
  function populateNotifSounds() {
    const labels = (Sounds && Sounds.TONE_LABELS) || { default: 'Standard' };
    const ids = (Sounds && Sounds.TONE_IDS) || ['default'];
    for (const sel of [$('notifSound'), $('timerRingtone')]) {
      if (!sel || sel.options.length) continue;
      for (const id of ids) {
        const o = document.createElement('option');
        o.value = id;
        o.textContent = labels[id] || id;
        sel.appendChild(o);
      }
    }
  }
  const SUONERIA_DI_SERIE = window.SN_CONST.DEFAULT_SETTINGS.timerRingtone;
  const SuoneriaTempi = window.SN_SUONERIA_TEMPI;
  const secondiScritti = (ms) => `${cifre(Math.round(ms / 100) / 10)} s`;
  const minutiScritti = (n) => (n === 60 ? 'un\'ora' : n === 1 ? 'un minuto' : `${cifre(n)} minuti`);

  // Il campo della durata dice quanto restano davvero «Copiato» e un avviso con «Annulla» (#1289).
  function mostraEsempiAvvisi(notif) {
    const el = $('notifDurataEsempi');
    if (!el) return;
    const e = window.SN_AVVISI.esempi(notif);
    el.textContent = e.breve === 0 && e.pulsante === 0
      ? 'Vale anche per le conferme brevi e per gli avvisi con un pulsante.'
      : `Le conferme brevi restano meno, gli avvisi con un pulsante di più: «Copiato» ${e.breve ? secondiScritti(e.breve) : 'resta'}, un avviso con «Annulla» ${e.pulsante ? secondiScritti(e.pulsante) : 'resta'}.`;
    $('notifBreviSec').placeholder = String(Math.round(e.inProporzione.breve / 100) / 10).replace('.', ',');
    $('notifPulsanteSec').placeholder = String(Math.round(e.inProporzione.pulsante / 100) / 10).replace('.', ',');
  }
  function mostraDurataSuoneria(s) {
    const el = $('suoneriaDurataTesto');
    if (!el) return;
    const d = SuoneriaTempi.durate(s);
    const poi = d.bipMinuti ? `, poi un bip al minuto per ${minutiScritti(d.bipMinuti)}` : '';
    el.textContent = `Alla scadenza di timer e sveglie suona per ${minutiScritti(d.minuti)}${poi}, finché non premi «Ferma».`;
  }
  // Mentre si scrive, il testo segue i campi; salvato, segue la memoria.
  function esempiDaiCampi() {
    mostraEsempiAvvisi({
      durationSec: clampNotifDurationSec(parseInt($('notifDuration').value, 10)),
      breviSec: window.SN_AVVISI.secondiPropri($('notifBreviSec').value),
      pulsanteSec: window.SN_AVVISI.secondiPropri($('notifPulsanteSec').value),
    });
  }

  // Il volume si giudica a orecchio: l'anteprima usa quello scelto adesso, o
  // la manopola si regolerebbe alla cieca.
  function volumeDa(id) {
    const n = parseInt($(id).value, 10);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100;
  }
  // A volume zero «Prova» non resta muto senza dirlo (#1267): dice perché non si sente.
  function prova(tono, volumeId, hintId) {
    if (!Sounds) return;
    if (volumeDa(volumeId) > 0) { Sounds.play(tono, volumeDa(volumeId)); return; }
    const hint = $(hintId);
    if (!hint) return;
    hint.textContent = 'Il volume è a zero: alzalo per sentirlo';
    hint.classList.add('sn-show');
    window.SN_AVVISI.aTempo(hint, 4000, () => hint.classList.remove('sn-show'));
  }
  function previewRingtone() {
    prova($('timerRingtone').value, 'timerRingtoneVolume', 'timerRingtonePreviewHint');
  }
  function previewNotifSound() {
    prova($('notifSound').value, 'notifSoundVolume', 'notifSoundPreviewHint');
  }
  function mostraVolume(id) {
    const eco = $(id + 'Val');
    if (eco) eco.textContent = `${volumeDa(id)}%`;
  }
  // Un valore assente o storto vale «pieno»: il silenzio si sceglie.
  function volumeSalvato(salvato) {
    const n = Number(salvato);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : 100;
  }
  function caricaVolume(id, salvato) {
    $(id).value = String(volumeSalvato(salvato));
    mostraVolume(id);
  }

  // durata notifica 0..120 s (0 = resta finché non la chiudi; vuoto o negativo → 5).
  function clampNotifDurationSec(raw) {
    return Number.isFinite(raw) && raw >= 0 ? Math.min(120, raw) : 5;
  }

  function canonNotifDuration() {
    const input = $('notifDuration');
    if (!input) return;
    input.value = String(clampNotifDurationSec(parseInt(input.value, 10)));
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'timerRingtone': return $('timerRingtone').value || SUONERIA_DI_SERIE;
      case 'timerRingtoneVolume': return volumeDa('timerRingtoneVolume');
      case 'suoneriaDurata.minuti': return SuoneriaTempi.durate({ suoneriaDurata: { minuti: $('suoneriaMinuti').value } }).minuti;
      case 'suoneriaDurata.bipMinuti': return SuoneriaTempi.durate({ suoneriaDurata: { bipMinuti: $('suoneriaBipMinuti').value } }).bipMinuti;
      case 'notifications.breviSec': return window.SN_AVVISI.secondiPropri($('notifBreviSec').value);
      case 'notifications.pulsanteSec': return window.SN_AVVISI.secondiPropri($('notifPulsanteSec').value);
      case 'notifications.durationSec': return clampNotifDurationSec(parseInt($('notifDuration').value, 10));
      case 'notifications.soundEnabled': return $('notifSoundEnabled').checked;
      case 'notifications.sound': return $('notifSound').value || 'default';
      case 'notifications.soundVolume': return volumeDa('notifSoundVolume');
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    const notif = s.notifications || {};
    const dur = Number(notif.durationSec);
    switch (k) {
      case 'timerRingtone': return s.timerRingtone || SUONERIA_DI_SERIE;
      case 'timerRingtoneVolume': return volumeSalvato(s.timerRingtoneVolume);
      case 'suoneriaDurata.minuti': return SuoneriaTempi.durate(s).minuti;
      case 'suoneriaDurata.bipMinuti': return SuoneriaTempi.durate(s).bipMinuti;
      case 'notifications.breviSec': return window.SN_AVVISI.secondiPropri(notif.breviSec);
      case 'notifications.pulsanteSec': return window.SN_AVVISI.secondiPropri(notif.pulsanteSec);
      case 'notifications.durationSec': return clampNotifDurationSec(Number.isFinite(dur) && dur >= 0 ? dur : 5);
      case 'notifications.soundEnabled': return notif.soundEnabled === true;
      case 'notifications.sound': return notif.sound || 'default';
      case 'notifications.soundVolume': return volumeSalvato(notif.soundVolume);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    const notif = settings.notifications || {};
    if (vuole('notifications.durationSec')) {
      const dur = Number(notif.durationSec);
      $('notifDuration').value = String(Number.isFinite(dur) && dur >= 0 ? dur : 5);
    }
    if (vuole('notifications.soundEnabled')) $('notifSoundEnabled').checked = notif.soundEnabled === true;
    if (vuole('notifications.sound')) {
      const notifSound = notif.sound || 'default';
      const nsOpt = [...$('notifSound').options].find((o) => o.value === notifSound);
      $('notifSound').value = nsOpt ? notifSound : 'default';
    }
    if (vuole('notifications.soundVolume')) caricaVolume('notifSoundVolume', notif.soundVolume);
    for (const [k, id] of [['breviSec', 'notifBreviSec'], ['pulsanteSec', 'notifPulsanteSec']]) {
      if (!vuole(`notifications.${k}`)) continue;
      const v = window.SN_AVVISI.secondiPropri(notif[k]);
      $(id).value = v === null ? '' : String(v);
    }
    mostraEsempiAvvisi(notif);

    if (vuole('timerRingtone')) {
      const ringtone = settings.timerRingtone || SUONERIA_DI_SERIE;
      const ringOpt = [...$('timerRingtone').options].find((o) => o.value === ringtone);
      $('timerRingtone').value = ringOpt ? ringtone : SUONERIA_DI_SERIE;
    }
    if (vuole('timerRingtoneVolume')) caricaVolume('timerRingtoneVolume', settings.timerRingtoneVolume);
    const durSuoneria = SuoneriaTempi.durate(settings);
    if (vuole('suoneriaDurata.minuti')) $('suoneriaMinuti').value = String(durSuoneria.minuti);
    if (vuole('suoneriaDurata.bipMinuti')) $('suoneriaBipMinuti').value = String(durSuoneria.bipMinuti);
    mostraDurataSuoneria(settings);
  }

  function ascolta() {
    $('notifDuration').addEventListener('change', persist);
    $('notifDuration').addEventListener('input', (e) => caselle.cambiato('pref', e));
    $('notifDuration').addEventListener('blur', canonNotifDuration);
    $('notifSoundEnabled').addEventListener('change', persist);
    $('notifSound').addEventListener('change', persist);
    $('notifSoundVolume').addEventListener('input', () => mostraVolume('notifSoundVolume'));
    $('notifSoundVolume').addEventListener('change', persist);
    $('notifSoundPreview').addEventListener('click', previewNotifSound);

    $('timerRingtone').addEventListener('change', persist);
    $('timerRingtoneVolume').addEventListener('input', () => mostraVolume('timerRingtoneVolume'));
    $('timerRingtoneVolume').addEventListener('change', persist);
    $('timerRingtonePreview').addEventListener('click', previewRingtone);
    // #1289, #1267 — le durate di Avanzate: vuoto vale «in proporzione», fuori scala torna al limite all'uscita.
    for (const id of ['notifBreviSec', 'notifPulsanteSec']) {
      $(id).addEventListener('input', (e) => { esempiDaiCampi(); caselle.cambiato('pref', e); });
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => {
        const v = window.SN_AVVISI.secondiPropri($(id).value);
        $(id).value = v === null ? '' : String(v);
      });
    }
    $('notifDuration').addEventListener('input', esempiDaiCampi);
    for (const [id, campo] of [['suoneriaMinuti', 'minuti'], ['suoneriaBipMinuti', 'bipMinuti']]) {
      $(id).addEventListener('input', (e) => caselle.cambiato('pref', e));
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => {
        $(id).value = String(SuoneriaTempi.durate({ suoneriaDurata: { [campo]: $(id).value } })[campo]);
      });
    }
  }

  window.SN_PREF_SUONI = {
    init(deps) { ({ $, cifre, caselle, persist } = deps); },
    populateNotifSounds, canonNotifDuration, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
