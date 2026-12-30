// Pagina Sicurezza, le eccezioni per sito (#1813): nascono dal tasto destro e dalla chat; qui si rivedono e si tolgono,
// sotto l'interruttore che scavalcano. Si carica prima di security.js, che la chiama al caricamento e a ogni cambio.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const I18n = window.SN_I18N;
  const leggibile = window.SN_NOMI_SITO.leggibile;
  const $ = (id) => document.getElementById(id);

  // `percorso`: dove stanno dentro `security`.
  const ECCEZIONI = [
    { id: 'sec-popup-consentiti', chiave: 'options_security_popup_consentiti', percorso: ['popupConsentiti'], testo: (x) => leggibile(x) },
    { id: 'sec-adblock-eccezioni', chiave: 'options_security_adblock_eccezioni', percorso: ['adblock', 'eccezioni'], testo: (x) => leggibile(x) },
    { id: 'sec-riquadri-nascosti', chiave: 'options_security_riquadri_nascosti', percorso: ['riquadriNascosti'], testo: (x) => window.SN_RIQUADRI_NASCOSTI.leggibile(x) },
  ];
  const mostrate = {};
  const eccezioniDi = (sec, e) => {
    const v = e.percorso.reduce((o, k) => (o && typeof o === 'object' ? o[k] : undefined), sec);
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [];
  };

  function titoli() {
    for (const e of ECCEZIONI) {
      $(`${e.id}-title`).textContent = I18n.t(`${e.chiave}_title`);
      $(`${e.id}-desc`).textContent = I18n.t(`${e.chiave}_desc`);
    }
  }

  function render(sec, { soloCambiate = false } = {}) {
    for (const e of ECCEZIONI) {
      const v = eccezioniDi(sec || {}, e);
      if (soloCambiate && (mostrate[e.id] || []).join('\n') === v.join('\n')) continue;
      mostrate[e.id] = v;
      disegna(e);
    }
  }

  function disegna(e) {
    const voci = mostrate[e.id] || [];
    const list = $(`${e.id}-list`);
    list.innerHTML = '';
    $(e.id).hidden = !voci.length;
    for (const x of voci) {
      const li = document.createElement('li');
      const span = document.createElement('span');
      span.className = 'sn-sec-eccezione-testo';
      span.textContent = e.testo(x);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sn-btn-secondary';
      btn.textContent = I18n.t('options_security_eccezione_togli');
      btn.addEventListener('click', () => togli(e, x));
      li.appendChild(span);
      li.appendChild(btn);
      list.appendChild(li);
    }
  }

  function togli(e, x) {
    const nuovo = (mostrate[e.id] || []).filter((y) => y !== x);
    mostrate[e.id] = nuovo;
    disegna(e);
    const security = {};
    e.percorso.reduce((o, k, i) => (o[k] = i === e.percorso.length - 1 ? nuovo : {}), security);
    Promise.resolve(chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { security } })).catch(() => {});
  }

  window.SN_SEC_ECCEZIONI = { titoli, render };
})();
