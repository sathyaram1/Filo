// Il piano sopra la foto aperta (#3489): la tela dal vivo di un gesto, il riquadro di ritaglio, i segni e le coperture da
// prendere in mano, le scritte, l'originale tenendo premuto. Lo stato è della sessione (fotoRitocco.js); qui solo gesti.

(function (global) {
  'use strict';

  const SVG = 'http://www.w3.org/2000/svg';
  // Fermi col tasto giù per questo tempo si rivede l'originale; muovendosi di più si sta disegnando o trascinando.
  const TIENI_MS = 350;
  const FERMO_PX = 4;
  const MANIGLIE = ['n', 's', 'e', 'o', 'ne', 'no', 'se', 'so'];

  const el = (nome, attr = {}) => {
    const n = document.createElementNS(SVG, nome);
    for (const [k, v] of Object.entries(attr)) n.setAttribute(k, v);
    return n;
  };
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // L'angolo `i` di un rettangolo (anche girato) va in P tenendo fermo quello opposto, lungo i suoi lati.
  function conAngolo(pts, i, P) {
    const o = pts[(i + 2) % 4];
    const verso = (q) => { const d = dist(q, o) || 1; return [(q[0] - o[0]) / d, (q[1] - o[1]) / d]; };
    const u = verso(pts[(i + 1) % 4]);
    const v = verso(pts[(i + 3) % 4]);
    const du = (P[0] - o[0]) * u[0] + (P[1] - o[1]) * u[1];
    const dv = (P[0] - o[0]) * v[0] + (P[1] - o[1]) * v[1];
    const out = pts.slice();
    out[(i + 1) % 4] = [o[0] + u[0] * du, o[1] + u[1] * du];
    out[(i + 3) % 4] = [o[0] + v[0] * dv, o[1] + v[1] * dv];
    out[i] = [o[0] + u[0] * du + v[0] * dv, o[1] + u[1] * du + v[1] * dv];
    return out;
  }

  function crea(sess) {
    const M = global.SN_FOTO_MODIFICHE;
    const FR = global.SN_FOTO_RITOCCO;
    const opts = sess.opts;
    const radice = document.createElement('div');
    radice.className = 'fr-piano';
    radice.hidden = true;
    const tela = document.createElement('canvas');
    tela.className = 'fr-tela';
    const svg = el('svg', { class: 'fr-segni' });
    const taglio = document.createElement('div');
    taglio.className = 'fr-ritaglio';
    taglio.hidden = true;
    taglio.innerHTML = `<div class="fr-scuro"></div><div class="fr-riquadro" data-maniglia="sposta">${MANIGLIE.map((m) => `<span class="fr-maniglia fr-m-${m}" data-maniglia="${m}"></span>`).join('')}</div>`;
    radice.append(tela, svg, taglio);
    (opts.ospite || document.body).appendChild(radice);
    const misura = document.createElement('canvas').getContext('2d');

    let box = { x: 0, y: 0, w: 1, h: 1 };
    let modo = { viva: false, intera: false, tieni: false };
    let gesto = null;
    let scritta = null;
    let spinta = null;
    let imgCoperta = null;

    // ── dove sta la foto sullo schermo ──
    function posa() {
      if (radice.hidden) return;
      const img = opts.bersaglio && opts.bersaglio();
      const r = img && img.isConnected ? img.getBoundingClientRect() : null;
      if (!r || !r.width) { radice.style.visibility = 'hidden'; return; }
      radice.style.visibility = '';
      let b = { x: r.left, y: r.top, w: r.width, h: r.height };
      const c = sess.stato();
      if (modo.tieni && (c.ritaglio || c.rot || c.angolo)) {
        // L'originale ha la sua forma: sta dove sta la foto, senza spostare il resto della pagina.
        const f = sess.foto();
        const a = f.bitmap.width / f.bitmap.height;
        const spazio = opts.area ? opts.area() : { x: b.x, y: b.y, w: b.w, h: b.w / a };
        const w = Math.min(spazio.w, spazio.h * a);
        b = opts.area ? { x: spazio.x + (spazio.w - w) / 2, y: spazio.y + (spazio.h - w / a) / 2, w, h: w / a } : { x: b.x, y: b.y, w, h: w / a };
      }
      box = b;
      global.SN_PUNTI_FINESTRA.annulla(radice);
      Object.assign(radice.style, { left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
      const f = opts.finestra && opts.finestra();
      // Il ritaglio si prende anche da fuori, per girare: lì la finestra taglia, la foto no.
      radice.style.clipPath = f ? `inset(${Math.max(-60, f.y - b.y)}px ${Math.max(-60, b.x + b.w - f.x - f.w)}px ${Math.max(-60, b.y + b.h - f.y - f.h)}px ${Math.max(-60, f.x - b.x)}px)` : '';
    }

    // ── dai pixel del piano ai punti della foto sorgente, e ritorno ──
    const ritaglioVisto = (s) => (modo.intera || !s.ritaglio ? { x: 0, y: 0, w: 1, h: 1 } : s.ritaglio);
    function allaFoto(s, p) {
      const f = sess.foto().bitmap;
      const r = ritaglioVisto(s);
      return M.allaSorgente(f.width, f.height, s, [r.x + (p[0] / box.w) * r.w, r.y + (p[1] / box.h) * r.h]);
    }
    function alloSchermo(s, pt) {
      const f = sess.foto().bitmap;
      const r = ritaglioVisto(s);
      const q = M.alPiano(f.width, f.height, s, pt);
      return [((q[0] - r.x) / r.w) * box.w, ((q[1] - r.y) / r.h) * box.h];
    }
    const latoSchermo = (s) => { const r = ritaglioVisto(s); return Math.max(box.w / r.w, box.h / r.h); };
    const unita = (s, segno) => Math.max(1, (M.SPESSORI.find((x) => x.id === segno.spessore) || M.SPESSORI[1]).v * latoSchermo(s));
    const postoScritta = (s, segno) => global.SN_FOTO_DISEGNO.postoTesto(misura, segno, (pt) => alloSchermo(s, pt), unita(s, segno), box);
    // Da dove parte uno spostamento: una scritta riportata dentro la foto si muove da dove la si vede, non da dove fu messa.
    const puntiDi = (s, o) => (o.forma === 'testo' && o.testo ? (() => { const t = postoScritta(s, o); return [[t.x, t.y]]; })() : o.p.map((p) => alloSchermo(s, p)));
    const punto = (e) => [e.clientX - box.x, e.clientY - box.y];

    // ── disegnare ──
    function disegna(s, m) {
      modo = m;
      radice.hidden = false;
      posa();
      if (m.viva) {
        const f = sess.foto();
        const senza = scritta ? { ...s, segni: s.segni.map((x) => (x.id === scritta.id ? { ...x, testo: '' } : x)).filter((x) => x.forma !== 'testo' || x.testo) } : s;
        const lato = Math.ceil(Math.max(box.w, box.h) * (global.devicePixelRatio || 1));
        global.SN_FOTO_DISEGNO.rendi(f.base, m.tieni ? M.iniziale() : senza, { maxLato: Math.max(1, lato), senzaRitaglio: m.intera, tela });
      }
      tela.hidden = !m.viva;
      copriFoto(m.viva);
      disegnaOggetti(s);
      disegnaTaglio();
      radice.classList.toggle('fr-attivo', !!sess.strumento() && !m.tieni);
      radice.dataset.strumento = sess.strumento();
      if (scritta) posaScritta(s);
    }
    // Sotto la tela la foto vera sparisce: una PNG trasparente mostrerebbe la versione di prima.
    function copriFoto(si) {
      const img = opts.bersaglio && opts.bersaglio();
      if (imgCoperta && (!si || imgCoperta !== img)) { imgCoperta.classList.remove('fr-coperta'); imgCoperta = null; }
      if (si && img) { img.classList.add('fr-coperta'); imgCoperta = img; }
    }

    const nomeSegno = { penna: 'Tratto', freccia: 'Freccia', riquadro: 'Riquadro', testo: 'Scritta' };
    function disegnaOggetti(s) {
      svg.setAttribute('viewBox', `0 0 ${box.w} ${box.h}`);
      // Durante un gesto la tela mostra già tutto: rifare le prese a ogni movimento costerebbe scatti.
      if (gesto && gesto.disegna) { svg.replaceChildren(...(gesto.linea ? [gesto.linea] : [])); return; }
      const nodi = [];
      const scelto = sess.scelto();
      if (!modo.intera && !modo.tieni) {
        for (const campo of ['coperture', 'segni']) {
          for (const o of s[campo]) {
            const pts = o.p.map((p) => alloSchermo(s, p));
            const chiuso = campo === 'coperture' || o.forma === 'riquadro';
            const g = el('g', { class: `fr-oggetto fr-${campo}${scelto && scelto.id === o.id ? ' fr-scelto' : ''}`, 'data-campo': campo, 'data-id': o.id });
            const etichetta = campo === 'coperture' ? (o.tipo || 'Coperto') : nomeSegno[o.forma];
            g.setAttribute('data-tip', etichetta);
            g.setAttribute('aria-label', etichetta);
            const d = pts.length ? `M${pts.map((p) => p.map((v) => Math.round(v * 10) / 10).join(' ')).join('L')}${chiuso ? 'Z' : ''}` : '';
            if (o.forma !== 'testo') g.append(el('path', { d, class: chiuso && campo === 'coperture' ? 'fr-presa fr-piena' : 'fr-presa' }), el('path', { d, class: 'fr-contorno' }));
            if (o.testo) {
              const t = postoScritta(s, o);
              const r = { x: t.x - 4, y: t.y - 2, width: t.w + 8, height: t.h + 4, rx: 4, 'data-scritta': '1' };
              g.append(el('rect', { ...r, class: 'fr-presa fr-piena' }), el('rect', { ...r, class: 'fr-contorno' }));
            }
            nodi.push(g);
            if (scelto && scelto.id === o.id && (chiuso || o.forma === 'freccia')) {
              pts.forEach((p, i) => nodi.push(el('circle', { cx: p[0], cy: p[1], r: 6, class: 'fr-estremo', 'data-estremo': i })));
            }
          }
        }
      }
      svg.replaceChildren(...nodi);
    }
    function disegnaTaglio() {
      const r = sess.ritaglio();
      const si = !!r && !modo.tieni && sess.strumento() === 'ritaglia';
      taglio.hidden = !si;
      if (!si) return;
      const p = (v) => `${Math.round(v * 1e5) / 1e3}%`;
      const [x1, y1, x2, y2] = [p(r.x), p(r.y), p(r.x + r.w), p(r.y + r.h)];
      Object.assign(taglio.lastChild.style, { left: x1, top: y1, width: p(r.w), height: p(r.h) });
      taglio.firstChild.style.clipPath = `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x1} ${y1}, ${x2} ${y1}, ${x2} ${y2}, ${x1} ${y2}, ${x1} ${y1})`;
    }

    // ── i gesti ──
    function segui(e, muovi, fine) {
      const id = e.pointerId;
      const su = (ev) => { if (ev.pointerId === id) { ev.preventDefault(); muovi(ev); } };
      const giu = (ev) => {
        if (ev.pointerId !== id) return;
        document.removeEventListener('pointermove', su, true);
        document.removeEventListener('pointerup', giu, true);
        document.removeEventListener('pointercancel', giu, true);
        gesto = null;
        radice.classList.remove('fr-in-gesto');
        fine(ev, ev.type === 'pointercancel');
      };
      document.addEventListener('pointermove', su, true);
      document.addEventListener('pointerup', giu, true);
      document.addEventListener('pointercancel', giu, true);
      gesto = { giu };
      radice.classList.add('fr-in-gesto');
      return gesto;
    }

    let attesa = null;
    function smettiAttesa() { if (attesa) { clearTimeout(attesa.t); attesa = null; } }
    // Vale con e senza strumento acceso: chi sta fermo vuole rivedere l'originale, chi si muove disegna o porta fuori.
    function aspettaOriginale(e) {
      smettiAttesa();
      if (!sess.modificata() || sess.strumento() === 'ritaglia' || sess.strumento() === 'linea') return;
      const [x0, y0] = [e.clientX, e.clientY];
      attesa = { x0, y0, t: setTimeout(() => {
        attesa = null;
        if (gesto && gesto.annulla) gesto.annulla();
        sess.prova(null);
        sess.tieni(true);
        const lascia = () => {
          for (const t of ['pointerup', 'pointercancel', 'blur', 'dragstart']) window.removeEventListener(t, lascia, true);
          sess.tieni(false);
          // Il clic che chiude la presa non è un clic sulla foto.
          const ferma = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
          window.addEventListener('click', ferma, { capture: true, once: true });
          setTimeout(() => window.removeEventListener('click', ferma, true), 0);
        };
        for (const t of ['pointerup', 'pointercancel', 'blur', 'dragstart']) window.addEventListener(t, lascia, true);
      }, TIENI_MS) };
    }

    function premuto(e) {
      if (FR.attiva() !== sess || e.button !== 0 || !sess.pronta() || radice.hidden) return;
      const t = e.target;
      const img = opts.bersaglio && opts.bersaglio();
      const qui = radice.contains(t);
      if (t && t.closest && t.closest('.fr-scritta')) return;
      // Un clic fuori da una scritta la finisce e basta: non ne apre un'altra lì.
      const finiva = scritta && scritta.segno.forma === 'testo';
      if (scritta) finisciTesto();
      // Nel lettore la foto si gira anche prendendola da lontano, in tutto lo spazio attorno.
      const attorno = sess.strumento() === 'ritaglia' && opts.campo && t === opts.campo();
      if (!qui && t !== img && !attorno) return;
      if (finiva) { e.preventDefault(); e.stopPropagation(); return; }
      const strumento = sess.strumento();
      const presa = t.closest ? t.closest('[data-estremo], .fr-oggetto') : null;
      if (qui) { e.preventDefault(); e.stopPropagation(); if (document.activeElement && document.activeElement.blur && document.activeElement !== document.body && !opts.finestra) document.activeElement.blur(); }
      if (presa && presa.dataset.estremo !== undefined) return tiraEstremo(e, Number(presa.dataset.estremo));
      if (presa) { aspettaOriginale(e); return spostaOggetto(e, presa.dataset.campo, presa.dataset.id, !!t.dataset.scritta); }
      if (strumento === 'ritaglia') return tiraRitaglio(e);
      if (strumento === 'linea') return tracciaLinea(e);
      aspettaOriginale(e);
      if (strumento === 'copri') return copri(e);
      if (strumento === 'segna') return segna(e);
      if (sess.scelto()) sess.scegli(null);
      return undefined;
    }
    const oltre = (ev, a) => dist([ev.clientX, ev.clientY], a) > FERMO_PX;
    function mosso(ev) { if (attesa && oltre(ev, [attesa.x0, attesa.y0])) smettiAttesa(); }

    // Un oggetto nuovo che nasce trascinando: `fai(punti)` lo costruisce coi punti in pixel del piano.
    function traccia(e, fai, fatto) {
      const s = sess.stato();
      const a = punto(e);
      const da = [e.clientX, e.clientY];
      let nato = null;
      let via = false;
      const g = segui(e, (ev) => {
        if (via || (!nato && !oltre(ev, da))) return;
        smettiAttesa();
        nato = fai(s, a, punto(ev), ev);
        sess.prova(nato.stato);
      }, (ev, annullato) => {
        smettiAttesa();
        if (via) return;
        if (annullato || !nato) { sess.prova(null); if (!annullato && !nato && fatto) fatto(null, a, s); return; }
        if (fatto) fatto(nato, a, s);
      });
      g.disegna = true;
      g.annulla = () => { via = true; };
    }
    const quadro = (s, a, b) => [a, [b[0], a[1]], b, [a[0], b[1]]].map((p) => allaFoto(s, p));

    function copri(e) {
      const id = M.nuovoId('coperture');
      const colore = FR.ricordo().tinta;
      traccia(e, (s, a, b) => ({ stato: M.metti(s, 'coperture', { id, p: quadro(s, a, b), colore, tipo: '' }) }), (nato) => {
        if (!nato) { sess.scegli(null); return; }
        sess.metti(nato.stato, 'Copri');
      });
    }
    function segna(e) {
      const id = M.nuovoId('segni');
      const { forma, colore, spessore } = FR.ricordo();
      const comune = { id, forma, colore, spessore };
      if (forma === 'testo') {
        const s = sess.stato();
        const a = punto(e);
        let via = false;
        const g = segui(e, mosso, (_, annullato) => {
          smettiAttesa();
          if (via || annullato) return;
          apriScritta({ ...comune, p: [allaFoto(s, [a[0], a[1] - unita(s, comune) * 3])], testo: '', q: null }, true);
        });
        g.annulla = () => { via = true; };
        return;
      }
      const punti = [];
      traccia(e, (s, a, b) => {
        let p;
        if (forma === 'penna') {
          if (!punti.length) punti.push(a);
          if (dist(punti[punti.length - 1], b) > 1.5) punti.push(b);
          p = (punti.length > 1 ? punti : [a, b]).map((x) => allaFoto(s, x));
        } else p = forma === 'riquadro' ? quadro(s, a, b) : [allaFoto(s, a), allaFoto(s, b)];
        return { stato: M.metti(s, 'segni', { ...comune, p, testo: '', q: null }) };
      }, (nato) => {
        if (!nato) { sess.scegli(null); return; }
        sess.metti(nato.stato, nomeSegno[forma]);
        // Finita una freccia o un riquadro si scrive subito: senza parole resta il segno.
        if (forma !== 'penna') { const segno = sess.stato().segni.find((x) => x.id === id); if (segno) apriScritta(segno, false); }
      });
    }

    function spostaOggetto(e, campo, id, suScritta) {
      const s = sess.stato();
      const o = s[campo].find((x) => x.id === id);
      if (!o) return;
      const da = [e.clientX, e.clientY];
      const p0 = puntiDi(s, o);
      // Presa dalla scritta si muove la scritta, e la punta resta dov'è.
      const soloScritta = suScritta && o.forma !== 'testo';
      const q0 = o.testo && (o.q || soloScritta) ? (() => { const t = postoScritta(s, o); return [t.x, t.y]; })() : null;
      let nuovo = null;
      let via = false;
      const g = segui(e, (ev) => {
        if (via || (!nuovo && !oltre(ev, da))) return;
        smettiAttesa();
        const dx = ev.clientX - da[0];
        const dy = ev.clientY - da[1];
        const parti = {};
        if (!soloScritta) parti.p = p0.map((p) => allaFoto(s, [p[0] + dx, p[1] + dy]));
        if (q0) parti.q = allaFoto(s, [q0[0] + dx, q0[1] + dy]);
        nuovo = M.cambia(s, campo, id, parti);
        g.disegna = true;
        sess.prova(nuovo);
      }, (_, annullato) => {
        smettiAttesa();
        if (via) return;
        if (nuovo && !annullato) sess.metti(nuovo, 'Spostato');
        else sess.prova(null);
        sess.scegli({ campo, id });
      });
      g.annulla = () => { via = true; };
    }
    function tiraEstremo(e, i) {
      const v = sess.scelto();
      const s = sess.stato();
      const o = v && s[v.campo].find((x) => x.id === v.id);
      if (!o) return;
      const p0 = o.p.map((p) => alloSchermo(s, p));
      let nuovo = null;
      const g = segui(e, (ev) => {
        const P = punto(ev);
        const pts = p0.length === 4 ? conAngolo(p0, i, P) : p0.map((p, k) => (k === i ? P : p));
        nuovo = M.cambia(s, v.campo, v.id, { p: pts.map((p) => allaFoto(s, p)) });
        sess.prova(nuovo);
      }, (_, annullato) => { if (nuovo && !annullato) sess.metti(nuovo); else sess.prova(null); });
      g.disegna = true;
    }

    // ── il ritaglio: maniglie e centro lo cambiano, fuori dal riquadro si gira la foto ──
    function tiraRitaglio(e) {
      const m = (e.target.dataset && e.target.dataset.maniglia) || '';
      const r0 = sess.ritaglio();
      const [x0, y0] = [e.clientX, e.clientY];
      if (m) {
        segui(e, (ev) => {
          const r = M.trascinaRitaglio({ x: r0.x, y: r0.y, w: r0.w, h: r0.h }, m, (ev.clientX - x0) / box.w, (ev.clientY - y0) / box.h, r0.prop, sess.aspetto());
          sess.bozzaRitaglio({ ritaglio: r });
        }, () => sess.ridisegna());
        return;
      }
      const c = [box.x + box.w / 2, box.y + box.h / 2];
      const a0 = Math.atan2(y0 - c[1], x0 - c[0]);
      taglio.classList.add('fr-gira');
      segui(e, (ev) => {
        let d = Math.atan2(ev.clientY - c[1], ev.clientX - c[0]) - a0;
        d = ((d + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
        sess.bozzaRitaglio({ angolo: Math.max(-M.MAX_ANGOLO, Math.min(M.MAX_ANGOLO, r0.angolo + (d * 180) / Math.PI)) });
      }, () => { taglio.classList.remove('fr-gira'); sess.ridisegna(); });
    }
    function tracciaLinea(e) {
      const a = punto(e);
      const linea = el('line', { class: 'fr-linea', x1: a[0], y1: a[1], x2: a[0], y2: a[1] });
      const g = segui(e, (ev) => {
        const b = punto(ev);
        linea.setAttribute('x2', b[0]);
        linea.setAttribute('y2', b[1]);
        if (!linea.isConnected) svg.replaceChildren(linea);
      }, (ev, annullato) => {
        linea.remove();
        const b = punto(ev);
        if (annullato || dist(a, b) < 12) return;
        sess.bozzaRitaglio({ angolo: M.angoloDaLinea(b[0] - a[0], b[1] - a[1], sess.ritaglio().angolo) });
        sess.usa('ritaglia');
      });
      g.disegna = true;
      g.linea = linea;
    }

    // ── le scritte ──
    function apriScritta(segno, nuovo) {
      finisciTesto();
      const campo = document.createElement('textarea');
      campo.className = 'fr-scritta';
      campo.rows = 1;
      campo.spellcheck = true;
      campo.setAttribute('aria-label', 'Scrivi accanto al segno');
      campo.value = segno.testo || '';
      scritta = { id: segno.id, segno, nuovo, campo };
      radice.appendChild(campo);
      campo.addEventListener('input', () => posaScritta(sess.stato()));
      campo.addEventListener('keydown', (e) => {
        const vuoto = !campo.value;
        const k = e.key.toLowerCase();
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finisciTesto(); }
        else if (vuoto && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); e.stopPropagation(); const id = segno.id; finisciTesto(); if (!nuovo) sess.metti(M.leva(sess.stato(), 'segni', id)); }
        else if (vuoto && (e.ctrlKey || e.metaKey) && (k === 'z' || k === 'c')) { e.preventDefault(); e.stopPropagation(); finisciTesto(); if (k === 'z') sess.indietro(); else sess.copia(); }
        else e.stopPropagation();
      });
      campo.addEventListener('blur', () => { if (scritta && scritta.campo === campo) finisciTesto(); });
      sess.ridisegna();
      posaScritta(sess.stato());
      campo.focus({ preventScroll: true });
      campo.setSelectionRange(campo.value.length, campo.value.length);
    }
    function posaScritta(s) {
      if (!scritta) return;
      const { campo, segno } = scritta;
      const t = postoScritta(s, { ...segno, testo: campo.value || ' ' });
      Object.assign(campo.style, {
        left: `${t.x}px`, top: `${t.y}px`, width: `${t.w + t.px * 0.6}px`, height: `${t.h}px`,
        fontSize: `${t.px}px`, lineHeight: '1.25', color: segno.colore,
      });
    }
    function posaSpinta() {
      const x = spinta;
      if (!x) return;
      spinta = null;
      clearTimeout(x.t);
      sess.metti(x.nuovo, 'Spostato');
    }
    function finisciTesto() {
      posaSpinta();
      if (!scritta) return;
      const { campo, segno, nuovo } = scritta;
      scritta = null;
      const testo = campo.value.replace(/\s+$/, '');
      campo.remove();
      if (nuovo && testo.trim()) sess.metti(M.metti(sess.stato(), 'segni', { ...segno, testo }), 'Scritta');
      else if (!nuovo && testo !== (segno.testo || '')) {
        const s = sess.stato();
        if (!testo.trim() && segno.forma === 'testo') sess.metti(M.leva(s, 'segni', segno.id));
        else sess.metti(M.cambia(s, 'segni', segno.id, { testo }), 'Scritta');
      } else sess.ridisegna();
    }

    // ── il tasto destro su un segno o una copertura ──
    function menu(e) {
      if (FR.attiva() !== sess || radice.hidden || !radice.contains(e.target)) return;
      if (e.target.closest('.fr-scritta')) return;
      const o = e.target.closest('.fr-oggetto');
      const B = global.SN_FOTO_BOX;
      if (!B) return;
      if (!o) return;
      e.preventDefault();
      e.stopPropagation();
      const { campo, id } = o.dataset;
      sess.scegli({ campo, id });
      B.apri({ x: e.clientX, y: e.clientY, righe: righeOggetto(B, campo, id) });
    }
    function righeOggetto(B, campo, id) {
      const o = sess.stato()[campo].find((x) => x.id === id);
      if (!o) return [];
      const cambia = (parti) => {
        FR.ricorda(campo === 'coperture' ? { tinta: parti.colore } : parti);
        sess.metti(M.cambia(sess.stato(), campo, id, parti));
      };
      const azioni = [{ nome: campo === 'coperture' ? 'Scopri' : 'Togli', icona: 'togli', fa: () => sess.metti(M.leva(sess.stato(), campo, id)) }];
      if (campo === 'segni' && o.forma !== 'penna') azioni.push({ nome: o.testo ? 'Cambia la scritta' : 'Scrivi', icona: 'testo', fa: () => apriScritta(sess.stato().segni.find((x) => x.id === id), false) });
      return [azioni, ...(campo === 'segni' ? [B.spessori(o.spessore, cambia)] : []), B.colori(o.colore, cambia)];
    }

    function tasto(k, e) {
      const v = sess.scelto();
      if (!v) return false;
      if (k === 'Delete' || k === 'Backspace') { sess.metti(M.leva(sess.stato(), v.campo, v.id)); return true; }
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[k];
      if (!d) return false;
      const passo = e.shiftKey ? 10 : 1;
      if (!spinta || spinta.id !== v.id) {
        const da = sess.stato();
        if (!da[v.campo].some((x) => x.id === v.id)) return true;
        spinta = { id: v.id, dx: 0, dy: 0, s: da };
      }
      spinta.dx += d[0] * passo;
      spinta.dy += d[1] * passo;
      const { s, dx, dy } = spinta;
      const o = s[v.campo].find((x) => x.id === v.id);
      const sposta = (q) => allaFoto(s, [q[0] + dx, q[1] + dy]);
      const t = o.q && o.testo ? postoScritta(s, o) : null;
      spinta.nuovo = M.cambia(s, v.campo, v.id, { p: puntiDi(s, o).map(sposta), q: t ? sposta([t.x, t.y]) : null });
      sess.prova(spinta.nuovo);
      // Una fila di frecce è uno spostamento solo, e si annulla in una volta.
      clearTimeout(spinta.t);
      spinta.t = setTimeout(posaSpinta, 400);
      return true;
    }

    function doppio(e) {
      if (FR.attiva() !== sess || !radice.contains(e.target)) return;
      const o = e.target.closest('.fr-oggetto');
      if (sess.strumento() === 'ritaglia') { e.preventDefault(); sess.lasciaStrumento(); return; }
      const segno = o && o.dataset.campo === 'segni' ? sess.stato().segni.find((x) => x.id === o.dataset.id) : null;
      if (segno && segno.forma !== 'penna') { e.preventDefault(); apriScritta(segno, false); }
    }

    const aggiorna = () => { if (!radice.hidden) sess.ridisegna(); };
    document.addEventListener('pointerdown', premuto, true);
    document.addEventListener('pointermove', mosso, true);
    document.addEventListener('pointerup', smettiAttesa, true);
    document.addEventListener('dragstart', smettiAttesa, true);
    document.addEventListener('contextmenu', menu, true);
    document.addEventListener('dblclick', doppio, true);
    window.addEventListener('resize', aggiorna);
    // Uno scorrimento non chiude niente: il piano segue la foto dov'è finita.
    window.addEventListener('scroll', aggiorna, { capture: true, passive: true });

    return {
      radice, disegna, finisciTesto, posaSpinta, tasto,
      // La foto si accende su un segno o una copertura nominati altrove (la riga dei dati coperti, i passi di Filo).
      evidenzia(ids) { const v = [].concat(ids || []); for (const n of svg.querySelectorAll('.fr-oggetto')) n.classList.toggle('fr-acceso', v.includes(n.dataset.id)); },
      nascondi() { finisciTesto(); radice.hidden = true; copriFoto(false); },
      via() {
        copriFoto(false);
        radice.remove();
        document.removeEventListener('pointerdown', premuto, true);
        document.removeEventListener('pointermove', mosso, true);
        document.removeEventListener('pointerup', smettiAttesa, true);
        document.removeEventListener('dragstart', smettiAttesa, true);
        document.removeEventListener('contextmenu', menu, true);
        document.removeEventListener('dblclick', doppio, true);
        window.removeEventListener('resize', aggiorna);
        window.removeEventListener('scroll', aggiorna, { capture: true });
      },
    };
  }

  // Ciò che sta sopra la foto è della foto: un clic lì non la lascia e non chiude il pannello.
  const appartiene = (t) => !!(t && t.closest && t.closest('.fr-piano, .fc-colonna, .fc-altro'));

  global.SN_FOTO_PIANO = Object.freeze({ crea, appartiene, conAngolo });
})(typeof globalThis !== 'undefined' ? globalThis : this);
