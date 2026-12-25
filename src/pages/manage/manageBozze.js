// Gestione: la regola unica delle bozze (#2249). Una rilettura dal server non riscrive un campo che chi guarda ha
// cambiato e non ancora salvato, col cursore dentro o no: ogni campo di testo o numero della pagina passa di qui.

(function () {
  'use strict';

  const mostrati = new WeakMap(); // campo → ultimo valore mostrato per vero

  const mostrato = (campo) => (mostrati.has(campo) ? mostrati.get(campo) : campo.defaultValue);
  // `badInput`: «tre» in un campo numerico risponde vuoto, e sembrerebbe non toccato.
  const toccato = (campo) => Boolean(campo.validity && campo.validity.badInput) || campo.value !== mostrato(campo);

  function segna(campo, valore) {
    campo.value = valore;
    mostrati.set(campo, campo.value);
  }

  /** Un valore letto dal server: false se il campo ha una bozza, che resta. Già uguale a ciò che dice il server non è una bozza. */
  function mostra(campo, valore) {
    const illeggibile = Boolean(campo.validity && campo.validity.badInput);
    if (toccato(campo) && (illeggibile || campo.value !== valore)) return false;
    segna(campo, valore);
    return true;
  }

  /** Un salvataggio riuscito: `mandato` è ciò che il campo diceva al clic; riscritto dopo, resta di chi lo scrive. */
  function salvato(campo, mandato, valore) {
    if (campo.value === mandato) segna(campo, valore);
    else mostrati.set(campo, valore);
  }

  window.SN_MANAGE_BOZZE = { mostrato, toccato, segna, mostra, salvato };
})();
