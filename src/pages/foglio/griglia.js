// La griglia del lettore dei fogli (#3495): disegna solo le righe e le colonne che si vedono, e le chiede a blocchi al
// lavoratore. Sa di celle scelte, titoli da trascinare e larghezze; cosa farne lo decide foglio.js.

(function (global) {
  'use strict';

  const RIGA = 28;
  const TESTA = 34;
  const BLOCCO = 60;
  // Chromium taglia un elemento più alto di 33 milioni di pixel, la metà col testo ingrandito al doppio: oltre questa
  // altezza la barra di scorrimento scorre in proporzione.
  const ALTEZZA_MASSIMA = 15e6;
  const MARGINE_RIGHE = 8;
  const LARGA_MINIMA = 44;
  const LARGA_MASSIMA = 900;

  const el = (cls, tag = 'div') => { const n = document.createElement(tag); n.className = cls; return n; };
  const zoom = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--sn-zoom')) || 1;

  // ── i colori del file, solo dove si leggono ──
  const tinte = new Map();
  function luce(colore) {
    if (!tinte.has(colore)) {
      const m = /^#?([0-9a-f]{6})$/i.exec(colore) || null;
      const rgb = m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : (/\d+/.test(colore) ? colore.match(/[\d.]+/g).slice(0, 3).map(Number) : [255, 255, 255]);
      const [r, g, b] = rgb.map((x) => { const v = x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      tinte.set(colore, 0.2126 * r + 0.7152 * g + 0.0722 * b);
    }
    return tinte.get(colore);
  }
  const contrasto = (a, b) => { const [x, y] = [luce(a), luce(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  function colora(n, c, sfondoPagina) {
    if (c.fondo) {
      // backgroundColor e non background: accetta solo un colore, mai un'immagine da scaricare.
      n.style.backgroundColor = c.fondo;
      n.style.backgroundClip = 'border-box';
      n.style.color = c.ink && contrasto(c.ink, c.fondo) >= 3 ? c.ink : (luce(c.fondo) > 0.35 ? '#1a1918' : '#ffffff');
    } else if (c.ink && contrasto(c.ink, sfondoPagina) >= 3) n.style.color = c.ink;
    if (c.b) n.style.fontWeight = '600';
    if (c.al && c.al !== 'left') n.style.textAlign = c.al;
  }

  /**
   * d: { chiedi(op, dati), suScelta(), suOrdina(c), suSposta(c, primaDi), suLarga(c, px | 0), suMenu(e, bersaglio), portaVia(dt, cosa),
   *      preparaColonna(c), suScorri(), icona(nome, n) }. bersaglio e cosa: { tipo: 'cella' | 'titolo' | 'riga' | 'sopra', … }
   */
  function crea(host, d) {
    const tela = el('fg-tela');
    const sopra = el('fg-sopra');
    const testa = el('fg-testa');
    testa.setAttribute('role', 'row');
    const corpo = el('fg-corpo');
    corpo.setAttribute('role', 'rowgroup');
    const cornice = el('fg-scelta');
    cornice.hidden = true;
    tela.append(sopra, testa, corpo);
    host.appendChild(tela);

    let i = 0;
    let v = null;
    let versione = 0;
    let larghe = {};
    let xs = [0];
    let numeri = 40;
    let blocchi = new Map();
    let unioni = new Map();
    let sopraDati = { righe: [], unioni: [] };
    let righe = new Map();
    let finestraCol = [0, 0];
    let scelta = null;
    let sfondo = '#ffffff';

    const larga = (c) => larghe[c.c] || c.larghezza;

    // ── quanto è larga una colonna: misurata sui suoi testi, col carattere che si vede ──
    const PER_I_SEGNI = 20;
    let misure = new Map();
    let carattere = '';
    const chiaveDi = (x) => (x ? `${x.titolo ? 't' : x.b ? 'b' : 'n'}${x.t}` : '');
    const misuraDi = (x) => (x ? misure.get(chiaveDi(x)) || 0 : 0);
    function carattereCambiato() {
      const s = getComputedStyle(host);
      const ora = `${s.fontFamily} ${s.fontSize}`;
      if (ora === carattere) return false;
      carattere = ora;
      misure = new Map();
      return true;
    }
    function misuraTesti(testi) {
      carattereCambiato();
      if (misure.size > 50000) misure = new Map();
      const nuovi = new Map();
      for (const x of testi) if (x && x.t && !misure.has(chiaveDi(x))) nuovi.set(chiaveDi(x), x);
      if (!nuovi.size) return;
      const banco = el('fg-banco');
      const nodi = [];
      for (const [k, x] of nuovi) {
        const n = el(x.titolo ? 'fg-t' : 'fg-c');
        const dentro = x.titolo ? n.appendChild(el('fg-t-nome', 'span')) : n;
        dentro.textContent = x.t;
        if (x.b) n.style.fontWeight = '600';
        nodi.push([k, banco.appendChild(n)]);
      }
      tela.appendChild(banco);
      for (const [k, n] of nodi) misure.set(k, n.offsetWidth + 1);
      banco.remove();
    }
    const titoloDi = (c) => (v && v.titoli < 0) || !c.titolo ? null : { t: c.titolo, titolo: true };
    // I testi corti si vedono interi; di quelli lunghi, uno su venti può restare tagliato. La larghezza del file vale se è più ampia.
    function misuraColonne() {
      misuraTesti(v.colonne.flatMap((c) => [c.lungo, c.tipico, titoloDi(c)]));
      for (const c of v.colonne) {
        const giusta = Math.max(64, misuraDi(c.tipico), Math.min(260, misuraDi(c.lungo)), Math.min(230, misuraDi(titoloDi(c)) + PER_I_SEGNI));
        c.larghezza = Math.max(Math.min(360, giusta), Math.min(600, c.delFile));
      }
    }
    function larghezzaDi(c, testo) {
      const col = v.colonne.find((x) => x.c === c);
      misuraTesti([testo, titoloDi(col)]);
      return Math.min(LARGA_MASSIMA, Math.max(LARGA_MINIMA, misuraDi(testo), misuraDi(titoloDi(col)) + PER_I_SEGNI));
    }

    const nCol = () => (v ? v.colonne.length : 0);
    const nSopra = () => sopraDati.righe.length;

    function misura() {
      xs = [0];
      for (const c of v.colonne) xs.push(xs[xs.length - 1] + larga(c));
      numeri = Math.max(40, String(v.prima + v.righe + 1 + v.righeNascoste).length * 8 + 20);
      tela.style.width = `${numeri + xs[xs.length - 1] + 24}px`;
      tela.style.setProperty('--fg-numeri', `${numeri}px`);
      sopra.style.height = `${nSopra() * RIGA}px`;
      corpo.style.height = `${altaTela()}px`;
      host.setAttribute('aria-rowcount', String(v.righe + 1));
      host.setAttribute('aria-colcount', String(nCol()));
    }
    const altaTutta = () => v.righe * RIGA + 24;
    const altaTela = () => Math.min(altaTutta(), ALTEZZA_MASSIMA);
    const vistaAlta = () => Math.max(RIGA, host.clientHeight - TESTA);
    // `y`: dove comincia, nel corpo, ciò che si vede; `v`: lo stesso punto contato su tutte le righe.
    function punto() {
      const y = Math.max(0, host.scrollTop - nSopra() * RIGA);
      const h = vistaAlta();
      const f = altaTutta() > ALTEZZA_MASSIMA ? (altaTutta() - h) / (ALTEZZA_MASSIMA - h) : 1;
      return { y, f, vero: y * f };
    }
    const topDi = (k, p) => p.y + k * RIGA - p.vero;

    function colonneViste() {
      const da = host.scrollLeft;
      const a = da + host.clientWidth;
      let ca = 0;
      while (ca < nCol() - 1 && xs[ca + 1] < da) ca++;
      let cb = ca;
      while (cb < nCol() - 1 && xs[cb + 1] < a) cb++;
      return [Math.max(0, ca - 3), Math.min(nCol() - 1, cb + 3)];
    }

    // ── i dati, a blocchi ──
    function chiediBlocco(b) {
      const mia = versione;
      const dati = { righe: null };
      blocchi.set(b, dati);
      return d.chiedi('finestra', { i, da: b * BLOCCO, a: (b + 1) * BLOCCO }).then((r) => {
        if (mia !== versione) return;
        accogli(b, r);
        disegna();
      }, () => { if (mia === versione) blocchi.delete(b); });
    }
    function accogli(b, r) {
      blocchi.set(b, r);
      for (const u of r.unioni) unioni.set(`${u.k}:${u.j}`, u);
      // Scorrendo a lungo i blocchi lontani escono: tornano in un attimo dal lavoratore.
      if (blocchi.size > 60) for (const q of [...blocchi.keys()]) if (Math.abs(q - b) > 25) blocchi.delete(q);
    }

    function disegnaCella(c, k, j) {
      const n = el('fg-c');
      n.dataset.k = k;
      n.dataset.j = j;
      n.setAttribute('role', 'gridcell');
      n.style.left = `${numeri + xs[j]}px`;
      n.style.width = `${xs[j + 1] - xs[j]}px`;
      n.textContent = c.t;
      colora(n, c, sfondo);
      if (c.f) n.classList.add('fg-formula');
      n._cella = c;
      return n;
    }
    function numeroDi(r, nascosta) {
      const n = el('fg-n');
      n.textContent = String(r + 1);
      if (nascosta) { n.classList.add('fg-nascosta'); n.title = 'Nel file questa riga è nascosta'; }
      return n;
    }

    function rigaDi(k, dati) {
      const n = el('fg-riga');
      n.dataset.k = k;
      n.setAttribute('role', 'row');
      n.setAttribute('aria-rowindex', String(k + 2));
      if (dati) {
        n.appendChild(numeroDi(dati.r, dati.nascosta));
        for (let j = finestraCol[0]; j <= finestraCol[1]; j++) if (dati.celle[j] && (dati.celle[j].t || dati.celle[j].fondo || dati.celle[j].f)) n.appendChild(disegnaCella(dati.celle[j], k, j));
        n._pronta = true;
      }
      return n;
    }

    function disegna() {
      if (!v || host.hidden) return;
      const p = punto();
      const da = Math.max(0, Math.floor(p.vero / RIGA) - MARGINE_RIGHE);
      const a = Math.min(v.righe, Math.ceil((p.vero + vistaAlta()) / RIGA) + MARGINE_RIGHE);
      const cols = colonneViste();
      if (cols[0] !== finestraCol[0] || cols[1] !== finestraCol[1]) {
        finestraCol = cols;
        for (const n of righe.values()) n.remove();
        righe.clear();
        disegnaTesta();
        disegnaSopra();
      }
      for (const [k, n] of righe) if (k < da || k >= a) { n.remove(); righe.delete(k); }
      for (let k = da; k < a; k++) {
        const b = Math.floor(k / BLOCCO);
        const blocco = blocchi.get(b);
        if (!blocco) chiediBlocco(b);
        const dati = blocco && blocco.righe ? blocco.righe[k - b * BLOCCO] : null;
        let n = righe.get(k);
        if (!n || (!n._pronta && dati)) {
          if (n) n.remove();
          n = rigaDi(k, dati);
          righe.set(k, n);
          corpo.appendChild(n);
        }
        n.style.top = `${topDi(k, p)}px`;
      }
      disegnaUnioni(p, da, a);
      disegnaScelta(p, da, a);
    }

    function disegnaUnioni(p, da, a) {
      for (const n of corpo.querySelectorAll('.fg-u')) n.remove();
      for (const u of unioni.values()) {
        if (u.k >= a || u.k + u.alte <= da || u.j > finestraCol[1] || u.j + u.larghe <= finestraCol[0]) continue;
        const n = disegnaCella(u.cella, u.k, u.j);
        n.classList.add('fg-u');
        n.style.width = `${xs[Math.min(nCol(), u.j + u.larghe)] - xs[u.j]}px`;
        n.style.top = `${topDi(u.k, p)}px`;
        n.style.height = `${u.alte * RIGA}px`;
        n._unione = u;
        corpo.appendChild(n);
      }
    }

    // ── le righe prima dei titoli: ferme sopra, attenuate, col testo che esce dalla cella come in un foglio ──
    function disegnaSopra() {
      sopra.textContent = '';
      sopraDati.righe.forEach((dati, k) => {
        const n = el('fg-riga');
        n.style.top = `${k * RIGA}px`;
        n.dataset.r = dati.r;
        n.appendChild(numeroDi(dati.r, dati.nascosta));
        for (let j = finestraCol[0]; j <= finestraCol[1]; j++) {
          const c = dati.celle[j];
          if (!c || !c.t) continue;
          const x = disegnaCella(c, k, j);
          let fine = j + 1;
          while (fine < nCol() && !dati.celle[fine].t) fine++;
          if (c.al !== 'right') x.style.width = `${xs[fine] - xs[j]}px`;
          x.style.backgroundColor = '';
          x.style.color = '';
          n.appendChild(x);
        }
        sopra.appendChild(n);
      });
    }

    const NOMI_TIPO = { numero: 'Numeri', data: 'Date', testo: 'Testo' };
    function disegnaTesta() {
      const conFuoco = document.activeElement && document.activeElement.closest && document.activeElement.closest('.fg-t');
      const fuocoC = conFuoco ? conFuoco.dataset.c : '';
      testa.textContent = '';
      const angolo = el('fg-n fg-angolo');
      angolo.title = 'Scegli tutto';
      testa.appendChild(angolo);
      for (let j = finestraCol[0]; j <= finestraCol[1]; j++) {
        const c = v.colonne[j];
        if (!c) break;
        const n = el('fg-t');
        n.dataset.j = j;
        n.dataset.c = c.c;
        n.draggable = true;
        n.tabIndex = -1;
        n.setAttribute('role', 'columnheader');
        n.setAttribute('aria-sort', c.ordine ? (c.ordine > 0 ? 'ascending' : 'descending') : 'none');
        n.style.left = `${numeri + xs[j]}px`;
        n.style.width = `${xs[j + 1] - xs[j]}px`;
        if (c.tipo === 'numero' || c.tipo === 'data') n.classList.add('fg-destra');
        if (v.titoli < 0) n.classList.add('fg-lettera');
        const nome = el('fg-t-nome', 'span');
        nome.textContent = v.titoli < 0 ? c.lettera : c.titolo;
        n.appendChild(nome);
        if (c.filtrata || c.ordine) {
          const s = el('fg-t-segni', 'span');
          s.innerHTML = (c.filtrata ? d.icona('filter', 13) : '') + (c.ordine ? `<span class="fg-freccia">${c.ordine > 0 ? '▲' : '▼'}</span>` : '');
          n.appendChild(s);
        }
        n.title = [misuraDi(titoloDi(c)) + PER_I_SEGNI > larga(c) ? c.titolo : '', c.dubbio || NOMI_TIPO[c.tipo] || '', c.filtrata ? 'Filtrata' : ''].filter(Boolean).join('\n');
        const m = el('fg-larga', 'span');
        m.dataset.larga = c.c;
        n.appendChild(m);
        testa.appendChild(n);
        if (fuocoC === String(c.c)) n.focus();
      }
    }

    // ── la scelta ──
    const rettangolo = () => (scelta ? {
      k1: Math.min(scelta.k, scelta.K), k2: Math.max(scelta.k, scelta.K), j1: Math.min(scelta.j, scelta.J), j2: Math.max(scelta.j, scelta.J),
    } : null);
    function disegnaScelta(p = punto(), da = 0, a = v.righe) {
      if (!cornice.parentNode) corpo.appendChild(cornice);
      const s = rettangolo();
      cornice.hidden = !s || s.k1 >= a || s.k2 < da;
      if (s && !cornice.hidden) {
        const k1 = Math.max(s.k1, da - 1);
        const k2 = Math.min(s.k2, a);
        cornice.style.left = `${numeri + xs[s.j1]}px`;
        cornice.style.width = `${xs[s.j2 + 1] - xs[s.j1]}px`;
        cornice.style.top = `${topDi(k1, p)}px`;
        cornice.style.height = `${(k2 - k1 + 1) * RIGA}px`;
      }
      for (const t of testa.querySelectorAll('.fg-t')) t.classList.toggle('fg-scelto', !!s && Number(t.dataset.j) >= s.j1 && Number(t.dataset.j) <= s.j2);
    }
    function scegli(nuova, { porta = false } = {}) {
      scelta = nuova && v.righe && nCol() ? {
        k: limita(nuova.k, v.righe), K: limita(nuova.K ?? nuova.k, v.righe), j: limita(nuova.j, nCol()), J: limita(nuova.J ?? nuova.j, nCol()), colonna: !!nuova.colonna,
      } : null;
      if (scelta && porta) inVista(scelta.K, scelta.J);
      disegna();
      d.suScelta();
    }
    const limita = (x, n) => Math.max(0, Math.min(n - 1, x));

    function inVista(k, j) {
      const p = punto();
      const su = k * RIGA;
      const h = vistaAlta();
      if (su < p.vero || host.scrollTop < nSopra() * RIGA) scorriA(su);
      else if (su + RIGA > p.vero + h) scorriA(su + RIGA - h);
      const x = xs[j];
      const w = host.clientWidth - numeri;
      if (x < host.scrollLeft) host.scrollLeft = x;
      else if (xs[j + 1] > host.scrollLeft + w) host.scrollLeft = Math.min(x, xs[j + 1] - w);
    }
    function scorriA(vero) {
      const h = vistaAlta();
      const f = altaTutta() > ALTEZZA_MASSIMA ? (altaTutta() - h) / (ALTEZZA_MASSIMA - h) : 1;
      host.scrollTop = nSopra() * RIGA + vero / f;
    }

    // ── il puntatore ──
    const cellaDi = (t) => (t && t.closest ? t.closest('.fg-corpo .fg-c') : null);
    function sotto(x, y) {
      const r = host.getBoundingClientRect();
      const px = Math.max(r.left + numeri + 4, Math.min(x, r.right - 20));
      const py = Math.max(r.top + TESTA + 4, Math.min(y, r.bottom - 20));
      return doveSta(px, py);
    }
    // La cella anche dove non c'è un nodo (le vuote non si disegnano): dalla riga sotto il punto e dalle larghezze.
    function doveSta(x, y) {
      const n = document.elementsFromPoint(x, y).find((e) => e.classList && (e.classList.contains('fg-riga') || e.classList.contains('fg-u')) && corpo.contains(e));
      if (!n) return null;
      const orizz = (x - corpo.getBoundingClientRect().left) / zoom() - numeri;
      let j = 0;
      while (j < nCol() - 1 && xs[j + 1] <= orizz) j++;
      if (n._unione) return { k: n._unione.k, K: n._unione.k + n._unione.alte - 1, j: n._unione.j, J: Math.min(nCol(), n._unione.j + n._unione.larghe) - 1 };
      return { k: Number(n.dataset.k), K: Number(n.dataset.k), j, J: j };
    }
    const dentro = (q, s) => !!s && q.k >= s.k1 && q.K <= s.k2 && q.j >= s.j1 && q.J <= s.j2;

    let gesto = null;
    let giro = null;
    corpo.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !v) return;
      const n = e.target.closest('.fg-n');
      const q = n ? { k: Number(n.parentNode.dataset.k), K: Number(n.parentNode.dataset.k), j: 0, J: nCol() - 1 } : doveSta(e.clientX, e.clientY);
      if (!q) return;
      host.focus({ preventScroll: true });
      if (e.shiftKey && scelta) { e.preventDefault(); scegli({ ...scelta, K: q.K, J: q.J }); return; }
      if (!n && dentro(q, rettangolo())) {
        // Dentro la scelta si trascina via; se non si muove è un clic, e sceglie la cella.
        corpo.draggable = true;
        gesto = { clic: q };
        return;
      }
      e.preventDefault();
      scegli({ k: q.k, K: q.K, j: q.j, J: q.J });
      gesto = { da: q, riga: !!n, x: e.clientX, y: e.clientY };
    });
    document.addEventListener('mousemove', (e) => {
      if (!gesto || !gesto.da) return;
      gesto.x = e.clientX;
      gesto.y = e.clientY;
      if (!giro) giro = setInterval(allarga, 40);
      allarga();
    });
    function allarga() {
      if (!gesto || !gesto.da) { clearInterval(giro); giro = null; return; }
      const r = host.getBoundingClientRect();
      if (gesto.y > r.bottom - 14) host.scrollTop += RIGA; else if (gesto.y < r.top + TESTA) host.scrollTop -= RIGA;
      if (gesto.x > r.right - 14) host.scrollLeft += 24; else if (gesto.x < r.left + numeri && !gesto.riga) host.scrollLeft -= 24;
      const q = sotto(gesto.x, gesto.y);
      if (!q) return;
      const da = gesto.da;
      const s = {
        k: Math.min(da.k, q.k), K: Math.max(da.K, q.K), j: gesto.riga ? 0 : Math.min(da.j, q.j), J: gesto.riga ? nCol() - 1 : Math.max(da.J, q.J),
      };
      // L'ancora resta la cella da cui si è partiti: Maiusc+freccia riparte da lì.
      const n = { k: q.k < da.k ? s.K : s.k, K: q.k < da.k ? s.k : s.K, j: q.j < da.j ? s.J : s.j, J: q.j < da.j ? s.j : s.J };
      if (!scelta || n.k !== scelta.k || n.K !== scelta.K || n.j !== scelta.j || n.J !== scelta.J) scegli(n);
    }
    document.addEventListener('mouseup', () => {
      if (giro) { clearInterval(giro); giro = null; }
      if (gesto && gesto.clic) { corpo.draggable = false; scegli(gesto.clic); }
      gesto = null;
    });
    corpo.addEventListener('dragstart', (e) => {
      gesto = null;
      e.dataTransfer.effectAllowed = 'copy';
      if (!d.portaVia(e.dataTransfer, { tipo: 'scelta' })) e.preventDefault();
    });
    corpo.addEventListener('dragend', () => { corpo.draggable = false; gesto = null; });

    // Il testo intero al passaggio, solo dove la cella lo taglia; e la formula, che la cella non dice.
    host.addEventListener('pointerover', (e) => {
      const n = e.target.closest && e.target.closest('.fg-c');
      if (!n || !n._cella) return;
      const c = n._cella;
      const tagliato = n.scrollWidth > n.clientWidth + 1 || c.t.includes('\n');
      const t = [tagliato ? c.t : '', c.f ? (c.f.trim() ? `Formula: =${c.f.replace(/^=/, '')}` : 'Questo valore lo calcola una formula.') : '',
        // Un foglio scritto da un programma senza calcolarlo: il trattino va spiegato.
        c.f && c.t === '—' ? 'Il risultato non è scritto nel file: si vede aprendolo col suo programma.' : ''].filter(Boolean).join('\n\n');
      if (t) n.title = t; else n.removeAttribute('title');
    }, true);

    // ── i titoli: clic, larghezza, trascinamento ──
    let colInVolo = null;
    testa.addEventListener('mousedown', (e) => {
      const m = e.target.closest('.fg-larga');
      if (m && e.button === 0) {
        e.preventDefault();
        const c = v.colonne.find((x) => x.c === Number(m.dataset.larga));
        const x0 = e.clientX;
        const w0 = larga(c);
        let w = w0;
        document.documentElement.classList.add('fg-allarga');
        const muovi = (ev) => {
          w = Math.round(Math.max(LARGA_MINIMA, Math.min(LARGA_MASSIMA, w0 + (ev.clientX - x0) / zoom())));
          larghe = { ...larghe, [c.c]: w };
          misura();
          rifai();
        };
        const fine = () => {
          document.removeEventListener('mousemove', muovi, true);
          document.removeEventListener('mouseup', fine, true);
          document.documentElement.classList.remove('fg-allarga');
          if (w !== w0) d.suLarga(c.c, w);
        };
        document.addEventListener('mousemove', muovi, true);
        document.addEventListener('mouseup', fine, true);
        return;
      }
      const t = e.target.closest('.fg-t');
      if (t && e.button === 0) d.preparaColonna(Number(t.dataset.c));
    });
    testa.addEventListener('dblclick', (e) => { const m = e.target.closest('.fg-larga'); if (m) d.suLarga(Number(m.dataset.larga), 0); });
    testa.addEventListener('click', (e) => {
      if (e.target.closest('.fg-larga')) return;
      if (e.target.closest('.fg-angolo')) { host.focus({ preventScroll: true }); tutto(); return; }
      const t = e.target.closest('.fg-t');
      if (!t) return;
      if (e.ctrlKey || e.metaKey) { host.focus({ preventScroll: true }); colonnaIntera(Number(t.dataset.c)); } else d.suOrdina(Number(t.dataset.c));
    });
    function colonnaIntera(c) {
      const j = v.colonne.findIndex((x) => x.c === c);
      if (j >= 0) scegli({ k: 0, K: v.righe - 1, j, J: j, colonna: true });
    }
    testa.addEventListener('dragstart', (e) => {
      const t = e.target.closest && e.target.closest('.fg-t');
      if (!t) return;
      colInVolo = Number(t.dataset.c);
      e.dataTransfer.effectAllowed = 'copyMove';
      d.portaVia(e.dataTransfer, { tipo: 'titolo', c: colInVolo });
      t.classList.add('fg-in-volo');
    });
    const mira = (e) => {
      const t = e.target.closest && e.target.closest('.fg-t');
      if (colInVolo == null || !t) return null;
      const r = t.getBoundingClientRect();
      const j = Number(t.dataset.j) + (e.clientX > r.left + r.width / 2 ? 1 : 0);
      return { t, dopo: e.clientX > r.left + r.width / 2, primaDi: v.colonne[j] ? v.colonne[j].c : null };
    };
    const senzaMira = () => { for (const n of testa.querySelectorAll('.fg-mira, .fg-mira-dopo')) n.classList.remove('fg-mira', 'fg-mira-dopo'); };
    testa.addEventListener('dragover', (e) => {
      const m = mira(e);
      if (!m) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      senzaMira();
      m.t.classList.add(m.dopo ? 'fg-mira-dopo' : 'fg-mira');
    });
    testa.addEventListener('dragleave', senzaMira);
    testa.addEventListener('drop', (e) => {
      const m = mira(e);
      senzaMira();
      if (!m) return;
      e.preventDefault();
      e.stopPropagation();
      if (m.primaDi !== colInVolo) d.suSposta(colInVolo, m.primaDi);
    });
    testa.addEventListener('dragend', () => { colInVolo = null; senzaMira(); for (const n of testa.querySelectorAll('.fg-in-volo')) n.classList.remove('fg-in-volo'); });

    // ── il tasto destro: la cella cliccata entra nella scelta, se non c'era ──
    // Il tasto Menu e Maiusc+F10 non hanno un puntatore: valgono per la cella scelta.
    let tastoMenuAlle = 0;
    host.addEventListener('keydown', (e) => { if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) tastoMenuAlle = Date.now(); }, true);
    host.addEventListener('contextmenu', (e) => {
      if (!v) return;
      const t = e.target.closest('.fg-t');
      if (t) { e.preventDefault(); colonnaIntera(Number(t.dataset.c)); d.suMenu(e, { tipo: 'titolo', c: Number(t.dataset.c), elemento: t }); return; }
      const s = e.target.closest('.fg-sopra .fg-riga');
      if (s) { e.preventDefault(); d.suMenu(e, { tipo: 'sopra', r: Number(s.dataset.r), testo: [...s.querySelectorAll('.fg-c')].map((n) => n._cella.t).join('\t'), elemento: s }); return; }
      const n = e.target.closest('.fg-corpo .fg-n');
      const dalTasto = Date.now() - tastoMenuAlle < 500;
      const q = n ? { k: Number(n.parentNode.dataset.k), K: Number(n.parentNode.dataset.k), j: 0, J: nCol() - 1 }
        : dalTasto && scelta ? { k: scelta.k, K: scelta.k, j: scelta.j, J: scelta.j } : doveSta(e.clientX, e.clientY);
      if (!q) return;
      e.preventDefault();
      if (!dentro(q, rettangolo())) scegli(q);
      const cella = datiCella(q.k, q.j);
      const nodo = (cellaDi(e.target)) || cornice;
      const r = cornice.getBoundingClientRect();
      d.suMenu(dalTasto ? { clientX: r.left + 12, clientY: Math.min(r.bottom, host.getBoundingClientRect().bottom - 20) } : e, { tipo: n ? 'riga' : 'cella', k: q.k, j: q.j, r: rigaVera(q.k), cella, elemento: nodo });
    });
    const datiRiga = (k) => { const b = blocchi.get(Math.floor(k / BLOCCO)); return b && b.righe ? b.righe[k % BLOCCO] : null; };
    const rigaVera = (k) => { const x = datiRiga(k); return x ? x.r : -1; };
    function datiCella(k, j) {
      const u = unioni.get(`${k}:${j}`);
      const x = datiRiga(k);
      return u ? u.cella : (x && x.celle[j]) || { t: '' };
    }

    // ── la tastiera ──
    const tutto = () => scegli({ k: 0, K: v.righe - 1, j: 0, J: nCol() - 1 });
    host.addEventListener('keydown', (e) => {
      if (!v || e.altKey) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); tutto(); return; }
      const s = scelta || { k: 0, K: 0, j: 0, J: 0 };
      const passo = Math.max(1, Math.floor(vistaAlta() / RIGA) - 1);
      const m = {
        ArrowDown: [mod ? v.righe : 1, 0], ArrowUp: [mod ? -v.righe : -1, 0], ArrowRight: [0, mod ? nCol() : 1], ArrowLeft: [0, mod ? -nCol() : -1],
        PageDown: [passo, 0], PageUp: [-passo, 0], Home: [mod ? -v.righe : 0, -nCol()], End: [mod ? v.righe : 0, nCol()], Tab: null, Enter: [1, 0],
      }[e.key];
      if (!m || (mod && e.key.startsWith('Page'))) return;
      e.preventDefault();
      if (!scelta) { scegli({ k: 0, j: 0 }, { porta: true }); return; }
      const K = limita(s.K + m[0], v.righe);
      const J = limita(s.J + m[1], nCol());
      scegli(e.shiftKey ? { k: s.k, j: s.j, K, J } : { k: K, j: J }, { porta: true });
    });

    function rifai() {
      for (const n of righe.values()) n.remove();
      righe.clear();
      finestraCol = colonneViste();
      disegnaTesta();
      disegnaSopra();
      disegna();
    }

    let atteso = false;
    host.addEventListener('scroll', () => {
      if (atteso) return;
      atteso = true;
      requestAnimationFrame(() => { atteso = false; disegna(); d.suScorri(); });
    });
    try { new ResizeObserver(() => disegna()).observe(host); } catch (_) {}
    const coloriPagina = () => {
      if (v && !host.hidden && carattereCambiato()) { misuraColonne(); misura(); rifai(); }
      const ora = getComputedStyle(document.body).backgroundColor || '#ffffff';
      if (ora === sfondo) return;
      sfondo = ora;
      if (v) rifai();
    };
    try { new MutationObserver(coloriPagina).observe(document.documentElement, { attributes: true, attributeFilter: ['data-sn-theme', 'style'] }); } catch (_) {}
    sfondo = getComputedStyle(document.body).backgroundColor || '#ffffff';

    /** La vista nuova al posto di quella di prima, tutta insieme: finché i dati non ci sono resta la vecchia. */
    async function mostra(foglio, nuova, { larghezze = {}, riga = null, tieni = false } = {}) {
      const mia = ++versione;
      const daRiga = riga != null ? Math.max(0, Math.min(riga, nuova.righe - 1)) : tieni ? Math.floor(punto().vero / RIGA) : 0;
      const b1 = Math.floor(Math.max(0, daRiga - MARGINE_RIGHE) / BLOCCO);
      const b2 = Math.floor((daRiga + Math.ceil(vistaAlta() / RIGA) + MARGINE_RIGHE) / BLOCCO);
      const da = b1 * BLOCCO;
      const [sopraNuovo, prime] = await Promise.all([
        nuova.prima ? d.chiedi('finestra', { i: foglio, da: 0, a: nuova.prima, sopra: true }) : { righe: [], unioni: [] },
        nuova.righe ? d.chiedi('finestra', { i: foglio, da, a: (b2 + 1) * BLOCCO }) : { righe: [], unioni: [] },
      ]);
      if (mia !== versione) return false;
      const cambiaFoglio = foglio !== i || !v;
      i = foglio;
      v = nuova;
      larghe = { ...larghezze };
      sopraDati = sopraNuovo;
      blocchi = new Map();
      unioni = new Map();
      for (let b = b1; b <= b2; b++) blocchi.set(b, { righe: prime.righe.slice((b - b1) * BLOCCO, (b - b1 + 1) * BLOCCO), unioni: [] });
      for (const u of prime.unioni) unioni.set(`${u.k}:${u.j}`, u);
      if (scelta && !tieni) scelta = null;
      if (scelta && (Math.max(scelta.k, scelta.K) >= v.righe || Math.max(scelta.j, scelta.J) >= nCol())) scelta = null;
      misuraColonne();
      misura();
      if (cambiaFoglio) host.scrollLeft = 0;
      if (riga != null) { if (riga > 0) scorriA(daRiga * RIGA); else host.scrollTop = 0; } else if (!tieni) host.scrollTop = Math.min(host.scrollTop, nSopra() * RIGA);
      rifai();
      d.suScelta();
      return true;
    }

    return {
      mostra,
      scelta: rettangolo,
      scegli,
      ancora: () => scelta,
      larghezzaDi,
      larga: (c) => larga(v.colonne.find((x) => x.c === c)),
      primaRiga: () => (v ? Math.floor(punto().vero / RIGA) : 0),
      ridisegna: rifai,
      fuoco: () => host.focus({ preventScroll: true }),
    };
  }

  global.SN_FOGLIO_GRIGLIA = Object.freeze({ crea, RIGA });
})(window);
