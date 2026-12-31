// Preferenze → le funzioni che l'utente accende o regola: scheda osservata, ritmo dei messaggi, ricerca, anticipi,
// immagini create (la stima sta in preferences-immagini.js), strumenti per sviluppatori, contatori. Gli aiuti li passa
// preferences.js.
(function () {
  'use strict';

  const { opzioniOsserva, minutiFraDownload } = window.SN_CONST;

  let $ = null;
  let persist = null;
  let limitiDelCampo = null;
  let salvaERiscrivi = null;

  // Le proposte sulle foto (#3489): una spunta per chiave.
  const SPUNTE_FOTO = Object.entries(window.SN_VOCI_IMPOSTAZIONI.PAGINE.preferences.campi).filter(([, k]) => /^foto\./.test(k));
  const fotoAccesa = (s, k) => !(s.foto && s.foto[k.slice(5)] === false);

  // Il lettore video: ogni scelta è accesa finché non la spegne qualcuno.
  const CAMPI_VIDEO = {
    'lettoreVideo.attivo': 'videoAttivo',
    'lettoreVideo.riprendi': 'videoRiprendi',
    'lettoreVideo.figurine': 'videoFigurine',
    'lettoreVideo.proposte.ripeti': 'videoProponiRipeti',
    'lettoreVideo.proposte.salvaPezzo': 'videoProponiPezzo',
    'lettoreVideo.proposte.tieniCopia': 'videoProponiCopia',
  };
  const videoAcceso = (s, k) => k.split('.').reduce((o, p) => (o == null ? o : o[p]), s) !== false;

  function valoreDelCampo(k) {
    switch (k) {
      case 'foto.proponiDati': return $('fotoDati').checked;
      case 'foto.proponiLimite': return $('fotoLimite').checked;
      case 'foto.proponiRaddrizza': return $('fotoRaddrizza').checked;
      case 'foto.proponiBordi': return $('fotoBordi').checked;
      case 'foto.proponiSchiarisci': return $('fotoSchiarisci').checked;
      case 'osserva.attesaMs': return opzioniOsserva({ attesaMs: $('osservaAttesa').value }).attesaMs;
      case 'osserva.turniOra': return opzioniOsserva({ turniOra: $('osservaTurniOra').value }).turniOra;
      case 'ricercaFilo.pausaMs': return window.SN_CONST.opzioniRicercaFilo({ pausaMs: $('ricercaFiloPausa').value }).pausaMs;
      case 'spiegaAnticipata.enabled': return $('spiegaAnticipata').checked;
      case 'precarico.visibili': return $('precaricoVisibili').checked;
      case 'lettoreVideo.attivo': return $('videoAttivo').checked;
      case 'lettoreVideo.riprendi': return $('videoRiprendi').checked;
      case 'lettoreVideo.figurine': return $('videoFigurine').checked;
      case 'lettoreVideo.proposte.ripeti': return $('videoProponiRipeti').checked;
      case 'lettoreVideo.proposte.salvaPezzo': return $('videoProponiPezzo').checked;
      case 'lettoreVideo.proposte.tieniCopia': return $('videoProponiCopia').checked;
      case 'precarico.paginaPronta': return $('precaricoPagina').value;
      case 'feedbackRilettura.enabled': return $('feedbackRilettura').checked;
      case 'rifiutoModello.enabled': return $('rifiutoModello').checked;
      case 'creaImmagini.enabled': return $('creaImmagini').checked;
      case 'creaImmagini.quattroProposte': return $('sfondoQuattro').checked;
      case 'caroselloSfondo.ogni': return $('sfondoHomeOgni').value;
      case 'filoParla.downloadOgniMin': return minutiFraDownload({ downloadOgniMin: $('filoParlaDownload').value });
      case 'contatori.attivi': return $('contatoriAttivi').checked;
      case 'strumentiSviluppo.enabled': return $('strumentiSviluppo').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    if (/^foto\./.test(k)) return fotoAccesa(s, k);
    switch (k) {
      case 'osserva.attesaMs': return opzioniOsserva(s.osserva).attesaMs;
      case 'osserva.turniOra': return opzioniOsserva(s.osserva).turniOra;
      case 'ricercaFilo.pausaMs': return window.SN_CONST.opzioniRicercaFilo(s.ricercaFilo).pausaMs;
      case 'spiegaAnticipata.enabled': return !(s.spiegaAnticipata && s.spiegaAnticipata.enabled === false);
      case 'precarico.visibili': return window.SN_PRECARICO.visibiliAcceso(s);
      case 'lettoreVideo.attivo':
      case 'lettoreVideo.riprendi':
      case 'lettoreVideo.figurine':
      case 'lettoreVideo.proposte.ripeti':
      case 'lettoreVideo.proposte.salvaPezzo':
      case 'lettoreVideo.proposte.tieniCopia': return videoAcceso(s, k);
      case 'precarico.paginaPronta': return window.SN_PRECARICO.modoPagina(s);
      case 'feedbackRilettura.enabled': return !(s.feedbackRilettura && s.feedbackRilettura.enabled === false);
      case 'rifiutoModello.enabled': return !(s.rifiutoModello && s.rifiutoModello.enabled === false);
      case 'creaImmagini.enabled': return !(s.creaImmagini && s.creaImmagini.enabled === false);
      case 'creaImmagini.quattroProposte': return !!(s.creaImmagini && s.creaImmagini.quattroProposte === true);
      case 'caroselloSfondo.ogni': return window.SN_SFONDO_HOME.giro(s.caroselloSfondo).ogni;
      case 'strumentiSviluppo.enabled': return !!(s.strumentiSviluppo && s.strumentiSviluppo.enabled === true);
      case 'filoParla.downloadOgniMin': return minutiFraDownload(s.filoParla);
      case 'contatori.attivi': return !(s.contatori && s.contatori.attivi === false);
      default: return undefined;
    }
  }

  // Senza il giudizio sui link nessuna pagina si prepara: la scelta non avrebbe effetto.
  function mostraPaginaPronta() { $('precaricoPaginaRiga').style.display = $('precaricoVisibili').checked ? 'flex' : 'none'; }

  function riempi(settings, vuole) {
    if (vuole('osserva.attesaMs')) $('osservaAttesa').value = String(opzioniOsserva(settings.osserva).attesaMs);
    if (vuole('osserva.turniOra')) $('osservaTurniOra').value = String(opzioniOsserva(settings.osserva).turniOra);
    if (vuole('ricercaFilo.pausaMs')) $('ricercaFiloPausa').value = String(window.SN_CONST.opzioniRicercaFilo(settings.ricercaFilo).pausaMs);
    if (vuole('spiegaAnticipata.enabled')) $('spiegaAnticipata').checked = !(settings.spiegaAnticipata && settings.spiegaAnticipata.enabled === false);
    if (vuole('precarico.visibili')) $('precaricoVisibili').checked = window.SN_PRECARICO.visibiliAcceso(settings);
    for (const [k, id] of Object.entries(CAMPI_VIDEO)) if (vuole(k)) $(id).checked = videoAcceso(settings, k);
    if (vuole('precarico.paginaPronta')) $('precaricoPagina').value = window.SN_PRECARICO.modoPagina(settings);
    mostraPaginaPronta();
    if (vuole('feedbackRilettura.enabled')) $('feedbackRilettura').checked = !(settings.feedbackRilettura && settings.feedbackRilettura.enabled === false);
    if (vuole('rifiutoModello.enabled')) $('rifiutoModello').checked = !(settings.rifiutoModello && settings.rifiutoModello.enabled === false);
    for (const [id, k] of SPUNTE_FOTO) if (vuole(k)) $(id).checked = fotoAccesa(settings, k);
    if (vuole('creaImmagini.enabled')) $('creaImmagini').checked = !(settings.creaImmagini && settings.creaImmagini.enabled === false);
    if (vuole('creaImmagini.quattroProposte')) $('sfondoQuattro').checked = valoreSalvato(settings, 'creaImmagini.quattroProposte');
    if (vuole('caroselloSfondo.ogni')) $('sfondoHomeOgni').value = valoreSalvato(settings, 'caroselloSfondo.ogni');
    if (vuole('strumentiSviluppo.enabled')) $('strumentiSviluppo').checked = !!(settings.strumentiSviluppo && settings.strumentiSviluppo.enabled === true);
    if (vuole('filoParla.downloadOgniMin')) $('filoParlaDownload').value = String(minutiFraDownload(settings.filoParla));
    if (vuole('contatori.attivi')) $('contatoriAttivi').checked = !(settings.contatori && settings.contatori.attivi === false);
  }

  function ascolta() {
    $('spiegaAnticipata').addEventListener('change', persist);
    $('precaricoVisibili').addEventListener('change', persist);
    for (const id of Object.values(CAMPI_VIDEO)) $(id).addEventListener('change', persist);
    $('precaricoVisibili').addEventListener('change', mostraPaginaPronta);
    $('precaricoPagina').addEventListener('change', persist);
    $('feedbackRilettura').addEventListener('change', persist);
    $('rifiutoModello').addEventListener('change', persist);
    for (const [id] of SPUNTE_FOTO) $(id).addEventListener('change', persist);
    $('creaImmagini').addEventListener('change', persist);
    $('sfondoQuattro').addEventListener('change', persist);
    $('sfondoHomeOgni').addEventListener('change', persist);
    $('strumentiSviluppo').addEventListener('change', persist);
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
    init(deps) { ({ $, persist, limitiDelCampo, salvaERiscrivi } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
