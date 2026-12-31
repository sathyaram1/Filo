// Preferenze → tema, dimensione del testo, home, icone del menu del tasto destro, tastiera sullo schermo.
// Gli aiuti (`$`, `persist`, i limiti dei campi) li passa preferences.js.
(function () {
  'use strict';

  const { opzioniMenuIcone } = window.SN_CONST;
  const opzioniTastiera = (v) => window.SN_TASTIERA_SCHERMO.opzioni(v);
  const Bootstrap = window.SN_PAGE_BOOTSTRAP;

  let $ = null;
  let MSG = null;
  let persist = null;
  let flashSaved = null;
  let limitiDelCampo = null;

  function valoreDelCampo(k) {
    switch (k) {
      case 'theme': return $('theme').value;
      case 'textScale': return parseFloat($('textScale').value) || 1;
      case 'showHomeMessage': return $('showHomeMessage').checked;
      case 'homeSistema.ora': return $('homeSisOra').checked;
      case 'homeSistema.batteria': return $('homeSisBatteria').checked;
      case 'homeSistema.rete': return $('homeSisRete').checked;
      case 'homeSistema.bluetooth': return $('homeSisBluetooth').checked;
      case 'homeSistema.volume': return $('homeSisVolume').checked;
      case 'menuIcone.icona': return opzioniMenuIcone({ icona: $('menuIconeIcona').value }).icona;
      case 'menuIcone.colonne': return opzioniMenuIcone({ colonne: $('menuIconeColonne').value }).colonne;
      case 'menuIcone.nome': return opzioniMenuIcone({ nome: $('menuIconeNome').value }).nome;
      case 'menuIcone.chiusura': return opzioniMenuIcone({ chiusura: $('menuIconeChiusura').value }).chiusura;
      case 'menuIcone.ordineUso': return $('menuIconeOrdineUso').checked;
      case 'menuIcone.anteprima': return $('menuIconeAnteprimaAccesa').checked;
      case 'menuIcone.anteprimaMs': return opzioniMenuIcone({ anteprimaMs: $('menuIconeAnteprima').value }).anteprimaMs;
      case 'tastieraSchermo.disposizione': return opzioniTastiera({ disposizione: $('tastieraDisposizione').value }).disposizione;
      case 'tastieraSchermo.tasto': return opzioniTastiera({ tasto: $('tastieraTasto').value }).tasto;
      case 'tastieraSchermo.opacita': return opzioniTastiera({ opacita: $('tastieraOpacita').value }).opacita;
      case 'menuNelloStrato.righeSelezione': return window.SN_CONST.righeSelezione($('menuRigheSelezione').value);
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'theme': return s.theme || 'system';
      case 'textScale': return Number(s.textScale ?? 1);
      case 'showHomeMessage': return s.showHomeMessage !== false;
      case 'homeSistema.ora': return !(s.homeSistema && s.homeSistema.ora === false);
      case 'homeSistema.batteria': return !(s.homeSistema && s.homeSistema.batteria === false);
      case 'homeSistema.rete': return !(s.homeSistema && s.homeSistema.rete === false);
      case 'homeSistema.bluetooth': return !(s.homeSistema && s.homeSistema.bluetooth === false);
      case 'homeSistema.volume': return !(s.homeSistema && s.homeSistema.volume === false);
      case 'menuIcone.icona': return opzioniMenuIcone(s.menuIcone).icona;
      case 'menuIcone.colonne': return opzioniMenuIcone(s.menuIcone).colonne;
      case 'menuIcone.nome': return opzioniMenuIcone(s.menuIcone).nome;
      case 'menuIcone.chiusura': return opzioniMenuIcone(s.menuIcone).chiusura;
      case 'menuIcone.ordineUso': return opzioniMenuIcone(s.menuIcone).ordineUso;
      case 'menuIcone.anteprima': return opzioniMenuIcone(s.menuIcone).anteprima;
      case 'menuIcone.anteprimaMs': return opzioniMenuIcone(s.menuIcone).anteprimaMs;
      case 'tastieraSchermo.disposizione': return opzioniTastiera(s.tastieraSchermo).disposizione;
      case 'tastieraSchermo.tasto': return opzioniTastiera(s.tastieraSchermo).tasto;
      case 'tastieraSchermo.opacita': return opzioniTastiera(s.tastieraSchermo).opacita;
      case 'menuNelloStrato.righeSelezione': return window.SN_CONST.righeSelezione(s.menuNelloStrato && s.menuNelloStrato.righeSelezione);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('theme')) $('theme').value = settings.theme || 'system';
    if (vuole('textScale')) {
      const scale = String(settings.textScale ?? 1);
      const opt = [...$('textScale').options].find((o) => o.value === scale);
      $('textScale').value = opt ? scale : '1';
    }
    if (vuole('showHomeMessage')) $('showHomeMessage').checked = settings.showHomeMessage !== false;
    const sis = settings.homeSistema || {};
    if (vuole('homeSistema.ora')) $('homeSisOra').checked = sis.ora !== false;
    if (vuole('homeSistema.batteria')) $('homeSisBatteria').checked = sis.batteria !== false;
    if (vuole('homeSistema.rete')) $('homeSisRete').checked = sis.rete !== false;
    if (vuole('homeSistema.bluetooth')) $('homeSisBluetooth').checked = sis.bluetooth !== false;
    if (vuole('homeSistema.volume')) $('homeSisVolume').checked = sis.volume !== false;
    const menuIcone = opzioniMenuIcone(settings.menuIcone);
    if (vuole('menuIcone.icona')) $('menuIconeIcona').value = String(menuIcone.icona);
    if (vuole('menuIcone.colonne')) $('menuIconeColonne').value = String(menuIcone.colonne);
    if (vuole('menuIcone.nome')) $('menuIconeNome').value = menuIcone.nome;
    if (vuole('menuIcone.chiusura')) $('menuIconeChiusura').value = menuIcone.chiusura;
    if (vuole('menuIcone.ordineUso')) $('menuIconeOrdineUso').checked = menuIcone.ordineUso;
    if (vuole('menuIcone.anteprima')) $('menuIconeAnteprimaAccesa').checked = menuIcone.anteprima;
    if (vuole('menuIcone.anteprimaMs')) $('menuIconeAnteprima').value = String(menuIcone.anteprimaMs);
    attesaAnteprima();
    const tastiera = opzioniTastiera(settings.tastieraSchermo);
    if (vuole('tastieraSchermo.disposizione')) $('tastieraDisposizione').value = tastiera.disposizione;
    if (vuole('tastieraSchermo.tasto')) $('tastieraTasto').value = String(tastiera.tasto);
    if (vuole('tastieraSchermo.opacita')) $('tastieraOpacita').value = String(tastiera.opacita);
    if (vuole('menuNelloStrato.righeSelezione')) $('menuRigheSelezione').value = String(window.SN_CONST.righeSelezione(settings.menuNelloStrato && settings.menuNelloStrato.righeSelezione));
  }

  // Con l'anteprima spenta la sua attesa non ha effetto: il numero resta, ma non si cambia.
  function attesaAnteprima() { $('menuIconeAnteprima').disabled = !$('menuIconeAnteprimaAccesa').checked; }

  // Azzerati per sbaglio si rimettono dallo stesso tasto, finché la pagina è aperta.
  let usiDiPrima = null;
  async function azzeraUsiIcone() {
    const b = $('menuIconeAzzera');
    b.disabled = true;
    const r = await Promise.resolve(chrome.runtime.sendMessage({ type: MSG.USI_ICONE_AZZERA, ...(usiDiPrima ? { rimetti: usiDiPrima } : {}) })).catch(() => null);
    b.disabled = false;
    $('menuIconeAzzeraHint').textContent = r && r.ok ? 'Fatto' : 'Non ci sono riuscito: riprova';
    if (!r || !r.ok) { flashSaved('menuIconeAzzeraHint'); return; }
    usiDiPrima = !usiDiPrima && Object.keys((r.prima && r.prima.conti) || {}).length ? r.prima : null;
    b.textContent = usiDiPrima ? 'Rimetti i conti di prima' : 'Azzera i conti d\'uso';
    flashSaved('menuIconeAzzeraHint');
  }

  function ascolta() {
    $('textScale').addEventListener('change', () => {
      Bootstrap.applyTextScale(parseFloat($('textScale').value) || 1);
      persist();
    });
    $('showHomeMessage').addEventListener('change', persist);
    for (const id of ['homeSisOra', 'homeSisBatteria', 'homeSisRete', 'homeSisBluetooth', 'homeSisVolume']) $(id).addEventListener('change', persist);
    for (const [id, campo] of [['menuIconeIcona', 'icona'], ['menuIconeColonne', 'colonne'], ['menuIconeAnteprima', 'anteprimaMs']]) {
      limitiDelCampo(id, window.SN_CONST.MENU_ICONE_LIMITI[campo]);
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => { $(id).value = String(opzioniMenuIcone({ [campo]: $(id).value })[campo]); });
    }
    $('menuIconeNome').addEventListener('change', persist);
    $('menuIconeChiusura').addEventListener('change', persist);
    $('menuIconeOrdineUso').addEventListener('change', persist);
    $('menuIconeAnteprimaAccesa').addEventListener('change', () => { attesaAnteprima(); persist(); });
    $('menuIconeAzzera').addEventListener('click', azzeraUsiIcone);
    limitiDelCampo('menuRigheSelezione', window.SN_CONST.RIGHE_SELEZIONE_LIMITI);
    $('menuRigheSelezione').addEventListener('change', persist);
    $('menuRigheSelezione').addEventListener('blur', () => { $('menuRigheSelezione').value = String(window.SN_CONST.righeSelezione($('menuRigheSelezione').value)); });
    const T = window.SN_TASTIERA_SCHERMO;
    for (const [id, campo, limiti] of [['tastieraTasto', 'tasto', T.TASTO], ['tastieraOpacita', 'opacita', T.OPACITA]]) {
      limitiDelCampo(id, [limiti.min, limiti.max]);
      $(id).addEventListener('change', persist);
      $(id).addEventListener('blur', () => { $(id).value = String(opzioniTastiera({ [campo]: $(id).value })[campo]); });
    }
    $('tastieraDisposizione').addEventListener('change', persist);
  }

  window.SN_PREF_ASPETTO = {
    init(deps) { ({ $, MSG, persist, flashSaved, limitiDelCampo } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
