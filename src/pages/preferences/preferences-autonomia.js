// Preferenze → l'autonomia di Filo (#530): i livelli, e la conferma per alzarli.
// Gli aiuti (`$`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let flashSaved = null;

  // ── Autonomia di Filo (#530) ─────────────────────────────────────────────
  // Alzare il livello vuole «conferma», abbassarlo no: lo dice SN_AUTONOMIA, non questa pagina.
  // La scelta parte subito e da sola, fuori dai campi in sospeso: un livello mezzo confermato non esiste.
  const Autonomia = window.SN_AUTONOMIA;
  let livelloSalvato = Autonomia ? Autonomia.LIVELLO_PREDEFINITO : 'default';
  let sceltaInCorso = false;

  function disegnaAutonomia() {
    const box = $('autonomiaLivelli');
    if (!box || !Autonomia) return;
    box.textContent = '';
    window.SN_MENU_IMPOSTAZIONI.segna(box, 'autonomia.livello', () => scegliAutonomia(Autonomia.LIVELLO_PREDEFINITO), 'Autonomia di Filo');
    for (const l of Autonomia.LIVELLI) {
      const label = document.createElement('label');
      label.className = 'sn-cookie-mode';
      label.title = l.esempi;
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = 'autonomia';
      input.value = l.id;
      input.id = `autonomia-${l.id}`;
      input.addEventListener('change', () => { if (input.checked) scegliAutonomia(l.id); });
      const testo = document.createElement('span');
      const nome = document.createElement('span');
      nome.className = 'sn-cookie-mode-label';
      nome.textContent = l.nome;
      const frase = document.createElement('span');
      frase.className = 'sn-muted sn-cookie-mode-desc';
      frase.textContent = l.frase;
      testo.append(nome, frase);
      label.append(input, testo);
      box.appendChild(label);
    }
    const letture = $('autonomiaLetture');
    if (letture) {
      letture.textContent = Autonomia.FRASE_LETTURE || '';
      letture.title = Autonomia.FRASE_LETTURE_ECCEZIONE || '';
    }
    const sempre = $('autonomiaSempre');
    if (sempre) sempre.textContent = Autonomia.FRASE_COSTO_4 || '';
    const frasiTerminale = Autonomia.FRASI_TERMINALE || {};
    for (const el of document.querySelectorAll('[data-frase-terminale]')) el.textContent = frasiTerminale[el.dataset.fraseTerminale] || '';
  }

  function mostraAutonomia(livello) {
    if (!Autonomia) return;
    livelloSalvato = Autonomia.livelloAttivo(livello);
    const r = $(`autonomia-${livelloSalvato}`);
    if (r) r.checked = true;
  }

  async function scegliAutonomia(nuovo) {
    if (sceltaInCorso || nuovo === livelloSalvato) return;
    const serve = Autonomia.richiestaCambioLivello(livelloSalvato, nuovo);
    if (serve === 'no') { mostraAutonomia(livelloSalvato); return; }
    if (serve === 'conferma') {
      sceltaInCorso = true;
      const Ui = window.SN_CONFIRM_UI;
      let ok = false;
      try {
        ok = Ui ? await Ui.confirmTyped(Autonomia.confermaAlzata(nuovo)) : false;
      } finally { sceltaInCorso = false; }
      if (!ok) { mostraAutonomia(livelloSalvato); return; }
    }
    mostraAutonomia(nuovo);
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { autonomia: { livello: nuovo } } });
    flashSaved('autonomiaHint');
  }

  function disegna(settings) {
    disegnaAutonomia();
    mostraAutonomia(settings.autonomia && settings.autonomia.livello);
  }

  function riallinea(settings) {
    if (!sceltaInCorso) mostraAutonomia(settings.autonomia && settings.autonomia.livello);
  }

  window.SN_PREF_AUTONOMIA = {
    init(deps) { ({ $, MSG, flashSaved } = deps); },
    disegna, riallinea,
  };
})();
