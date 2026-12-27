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

  // I file dati col messaggio, in righe «File: …» in coda al testo e prima dei riferimenti: l'unico posto che le scrive e
  // le rilegge. Una riga così in mezzo al testo (un registro incollato) è testo, non un allegato.
  function conFile(testo, percorsi) {
    const righe = (Array.isArray(percorsi) ? percorsi : []).filter(Boolean).map((p) => `File: ${p}`);
    return [String(testo || ''), ...righe].filter(Boolean).join('\n');
  }

  const eImmagine = (p) => {
    if (!global.SN_TIPI_IMMAGINE && typeof require === 'function') { try { require('./tipiImmagine.js'); } catch (_) {} }
    return !!global.SN_TIPI_IMMAGINE?.mimeDi(p);
  };

  // `quanteFoto`: le immagini del messaggio che chi legge ha già. I loro percorsi chiudono la coda (chi scrive li mette
  // dopo i documenti) e tornano in `foto`, non in `file`.
  function separaFile(testo, quanteFoto = 0) {
    const conRif = separa(testo);
    const righe = conRif.testo.split('\n');
    const file = [];
    while (righe.length && /^File: \S/.test(righe[righe.length - 1])) file.unshift(righe.pop().slice(6).trim());
    const foto = [];
    while (foto.length < quanteFoto && file.length && eImmagine(file[file.length - 1])) foto.unshift(file.pop());
    return { testo: righe.join('\n'), file, foto, riferimenti: conRif.riferimenti };
  }

  // Un passaggio di un PDF finisce col suo punto, «([p. 4](filo://pdf/…))»: chi guarda il gettone legge «p. 4», e il clic
  // riporta lì. L'indirizzo intero serve al modello, che lo ripete nella risposta.
  const INTERNO = /\[([^\]\n]{1,200})\]\((filo:\/\/[^\s()]+)\)/g;
  const aVista = (testo) => String(testo || '').replace(INTERNO, '$1');
  function punto(testo) {
    const ultimo = [...String(testo || '').matchAll(INTERNO)].pop();
    return ultimo && global.SN_DOC_PDF?.puntoDi(ultimo[2]) ? ultimo[2] : '';
  }
  // Clic o Invio sul gettone; non dalla × e non dal testo dell'anteprima, che si può selezionare.
  function riporta(gettone, testo, apri) {
    const url = punto(testo);
    if (!url) return;
    gettone.setAttribute('role', 'link');
    gettone.style.cursor = 'pointer';
    gettone.addEventListener('click', (e) => { if (!e.target.closest('button, [role="tooltip"]')) { e.stopPropagation(); apri(url); } });
    gettone.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === gettone) { e.preventDefault(); apri(url); } });
  }

  global.SN_RIFERIMENTI_CHAT = Object.freeze({ MAX, forma, perIlModello, inCoda, separa, conFile, separaFile, aVista, riporta });
})(typeof globalThis !== 'undefined' ? globalThis : self);
