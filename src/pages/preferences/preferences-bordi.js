// Preferenze → i bordi della finestra: barra laterale, pannello di destra, avviso di schermo pieno, riquadro dello zoom.
// Gli aiuti (`$`, `persist`, i limiti dei campi) li passa preferences.js.
(function () {
  'use strict';

  const { opzioniBarraLaterale, opzioniPannelloDestro, opzioniAvvisoSchermoPieno, opzioniZoomPagina } = window.SN_CONST;

  let $ = null;
  let persist = null;
  let limitiDelCampo = null;

  // La sua spunta, non se adesso esce: con la carta spenta `opzioniPannelloDestro` lo dà spento, e riaccendendola torna com'era.
  const cartellinoScelto = (v) => opzioniPannelloDestro({ ...(v || {}), striscia: true }).cartellino;
  const cartellinoBarra = (v) => opzioniBarraLaterale({ ...(v || {}), striscia: true }).cartellino;
  // Senza carta le sue misure non fanno niente.
  const righeCarta = () => { for (const q of ['barra', 'pannello']) $(`${q}CartaRighe`).hidden = !$(`${q}Striscia`).checked; };

  function valoreDelCampo(k) {
    switch (k) {
      case 'barraLaterale.spinta': return $('barraSpinta').checked;
      case 'barraLaterale.striscia': return $('barraStriscia').checked;
      case 'barraLaterale.cartellino': return $('barraCartellino').checked;
      case 'barraLaterale.sporge': return opzioniBarraLaterale({ sporge: $('barraSporge').value }).sporge;
      case 'barraLaterale.da': return opzioniBarraLaterale({ da: $('barraDa').value }).da;
      case 'barraLaterale.schede': return $('barraSchede').checked;
      case 'barraLaterale.bloccata': return $('barraBloccata').checked;
      case 'barraLaterale.attesaMs': return opzioniBarraLaterale({ attesaMs: $('barraAttesa').value }).attesaMs;
      case 'barraLaterale.uscitaMs': return opzioniBarraLaterale({ uscitaMs: $('barraUscita').value }).uscitaMs;
      case 'pannelloDestro.spinta': return $('pannelloSpinta').checked;
      case 'pannelloDestro.striscia': return $('pannelloStriscia').checked;
      case 'pannelloDestro.cartellino': return $('pannelloCartellino').checked;
      case 'pannelloDestro.sporge': return opzioniPannelloDestro({ sporge: $('pannelloSporge').value }).sporge;
      case 'pannelloDestro.da': return opzioniPannelloDestro({ da: $('pannelloDa').value }).da;
      case 'pannelloDestro.bloccato': return $('pannelloBloccato').checked;
      case 'pannelloDestro.attesaMs': return opzioniPannelloDestro({ attesaMs: $('pannelloAttesa').value }).attesaMs;
      case 'pannelloDestro.uscitaMs': return opzioniPannelloDestro({ uscitaMs: $('pannelloUscita').value }).uscitaMs;
      case 'avvisoSchermoPieno.durataMs': return opzioniAvvisoSchermoPieno({ durataMs: $('avvisoSchermoPienoDurata').value }).durataMs;
      case 'zoomPagina.riquadroMs': return opzioniZoomPagina({ riquadroMs: $('zoomRiquadroDurata').value }).riquadroMs;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'barraLaterale.spinta': return opzioniBarraLaterale(s.barraLaterale).spinta;
      case 'barraLaterale.striscia': return opzioniBarraLaterale(s.barraLaterale).striscia;
      case 'barraLaterale.cartellino': return cartellinoBarra(s.barraLaterale);
      case 'barraLaterale.sporge': return opzioniBarraLaterale(s.barraLaterale).sporge;
      case 'barraLaterale.da': return opzioniBarraLaterale(s.barraLaterale).da;
      case 'barraLaterale.schede': return opzioniBarraLaterale(s.barraLaterale).schede;
      case 'barraLaterale.bloccata': return opzioniBarraLaterale(s.barraLaterale).bloccata;
      case 'barraLaterale.attesaMs': return opzioniBarraLaterale(s.barraLaterale).attesaMs;
      case 'barraLaterale.uscitaMs': return opzioniBarraLaterale(s.barraLaterale).uscitaMs;
      case 'pannelloDestro.spinta': return opzioniPannelloDestro(s.pannelloDestro).spinta;
      case 'pannelloDestro.striscia': return opzioniPannelloDestro(s.pannelloDestro).striscia;
      case 'pannelloDestro.cartellino': return cartellinoScelto(s.pannelloDestro);
      case 'pannelloDestro.sporge': return opzioniPannelloDestro(s.pannelloDestro).sporge;
      case 'pannelloDestro.da': return opzioniPannelloDestro(s.pannelloDestro).da;
      case 'pannelloDestro.bloccato': return opzioniPannelloDestro(s.pannelloDestro).bloccato;
      case 'pannelloDestro.attesaMs': return opzioniPannelloDestro(s.pannelloDestro).attesaMs;
      case 'pannelloDestro.uscitaMs': return opzioniPannelloDestro(s.pannelloDestro).uscitaMs;
      case 'avvisoSchermoPieno.durataMs': return opzioniAvvisoSchermoPieno(s.avvisoSchermoPieno).durataMs;
      case 'zoomPagina.riquadroMs': return opzioniZoomPagina(s.zoomPagina).riquadroMs;
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    const barra = opzioniBarraLaterale(settings.barraLaterale);
    if (vuole('barraLaterale.spinta')) $('barraSpinta').checked = barra.spinta;
    if (vuole('barraLaterale.striscia')) $('barraStriscia').checked = barra.striscia;
    if (vuole('barraLaterale.cartellino')) $('barraCartellino').checked = cartellinoBarra(settings.barraLaterale);
    if (vuole('barraLaterale.sporge')) $('barraSporge').value = String(barra.sporge);
    if (vuole('barraLaterale.da')) $('barraDa').value = String(barra.da);
    if (vuole('barraLaterale.schede'))$('barraSchede').checked = barra.schede;
    if (vuole('barraLaterale.bloccata')) $('barraBloccata').checked = barra.bloccata;
    if (vuole('barraLaterale.attesaMs')) $('barraAttesa').value = String(barra.attesaMs);
    if (vuole('barraLaterale.uscitaMs')) $('barraUscita').value = String(barra.uscitaMs);
    const pannello = opzioniPannelloDestro(settings.pannelloDestro);
    if (vuole('pannelloDestro.spinta')) $('pannelloSpinta').checked = pannello.spinta;
    if (vuole('pannelloDestro.striscia')) $('pannelloStriscia').checked = pannello.striscia;
    if (vuole('pannelloDestro.cartellino')) $('pannelloCartellino').checked = cartellinoScelto(settings.pannelloDestro);
    if (vuole('pannelloDestro.sporge')) $('pannelloSporge').value = String(pannello.sporge);
    if (vuole('pannelloDestro.da')) $('pannelloDa').value = String(pannello.da);
    righeCarta();
    if (vuole('pannelloDestro.bloccato')) $('pannelloBloccato').checked = pannello.bloccato;
    if (vuole('pannelloDestro.attesaMs')) $('pannelloAttesa').value = String(pannello.attesaMs);
    if (vuole('pannelloDestro.uscitaMs')) $('pannelloUscita').value = String(pannello.uscitaMs);
    if (vuole('avvisoSchermoPieno.durataMs')) $('avvisoSchermoPienoDurata').value = String(opzioniAvvisoSchermoPieno(settings.avvisoSchermoPieno).durataMs);
    if (vuole('zoomPagina.riquadroMs')) $('zoomRiquadroDurata').value = String(opzioniZoomPagina(settings.zoomPagina).riquadroMs);
  }

  function ascolta() {
    for (const id of ['barraSpinta', 'barraStriscia', 'barraCartellino', 'barraSchede', 'barraBloccata']) $(id).addEventListener('change', persist);
    $('barraStriscia').addEventListener('change', righeCarta);
    limitiDelCampo('barraSporge', window.SN_CONST.BARRA_LATERALE_LIMITI.sporge);
    limitiDelCampo('barraDa', window.SN_CONST.BARRA_LATERALE_LIMITI.da);
    for (const [id, campo] of [['barraAttesa', 'attesaMs'], ['barraUscita', 'uscitaMs'], ['barraSporge', 'sporge'], ['barraDa', 'da']]) {
      $(id).addEventListener('change', persist);
      // Al blur il campo mostra il valore davvero in uso: uno fuori dai limiti torna dentro, a vista.
      $(id).addEventListener('blur', () => { $(id).value = String(opzioniBarraLaterale({ [campo]: $(id).value })[campo]); });
    }
    for (const id of ['pannelloSpinta', 'pannelloStriscia', 'pannelloCartellino', 'pannelloBloccato']) $(id).addEventListener('change', persist);
    $('pannelloStriscia').addEventListener('change', righeCarta);
    limitiDelCampo('pannelloSporge', window.SN_CONST.PANNELLO_DESTRO_LIMITI.sporge);
    limitiDelCampo('pannelloDa', window.SN_CONST.PANNELLO_DESTRO_LIMITI.da);
    for (const [id, campo] of [['pannelloAttesa', 'attesaMs'], ['pannelloUscita', 'uscitaMs'], ['pannelloSporge', 'sporge'], ['pannelloDa', 'da']]) {
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => { $(id).value = String(opzioniPannelloDestro({ [campo]: $(id).value })[campo]); });
    }
    $('avvisoSchermoPienoDurata').addEventListener('change', persist);
    $('avvisoSchermoPienoDurata').addEventListener('blur', () => {
      $('avvisoSchermoPienoDurata').value = String(opzioniAvvisoSchermoPieno({ durataMs: $('avvisoSchermoPienoDurata').value }).durataMs);
    });
    limitiDelCampo('zoomRiquadroDurata', window.SN_CONST.ZOOM_PAGINA_LIMITI.riquadroMs);
    $('zoomRiquadroDurata').addEventListener('change', persist);
    $('zoomRiquadroDurata').addEventListener('blur', () => {
      $('zoomRiquadroDurata').value = String(opzioniZoomPagina({ riquadroMs: $('zoomRiquadroDurata').value }).riquadroMs);
    });
  }

  window.SN_PREF_BORDI = {
    init(deps) { ({ $, persist, limitiDelCampo } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
