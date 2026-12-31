// Preferenze → l'intervista di benvenuto: rifarla, rileggere quelle conservate, toglierle una per una (#524, #1297).
// Gli aiuti (`$`, `cifre`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let cifre = null;
  let flashSaved = null;

  // Rilancio dell'intervista (#524): azzera spunte e conversazione, ma non tocca memoria né
  // impostazioni già applicate — rifarla non è disfare quello che Filo ha imparato.
  async function restartOnboarding() {
    const r = await chrome.runtime.sendMessage({ type: MSG.FILO_RESTART_ONBOARDING });
    if (!r || !r.ok) return;
    flashSaved('onboardingHint');
    renderOnboardingArchive(r.onboarding);
    // Il segno lega l'intervista a questa scheda: le altre home restano il filo (#1297).
    chrome.runtime.sendMessage({ type: MSG.OPEN_URL, url: 'filo://newtab/?accoglienza=1' });
  }

  function onboardingWhen(conv) {
    const iso = conv.startedAt || conv.closedAt;
    if (!iso) return 'Intervista di benvenuto';
    try {
      return new Date(iso).toLocaleString('it-IT', {
        day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
      });
    } catch (_) { return 'Intervista di benvenuto'; }
  }

  // «Conservata» senza un posto dove rileggerla non vuol dire niente: la prima intervista è
  // la prima cosa che l'utente ha raccontato di sé.
  function renderOnboardingArchive(state) {
    const box = $('onboardingArchive');
    if (!box) return;
    const O = window.SN_ONBOARDING;
    const list = O ? O.conversations(state) : [];
    box.innerHTML = '';
    box.hidden = list.length === 0;
    if (!list.length) return;
    list.forEach((conv, i) => {
      const det = document.createElement('details');
      det.className = 'onb-conv';
      const sum = document.createElement('summary');
      const when = document.createElement('span');
      when.className = 'onb-conv-when';
      when.textContent = onboardingWhen(conv);
      const meta = document.createElement('span');
      meta.className = 'onb-conv-turns';
      const scambi = conv.thread.filter((m) => m.role === 'user').length;
      meta.textContent = conv.current && !state.done
        ? 'in corso'
        : `${cifre(scambi)} ${scambi === 1 ? 'risposta tua' : 'tue risposte'}`;
      sum.appendChild(when);
      sum.appendChild(meta);
      // Quello che Filo conserva si toglie da qui, una per una (#1297); quella ancora aperta si chiude dalla home.
      if (!(conv.current && !state.done)) {
        const via = document.createElement('button');
        via.type = 'button';
        via.className = 'mem-via onb-via';
        via.textContent = '×';
        via.title = 'Togli';
        via.setAttribute('aria-label', `Togli l’intervista del ${onboardingWhen(conv)}`);
        via.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          togliIntervista(via, O.chiaveConversazione(conv));
        });
        sum.appendChild(via);
      }
      det.appendChild(sum);
      const lines = document.createElement('div');
      lines.className = 'onb-lines';
      for (const m of conv.thread) {
        const row = document.createElement('div');
        row.className = 'onb-line';
        const who = document.createElement('span');
        who.className = 'onb-who';
        who.textContent = m.role === 'filo' ? 'Filo' : 'Tu';
        const what = document.createElement('span');
        what.className = 'onb-what';
        what.textContent = m.text;
        row.appendChild(who);
        row.appendChild(what);
        lines.appendChild(row);
      }
      det.appendChild(lines);
      if (i === 0) det.open = true;
      box.appendChild(det);
    });
  }

  async function togliIntervista(btn, chiave) {
    btn.disabled = true;
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.FILO_ONBOARDING_TOGLI, chiave }); } catch (_) { r = null; }
    if (r && r.ok && r.onboarding) renderOnboardingArchive(r.onboarding);
    else btn.disabled = false;
  }

  async function loadOnboardingArchive() {
    try {
      const r = await chrome.runtime.sendMessage({ type: MSG.FILO_GET_ONBOARDING, peek: true });
      if (r?.ok && r.onboarding) renderOnboardingArchive(r.onboarding);
    } catch (_) {}
  }

  function ascolta() {
    const onbBtn = $('restartOnboarding');
    if (onbBtn) onbBtn.addEventListener('click', restartOnboarding);
    loadOnboardingArchive();
  }

  window.SN_PREF_INTERVISTA = {
    init(deps) { ({ $, MSG, cifre, flashSaved } = deps); },
    renderOnboardingArchive, ascolta,
  };
})();
