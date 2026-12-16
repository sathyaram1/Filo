// Pagina Sicurezza, «Acquisti nei siti» (#1817.1): il tetto per acquisto e i siti dove hai già comprato con Filo, gli
// stessi che la chat cambia (src/shared/preferences.js). Il tetto lo fa valere il motore: qui si legge e si scrive.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const Storage = window.SN_STORAGE;
  const leggibile = window.SN_NOMI_SITO.leggibile;
  const $ = (id) => document.getElementById(id);
  const tettoValido = window.SN_AGIRE_PAGINA.tettoValido;
  let venditori = [];
  let pausa = null;

  const tettoDi = (s) => { const n = Number(s && s.acquistiPagina && s.acquistiPagina.tettoPerAcquisto); return n > 0 ? n : 0; };

  function spiegaTetto() {
    const n = parseFloat($('sec-tetto-acquisto').value);
    $('sec-tetto-acquisto-desc').textContent = I18n.t(n > 0 ? 'security_tetto_acquisto_on' : 'security_tetto_acquisto_off');
  }

  function avviso() {
    const hint = $('savedHint');
    if (!hint) return;
    hint.textContent = I18n.t('options_saved');
    hint.classList.add('sn-show');
    hint._avviso = window.SN_AVVISI.aTempo(hint, 1500, () => hint.classList.remove('sn-show'));
  }

  async function salvaTetto() {
    clearTimeout(pausa);
    const v = $('sec-tetto-acquisto').value.trim();
    const n = v === '' ? 0 : Number(v);
    // Una cifra storta non si salva: resta quella di prima, e la casella la rimette.
    if (!Number.isFinite(n) || n < 0) return;
    const tetto = Math.min(TETTO_MAX, n);
    try {
      await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { acquistiPagina: { tettoPerAcquisto: tetto } } });
      avviso();
    } catch (_) {}
  }

  function disegnaVenditori() {
    const list = $('sec-venditori-list');
    list.innerHTML = '';
    $('sec-venditori').hidden = !venditori.length;
    for (const sito of venditori) {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.className = 'sn-sec-eccezione-testo';
      span.textContent = leggibile(sito);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn-secondary';
      btn.textContent = I18n.t('options_security_eccezione_togli');
      btn.addEventListener('click', () => togli(sito));
      li.append(span, btn);
      list.append(li);
    }
  }

  async function togli(sito) {
    venditori = venditori.filter((x) => x !== sito);
    disegnaVenditori();
    try {
      await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { acquistiPagina: { venditori } } });
      avviso();
    } catch (_) {}
  }

  // Una pagina aperta segue quello che cambia altrove (un acquisto, la chat); la casella che si sta scrivendo no.
  function mostra(s, { forza = false } = {}) {
    const a = (s && s.acquistiPagina) || {};
    const lista = Array.isArray(a.venditori) ? a.venditori.filter((x) => typeof x === 'string' && x) : [];
    if (lista.join('\n') !== venditori.join('\n')) { venditori = lista; disegnaVenditori(); }
    const casella = $('sec-tetto-acquisto');
    if (forza || (document.activeElement !== casella && Number(casella.value || 0) !== tettoDi(s))) {
      casella.value = String(tettoDi(s));
      spiegaTetto();
    }
  }

  document.addEventListener('DOMContentLoaded', async () => {
    $('sec-acquisti-title').textContent = I18n.t('security_acquisti_title');
    $('sec-tetto-acquisto-label').textContent = I18n.t('security_tetto_acquisto');
    $('sec-venditori-title').textContent = I18n.t('security_venditori_title');
    const casella = $('sec-tetto-acquisto');
    casella.addEventListener('input', () => { spiegaTetto(); clearTimeout(pausa); pausa = setTimeout(salvaTetto, window.SN_CASELLE.PAUSA_LUNGA_MS); });
    casella.addEventListener('change', salvaTetto);
    chrome.runtime.onMessage.addListener((msg) => { if (msg && msg.type === MSG.SETTINGS_UPDATED && msg.settings) mostra(msg.settings); });
    try { mostra(await Storage.getSettings(), { forza: true }); } catch (_) {}
  });
})();
