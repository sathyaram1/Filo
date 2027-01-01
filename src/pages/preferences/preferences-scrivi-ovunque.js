// Preferenze → la barra che si apre scrivendo fuori da una casella (#4303): interruttore, dove non compare, pausa.
// Una riga tolta resta al suo posto, sbiadita, con «Annulla», finché la pagina non si riapre.
(function () {
  'use strict';

  const O = window.SN_SCRIVI_OVUNQUE;
  let $ = null;
  let MSG = null;
  let flashSaved = null;
  let persist = null;
  let salvaERiscrivi = null;
  let limitiDelCampo = null;

  let salvati = null;
  let righe = []; // [{ voce, tolta }], l'ultima aggiunta in cima

  const di = (s) => O.opzioni(s && s.scriviOvunque);

  function disegna() {
    const box = $('scriviOvunqueSiti');
    if (!righe.length) {
      const p = document.createElement('p');
      p.className = 'sn-muted';
      p.textContent = 'Nessun sito: la barra può comparire ovunque.';
      box.replaceChildren(p);
      return;
    }
    box.replaceChildren(...righe.map((r) => {
      const row = document.createElement('div');
      row.className = `mem-riga${r.tolta ? ' doc-tolta' : ''}`;
      row.dataset.sito = r.voce;
      const t = document.createElement('span');
      t.className = 'mem-testo';
      t.textContent = O.leggibile(r.voce);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = r.tolta ? 'doc-rimetti' : 'mem-via';
      b.textContent = r.tolta ? 'Annulla' : '×';
      b.title = r.tolta ? 'La barra torna a non comparire qui' : 'Fai comparire la barra anche qui';
      if (!r.tolta) b.setAttribute('aria-label', `Fai comparire la barra su ${t.textContent}`);
      b.addEventListener('click', () => cambia(r));
      row.append(t, b);
      return row;
    }));
  }

  // L'elenco cambiato altrove: le righe tolte qui restano dov'erano.
  function daSalvati(siti) {
    if (JSON.stringify(siti) === JSON.stringify(salvati)) return;
    const nuove = siti.map((voce) => ({ voce, tolta: false })).reverse();
    righe.forEach((r, i) => { if (r.tolta && !siti.includes(r.voce)) nuove.splice(Math.min(i, nuove.length), 0, r); });
    salvati = [...siti];
    righe = nuove;
    disegna();
  }

  async function salva() {
    salvati = righe.filter((r) => !r.tolta).map((r) => r.voce).reverse();
    disegna();
    await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: { scriviOvunque: { siti: salvati } } });
    flashSaved('scriviOvunqueHint');
  }

  function cambia(r) {
    r.tolta = !r.tolta;
    return salva();
  }

  function errore(frase) {
    $('scriviOvunqueErrore').textContent = frase;
    $('scriviOvunqueErrore').hidden = !frase;
  }

  function aggiungi() {
    const campo = $('scriviOvunqueNuovo');
    const scritto = campo.value.trim();
    if (!scritto) { errore('Scrivi l\'indirizzo del sito.'); return; }
    const voce = O.daScritto(scritto);
    if (!voce) { errore(`«${scritto.length > 60 ? `${scritto.slice(0, 59)}…` : scritto}» non è l'indirizzo di un sito: scrivilo come figma.com.`); return; }
    const gia = O.cambia(salvati, voce, true) === null;
    if (gia) { errore(`Su ${O.leggibile(voce)} è già spenta.`); return; }
    errore('');
    campo.value = '';
    righe = [{ voce, tolta: false }, ...righe.filter((r) => r.voce !== voce)];
    $('scriviOvunqueSiti').scrollTop = 0;
    salva();
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'scriviOvunque.acceso': return $('scriviOvunqueAcceso').checked;
      case 'scriviOvunque.pausaMs': return O.opzioni({ pausaMs: $('scriviOvunquePausa').value }).pausaMs;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'scriviOvunque.acceso': return di(s).acceso;
      case 'scriviOvunque.pausaMs': return di(s).pausaMs;
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    const o = di(settings);
    if (vuole('scriviOvunque.acceso')) $('scriviOvunqueAcceso').checked = o.acceso;
    if (vuole('scriviOvunque.pausaMs')) $('scriviOvunquePausa').value = String(o.pausaMs);
    $('scriviOvunqueAiuto').hidden = !(settings.featureFlags && settings.featureFlags.help === false);
    daSalvati(o.siti);
  }

  // Il tasto destro su una riga fa quello che fa il suo bottone.
  function vociRiga(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const row = el && el.closest ? el.closest('#scriviOvunqueSiti .mem-riga') : null;
    const r = row ? righe.find((x) => x.voce === row.dataset.sito) : null;
    return r ? [{ type: 'item', label: r.tolta ? 'Annulla' : 'Togli dall\'elenco', onClick: () => cambia(r) }] : [];
  }

  function ascolta() {
    limitiDelCampo('scriviOvunquePausa', O.LIMITI.pausaMs);
    $('scriviOvunqueAcceso').addEventListener('change', persist);
    salvaERiscrivi(['scriviOvunquePausa']);
    $('scriviOvunqueForm').addEventListener('submit', (e) => { e.preventDefault(); aggiungi(); });
    $('scriviOvunqueNuovo').addEventListener('input', () => errore(''));
    window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
    window.SN_VOCI_PAGINA.push(vociRiga);
  }

  window.SN_PREF_SCRIVI_OVUNQUE = {
    init(deps) { ({ $, MSG, flashSaved, persist, salvaERiscrivi, limitiDelCampo } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
