// L'onda del lettore audio (#3492): il disegno, il clic che porta lì, il pezzo scelto trascinando, le bandierine dei
// segni. Non sa cosa suona: chiede a chi la crea e gli racconta i gesti. Prove: tests/lettore-audio.spec.mjs.

(function (global) {
  'use strict';

  const L = global.SN_LETTORE_AUDIO;
  const SOGLIA = 5;
  // Un pezzo più corto di così è un clic mosso, non un passaggio da ripetere.
  const PEZZO_MIN_S = 0.4;
  const TRATTO = 3;
  const PASSO = 5;
  const RIGA_SEGNO = 22;

  // `su`: { vai(t), pezzo(p, fine), pezzoRiparti(), segno(i), segnoMenu(i, x, y, nodo), menu(t, x, y), pezzoMenu(x, y, nodo),
  //         sopra(t) → testo dell'etichetta, trascina(e) }
  function crea(contenitore, su) {
    const tela = document.createElement('canvas');
    tela.className = 'au-tela';
    const etichetta = document.createElement('div');
    etichetta.className = 'au-etichetta';
    etichetta.hidden = true;
    const corpo = document.createElement('div');
    corpo.className = 'au-pezzo';
    corpo.hidden = true;
    corpo.draggable = true;
    corpo.innerHTML = '<span class="au-bordo" data-bordo="da"></span><span class="au-bordo" data-bordo="a"></span>';
    const bandierine = document.createElement('div');
    bandierine.className = 'au-segni';
    contenitore.append(tela, corpo, bandierine, etichetta);
    contenitore.tabIndex = 0;
    contenitore.setAttribute('role', 'slider');
    contenitore.setAttribute('aria-label', 'Punto dell\'ascolto');

    let onda = null;
    let durata = 0;
    let t = 0;
    let pezzo = null;
    let acceso = null;
    let segni = [];
    let mouse = null;
    let livelli = null;
    let colori = null;

    const largo = () => contenitore.clientWidth || 1;
    const aX = (s) => (durata ? (s / durata) * largo() : 0);
    const aT = (x) => (durata ? Math.max(0, Math.min(durata, (x / largo()) * durata)) : 0);
    // Con lo zoom del testo della pagina il rettangolo e la larghezza hanno unità diverse.
    const xDi = (e) => { const r = contenitore.getBoundingClientRect(); return ((e.clientX - r.left) / (r.width || 1)) * largo(); };

    // Le ampiezze di ogni tratto a schermo: il più forte del suo pezzetto, sul più forte del brano.
    function calcola() {
      livelli = null;
      if (!onda || !onda.punti.length) return;
      const n = Math.max(1, Math.floor(largo() / PASSO));
      const amp = (v) => (v ? 10 ** (((v / 255) * 60 - 60) / 20) : 0);
      let massimo = 0;
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const da = Math.floor((i / n) * onda.punti.length);
        const a = Math.max(da + 1, Math.floor(((i + 1) / n) * onda.punti.length));
        let s = 0;
        for (let k = da; k < a; k++) s += amp(onda.punti[k]);
        out[i] = s / (a - da);
        massimo = Math.max(massimo, out[i]);
      }
      if (massimo) for (let i = 0; i < n; i++) out[i] = (out[i] / massimo) ** 0.75;
      livelli = out;
    }

    function leggiColori() {
      const s = getComputedStyle(contenitore);
      colori = { suonato: s.getPropertyValue('--sn-accent').trim(), resto: s.getPropertyValue('--au-resto').trim() || s.color, fg: s.getPropertyValue('--sn-fg').trim() };
    }

    function disegna() {
      const dpr = global.devicePixelRatio || 1;
      const w = largo();
      const h = contenitore.clientHeight || 1;
      if (tela.width !== Math.round(w * dpr) || tela.height !== Math.round(h * dpr)) {
        tela.width = Math.round(w * dpr);
        tela.height = Math.round(h * dpr);
        calcola();
      }
      if (!colori) leggiColori();
      const c = tela.getContext('2d');
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);
      const mezzo = h / 2;
      const px = aX(t);
      const n = livelli ? livelli.length : Math.floor(w / PASSO);
      const giro = (da, a, colore) => {
        c.fillStyle = colore;
        c.beginPath();
        for (let i = 0; i < n; i++) {
          const x = i * PASSO;
          if (x + TRATTO <= da || x >= a) continue;
          const alto = Math.max(1.5, (livelli ? livelli[i] : 0) * (mezzo - 8));
          c.roundRect(x, mezzo - alto, TRATTO, alto * 2, 1.5);
        }
        c.fill();
      };
      c.save();
      c.beginPath(); c.rect(px, 0, w - px, h); c.clip();
      giro(px, w, colori.resto);
      c.restore();
      c.save();
      c.beginPath(); c.rect(0, 0, px, h); c.clip();
      giro(0, px, colori.suonato);
      c.restore();
      if (acceso) {
        // Col colore del testo su una fascia: si distingue anche da ciò che è già suonato.
        const da = aX(acceso.da);
        const a = aX(acceso.a);
        c.save();
        c.beginPath(); c.rect(da, 0, a - da, h); c.clip();
        c.clearRect(da, 0, a - da, h);
        c.globalAlpha = 0.22;
        c.fillStyle = colori.suonato;
        c.fillRect(da, 0, a - da, h);
        c.globalAlpha = 1;
        giro(da, a, colori.fg);
        c.restore();
      }
      if (durata) {
        c.fillStyle = colori.fg;
        c.fillRect(Math.min(w - 1.5, Math.max(0, px - 0.75)), 4, 1.5, h - 8);
      }
    }

    function posaPezzo() {
      corpo.hidden = !pezzo || !durata;
      if (corpo.hidden) return;
      corpo.style.left = `${(pezzo.da / durata) * 100}%`;
      corpo.style.width = `${((pezzo.a - pezzo.da) / durata) * 100}%`;
      corpo.title = `${L.tempo(pezzo.da)}–${L.tempo(pezzo.a)}, ${Math.round((pezzo.a - pezzo.da) * 10) / 10}`.replace('.', ',') + ' s';
    }

    function posaSegni() {
      bandierine.replaceChildren(...(durata ? segni : []).map((s, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'au-segno';
        b.style.left = `${(s.t / durata) * 100}%`;
        b.innerHTML = '<span></span>';
        b.firstChild.textContent = s.nome;
        b.title = `${s.nome ? `${s.nome}, ` : ''}${L.tempo(s.t)}`;
        b.addEventListener('click', (e) => { e.stopPropagation(); su.segno(i); });
        b.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); su.segnoMenu(i, e.clientX, e.clientY, b); });
        return b;
      }));
      sfalsa();
    }

    // Il nome di un segno scende di riga quando coprirebbe quello prima; finite le righe resta la linguetta senza nome,
    // che lo dice all'hover.
    function sfalsa() {
      const righe = Array.from({ length: Math.max(1, Math.floor((contenitore.clientHeight - 8) / RIGA_SEGNO)) }, () => -Infinity);
      [...bandierine.children].forEach((b, i) => {
        const nome = b.firstChild;
        nome.classList.remove('stretto');
        const x = aX(segni[i].t);
        const r = righe.findIndex((fine) => fine <= x);
        nome.classList.toggle('stretto', r < 0);
        nome.style.top = `${Math.max(0, r) * RIGA_SEGNO}px`;
        if (r >= 0) righe[r] = x + nome.offsetWidth + 2;
      });
    }

    function aria() {
      contenitore.setAttribute('aria-valuemin', '0');
      contenitore.setAttribute('aria-valuemax', String(Math.round(durata)));
      contenitore.setAttribute('aria-valuenow', String(Math.round(t)));
      contenitore.setAttribute('aria-valuetext', `${L.tempo(t)} di ${L.tempo(durata)}`);
    }

    // ── gesti ────────────────────────────────────────────────────────────────
    contenitore.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !durata || e.target.closest('.au-segno')) return;
      const x = xDi(e);
      const bordo = e.target.dataset && e.target.dataset.bordo;
      // Il corpo del pezzo si porta via col trascinamento del sistema: il clic lo gestisce il suo ascoltatore.
      if (!bordo && e.target.closest('.au-pezzo')) return;
      mouse = { x, bordo, mosso: false, prima: pezzo };
      try { contenitore.setPointerCapture(e.pointerId); } catch (_) {}
      if (bordo) e.preventDefault();
    });
    contenitore.addEventListener('pointermove', (e) => {
      const x = xDi(e);
      mostraEtichetta(x, e);
      if (!mouse) return;
      if (!mouse.mosso && Math.abs(x - mouse.x) < SOGLIA) return;
      mouse.mosso = true;
      if (mouse.bordo) {
        const altro = mouse.bordo === 'da' ? mouse.prima.a : mouse.prima.da;
        const qui = aT(x);
        pezzo = { da: Math.min(qui, altro), a: Math.max(qui, altro) };
      } else pezzo = { da: aT(Math.min(mouse.x, x)), a: aT(Math.max(mouse.x, x)) };
      posaPezzo();
      su.pezzo(pezzo, false);
    });
    const lascia = (e) => {
      if (!mouse) return;
      const m = mouse;
      mouse = null;
      if (e.type === 'pointercancel') { pezzo = m.prima; posaPezzo(); return; }
      if (!m.mosso) { if (!m.bordo) su.vai(aT(m.x)); return; }
      if (!pezzo || pezzo.a - pezzo.da < PEZZO_MIN_S) { pezzo = m.prima; posaPezzo(); if (!m.bordo) su.vai(aT(m.x)); return; }
      su.pezzo(pezzo, true, m.prima);
    };
    contenitore.addEventListener('pointerup', lascia);
    contenitore.addEventListener('pointercancel', lascia);
    contenitore.addEventListener('pointerleave', () => { if (!mouse) etichetta.hidden = true; });
    contenitore.addEventListener('contextmenu', (e) => {
      if (!durata) return;
      e.preventDefault();
      if (e.target.closest('.au-pezzo')) su.pezzoMenu(e.clientX, e.clientY, corpo);
      else su.menu(aT(xDi(e)), e.clientX, e.clientY);
    });
    corpo.addEventListener('click', (e) => { if (!e.target.dataset.bordo) su.pezzoRiparti(); });
    corpo.addEventListener('dragstart', (e) => { if (mouse) e.preventDefault(); else su.trascina(e); });

    function mostraEtichetta(x, e) {
      if (!durata || e.target.closest('.au-segno')) { etichetta.hidden = true; return; }
      etichetta.textContent = su.sopra(aT(x));
      etichetta.hidden = false;
      const mezzo = etichetta.offsetWidth / 2;
      etichetta.style.left = `${Math.max(mezzo, Math.min(largo() - mezzo, x))}px`;
    }

    new ResizeObserver(() => { calcola(); disegna(); sfalsa(); }).observe(contenitore);
    // Il tema può cambiare a pagina aperta, anche dal sistema.
    new MutationObserver(() => { colori = null; disegna(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-sn-theme', 'style', 'class'] });

    return {
      carica({ onda: o, durata: d }) { if (o !== undefined) onda = o; if (d !== undefined) durata = d; calcola(); posaPezzo(); posaSegni(); disegna(); aria(); },
      punto(x) { t = x; disegna(); aria(); },
      pezzo(p) { pezzo = p; posaPezzo(); disegna(); },
      accendi(p) { acceso = p; disegna(); },
      segni(s) { segni = s; posaSegni(); },
      nodoSegno: (i) => bandierine.children[i] || null,
      staTrascinando: () => !!mouse,
    };
  }

  global.SN_AUDIO_ONDA = { crea };
})(window);
