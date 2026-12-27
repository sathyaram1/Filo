// Preferenze → le schede: anteprima, Ctrl+Tab (#2376), archivio automatico, riassunto.
// Gli aiuti (`$`, `caselle`, `persist`) li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let caselle = null;
  let persist = null;
  let salvaERiscrivi = null;

  // Clamp dei due campi numerici liberi, usato sia dal salvataggio sia dal riallineamento al
  // blur, così ciò che si vede è sempre ciò che è salvato. idleHours: 1..168 (default 6).
  function clampIdleHours(raw) {
    return Number.isFinite(raw) && raw > 0 ? Math.min(168, raw) : 6;
  }

  // Riallinea il campo al valore realmente salvato e clampato: appena si lascia il campo
  // sparisce il numero fuori scala digitato e compare quello in uso.
  function canonAutoArchiveIdle() {
    const input = $('autoArchiveIdleHours');
    if (!input) return;
    input.value = String(clampIdleHours(parseInt(input.value, 10)));
  }

  function misuraAnteprima(v) {
    return ['piccola', 'media', 'grande'].includes(v) ? v : 'media';
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'tabPreview.enabled': return $('tabPreviewEnabled').checked;
      case 'tabPreview.size': return misuraAnteprima($('tabPreviewSize').value);
      case 'tabPreview.ritardoMs': return window.SN_CONST.ritardoAnteprimaSchede({ ritardoMs: $('tabPreviewRitardo').value });
      case 'ctrlTab.modo': return window.SN_CONST.ctrlTab({ modo: $('ctrlTabModo').value }).modo;
      case 'ctrlTab.elencoMs': return window.SN_CONST.ctrlTab({ elencoMs: $('ctrlTabElenco').value }).elencoMs;
      case 'schedeFerme.attivo': return $('schedeFermeAttivo').checked;
      case 'schedeFerme.minuti': return window.SN_CONST.schedeFerme({ minuti: $('schedeFermeMinuti').value }).minuti;
      case 'processoPronto.attivo': return $('processoProntoAttivo').checked;
      case 'autoArchive.enabled': return $('autoArchiveEnabled').checked;
      case 'autoArchive.idleHours': return clampIdleHours(parseInt($('autoArchiveIdleHours').value, 10));
      case 'autoArchive.onClose': return $('autoArchiveOnClose').checked;
      case 'riassuntoSchede.enabled': return $('riassuntoSchede').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    const aa = s.autoArchive || {};
    switch (k) {
      case 'tabPreview.enabled': return !(s.tabPreview && s.tabPreview.enabled === false);
      case 'tabPreview.size': return misuraAnteprima(s.tabPreview && s.tabPreview.size);
      case 'tabPreview.ritardoMs': return window.SN_CONST.ritardoAnteprimaSchede(s.tabPreview);
      case 'ctrlTab.modo': return window.SN_CONST.ctrlTab(s.ctrlTab).modo;
      case 'ctrlTab.elencoMs': return window.SN_CONST.ctrlTab(s.ctrlTab).elencoMs;
      case 'schedeFerme.attivo': return window.SN_CONST.schedeFerme(s.schedeFerme).attivo;
      case 'schedeFerme.minuti': return window.SN_CONST.schedeFerme(s.schedeFerme).minuti;
      case 'processoPronto.attivo': return (s.processoPronto || {}).attivo !== false;
      case 'autoArchive.enabled': return aa.enabled !== false;
      case 'autoArchive.idleHours': return clampIdleHours(Number(aa.idleHours) > 0 ? Number(aa.idleHours) : 6);
      case 'autoArchive.onClose': return aa.onClose !== false;
      case 'riassuntoSchede.enabled': return !(s.riassuntoSchede && s.riassuntoSchede.enabled === false);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    const tp = settings.tabPreview || {};
    if (vuole('tabPreview.enabled')) $('tabPreviewEnabled').checked = tp.enabled !== false;
    if (vuole('tabPreview.size')) $('tabPreviewSize').value = misuraAnteprima(tp.size);
    if (vuole('tabPreview.ritardoMs')) $('tabPreviewRitardo').value = String(window.SN_CONST.ritardoAnteprimaSchede(tp));
    $('tabPreviewSize').disabled = !$('tabPreviewEnabled').checked;
    const ct = window.SN_CONST.ctrlTab(settings.ctrlTab);
    if (vuole('ctrlTab.modo')) $('ctrlTabModo').value = ct.modo;
    if (vuole('ctrlTab.elencoMs')) $('ctrlTabElenco').value = String(ct.elencoMs);
    const sf = window.SN_CONST.schedeFerme(settings.schedeFerme);
    if (vuole('schedeFerme.attivo')) $('schedeFermeAttivo').checked = sf.attivo;
    if (vuole('schedeFerme.minuti')) $('schedeFermeMinuti').value = String(sf.minuti);
    if (vuole('processoPronto.attivo')) $('processoProntoAttivo').checked = (settings.processoPronto || {}).attivo !== false;

    const aa = settings.autoArchive || {};
    if (vuole('autoArchive.enabled')) $('autoArchiveEnabled').checked = aa.enabled !== false;
    if (vuole('autoArchive.onClose')) $('autoArchiveOnClose').checked = aa.onClose !== false;
    if (vuole('autoArchive.idleHours')) $('autoArchiveIdleHours').value = String(Number(aa.idleHours) > 0 ? Number(aa.idleHours) : 6);
    if (vuole('riassuntoSchede.enabled')) $('riassuntoSchede').checked = !(settings.riassuntoSchede && settings.riassuntoSchede.enabled === false);
  }

  function ascolta() {
    $('tabPreviewEnabled').addEventListener('change', () => {
      $('tabPreviewSize').disabled = !$('tabPreviewEnabled').checked;
      persist();
    });
    $('tabPreviewSize').addEventListener('change', persist);
    // #2376 — il nome del tasto lo dà SN_TASTI: su Mac resta Control, perché Cmd+Tab lì cambia applicazione.
    {
      const T = window.SN_TASTI;
      const tab = T.etichettaSchedaVicina('dopo');
      for (const n of document.querySelectorAll('.titolo-ctrl-tab')) n.textContent = tab;
      const scritte = {
        recenti: 'Torna alla scheda usata prima; tenendo premuto scegli fra le recenti',
        barra: `Passa alla scheda dopo nella barra, come ${T.etichettaSchedaInBarra('dopo')}`,
        spento: 'Non fa niente: il tasto resta ai siti e alle pagine',
      };
      for (const o of $('ctrlTabModo').options) o.textContent = scritte[o.value] || o.value;
    }
    $('ctrlTabModo').addEventListener('change', persist);
    $('schedeFermeAttivo').addEventListener('change', persist);
    $('processoProntoAttivo').addEventListener('change', persist);
    salvaERiscrivi(['tabPreviewRitardo', 'ctrlTabElenco', 'schedeFermeMinuti']);
    $('autoArchiveEnabled').addEventListener('change', persist);
    $('autoArchiveOnClose').addEventListener('change', persist);
    $('autoArchiveIdleHours').addEventListener('change', persist);
    $('autoArchiveIdleHours').addEventListener('input', (e) => caselle.cambiato('pref', e));
    // Al blur riallinea il campo al valore realmente salvato (clampato), così
    // un numero fuori scala non resta a schermo a mentire sul valore in uso.
    $('autoArchiveIdleHours').addEventListener('blur', canonAutoArchiveIdle);
    $('riassuntoSchede').addEventListener('change', persist);
  }

  window.SN_PREF_SCHEDE = {
    init(deps) { ({ $, caselle, persist, salvaERiscrivi } = deps); },
    canonAutoArchiveIdle, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
