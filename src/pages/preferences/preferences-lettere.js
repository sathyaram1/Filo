// Preferenze → i doppi tocchi: le lettere della home (#2372) e il doppio Ctrl, coi loro tempi.
// Gli aiuti (`$`, crocette, `persist`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let righeConCrocetta = null;
  let flashSaved = null;
  let persist = null;
  let salvaERiscrivi = null;

  // ── Le lettere del doppio tocco nella home (#2372) ───────────────────────
  // Si danno dal tasto destro di un tasto della home, chiedendolo a Filo o da qui; qui si vedono tutte e si tolgono.
  let lettereSalvate = [];
  function disegnaLettere(cfg) {
    const D = window.SN_DOPPIO_TOCCO;
    const box = $('doppioToccoLettere');
    if (!box || !D) return;
    lettereSalvate = D.normalizza(cfg).lettere;
    righeConCrocetta(box, lettereSalvate.map((v) => v.lettera), {
      vuoto: 'Nessuna lettera: di serie il doppio tocco non fa niente.',
      chiave: 'lettera',
      testo: (l) => D.etichetta(lettereSalvate.find((v) => v.lettera === l)),
      titolo: 'Togli la lettera',
      aria: (t) => `Togli ${t}`,
      togli: (l) => salvaLettere(D.togli({ lettere: lettereSalvate }, l).lettere),
    });
    const lista = $('doppioToccoTasti');
    if (lista && !lista.childElementCount && window.SN_CARTE_HOME) {
      const H = window.SN_CARTE_HOME;
      for (const t of H.conLettera()) {
        const o = document.createElement('option');
        o.value = t.titolo;
        lista.appendChild(o);
      }
    }
  }
  async function salvaLettere(lettere) {
    disegnaLettere({ lettere });
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { doppioTocco: { lettere } } });
    flashSaved('doppioToccoHint');
  }
  // Un titolo dell'elenco («Cerca nel filo») vale come il nome del tasto; il resto è un indirizzo.
  async function aggiungiLettera() {
    const D = window.SN_DOPPIO_TOCCO;
    const l = D.lettera($('doppioToccoNuova').value);
    const dove = $('doppioToccoDove').value.trim();
    const H = window.SN_CARTE_HOME;
    const perTitolo = H && H.conLettera().find((t) => t.titolo.toLowerCase() === dove.toLowerCase());
    const r = l && dove ? (perTitolo ? D.assegna({ lettere: lettereSalvate }, l, { tasto: perTitolo.id }) : D.daTesto(`${l} ${dove}`, { doppioTocco: { lettere: lettereSalvate } })) : null;
    if (!r || r.rifiuto) {
      avvisoLettere(!l ? 'Serve una lettera' : !dove ? 'Scrivi cosa apre' : (r && r.rifiuto) || 'Non ho capito cosa apre', 2400);
      return;
    }
    $('doppioToccoNuova').value = '';
    $('doppioToccoDove').value = '';
    await salvaLettere(r.lettere);
    // Ridata a un'altra cosa, la lettera dice cosa apriva: la riga di prima è sparita dall'elenco.
    avvisoLettere(D.conPrima('Salvato', r), r.sostituita ? 6000 : 1200);
  }
  function avvisoLettere(testo, ms) {
    const hint = $('doppioToccoHint');
    if (!hint) return;
    hint.textContent = testo;
    hint.classList.add('sn-show');
    window.SN_AVVISI.aTempo(hint, ms, () => { hint.classList.remove('sn-show'); hint.textContent = 'Salvato'; });
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'doppioTocco.sogliaMs': return window.SN_DOPPIO_TOCCO.sogliaMs($('doppioToccoSoglia').value);
      case 'doppioCtrl.acceso': return $('doppioCtrlAcceso').checked;
      case 'doppioCtrl.sogliaMs': return window.SN_DOPPIO_CTRL.sogliaMs($('doppioCtrlSoglia').value);
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'doppioTocco.sogliaMs': return window.SN_DOPPIO_TOCCO.normalizza(s.doppioTocco).sogliaMs;
      case 'doppioCtrl.acceso': return window.SN_DOPPIO_CTRL.normalizza(s.doppioCtrl).acceso;
      case 'doppioCtrl.sogliaMs': return window.SN_DOPPIO_CTRL.normalizza(s.doppioCtrl).sogliaMs;
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('doppioTocco.sogliaMs')) $('doppioToccoSoglia').value = String(window.SN_DOPPIO_TOCCO.normalizza(settings.doppioTocco).sogliaMs);
    if (vuole('doppioCtrl.acceso')) $('doppioCtrlAcceso').checked = window.SN_DOPPIO_CTRL.normalizza(settings.doppioCtrl).acceso;
    if (vuole('doppioCtrl.sogliaMs')) $('doppioCtrlSoglia').value = String(window.SN_DOPPIO_CTRL.normalizza(settings.doppioCtrl).sogliaMs);
  }

  function disegna(settings) {
    disegnaLettere(settings.doppioTocco);
  }

  function riallinea(settings) {
    if (JSON.stringify(window.SN_DOPPIO_TOCCO.normalizza(settings.doppioTocco).lettere) !== JSON.stringify(lettereSalvate)) disegnaLettere(settings.doppioTocco);
  }

  function ascolta() {
    $('doppioCtrlAcceso').addEventListener('change', persist);
    for (const n of document.querySelectorAll('.tasto-ctrl')) n.textContent = window.SN_TASTI ? window.SN_TASTI.etichetta('Ctrl') : 'Ctrl';
    salvaERiscrivi(['doppioToccoSoglia', 'doppioCtrlSoglia']);
    $('doppioToccoAggiungi').addEventListener('click', () => { aggiungiLettera().catch(() => {}); });
    for (const id of ['doppioToccoNuova', 'doppioToccoDove']) {
      $(id).addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aggiungiLettera().catch(() => {}); } });
    }
  }

  window.SN_PREF_LETTERE = {
    init(deps) { ({ $, MSG, righeConCrocetta, flashSaved, persist, salvaERiscrivi } = deps); },
    disegna, riallinea, valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
