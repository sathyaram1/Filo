// I due riquadri del lettore video che nascono da un'icona (#3491): la miniatura del fotogramma copiato, con le frecce per
// quello accanto, e il pezzo da salvare, coi fotogrammi di inizio e fine da spostare. Cosa salvare lo fa chi li usa.

(function (global) {
  'use strict';

  const el = (tag, classe, testo = '') => {
    const n = document.createElement(tag);
    n.className = classe;
    if (tag === 'button') n.type = 'button';
    if (testo) n.textContent = testo;
    return n;
  };
  const freccia = (testo, nome, fai) => {
    const b = el('button', 'lv-freccia', testo);
    b.dataset.tip = nome;
    b.setAttribute('aria-label', nome);
    b.addEventListener('click', (e) => { if (e.isTrusted) fai(e); });
    return b;
  };
  function disegna(quadro, tela) {
    quadro.width = tela.width;
    quadro.height = tela.height;
    quadro.getContext('2d').drawImage(tela, 0, 0);
  }
  // Quanto dura e quanto pesa un pezzo. Sotto i dieci secondi coi decimali: «0:00» non dice perché è corto.
  function quantoE(secondi, byte = 0) {
    const dura = secondi < 10 ? global.SN_NUMERI.secondi(secondi * 1000) : global.SN_LETTORE_VIDEO.tempo(secondi);
    return byte > 0 ? `${dura} · circa ${global.SN_NUMERI.byte(byte)}` : dura;
  }

  // `lista`: [{ t, tela }] coi fotogrammi vicini; `scelto`: quale. `copia(f)` a ogni cambio, `apri(f)` al clic,
  // `trascina(f)` quando la si porta via, `chiusa()`.
  function miniatura({ lista, scelto, copia, apri, trascina, chiusa }) {
    const L = global.SN_LETTORE_VIDEO;
    let i = scelto;
    const nodo = el('div', 'lv-mini');
    const quadro = el('canvas', 'lv-mini-quadro');
    quadro.dataset.tip = 'Modifica la foto';
    const sotto = el('div', 'lv-mini-riga');
    const quando = el('span', 'lv-tempo');
    const prima = freccia('‹', 'Fotogramma prima', () => muovi(-1));
    const dopo = freccia('›', 'Fotogramma dopo', () => muovi(1));
    sotto.append(prima, quando, dopo);
    nodo.append(quadro, sotto);

    function mostra(testo) {
      disegna(quadro, lista[i].tela);
      quando.textContent = testo || L.tempo(lista[i].t);
      prima.disabled = i === 0;
      dopo.disabled = i === lista.length - 1;
    }
    async function muovi(d) {
      const n = i + d;
      if (n < 0 || n >= lista.length) return;
      i = n;
      mostra();
      rinvia();
      await copia(lista[i]);
    }

    let presa = null;
    quadro.addEventListener('pointerdown', (e) => { if (e.isTrusted && e.button === 0) presa = { x: e.clientX, y: e.clientY }; });
    quadro.addEventListener('pointermove', (e) => {
      if (!presa || !(e.buttons & 1) || Math.hypot(e.clientX - presa.x, e.clientY - presa.y) < 6) return;
      presa = null;
      trascina(lista[i]);
    });
    quadro.addEventListener('click', (e) => { if (e.isTrusted && presa) apri(lista[i]); presa = null; });

    let tempo = null;
    const rinvia = () => { clearTimeout(tempo); if (!nodo.matches(':hover')) tempo = setTimeout(chiudi, 12000); };
    nodo.addEventListener('pointerenter', () => clearTimeout(tempo));
    nodo.addEventListener('pointerleave', rinvia);
    function chiudi() { clearTimeout(tempo); if (!nodo.isConnected) return; nodo.remove(); chiusa(); }
    mostra('Copiato');
    rinvia();
    return { nodo, chiudi, foto: () => lista[i] };
  }

  // `istante(t)` → la tela di quel punto o null; `cambia(p)`: i bordi spostati da qui; `peso(p)` → byte o 0;
  // `avviso()` → cosa non entra nella copia; `salva()`.
  function pezzo({ istante, cambia, peso, avviso, salva, passo }) {
    const L = global.SN_LETTORE_VIDEO;
    let p = null;
    const nodo = el('div', 'lv-pannello');
    nodo.setAttribute('role', 'dialog');
    nodo.setAttribute('aria-label', 'Salva un pezzo');
    const bordi = {};
    const fila = el('div', 'lv-bordi');
    for (const [chi, nome] of [['da', 'Inizio'], ['a', 'Fine']]) {
      const b = el('div', 'lv-bordo');
      const quadro = el('canvas', 'lv-bordo-quadro');
      const riga = el('div', 'lv-mini-riga');
      const quando = el('span', 'lv-tempo');
      const muovi = (verso) => (e) => cambia({ ...p, [chi]: p[chi] + verso * (e.shiftKey ? 1 : passo()) });
      riga.append(freccia('‹', `${nome}: un fotogramma prima, un secondo con Maiusc`, muovi(-1)), quando, freccia('›', `${nome}: un fotogramma dopo, un secondo con Maiusc`, muovi(1)));
      b.append(quadro, riga);
      fila.append(b);
      bordi[chi] = { quadro, quando, t: null };
    }
    const nota = el('div', 'lv-pannello-nota');
    const riga = el('div', 'lv-pannello-riga');
    const quanto = el('span', 'lv-pannello-quanto');
    const si = el('button', 'lv-tasto', 'Salva');
    si.addEventListener('click', (e) => { if (e.isTrusted) salva(); });
    riga.append(quanto, si);
    nodo.append(fila, nota, riga);

    function mostra(nuovo) {
      p = nuovo;
      for (const chi of ['da', 'a']) {
        const b = bordi[chi];
        b.quando.textContent = L.tempo(p[chi]);
        if (b.t === p[chi]) continue;
        b.t = p[chi];
        // La fine è l'ultimo fotogramma che si vede, non il primo di dopo.
        Promise.resolve(istante(chi === 'a' ? p.a - 0.04 : p.da)).then((c) => { if (c && b.t === p[chi]) disegna(b.quadro, c); }).catch(() => {});
      }
      const byte = peso(p);
      quanto.textContent = byte ? `${L.tempo(p.a - p.da)} · circa ${megabyte(byte)}` : L.tempo(p.a - p.da);
      const testo = avviso();
      nota.textContent = testo;
      nota.hidden = !testo;
    }
    return { nodo, mostra };
  }

  global.SN_LETTORE_PANNELLI = { miniatura, pezzo, disegna, megabyte, el };
})(typeof globalThis !== 'undefined' ? globalThis : self);
