// Preferenze → «In prova» (#3073): una riga per prova aperta di src/shared/prove.js, con la domanda e una copia del
// comando che l'impostazione ha in Avanzate. La copia pilota l'originale: un solo cammino di salvataggio, e le due
// pagine non si scollano. Senza prove aperte la sezione non c'è. Prove: tests/in-prova.spec.mjs.
(function () {
  'use strict';

  const righe = new Map();

  const valoreDi = (el) => (el.type === 'checkbox' ? el.checked : el.value);
  function scrivi(el, v) {
    if (el.type === 'checkbox') el.checked = !!v;
    else el.value = v;
  }

  // Il comando di Avanzate che la prova ripete: senza (la pagina non l'ha più), la riga non può funzionare e non compare.
  const originaleDi = (p) => (p && p.controllo ? document.getElementById(p.controllo) : null);

  function riga(p, orig) {
    const div = document.createElement('div');
    div.className = 'prova-riga';
    div.dataset.prova = p.id;
    div.title = window.SN_PROVE.spiegazione(p);
    const domanda = document.createElement('span');
    domanda.className = 'prova-domanda';
    domanda.textContent = p.domanda;
    const copia = orig.cloneNode(true);
    copia.removeAttribute('id');
    copia.removeAttribute('style');
    // Il segno della tendina disegnata da Filo viene con la copia, la tendina no: senza toglierlo resterebbe quella di sistema.
    delete copia.dataset.snEnhanced;
    copia.setAttribute('aria-label', p.domanda);
    scrivi(copia, valoreDi(orig));
    // Lo stesso input e change che farebbe l'utente sull'originale: lo segna toccato e lo salva come sempre.
    copia.addEventListener('change', () => {
      scrivi(orig, valoreDi(copia));
      orig.dispatchEvent(new Event('input', { bubbles: true }));
      orig.dispatchEvent(new Event('change', { bubbles: true }));
    });
    const segui = () => scrivi(copia, valoreDi(orig));
    orig.addEventListener('input', segui);
    orig.addEventListener('change', segui);
    div.append(domanda, copia);
    righe.set(div, { prova: p, orig, copia, segui });
    return div;
  }

  function disegna(elenco = window.SN_PROVE ? window.SN_PROVE.aperte() : []) {
    const sezione = document.getElementById('sec-in-prova');
    const lista = document.getElementById('proveAperte');
    if (!sezione || !lista) return;
    for (const r of righe.values()) {
      r.orig.removeEventListener('input', r.segui);
      r.orig.removeEventListener('change', r.segui);
    }
    righe.clear();
    lista.textContent = '';
    for (const p of elenco) {
      const orig = originaleDi(p);
      if (orig) lista.append(riga(p, orig));
    }
    sezione.hidden = righe.size === 0;
  }

  // Dopo che la pagina ha riscritto i comandi da impostazioni lette o cambiate altrove (senza eventi).
  function aggiorna() {
    for (const [div, r] of righe) {
      r.segui();
      div.title = window.SN_PROVE.spiegazione(r.prova);
    }
  }

  function vaiAllImpostazione(orig) {
    orig.scrollIntoView({ block: 'center' });
    try { orig.focus({ preventScroll: true }); } catch (_) {}
    orig.classList.remove('prova-cercata');
    void orig.offsetWidth;
    orig.classList.add('prova-cercata');
    window.SN_AVVISI.aTempo(orig, 1600, () => orig.classList.remove('prova-cercata'));
  }

  // Il tasto destro su una riga: spiega la prova e porta all'impostazione in Avanzate; le altre voci sono quelle
  // dell'impostazione stessa (Torna alla partenza, Chiedi a Filo), con la sua spiegazione al posto di «Spiega cosa fa».
  function vociMenu(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const label = el && el.closest ? el.closest('.prova-riga') : null;
    const r = label ? righe.get(label) : null;
    if (!r) return [];
    const I = window.SN_ICONS || {};
    const icona = (n) => (typeof I[n] === 'function' ? I[n](16) : '');
    const M = window.SN_MENU_IMPOSTAZIONI;
    const S = window.SN_SIDEBAR;
    const base = M && typeof M.vociMenu === 'function' ? M.vociMenu(r.orig) : [];
    const voci = [];
    for (const v of base) {
      if (v.label !== 'Spiega cosa fa') { voci.push({ ...v, elemento: label }); continue; }
      voci.push({
        type: 'item', icon: icona('question'), label: 'Spiega la prova', elemento: label,
        onClick: () => S.chiediDaPagina(`Cos'è la prova «${r.prova.domanda}»? ${window.SN_PROVE.spiegazione(r.prova)}`, { invia: true }),
      });
    }
    voci.unshift({ type: 'item', icon: icona('sliders'), label: 'Vai all\'impostazione', elemento: label, onClick: () => vaiAllImpostazione(r.orig) });
    return voci;
  }

  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  if (!window.SN_VOCI_PAGINA.includes(vociMenu)) window.SN_VOCI_PAGINA.push(vociMenu);

  window.SN_PREF_IN_PROVA = { disegna, aggiorna, vociMenu };
})();
