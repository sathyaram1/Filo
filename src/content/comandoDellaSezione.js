// «L'utente può aprire questa sezione nascosta?»: serve la prova di un comando che la apra. La chiede extractContext.js
// per i componenti chiusi (#1290.5); quale elemento si vede lo dice chi chiama. Regole: tests/unit/comandoDellaSezione.test.mjs.

(function (global) {
  'use strict';

  const COMANDO = 'button, summary, label, [role="button"], [role="tab"], [aria-expanded], a:not([href]), a[href="#"], '
    + 'input[type="button"], input[type="checkbox"], input[type="radio"]';
  // Le sezioni che si dichiarano da aprire da sé: la scheda di un riquadro a schede, e quella che apre il «trova» del browser.
  const DICHIARATA = '[role="tabpanel"], [hidden="until-found"]';
  const MUTI = new Set(['SCRIPT', 'STYLE', 'LINK', 'TEMPLATE', 'BR', 'HR']);
  const MAX_SALITE = 16;

  const testoDi = (el) => String(el.textContent || '').replace(/\s+/g, ' ').trim();

  function accanto(el, verso) {
    let v = el[verso];
    while (v && MUTI.has(v.tagName)) v = v[verso];
    return v;
  }

  // Il vicino è un comando se lo è lui, o se il suo testo è tutto di un comando (il titolo di una fisarmonica). Una riga
  // di testo o una barra con dentro un pulsante qualunque no: accanto a uno spazio pubblicitario c'è sempre.
  function eUnComando(v, siVede) {
    if (!v || !siVede(v)) return false;
    if (v.matches(COMANDO)) return true;
    if (v.querySelector('[aria-expanded]')) return true;
    const c = v.querySelector(COMANDO);
    if (c && testoDi(c) === testoDi(v)) return true;
    // Un titolo reso cliccabile da uno script, che da qui non si vede: resta il puntatore. Con un link vero dentro è una
    // scheda che porta altrove.
    return v.tagName !== 'A' && !v.querySelector('a[href]') && getComputedStyle(v).cursor === 'pointer';
  }

  function chiamataPerNome(radice, id, siVede) {
    const q = CSS.escape(id);
    const chi = radice.querySelectorAll(`[aria-controls~="${q}"], [popovertarget="${q}"], [commandfor="${q}"], `
      + `a[href="#${q}"], [data-target="#${q}"], [data-bs-target="#${q}"]`);
    return [...chi].some(siVede);
  }

  // `siVede(el)`: l'utente vede l'elemento. Un comando che non si vede (la X dentro un banner chiuso) non apre niente.
  function siApre(sezione, siVede) {
    let s = sezione;
    for (let i = 0; s && i < MAX_SALITE; i++) {
      if (s.matches(DICHIARATA)) return true;
      if (s.id && chiamataPerNome(s.getRootNode(), s.id, siVede)) return true;
      if (eUnComando(accanto(s, 'previousElementSibling'), siVede)) return true;
      // «Mostra altro» sta spesso sotto quel che apre. Se dopo di lui c'è un'altra sezione chiusa, apre quella.
      const sotto = accanto(s, 'nextElementSibling');
      const seguente = sotto && accanto(sotto, 'nextElementSibling');
      if (eUnComando(sotto, siVede) && !(seguente && !siVede(seguente))) return true;
      // Un involucro attorno alla sola sezione è la sezione: il comando sta accanto a lui.
      const su = s.parentElement;
      if (!su || su === su.ownerDocument.body || su.children.length !== 1) return false;
      s = su;
    }
    return false;
  }

  global.SN_COMANDO_SEZIONE = { siApre };
})(typeof globalThis !== 'undefined' ? globalThis : self);
