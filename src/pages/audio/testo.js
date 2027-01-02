// Il testo di un audio nel suo lettore (#3492): paragrafi col minuto a lato, ogni frase suona al clic e si corregge col
// doppio clic. Segue l'ascolto finché l'utente non scorre da sé. Prove: tests/lettore-audio.spec.mjs.

(function (global) {
  'use strict';

  const L = global.SN_LETTORE_AUDIO;
  // Un paragrafo ogni tanto dà un minuto a cui appigliarsi, anche in un'ora di parlato senza pause.
  const PARAGRAFO_S = 40;
  const TORNA_A_SEGUIRE_MS = 8000;

  const BOZZA_MS = 500;

  // `su`: { suona(t), comEra(), rimetti(comEra), corretta(frase, testo), bozza(frase, testo | null), menu(frase, x, y, nodo), titolo() }
  function crea(contenitore, su) {
    let frasi = [];
    let nodi = [];
    let corrente = -1;
    let scorsoAlle = 0;
    let mioScorrimento = 0;
    let inModifica = null;
    // Frasi nuove arrivate mentre se ne corregge una: si disegnano a correzione finita.
    let arrivate = false;
    let prima = null;
    const indice = (f) => frasi.findIndex((x) => x.da === f.da);

    const foglio = document.createElement('div');
    foglio.className = 'au-righe';
    contenitore.appendChild(foglio);

    function paragrafi() {
      const out = [];
      let p = null;
      frasi.forEach((f, i) => {
        if (!p || f.da - p.da >= PARAGRAFO_S) { p = { da: f.da, frasi: [] }; out.push(p); }
        p.frasi.push(i);
      });
      return out;
    }

    function disegna() {
      const daTenere = contenitore.scrollTop;
      nodi = [];
      foglio.replaceChildren(...paragrafi().map((p) => {
        const r = document.createElement('div');
        r.className = 'au-riga';
        const m = document.createElement('button');
        m.type = 'button';
        m.className = 'au-minuto';
        m.textContent = L.tempo(p.da);
        m.title = 'Ascolta da qui';
        m.addEventListener('click', () => su.suona(p.da));
        const t = document.createElement('p');
        for (const i of p.frasi) {
          const s = document.createElement('span');
          s.className = 'au-frase';
          s.textContent = frasi[i].testo;
          s.dataset.i = String(i);
          s.title = L.tempo(frasi[i].da);
          nodi[i] = s;
          t.append(s, ' ');
        }
        r.append(m, t);
        return r;
      }));
      contenitore.scrollTop = daTenere;
      segna(corrente, false);
      if (cerca.testo) trova(cerca.testo, cerca, { ferma: true });
    }

    function segna(i, scorri = true, subito = false) {
      if (nodi[corrente]) nodi[corrente].classList.remove('ora');
      corrente = i;
      const n = nodi[i];
      if (!n) return;
      n.classList.add('ora');
      if (scorri && !inModifica && Date.now() - scorsoAlle > TORNA_A_SEGUIRE_MS && getSelection().isCollapsed) porta(n, subito);
    }

    // `contenitore` scorre da sé: scrollIntoView muoverebbe anche la pagina.
    function porta(n, subito) {
      const c = contenitore.getBoundingClientRect();
      const r = n.getBoundingClientRect();
      const sotto = r.bottom > c.bottom - c.height * 0.25;
      const sopra = r.top < c.top + 24;
      if (!sotto && !sopra) return;
      mioScorrimento = Date.now();
      contenitore.scrollBy({ top: r.top - c.top - c.height * 0.3, behavior: subito ? 'auto' : global.SN_THEME_TOKENS.scrollBehavior(document) });
    }
    for (const ev of ['wheel', 'touchmove', 'pointerdown']) contenitore.addEventListener(ev, () => { scorsoAlle = Date.now(); }, { passive: true });
    contenitore.addEventListener('keydown', (e) => { if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key)) scorsoAlle = Date.now(); });
    contenitore.addEventListener('scroll', () => { if (Date.now() - mioScorrimento > 900) scorsoAlle = Date.now(); }, { passive: true });

    const fraseDi = (e) => { const n = e.target.closest && e.target.closest('.au-frase'); return n ? { n, f: frasi[Number(n.dataset.i)], i: Number(n.dataset.i) } : null; };

    foglio.addEventListener('click', (e) => {
      const x = fraseDi(e);
      if (e.detail <= 1) prima = null;
      if (!x || inModifica || e.detail > 1 || !getSelection().isCollapsed) return;
      prima = su.comEra();
      su.suona(x.f.da);
      scorsoAlle = 0;
    });
    // Il primo dei due clic ha già fatto partire la frase: chi corregge ritrova l'audio com'era.
    foglio.addEventListener('dblclick', (e) => {
      const x = fraseDi(e);
      if (!x || inModifica) return;
      if (prima) su.rimetti(prima);
      modifica(x.i, e);
    });
    foglio.addEventListener('contextmenu', (e) => {
      const x = fraseDi(e);
      // Su una selezione il menu è quello di Filo: copia, traduci, cerca, chiedi.
      if (!x || inModifica || !getSelection().isCollapsed) return;
      e.preventDefault();
      // Il testo che insegue l'audio scorrerebbe sotto il menu e lo chiuderebbe: qui l'utente sta scegliendo.
      scorsoAlle = Date.now();
      contenitore.scrollTo({ top: contenitore.scrollTop, behavior: 'instant' });
      su.menu(x.f, e.clientX, e.clientY, x.n);
    });

    function modifica(i, e = null) {
      const n = nodi[i];
      const f = frasi[i];
      if (!n || !f) return;
      inModifica = n;
      n.contentEditable = 'plaintext-only';
      n.setAttribute('data-si-conserva', '');
      n.classList.add('modifica');
      n.focus();
      const qui = e && document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      const s = getSelection();
      s.removeAllRanges();
      if (qui && n.contains(qui.startContainer)) s.addRange(qui);
      const scritto = () => n.textContent.replace(/\s+/g, ' ').trim();
      // Ciò che si scrive si salva da solo, anche chiudendo la scheda prima di Invio.
      let salvata = false;
      let attesa = null;
      const alTasto = () => {
        clearTimeout(attesa);
        attesa = setTimeout(() => { const t = scritto(); if (t) { salvata = true; su.bozza(f, t); } }, BOZZA_MS);
      };
      const fine = (tieni) => {
        if (inModifica !== n) return;
        inModifica = null;
        clearTimeout(attesa);
        n.removeEventListener('input', alTasto);
        n.removeEventListener('blur', alBlur);
        n.removeEventListener('keydown', tasti);
        n.contentEditable = 'false';
        n.removeAttribute('contenteditable');
        n.classList.remove('modifica');
        s.removeAllRanges();
        const nuovo = scritto();
        n.textContent = f.testo;
        if (tieni && nuovo && nuovo !== f.testo) su.corretta(f, nuovo);
        else if (salvata) su.bozza(f, null);
        if (arrivate) { arrivate = false; disegna(); }
      };
      const alBlur = () => fine(true);
      const tasti = (ev) => {
        ev.stopPropagation();
        if (ev.key === 'Enter') { ev.preventDefault(); fine(true); }
        if (ev.key === 'Escape') { ev.preventDefault(); fine(false); }
      };
      n.addEventListener('input', alTasto);
      n.addEventListener('blur', alBlur);
      n.addEventListener('keydown', tasti);
    }

    // ── ciò che esce: il passaggio dice il minuto e il file ──────────────────
    function frasiScelte() {
      const s = getSelection();
      if (!s.rangeCount || s.isCollapsed) return [];
      const r = s.getRangeAt(0);
      return nodi.map((n, i) => (n && r.intersectsNode(n) ? i : -1)).filter((i) => i >= 0);
    }
    foglio.addEventListener('dragstart', (e) => {
      const scelte = frasiScelte();
      if (!scelte.length) return;
      e.dataTransfer.clearData();
      e.dataTransfer.setData('text/plain', L.citazione({ da: frasi[scelte[0]].da, testo: getSelection().toString().replace(/\s+/g, ' ').trim() }, su.titolo()));
      e.dataTransfer.effectAllowed = 'copy';
    });

    // ── la ricerca ───────────────────────────────────────────────────────────
    const cerca = { testo: '', maiuscole: false, intere: false, trovati: [], qui: -1 };
    const evidenzia = (nome, ranges) => {
      if (!global.CSS || !CSS.highlights) return;
      if (ranges.length) CSS.highlights.set(nome, new Highlight(...ranges)); else CSS.highlights.delete(nome);
    };
    function trova(testo, { maiuscole = false, intere = false } = {}, { ferma = false } = {}) {
      const era = cerca.testo === testo ? cerca.qui : -1;
      Object.assign(cerca, { testo, maiuscole, intere, trovati: [], qui: -1 });
      if (testo.trim()) {
        const q = testo.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
        const re = new RegExp(intere ? `(?<![\\p{L}\\p{N}])${q}(?![\\p{L}\\p{N}])` : q, `gu${maiuscole ? '' : 'i'}`);
        nodi.forEach((n, i) => {
          const nodo = n && n.firstChild;
          if (!nodo) return;
          for (const m of frasi[i].testo.matchAll(re)) {
            const r = new Range();
            try { r.setStart(nodo, m.index); r.setEnd(nodo, m.index + m[0].length); } catch (_) { continue; }
            cerca.trovati.push({ i, r });
          }
        });
      }
      evidenzia('au-trovati', cerca.trovati.map((x) => x.r));
      if (ferma) { cerca.qui = Math.min(era, cerca.trovati.length - 1); evidenziaQui(); } else passa(1);
      return { quanti: cerca.trovati.length, qui: cerca.qui };
    }
    function evidenziaQui() { evidenzia('au-qui', cerca.trovati[cerca.qui] ? [cerca.trovati[cerca.qui].r] : []); }
    function passa(verso) {
      const n = cerca.trovati.length;
      cerca.qui = n ? (cerca.qui + verso + n) % n : -1;
      evidenziaQui();
      if (n) { scorsoAlle = Date.now(); porta(nodi[cerca.trovati[cerca.qui].i], true); }
      return { quanti: n, qui: cerca.qui, frase: n ? frasi[cerca.trovati[cerca.qui].i] : null };
    }

    return {
      metti(f) { frasi = f; if (inModifica) arrivate = true; else disegna(); },
      /** Il testo di un altro file, dal principio. */
      nuovo(f) { corrente = -1; scorsoAlle = 0; frasi = f; disegna(); contenitore.scrollTop = 0; },
      a(t, subito = false) { const i = L.fraseA(frasi, t); if (i !== corrente) segna(i, true, subito); },
      cambia(frase) { const n = nodi[indice(frase)]; if (n) n.textContent = frase.testo; },
      modifica: (frase) => modifica(indice(frase)),
      sotto(frase, testo) {
        const n = nodi[indice(frase)];
        if (!n) return;
        const gia = n.nextElementSibling;
        if (gia && gia.classList.contains('au-sotto')) gia.remove();
        if (!testo) return;
        const s = document.createElement('span');
        s.className = 'au-sotto';
        s.textContent = testo;
        n.after(s);
      },
      trova, passa,
      segui() { scorsoAlle = 0; if (nodi[corrente]) porta(nodi[corrente], false); },
    };
  }

  global.SN_AUDIO_TESTO = { crea };
})(window);
