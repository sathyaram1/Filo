// Le modifiche a un paragrafo, sull'XML e non su ciò che si vede: scrivere, togliere, andare a capo, unire, grassetto.
// Le posizioni sono caratteri del paragrafo. Ciò che cambia fra .docx e .odt lo dice l'adattatore del formato.

(function (global) {
  'use strict';

  const X = global.SN_DOC_XML;

  /**
   * A (adattatore): { testoDopo(scritto), nuovoTesto(P, vicino, testo) → nodo, speciale(vicino, 'tab'|'acapo') → elemento,
   *   avvolgi(nodo) → nodo da inserire fuori da una corsa, inCorsa(nodo) → bool, cima(P), guscio(el), indivisibile(P, nodo) → bool,
   *   dopoDivisione(P, P2, inFondo), corpoDi(P) → [nodi], stile(P, nodi, cambi), pulisci(nodo), scriviControllo?(pezzo, testo),
   *   scriviIntero?(pezzo, testo), valoreMesso?(pezzo, testo) }
   */
  function crea(doc, A) {
    const conPosto = (P) => { let n = 0; return doc.pezzi(P).map((p) => { const q = { ...p, da: n }; n += p.lun; return q; }); };
    const lunghezza = (P) => doc.pezzi(P).reduce((n, p) => n + p.lun, 0);
    const lettere = (p) => (p.k === 'testo' || (p.k === 'casella' && p.come === 'car') ? p.testo : p.k === 'tab' ? '\t' : p.k === 'acapo' ? '\n' : p.k === 'opaco' ? (p.testo || '\uFFFC').slice(0, 1) : '\uFFFC');
    const testo = (P) => doc.pezzi(P).map((p) => (p.lun ? lettere(p).padEnd(p.lun, '\uFFFC') : '')).join('');
    // Un campo `intero` (elenco dei moduli vecchi, segnaposto) è testo che si vede, ma il suo valore lo scrive l'adattatore.
    const scrivibile = (p) => p.k === 'testo' && !p.fermo && !p.intero;

    function scriviNodo(nodo, t) { nodo.textContent = t; A.testoDopo(nodo); }

    // Il nodo da cui comincia ciò che sta dalla posizione `a` in poi; un testo a cavallo si divide lì. null in fondo.
    function confine(P, a) {
      for (const p of conPosto(P)) {
        if (!p.lun || p.da + p.lun <= a) continue;
        if (p.da >= a && !p.inizio) return p.el;
        const i = (p.inizio || 0) + Math.max(0, a - p.da);
        if (!scrivibile(p) && p.come !== 'car') return p.el;
        const intero = p.el.textContent;
        const altro = p.el.cloneNode(false);
        scriviNodo(altro, intero.slice(i));
        scriviNodo(p.el, intero.slice(0, i));
        p.el.parentNode.insertBefore(altro, p.el.nextSibling);
        return altro;
      }
      return null;
    }

    function togli(P, a, b) {
      for (const p of conPosto(P).reverse()) {
        const da = Math.max(a, p.da);
        const al = Math.min(b, p.da + p.lun);
        if (da >= al) continue;
        if (scrivibile(p) || p.come === 'car') {
          const t = p.el.textContent;
          const i = (p.inizio || 0) + da - p.da;
          scriviNodo(p.el, t.slice(0, i) + t.slice(i + al - da));
        } else if (!p.fermo) A.pulisci(p.el);
      }
      // Un paragrafo che resta senza testo tiene il suo ultimo pezzo vuoto: chi ci riscrive ritrova lo stesso carattere.
      const vuoti = doc.pezzi(P).filter((p) => p.k === 'testo' && !p.fermo && !p.testo);
      const pieni = doc.pezzi(P).some((p) => scrivibile(p) && p.testo);
      vuoti.slice(pieni ? 0 : 1).forEach((p) => A.pulisci(p.el));
    }

    function metti(P, a, t, avanti) {
      const l = conPosto(P).filter(scrivibile);
      // Prima chi finisce qui (si continua a scrivere come prima), poi chi comincia qui. In un campo è il contrario: il
      // valore prende il carattere dei puntini, non quello dell'etichetta.
      const p = (avanti && l.find((x) => x.da === a && x.lun)) || l.find((x) => x.da < a && x.da + x.lun >= a) || l.find((x) => x.da === a);
      if (p) {
        if (p.vuoto && A.scriviControllo) { A.scriviControllo(p, t); return; }
        const i = (p.inizio || 0) + a - p.da;
        const s = p.el.textContent;
        scriviNodo(p.el, s.slice(0, i) + t + s.slice(i));
        return;
      }
      const dopo = confine(P, a);
      const nodo = A.nuovoTesto(P, dopo, t);
      A.testoDopo(nodo);
    }

    function speciale(P, a, quale) {
      const n = confine(P, a);
      const ultimo = n ? null : [...doc.pezzi(P)].reverse().find((p) => A.inCorsa(p.el));
      const el = A.speciale(P, quale);
      if (n && A.inCorsa(n)) n.parentNode.insertBefore(el, n);
      else if (n) n.parentNode.insertBefore(A.avvolgi(el), n);
      else if (ultimo) ultimo.el.parentNode.insertBefore(el, ultimo.el.nextSibling);
      else P.appendChild(A.avvolgi(el));
    }

    /** Il testo fra `a` e `b` diventa `t` (può essere vuoto; un a capo resta dentro il paragrafo). → posizione dopo. */
    function sostituisci(P, a, b, t, avanti = false) {
      // Il testo nuovo prende la forma del primo carattere che sostituisce: entra lì, e solo dopo se ne va il vecchio.
      if (b > a && t && conPosto(P).some((p) => scrivibile(p) && !p.vuoto && p.da <= a && p.da + p.lun > a)) {
        const fine = sostituisci(P, a, a, t, true);
        togli(P, fine, fine + b - a);
        doc.dimentica(P);
        return fine;
      }
      if (b > a) togli(P, a, b);
      let n = a;
      for (const pezzo of String(t || '').split(/(\t|\n)/)) {
        if (!pezzo) continue;
        if (pezzo === '\t' || pezzo === '\n') speciale(P, n, pezzo === '\t' ? 'tab' : 'acapo');
        else metti(P, n, pezzo, avanti);
        n += pezzo.length;
      }
      doc.dimentica(P);
      return n;
    }

    /** Divide il paragrafo in `a`. → il secondo, o null se lì non si può (allora è un a capo dentro il paragrafo). */
    function dividi(P, a) {
      const inFondo = a >= lunghezza(P);
      const n = confine(P, a);
      if (n && A.indivisibile(P, n)) { speciale(P, a, 'acapo'); doc.dimentica(P); return null; }
      const cima = A.cima(P);
      let secondo;
      if (n) secondo = X.dividiDa(n, cima, A.guscio);
      else {
        secondo = A.guscio(P);
        if (cima !== P) { const c = A.guscio(cima); c.appendChild(secondo); secondo = c; }
        cima.parentNode.insertBefore(secondo, cima.nextSibling);
      }
      const P2 = secondo.localName === P.localName ? secondo : [...secondo.children].find((e) => e.localName === P.localName);
      doc.eredita(P2, P);
      A.dopoDivisione(P, P2, inFondo);
      doc.dimentica(P);
      return P2;
    }

    /** Il contenuto di P2 passa in fondo a P, e P2 esce. → la posizione dove si sono uniti, o -1 se non si può. */
    function unisci(P, P2) {
      if (!A.unibili(P, P2)) return -1;
      const n = lunghezza(P);
      const vuoto = !n && doc.pezzi(P).filter((p) => p.k === 'testo' && !p.fermo);
      if (vuoto && lunghezza(P2)) vuoto.forEach((p) => A.pulisci(p.el));
      for (const x of A.corpoDi(P2)) P.appendChild(x);
      A.togliParagrafo(P2);
      doc.dimentica(P);
      return n;
    }

    // cambi: { b, i, u } → true, false. I pezzi a cavallo si dividono ai bordi.
    function formato(P, a, b, cambi) {
      if (b <= a) return;
      confine(P, b);
      confine(P, a);
      const dentro = conPosto(P).filter((p) => p.lun && p.da >= a && p.da + p.lun <= b && !p.fermo && A.inCorsa(p.el)).map((p) => p.el);
      if (dentro.length) A.stile(P, [...new Set(dentro)], cambi);
      doc.dimentica(P);
    }
    const haFormato = (P, a, b, k) => { const l = conPosto(P).filter((p) => p.k === 'testo' && p.lun && p.da < b && p.da + p.lun > a); return l.length > 0 && l.every((p) => p.r && !!p.r[k]); };

    return { sostituisci, dividi, unisci, unibili: (P, P2) => A.unibili(P, P2), formato, haFormato, testo, lunghezza, conPosto, confine };
  }

  global.SN_DOC_MODIFICA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
