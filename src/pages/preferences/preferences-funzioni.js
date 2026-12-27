// Preferenze → le funzioni che l'utente accende o regola: scheda osservata, ritmo dei messaggi, ricerca, anticipi,
// immagini create (con la stima), strumenti per sviluppatori, contatori. Gli aiuti li passa preferences.js.
(function () {
  'use strict';

  const { opzioniOsserva, minutiFraDownload } = window.SN_CONST;

  let $ = null;
  let MSG = null;
  let persist = null;
  let limitiDelCampo = null;
  let salvaERiscrivi = null;

  // La stima viene dal modello che disegna adesso e da chi paga: si rifà a ogni cambio delle impostazioni, e vince l'ultima chiesta.
  let stimaImmaginiN = 0;
  async function stimaImmagini() {
    const n = ++stimaImmaginiN;
    const S = window.SN_STIMA_COSTO;
    let s = null;
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.STIMA_COSTO_FUNZIONE, action: window.SN_CONST.ACTIONS.IMAGE_GEN });
      s = r && r.ok ? r.stima : null;
    } catch (_) {}
    if (n !== stimaImmaginiN) return;
    const mese = S.alMese(s, S.IMMAGINI_AL_MESE);
    const testo = mese
      ? `(${mese} con una al giorno${s.attesa ? `, ognuna in ${s.attesa}` : ''})`
      : `(costo al mese —${s && s.breve ? `: ${s.breve}` : ''})`;
    if ($('creaImmaginiStima').textContent !== testo) $('creaImmaginiStima').textContent = testo;
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'osserva.attesaMs': return opzioniOsserva({ attesaMs: $('osservaAttesa').value }).attesaMs;
      case 'osserva.turniOra': return opzioniOsserva({ turniOra: $('osservaTurniOra').value }).turniOra;
      case 'ricercaFilo.pausaMs': return window.SN_CONST.opzioniRicercaFilo({ pausaMs: $('ricercaFiloPausa').value }).pausaMs;
      case 'spiegaAnticipata.enabled': return $('spiegaAnticipata').checked;
      case 'precarico.visibili': return $('precaricoVisibili').checked;
      case 'feedbackRilettura.enabled': return $('feedbackRilettura').checked;
      case 'rifiutoModello.enabled': return $('rifiutoModello').checked;
      case 'creaImmagini.enabled': return $('creaImmagini').checked;
      case 'filoParla.downloadOgniMin': return minutiFraDownload({ downloadOgniMin: $('filoParlaDownload').value });
      case 'contatori.attivi': return $('contatoriAttivi').checked;
      case 'strumentiSviluppo.enabled': return $('strumentiSviluppo').checked;
      case 'editorCodice.predefinito': return $('editorCodicePredefinito').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'osserva.attesaMs': return opzioniOsserva(s.osserva).attesaMs;
      case 'osserva.turniOra': return opzioniOsserva(s.osserva).turniOra;
      case 'ricercaFilo.pausaMs': return window.SN_CONST.opzioniRicercaFilo(s.ricercaFilo).pausaMs;
      case 'spiegaAnticipata.enabled': return !(s.spiegaAnticipata && s.spiegaAnticipata.enabled === false);
      case 'precarico.visibili': return window.SN_PRECARICO.visibiliAcceso(s);
      case 'feedbackRilettura.enabled': return !(s.feedbackRilettura && s.feedbackRilettura.enabled === false);
      case 'rifiutoModello.enabled': return !(s.rifiutoModello && s.rifiutoModello.enabled === false);
      case 'creaImmagini.enabled': return !(s.creaImmagini && s.creaImmagini.enabled === false);
      case 'strumentiSviluppo.enabled': return !!(s.strumentiSviluppo && s.strumentiSviluppo.enabled === true);
      case 'editorCodice.predefinito': return !!(s.editorCodice && s.editorCodice.predefinito === true);
      case 'filoParla.downloadOgniMin': return minutiFraDownload(s.filoParla);
      case 'contatori.attivi': return !(s.contatori && s.contatori.attivi === false);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('osserva.attesaMs')) $('osservaAttesa').value = String(opzioniOsserva(settings.osserva).attesaMs);
    if (vuole('osserva.turniOra')) $('osservaTurniOra').value = String(opzioniOsserva(settings.osserva).turniOra);
    if (vuole('ricercaFilo.pausaMs')) $('ricercaFiloPausa').value = String(window.SN_CONST.opzioniRicercaFilo(settings.ricercaFilo).pausaMs);
    if (vuole('spiegaAnticipata.enabled')) $('spiegaAnticipata').checked = !(settings.spiegaAnticipata && settings.spiegaAnticipata.enabled === false);
    if (vuole('precarico.visibili')) $('precaricoVisibili').checked = window.SN_PRECARICO.visibiliAcceso(settings);
    if (vuole('feedbackRilettura.enabled')) $('feedbackRilettura').checked = !(settings.feedbackRilettura && settings.feedbackRilettura.enabled === false);
    if (vuole('rifiutoModello.enabled')) $('rifiutoModello').checked = !(settings.rifiutoModello && settings.rifiutoModello.enabled === false);
    if (vuole('creaImmagini.enabled')) $('creaImmagini').checked = !(settings.creaImmagini && settings.creaImmagini.enabled === false);
    if (vuole('strumentiSviluppo.enabled')) $('strumentiSviluppo').checked = !!(settings.strumentiSviluppo && settings.strumentiSviluppo.enabled === true);
    if (vuole('editorCodice.predefinito')) $('editorCodicePredefinito').checked = !!(settings.editorCodice && settings.editorCodice.predefinito === true);
    if (vuole('filoParla.downloadOgniMin')) $('filoParlaDownload').value = String(minutiFraDownload(settings.filoParla));
    if (vuole('contatori.attivi')) $('contatoriAttivi').checked = !(settings.contatori && settings.contatori.attivi === false);
  }

  function ascolta() {
    $('spiegaAnticipata').addEventListener('change', persist);
    $('precaricoVisibili').addEventListener('change', persist);
    $('feedbackRilettura').addEventListener('change', persist);
    $('rifiutoModello').addEventListener('change', persist);
    $('creaImmagini').addEventListener('change', persist);
    $('strumentiSviluppo').addEventListener('change', persist);
    $('editorCodicePredefinito').addEventListener('change', persist);
    {
      const [f, scorciatoia] = window.SN_TASTI.etichetteStrumentiSviluppo();
      $('strumentiSviluppoRiga').title = `Sui siti, ${f}, ${scorciatoia} e «Ispeziona» nel tasto destro aprono gli strumenti per sviluppatori. `
        + `Mai sulle pagine di Filo.\n\n${window.SN_CONST.RISCHIO_STRUMENTI_SVILUPPO}`;
    }
    $('filoParlaDownload').addEventListener('change', persist);
    $('contatoriAttivi').addEventListener('change', persist);
    for (const [id, chiave] of [['osservaAttesa', 'attesaMs'], ['osservaTurniOra', 'turniOra']]) {
      limitiDelCampo(id, window.SN_CONST.OSSERVA_LIMITI[chiave]);
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => { $(id).value = String(opzioniOsserva({ [chiave]: $(id).value })[chiave]); });
    }
    salvaERiscrivi(['ricercaFiloPausa']);
  }

  window.SN_PREF_FUNZIONI = {
    init(deps) { ({ $, MSG, persist, limitiDelCampo, salvaERiscrivi } = deps); },
    stimaImmagini, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
