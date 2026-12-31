// La coda del lettore audio (#3492): i brani della cartella, nell'ordine di chi ascolta. Trascinarne uno lo sposta; il
// tasto destro lo salta sempre. La cartella vera non cambia mai. Prove: tests/lettore-audio.spec.mjs.

(function (global) {
  'use strict';

  const L = global.SN_LETTORE_AUDIO;
  const TIPO = 'application/x-filo-brano';

  // `su`: { vai(nome), ordina(brani), menu(nome, x, y, nodo) }
  function crea(contenitore, su) {
    let brani = [];
    let segno = null;
    let preso = null;

    function riga(nome, d) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'au-brano';
      b.dataset.nome = nome;
      b.textContent = L.senzaEstensione(nome);
      b.title = nome;
      b.draggable = true;
      if (nome === d.qui) { b.classList.add('ora'); b.setAttribute('aria-current', 'true'); }
      // Ciò che la coda salta si vede che lo salta.
      if (d.saltati.has(nome)) { b.classList.add('saltato'); b.title = `${nome}, saltato`; }
      b.addEventListener('click', () => su.vai(nome));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); su.menu(nome, e.clientX, e.clientY, b); });
      b.addEventListener('dragstart', (e) => inMano(e, nome));
      return b;
    }

    // Il nome resta qui: nel trascinamento va solo il tipo, che anche un sito potrebbe scrivere.
    const inMano = (e, nome) => { preso = nome; e.dataTransfer.setData(TIPO, '1'); e.dataTransfer.setData('text/plain', L.senzaEstensione(nome)); e.dataTransfer.effectAllowed = 'copyMove'; };
    const nostro = (e) => e.dataTransfer && [...e.dataTransfer.types].includes(TIPO);
    function davanti(e) {
      return [...contenitore.querySelectorAll('.au-brano')].find((b) => { const r = b.getBoundingClientRect(); return e.clientY < r.top + r.height / 2; }) || null;
    }
    const togliSegno = () => { if (segno) segno.remove(); segno = null; };
    contenitore.addEventListener('dragover', (e) => {
      if (!nostro(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!segno) { segno = document.createElement('div'); segno.className = 'au-qui-cade'; }
      const d = davanti(e);
      if (d) { if (segno.nextSibling !== d) contenitore.insertBefore(segno, d); } else contenitore.appendChild(segno);
    });
    contenitore.addEventListener('dragleave', (e) => { if (!contenitore.contains(e.relatedTarget)) togliSegno(); });
    contenitore.addEventListener('drop', (e) => {
      if (!nostro(e)) return;
      e.preventDefault();
      e.stopPropagation();
      const nome = preso;
      const d = davanti(e);
      togliSegno();
      const prima = d ? d.dataset.nome : null;
      if (!brani.includes(nome) || prima === nome) return;
      const resto = brani.filter((n) => n !== nome);
      const i = prima ? resto.indexOf(prima) : resto.length;
      const nuovi = [...resto.slice(0, i), nome, ...resto.slice(i)];
      if (nuovi.join('\n') !== brani.join('\n')) su.ordina(nuovi);
    });

    return {
      inMano,
      disegna(d) {
        brani = d.brani;
        const alto = contenitore.scrollTop;
        contenitore.replaceChildren(...brani.map((n) => riga(n, d)));
        contenitore.scrollTop = alto;
      },
      mostraQui() { const n = contenitore.querySelector('.au-brano.ora'); if (n) contenitore.scrollTop = n.offsetTop - contenitore.clientHeight / 3; },
    };
  }

  global.SN_AUDIO_CODA = { crea };
})(window);
