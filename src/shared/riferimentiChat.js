// I riferimenti trascinati in una chat di Filo (#1331, #870.1): un elemento di Filo (una domanda, una carta della home)
// col titolo in grassetto e il contenuto all'hover, che il modello riceve intero. Forma, tetto e testo per il modello
// stanno qui, per l'Aiuto e per la home; `separa` rilegge il testo per ridisegnare il messaggio riaperto.

(function (global) {
  'use strict';

  // Il riferimento è testo che l'utente porta lui, come uno incollato: oltre il tetto il taglio si scrive. Il tetto
  // regge una conversazione della Chat pura di qualche confronto lungo (#1381.1), e sta nel registro dei trascinamenti.
  const MAX = 90000;
  const TITOLO_MAX = 200;

  function forma(v) {
    const titolo = v && typeof v.titolo === 'string' ? v.titolo.replace(/\s+/g, ' ').trim().slice(0, TITOLO_MAX) : '';
    let testo = v && typeof v.testo === 'string' ? v.testo : '';
    if (!titolo && !testo.trim()) return null;
    if (testo.length > MAX) testo = `${testo.slice(0, MAX)}\n[… tagliato qui: altri ${testo.length - MAX} caratteri]`;
    return { titolo: titolo || 'Riferimento', testo };
  }

  const testa = (titolo) => `Riferimento «${titolo}», trascinato dall'utente nella chat:`;

  function perIlModello(riferimenti) {
    return (Array.isArray(riferimenti) ? riferimenti : []).map((r) => `${testa(r.titolo)}\n${r.testo}`).join('\n\n');
  }

  // Il messaggio col testo dei riferimenti in coda: quello che resta nel filo e che il modello rilegge nei turni dopo.
  function inCoda(testo, riferimenti) {
    return [String(testo || ''), perIlModello(riferimenti)].filter((x) => x.trim()).join('\n\n');
  }

  // L'inverso di `inCoda`: i riferimenti stanno in fondo, ognuno dalla sua riga di testa.
  function separa(testo) {
    const s = String(testo || '');
    const teste = [...s.matchAll(/(?:^|\n\n)Riferimento «([^\n]{1,200}?)», trascinato dall'utente nella chat:\n/g)];
    if (!teste.length) return { testo: s, riferimenti: [] };
    const riferimenti = teste.map((m, i) => ({
      titolo: m[1],
      testo: s.slice(m.index + m[0].length, i + 1 < teste.length ? teste[i + 1].index : s.length),
    }));
    return { testo: s.slice(0, teste[0].index), riferimenti };
  }

  global.SN_RIFERIMENTI_CHAT = Object.freeze({ MAX, forma, perIlModello, inCoda, separa });
})(typeof globalThis !== 'undefined' ? globalThis : self);
