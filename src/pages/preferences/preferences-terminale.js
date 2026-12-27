// Preferenze → il terminale: acceso o no, con quale shell, e gli autori di cui si fida (#1313).
// Gli aiuti (`$`, crocette, `persist`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let flashSaved = null;
  let persist = null;

  function shellDiWindows() {
    try { return (window.filo?.sistema || 'win32') === 'win32'; } catch (_) { return true; }
  }

  // PowerShell e cmd esistono solo su Windows. Fuori da lì il comando parte
  // comunque (il main ricade su /bin/sh — vedi src/main/services/terminal.js),
  // ma offrire tre shell di Windows a chi sta su un Mac è un menu che mente:
  // qui si mostrano quelle vere. Il valore salvato di una macchina Windows
  // (es. "powershell") si legge come "la shell di sistema".
  function preparaShell() {
    if (shellDiWindows()) return;
    const sel = $('terminalShell');
    sel.innerHTML = '';
    for (const [value, label] of [['sh', 'Shell di sistema (sh)'], ['bash', 'Bash']]) {
      const o = document.createElement('option');
      o.value = value; o.textContent = label;
      sel.appendChild(o);
    }
  }

  // ── Gli autori fidati del terminale (#1313) ──────────────────────────────
  // La fiducia nasce solo confermando un comando con la parola; qui si vede tutta e si toglie voce per voce.
  async function disegnaFidati() {
    const blocco = $('terminaleFidatiBlocco');
    const box = $('terminaleFidati');
    if (!blocco || !box) return;
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.TERMINALE_FIDATI }); } catch (_) { r = null; }
    const fidati = r && r.ok && Array.isArray(r.fidati) ? r.fidati : [];
    blocco.hidden = !fidati.length;
    const testo = new Map(fidati.map((f) => [f.autore, f.file ? `Il file ${f.file}` : f.autore]));
    righeConCrocetta(box, fidati.map((f) => f.autore), {
      vuoto: '',
      chiave: 'autore',
      testo: (a) => testo.get(a) || a,
      titolo: 'Non fidarti più',
      aria: (t) => `Non fidarti più di ${t}`,
      togli: async (a) => {
        try { await chrome.runtime.sendMessage({ type: MSG.TERMINALE_TOGLI_FIDATO, autore: a }); } catch (_) {}
        await disegnaFidati();
        flashSaved('terminaleFidatiHint');
      },
    });
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'terminal.enabled': return $('terminalEnabled').checked;
      case 'terminal.shell': return $('terminalShell').value;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'terminal.enabled': return !!(s.terminal && s.terminal.enabled === true);
      case 'terminal.shell': return (s.terminal && s.terminal.shell) || '';
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    const terminal = settings.terminal || {};
    if (vuole('terminal.enabled')) $('terminalEnabled').checked = terminal.enabled === true;
    if (vuole('terminal.shell')) {
      const sel = $('terminalShell');
      const suWindows = shellDiWindows();
      const salvata = terminal.shell || (suWindows ? 'powershell' : 'sh');
      const predefinita = suWindows ? 'powershell' : 'sh';
      const shellOpt = [...sel.options].find((o) => o.value === salvata);
      sel.value = shellOpt ? salvata : predefinita;
    }
  }

  function ascolta() {
    $('terminalEnabled').addEventListener('change', persist);
    $('terminalShell').addEventListener('change', persist);
  }

  window.SN_PREF_TERMINALE = {
    init(deps) { ({ $, MSG, righeConCrocetta, flashSaved, persist } = deps); },
    shellDiWindows, preparaShell, disegnaFidati, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
