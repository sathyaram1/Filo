// Le righe di una lista lunga della Gestione (#3413): un nodo per voce, riusato da un disegno all'altro e riscritto solo
// dove cambia. Non sa cosa c'è in una riga: glielo dice chi disegna. Pattern:
// patterns/una-lista-che-si-rilegge-da-sola-aggiorna-le-righe-al-loro-posto.md

(function () {
  'use strict';

  /**
   * `subito`: quante righe si riempiono prima di tornare; le altre hanno già il nodo al loro posto e si riempiono a
   * fette. `conservate`: classi messe da altri, che un ridisegno non toglie; `appesi`: selettore dei figli messi da altri.
   */
  function init({ lista, subito = 120, fettaMs = 6, conservate = [], appesi = '' }) {
    let nodi = new Map();
    const voceDelNodo = new WeakMap();
    let coda = [];
    let riempi = null;
    let giro = 0;

    // Un canale e non un timer: in una finestra non in vista i timer in catena scattano una volta al secondo.
    const canale = new MessageChannel();
    canale.port1.onmessage = (e) => { if (e.data === giro) fetta(); };

    function scrivi(r) {
      const { el } = r;
      const d = riempi.descrivi(r.voce);
      const classi = [d.classi].concat(conservate.filter((c) => el.classList.contains(c))).join(' ');
      if (el.className !== classi) el.className = classi;
      if (r.bordo !== d.bordo) { el.style.borderLeftColor = d.bordo; r.bordo = d.bordo; }
      if (r.titolo !== d.titolo) { el.title = d.titolo; r.titolo = d.titolo; }
      if (r.html !== d.html) {
        const altrui = appesi ? Array.from(el.querySelectorAll(`:scope > ${appesi}`)) : [];
        el.innerHTML = d.html;
        el.append(...altrui);
        r.html = d.html;
      }
      if (riempi.prepara) riempi.prepara(el, r.voce);
      r.piena = true;
    }

    function fetta() {
      const fine = performance.now() + fettaMs;
      while (coda.length && performance.now() < fine) scrivi(coda.pop());
      if (coda.length) canale.port2.postMessage(giro);
    }

    function ferma() { coda = []; giro++; }

    /** Riempie adesso anche le righe rimaste indietro. */
    function finisci() { while (coda.length) scrivi(coda.pop()); }

    // Le righe ancora vuote tengono il posto di una riga media di questa lista: senza, la barra si accorcia mentre si
    // riempiono. Si misura prima di metterle in pagina, o si impaginerebbero due volte. Il CSS è `.mg-item:empty`.
    function tieniIlPosto(piene) {
      const media = piene.reduce((s, { el }) => s + el.getBoundingClientRect().height, 0) / piene.length;
      if (media) lista.style.setProperty('--mg-riga-attesa', `${media}px`);
    }

    // Alla prima apertura si aspetta di vederle: subito solo quelle che entrano nella finestra, con margine.
    const adesso = () => (nodi.size ? subito : Math.min(subito, Math.max(30, Math.ceil(innerHeight / 30))));

    function riordina(righe, subito) {
      const volute = new Set(righe.map((r) => r.el));
      const vecchi = Array.from(lista.children);
      const restano = vecchi.some((el) => volute.has(el));
      if (restano) for (const el of vecchi) { if (!volute.has(el)) el.remove(); }
      else lista.textContent = '';
      let qui = lista.firstElementChild;
      const vuote = righe.slice(subito).some((r) => !r.piena);
      for (let i = 0; i < righe.length; i += 1) {
        const { el } = righe[i];
        if (i === subito && vuote) tieniIlPosto(righe.slice(0, subito));
        if (el === qui) { qui = qui.nextElementSibling; continue; }
        // Una riga sola scesa più in basso: si sposta lei, non tutte quelle che la seguivano.
        if (qui && qui.nextElementSibling === el) {
          const scesa = qui;
          qui = el.nextElementSibling;
          scesa.remove();
          continue;
        }
        lista.insertBefore(el, qui);
      }
    }

    /**
     * Porta la lista a queste voci (oggetti con `_id`), in quest'ordine. `descrivi(voce)` → { classi, bordo, titolo,
     * html }; `prepara(nodo, voce)` dopo ogni riscrittura.
     */
    function disegna(voci, modo) {
      ferma();
      riempi = modo;
      const nuovi = new Map();
      const righe = [];
      const indietro = [];
      const ferme = [];
      const prime = adesso();
      let inPiu = nodi.size ? subito : 0;
      voci.forEach((voce, i) => {
        let chiave = String(voce._id);
        while (nuovi.has(chiave)) chiave += '+';
        let r = nodi.get(chiave);
        if (!r) {
          r = { el: document.createElement('div'), voce: null, piena: false };
          r.el.className = 'mg-item';
          r.el.dataset.id = voce._id;
        }
        const cambiata = !r.piena || r.voce !== voce;
        r.voce = voce;
        voceDelNodo.set(r.el, voce);
        nuovi.set(chiave, r);
        righe.push(r);
        // Le righe nuove o cambiate più in basso si scrivono subito finché sono poche: un giro dal vivo si vede intero.
        if (i < prime || (cambiata && inPiu-- > 0)) scrivi(r);
        else (cambiata ? indietro : ferme).push(r);
      });
      nodi = nuovi;
      riordina(righe, prime);
      coda = ferme.reverse().concat(indietro.reverse());
      if (coda.length) canale.port2.postMessage(giro);
    }

    return { disegna, ferma, finisci, voceDi: (el) => voceDelNodo.get(el) || null };
  }

  window.SN_MANAGE_RIGHE = Object.freeze({ init });
})();
