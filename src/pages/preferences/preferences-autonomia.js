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
    $('autonomiaSempre').textContent = Autonomia.FRASE_COMUNE;
    const frasiTerminale = Autonomia.FRASI_TERMINALE || {};
    for (const el of document.querySelectorAll('[data-frase-terminale]')) el.textContent = frasiTerminale[el.dataset.fraseTerminale] || '';
  }

  function vociLivello(target) {
    const label = target && target.closest && target.closest('#autonomiaLivelli .sn-cookie-mode');
    const l = label && Autonomia.LIVELLI.find((x) => x.id === label.querySelector('input').value);
    return l ? [{ type: 'item', icon: window.SN_ICONS.question(16), label: 'Cosa parte e cosa chiede', elemento: label, onClick: () => window.SN_CONFIRM_UI.notify({ title: l.nome, text: l.esempi, okLabel: 'Ho capito' }) }] : [];
  }

  // La riga compare solo senza un modello per il guardiano: tolto dai Modelli, o con i soli modelli aperti.
  async function mostraSpento() {
    const p = $('autonomiaSpento');
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.GUARDIANO }); } catch (_) {}
    const spento = !!(r && r.ok && !r.stima);
    if (spento && !p.firstChild) {
      const Spiega = window.SN_SPIEGAZIONI;
      const a = document.createElement('a');
      a.href = 'filo://options/options.html';
      a.textContent = 'Scegli il modello';
      p.append(Spiega.testoCon(document, Autonomia.GUARDIANO_SPENTO, { parola: 'guardiano', testo: Autonomia.GUARDIANO_SPIEGATO }), ' ', a);
      Spiega.attacca(p);
    }
    p.hidden = !spento;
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
    mostraSpento();
  }

  function riallinea(settings) {
    if (!sceltaInCorso) mostraAutonomia(settings.autonomia && settings.autonomia.livello);
    mostraSpento();
  }

  window.SN_PREF_AUTONOMIA = {
    init(deps) {
      ({ $, MSG, flashSaved } = deps);
      window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
      window.SN_VOCI_PAGINA.push(vociLivello);
    },
    // Ciò che aspetta l'utente e ciò che è stato fermato (#4505): la prima lettura si aspetta, sta sopra altre sezioni.
    sospesi() {
      const sezione = $('aspettano');
      return window.SN_SOSPESI.monta($('aspettanoRighe'), { vuota: (si) => { sezione.hidden = si; } }).pronta;
    },
    disegna, riallinea,
  };
})();
