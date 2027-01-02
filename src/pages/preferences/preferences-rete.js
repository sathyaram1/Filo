// Preferenze → il cambio automatico della rete Wi-Fi (#4309): l'interruttore in alto, in Avanzate i tempi e lo storico.
// Le reti escluse le disegna preferences-dispositivi.js. Dove il computer non dà le reti in vista resta solo lo storico.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let persist = null;
  let aiuti = null;

  const R = window.SN_RETE_MIGLIORE;
  const IDS = { 'reteMigliore.attivo': 'reteDaSola', 'reteMigliore.attesaS': 'reteAttesa', 'reteMigliore.attesaChiamataS': 'reteAttesaChiamata', 'reteMigliore.storico': 'reteStorico' };
  const sua = (k) => k.slice('reteMigliore.'.length);

  // Un numero a metà o fuori scala non si salva com'è: torna nei limiti, e all'uscita il campo mostra quello in uso.
  const secondi = (c, testo) => R.normalizza({ [c]: testo.trim() === '' ? null : Math.round(Number(testo)) })[c];
  function valoreDelCampo(k) {
    switch (k) {
      case 'reteMigliore.attivo': return $('reteDaSola').checked;
      case 'reteMigliore.storico': return $('reteStorico').checked;
      case 'reteMigliore.attesaS': return secondi('attesaS', $('reteAttesa').value);
      case 'reteMigliore.attesaChiamataS': return secondi('attesaChiamataS', $('reteAttesaChiamata').value);
      default: return undefined;
    }
  }
  function valoreSalvato(s, k) {
    return IDS[k] ? R.normalizza(s.reteMigliore)[sua(k)] : undefined;
  }
  function riempi(settings, vuole) {
    const c = R.normalizza(settings.reteMigliore);
    for (const [k, id] of Object.entries(IDS)) {
      if (!vuole(k)) continue;
      if ($(id).type === 'checkbox') $(id).checked = c[sua(k)]; else $(id).value = String(c[sua(k)]);
    }
  }

  const manda = (richiesta) => chrome.runtime.sendMessage({ type: MSG.SISTEMA_COMANDA, richiesta: { cosa: 'wifi', ...richiesta } }).catch(() => null);

  // Il tasto stesso diventa «Annulla», sotto lo stesso puntatore, finché la pagina resta aperta.
  let daAnnullare = null;
  async function premuto() {
    const tasto = $('reteCancella');
    const esito = $('reteCancellaEsito');
    tasto.disabled = true;
    const r = await manda(daAnnullare ? { rimettiStorico: daAnnullare } : { cancellaStorico: true });
    tasto.disabled = false;
    if (!r || !r.ok) { esito.textContent = 'Non è riuscito, riprova.'; return; }
    const rimesso = !!daAnnullare;
    daAnnullare = rimesso ? null : r.annulla || null;
    tasto.textContent = daAnnullare ? 'Annulla' : 'Cancella tutto lo storico';
    esito.textContent = rimesso ? 'Rimesso.' : daAnnullare ? 'Cancellato.' : 'Non c’è ancora niente da cancellare.';
  }

  // Cosa può fare Filo su questo computer. → true se su Windows manca ancora il permesso.
  async function guardaPermesso() {
    const r = await chrome.runtime.sendMessage({ type: MSG.RETE_DA_SOLA }).catch(() => null);
    if (!r || !r.ok) return false;
    for (const el of document.querySelectorAll('[data-rete-da-sola]')) el.hidden = !r.possibile;
    $('retePermesso').hidden = !r.daPermettere;
    return r.daPermettere === true;
  }
  // La prima lettura fa chiedere il permesso a Windows; se l'ha già negato non chiede più, e si concede da lui.
  async function permetti() {
    const tasto = $('retePermetti');
    tasto.disabled = true;
    await manda({ elenca: true });
    if (await guardaPermesso()) {
      $('retePermessoFrase').textContent = 'In Windows accendi «Servizi di localizzazione» e «Consenti alle app desktop di accedere alla posizione», poi torna qui.';
      chrome.runtime.sendMessage({ type: MSG.SISTEMA_APRI_IMPOSTAZIONI, chiave: 'win-posizione' }).catch(() => {});
    }
    tasto.disabled = false;
  }

  function ascolta() {
    $('retePermetti').addEventListener('click', permetti);
    window.addEventListener('focus', () => { if (!$('retePermesso').hidden) guardaPermesso(); });
    for (const k of ['reteMigliore.attivo', 'reteMigliore.storico']) $(IDS[k]).addEventListener('change', persist);
    aiuti.salvaERiscrivi(['reteAttesa', 'reteAttesaChiamata']);
    $('reteCancella').addEventListener('click', premuto);
  }

  window.SN_PREF_RETE = {
    init(deps) {
      aiuti = deps;
      ({ $, MSG, persist } = deps);
      deps.limitiDelCampo('reteAttesa', R.LIMITI.attesaS);
      deps.limitiDelCampo('reteAttesaChiamata', R.LIMITI.attesaChiamataS);
      chrome.runtime.sendMessage({ type: MSG.RETE_DA_SOLA }).then((r) => {
        for (const el of document.querySelectorAll('[data-rete-da-sola]')) el.hidden = !(r && r.ok && r.possibile);
      }).catch(() => {});
    },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
