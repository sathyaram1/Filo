// Preferenze → lo stile con cui Filo risponde: i preset, il testo libero e il suo tetto (#592).
// Gli aiuti (`$`, `cifre`, `caselle`, `persist`) li passa preferences.js.
(function () {
  'use strict';

  const { AGENT_STYLE_PRESETS, AGENT_STYLE_MAX, agentStyleLength, testoLeggibile } = window.SN_CONST;

  const CUSTOM_KEY = '__custom__';

  let $ = null;
  let cifre = null;
  let caselle = null;
  let persist = null;

  // Lo stile come si salva e come arriva al modello: quello che si legge nel
  // riquadro (#592).
  function currentStyleText() {
    return testoLeggibile($('agentStyleText').value);
  }

  // Il conto compare solo vicino al tetto; oltre, il testo resta nel campo ma
  // non si salva finché non lo si accorcia. Torna se il testo è salvabile.
  function syncStyleNote() {
    const n = agentStyleLength(currentStyleText());
    const over = n > AGENT_STYLE_MAX;
    const note = $('agentStyleNote');
    note.hidden = !over && n < AGENT_STYLE_MAX * 0.8;
    note.classList.toggle('agent-style-over', over);
    $('agentStyleText').classList.toggle('agent-style-over', over);
    note.textContent = over
      ? `Troppo lungo: ${cifre(n)} caratteri, il massimo è ${cifre(AGENT_STYLE_MAX)}. Non lo salvo finché non lo accorci.`
      : `${cifre(n)} / ${cifre(AGENT_STYLE_MAX)}`;
    mostraTuttoLoStile();
    return !over;
  }

  // Lo stile entra in ogni conversazione: il riquadro cresce col testo, così
  // niente resta sotto il bordo, nemmeno dopo righe che a schermo sono bianche (#592).
  function mostraTuttoLoStile() {
    const el = $('agentStyleText');
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + el.offsetHeight - el.clientHeight}px`;
  }

  function syncPresetSelect() {
    const text = currentStyleText().trim();
    const match = AGENT_STYLE_PRESETS.find((p) => p.text.trim() === text);
    $('agentStylePreset').value = match ? match.key : CUSTOM_KEY;
  }

  function buildPresetOptions() {
    const sel = $('agentStylePreset');
    sel.innerHTML = '';
    for (const p of AGENT_STYLE_PRESETS) {
      const o = document.createElement('option');
      o.value = p.key;
      o.textContent = p.label;
      sel.appendChild(o);
    }
    const custom = document.createElement('option');
    custom.value = CUSTOM_KEY;
    custom.textContent = 'Personalizzato';
    sel.appendChild(custom);
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'agentStyle': return currentStyleText();
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'agentStyle': return String(s.agentStyle || '').trim();
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('agentStyle')) {
      $('agentStyleText').value = settings.agentStyle || '';
      syncPresetSelect();
      syncStyleNote();
    }
  }

  function ascolta() {
    // Scrivere a mano riallinea la select su «Personalizzato».
    $('agentStylePreset').addEventListener('change', () => {
      const key = $('agentStylePreset').value;
      if (key !== CUSTOM_KEY) {
        const preset = AGENT_STYLE_PRESETS.find((p) => p.key === key);
        $('agentStyleText').value = preset ? preset.text : '';
        syncStyleNote();
      } else {
        $('agentStyleText').focus();
      }
      persist();
    });
    $('agentStyleText').addEventListener('input', (e) => {
      syncPresetSelect();
      if (syncStyleNote()) caselle.cambiato('pref', e);
    });
    // Uscendo dal campo si vede quello che è stato salvato, non un testo con
    // dentro caratteri invisibili o righe vuote in più (gli spazi ai bordi no).
    $('agentStyleText').addEventListener('change', () => {
      const leggibile = currentStyleText();
      if ($('agentStyleText').value.trim() !== leggibile) $('agentStyleText').value = leggibile;
      mostraTuttoLoStile();
    });
    window.addEventListener('resize', mostraTuttoLoStile);
  }

  window.SN_PREF_STILE = {
    init(deps) { ({ $, cifre, caselle, persist } = deps); },
    buildPresetOptions, syncStyleNote, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
