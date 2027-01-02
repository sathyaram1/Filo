// La carta e il cartellino della barra sinistra (#4318): quelli della destra allo specchio, con lo stesso motore
// (src/shared/linguettaDestra.js). Il main dice dov'è il puntatore e quando la vista serve (src/main/barra/carta.js).

(function (global) {
  'use strict';

  const L = global.SN_LINGUETTA_DESTRA;
  const root = document.documentElement;
  // La f di Filo è quella delle icone, senza il suo riquadro: qui cambia posto, verso e spessore.
  const F = new DOMParser().parseFromString(global.SN_ICONS.filoLogo(24), 'text/html').querySelector('svg').innerHTML;
  // Con una risposta la carta resta fuori un poco di più, per la f.
  const PIU_FUORI = 6;
  // Gli ultimi pixel prima del bordo: lì la carta è già tutta fuori.
  const TUTTA = 6;

  // p: { apri({ spinta }), fuori(si), menu(dati) }
  function crea(p) {
    const nodo = document.createElement('div');
    nodo.className = 'pd-linguetta cs-linguetta';
    nodo.innerHTML = L.DISEGNO;
    const elTag = nodo.querySelector('.pd-cartellino');
    const elCarta = nodo.querySelector('.pd-carta');
    for (const el of [elTag, elCarta]) {
      const specchio = document.createElement('span');
      specchio.className = 'cs-specchio';
      specchio.append(el.querySelector('svg'));
      el.replaceChildren(specchio);
      el.setAttribute('aria-label', 'Apri la barra laterale');
      el.tabIndex = -1;
    }
    const segno = elTag.querySelector('.pd-segno');
    segno.setAttribute('transform', 'translate(37 9.5) scale(-.88 .88)');
    segno.setAttribute('stroke-width', '2');
    segno.innerHTML = F;
    // Il filo della carta, e al suo posto la f quando Filo ha risposto.
    const svg = elCarta.querySelector('svg');
    const NS = 'http://www.w3.org/2000/svg';
    const legato = document.createElementNS(NS, 'g');
    legato.setAttribute('class', 'cs-legato');
    legato.append(...[...svg.children].slice(1));
    const effe = document.createElementNS(NS, 'g');
    effe.setAttribute('class', 'cs-effe');
    effe.setAttribute('transform', 'translate(22.5 22) scale(-.84 .84)');
    effe.innerHTML = F;
    svg.append(legato, effe);
    document.body.appendChild(nodo);

    const [tag, carta] = L.pezzi(elTag, elCarta);
    let s = { aperta: false, carta: false, opzioni: { spinta: true, sporge: 20, da: 12 } };
    let tira = 0;
    let prima = 0;
    let gira = 0;
    let detto = false;
    let mx = null;
    let my = 0;
    let largo = 1200;
    let premuto = false;
    let sosta = null;
    let sostaY = 0;
    // La barra non si apre a chi non ha mosso il mouse: un pezzo uscito sotto una mano ferma non è una scelta.
    let mosso = false;
    // Il menu del tasto destro è su questo pezzo: fermarsi qui non apre la barra sotto al menu.
    let menu = false;

    const ferma = () => matchMedia('(prefers-reduced-motion: reduce)').matches || Number(getComputedStyle(root).getPropertyValue('--sn-motion')) === 0;
    const fattore = () => Number(getComputedStyle(root).getPropertyValue('--sn-motion')) || 1;

    function corri() {
      if (gira) return;
      root.classList.toggle('pd-ferma', ferma());
      prima = performance.now();
      gira = requestAnimationFrame(passo);
    }
    function passo(ora) {
      const immobile = root.classList.contains('pd-ferma');
      const dt = Math.min(0.05, Math.max(0, (ora - prima) / 1000)) / fattore();
      let vivo = false;
      prima = ora;
      for (const q of [tag, carta]) {
        const meta = q.verso ? q.verso + (q === tag ? tira : 0) : 0;
        if (immobile) { q.x = meta; q.v = 0; } else L.molla(q, meta, dt);
        if (L.arrivato(q, meta)) { q.x = meta; q.v = 0; } else vivo = true;
        q.el.style.transform = `translateX(${(q.x - q.larga).toFixed(2)}px)`;
        q.el.style.visibility = q.x > 0.3 ? 'visible' : 'hidden';
      }
      if (!tag.x && !tag.verso) nodo.classList.remove('pd-invita');
      const fuori = tag.x > 0 || carta.x > 0 || !!tag.verso || !!carta.verso;
      if (fuori !== detto) { detto = fuori; p.fuori(fuori); }
      guardaSosta();
      gira = vivo ? requestAnimationFrame(passo) : 0;
    }

    function verso() {
      if (s.aperta || !s.carta || tag.verso) return 0;
      const sporge = s.opzioni.sporge;
      if (s.risposta) return sporge + PIU_FUORI;
      if (s.bordo) return sporge;
      if (mx === null || premuto) return 0;
      const da = largo * s.opzioni.da / 100;
      const v = Math.max(0, Math.min(1, (da - mx) / Math.max(1, da - TUTTA)));
      return v && root.classList.contains('pd-ferma') ? sporge : sporge * v;
    }

    // Dalla geometria: un pezzo che esce sotto un mouse fermo non manda eventi.
    function sopra() {
      if (mx === null || !mosso || premuto || s.aperta || s.opzioni.spinta === false) return false;
      return [tag, carta].some((q) => {
        if (q.x < 4) return false;
        const r = q.el.getBoundingClientRect();
        return mx >= 0 && mx <= q.x + 2 && my >= r.top && my <= r.bottom;
      });
    }
    const fermaSosta = () => { clearTimeout(sosta); sosta = null; };
    // Chi passa in verticale sta scorrendo lungo il bordo: più del tremolio di una mano fa ripartire l'attesa.
    function guardaSosta() {
      if (!sopra()) { fermaSosta(); menu = false; return; }
      if (menu) return;
      if (sosta && Math.abs(my - sostaY) > L.TREMOLIO) fermaSosta();
      if (sosta) return;
      sostaY = my;
      sosta = setTimeout(() => { sosta = null; if (sopra()) p.apri({ spinta: true }); }, L.SOSTA_MS);
    }

    function puntatore(d) {
      if (!d) { mx = null; tira = 0; mosso = false; } else {
        if (mx !== null && (d.x !== mx || d.y !== my)) mosso = true;
        mx = d.x;
        my = d.y;
        if (d.largo) largo = d.largo;
        premuto = !!d.premuto;
        if (tag.verso && !root.classList.contains('pd-ferma')) {
          tira = Math.max(0, 1 - Math.hypot(mx, my - (elTag.offsetTop + 20)) / L.TIRA_DA) * L.TIRA_PX;
        }
      }
      carta.verso = verso();
      corri();
      guardaSosta();
    }

    // Sopra questa vista il puntatore lo sente lei, anche nel vuoto accanto alla carta: la pagina lo dà per uscito.
    let dentro = false;
    document.addEventListener('pointermove', (e) => {
      if (!e.isTrusted || s.aperta) return;
      dentro = true;
      puntatore({ x: e.clientX, y: e.clientY, premuto: !!e.buttons });
    }, { capture: true, passive: true });
    root.addEventListener('pointerleave', () => { if (!dentro) return; dentro = false; if (!s.aperta) puntatore(null); });

    for (const el of [elTag, elCarta]) {
      el.addEventListener('click', (e) => { if (e.isTrusted) p.apri({}); });
      // Tirarlo verso la pagina è il gesto che la forma suggerisce.
      el.addEventListener('pointerdown', (e) => {
        if (!e.isTrusted) return;
        fermaSosta();
        menu = e.button === 2;
        if (e.button !== 0) return;
        const da = e.clientX;
        try { el.setPointerCapture(e.pointerId); } catch (_) {}
        const tirato = (ev) => { if (ev.clientX - da > 5) { smetti(); p.apri({}); } };
        const smetti = () => { el.removeEventListener('pointermove', tirato); for (const ev of ['pointerup', 'pointercancel']) el.removeEventListener(ev, smetti); };
        el.addEventListener('pointermove', tirato);
        for (const ev of ['pointerup', 'pointercancel']) el.addEventListener(ev, smetti);
      });
      el.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (!e.isTrusted) return;
        fermaSosta();
        p.menu({ [el === elTag ? 'cartellino' : 'carta']: true, x: Math.round(e.clientX), y: Math.round(e.clientY) });
      });
    }

    return {
      nodo,
      // Dal main: il puntatore sulla pagina, o null se se n'è andato. Mentre è sopra un pezzo vale quello di qui.
      puntatore(d) { if (d || !dentro) puntatore(d); },
      stato(nuovo) {
        const invito = !!s.invito;
        s = nuovo;
        nodo.classList.toggle('cs-risposta', !!s.risposta);
        if (s.aperta) {
          // La barra che entra prende il loro posto.
          fermaSosta();
          for (const q of [tag, carta]) { q.verso = 0; q.x = 0; q.v = 0; }
          tira = 0; mx = null; dentro = false; mosso = false;
        } else if (s.invito && !invito) { tag.verso = L.LARGO_TAG; nodo.classList.add('pd-invita'); mosso = false; } else if (!s.invito) { tag.verso = 0; tira = 0; }
        carta.verso = verso();
        corri();
      },
    };
  }

  global.SN_CARTA_SINISTRA = Object.freeze({ crea });
})(typeof globalThis !== 'undefined' ? globalThis : this);
