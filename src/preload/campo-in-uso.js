// Dice al main se il cursore sta in un campo che l'utente sta usando (#4023): allora ciò che si batte col puntatore
// sulla fila delle schede resta alla pagina. Uno per riquadro; al main va solo un sì o un no, mai cosa c'è scritto.
'use strict';

if (!globalThis.SN_CAMPO_TESTO) require('../shared/campoTesto.js');

const NON_SCRIVE = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);

function ascolta(win, ipcRenderer, { diFilo = false } = {}) {
  const doc = win.document;
  const sotto = win.top !== win;
  const usati = new WeakSet();
  let gesto = false;
  let detto = false;

  function aFuoco() {
    let a = doc.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }
  function scrivibile(el) {
    if (!el || el === doc.body || el === doc.documentElement) return doc.designMode === 'on';
    if (el.localName === 'input') return !NON_SCRIVE.has(el.type);
    return el.localName === 'textarea' || el.isContentEditable || chiuso(el);
  }
  // Un'ombra chiusa non dice se dentro ha un campo. La tradisce il cursore su un elemento che da solo non può averlo.
  function chiuso(el) {
    return !el.shadowRoot && (el.localName.includes('-') || (el.tabIndex < 0 && !el.hasAttribute('tabindex')));
  }
  function segreto(el) {
    return el.type === 'password' || /password/i.test(el.getAttribute('autocomplete') || '') || chiuso(el);
  }
  function inUso() {
    // Il campo di un riquadro resta il suo attivo anche quando si torna a scrivere fuori.
    if (sotto && !doc.hasFocus()) return false;
    const el = aFuoco();
    if (!scrivibile(el)) return false;
    // In chiaro sopra la pagina una password non ci va mai, nemmeno la prima lettera: nel dubbio resta alla pagina.
    if (el && el !== doc.body && el !== doc.documentElement && segreto(el)) return true;
    // Nelle pagine di Filo il campo prende il cursore da solo dopo ogni clic: conta quello cliccato o scritto.
    return diFilo ? usati.has(el) : gesto;
  }
  function dillo() {
    let ora = false;
    try { ora = inUso(); } catch (_) { ora = true; }
    if (ora === detto) return;
    detto = ora;
    try { ipcRenderer.send('filo:campo-in-uso', { on: ora }); } catch (_) {}
  }
  function usato(e) {
    if (!e.isTrusted) return;
    gesto = true;
    const el = e.type === 'pointerdown' ? (e.composedPath ? e.composedPath()[0] : e.target) : aFuoco();
    const campo = el && el.closest ? (el.closest('input, textarea') || el) : null;
    if (campo) usati.add(globalThis.SN_CAMPO_TESTO.radiceModificabile(campo) || campo);
    dillo();
  }
  for (const t of ['pointerdown', 'input']) win.addEventListener(t, usato, { capture: true, passive: true });
  win.addEventListener('keydown', (e) => { if (e.isTrusted && !gesto) { gesto = true; dillo(); } }, { capture: true, passive: true });
  // Il nuovo attivo si legge a evento finito: durante `focusout` non c'è ancora.
  for (const t of ['focusin', 'focusout']) win.addEventListener(t, () => queueMicrotask(dillo), true);
  for (const t of ['focus', 'blur']) win.addEventListener(t, () => setTimeout(dillo, 0));
  win.addEventListener('pagehide', () => { if (detto) { detto = false; try { ipcRenderer.send('filo:campo-in-uso', { on: false }); } catch (_) {} } });
}

module.exports = { ascolta };
