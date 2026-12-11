// Le monete del premio che volano dal riquadro del feedback al profilo (C3), staccate da content/feedback.js. Solo
// decorazione: best-effort, non blocca e si toglie da sola; con prefers-reduced-motion resta l'etichetta.

(function (global) {
  'use strict';

  const Icons = global.SN_ICONS || {};

  // Vive nel documento della pagina: la barra in alto della shell sta sotto la vista nativa e la coprirebbe.
  function vola(originRect, amount) {
    try {
      const n = Math.max(1, Math.round(Number(amount) || 0));
      const reduce = !!(global.matchMedia &&
        global.matchMedia('(prefers-reduced-motion: reduce)').matches);
      // Token `motion`: moltiplica le durate; a 0 l'etichetta resta ferma il tempo di leggerla.
      const k = global.SN_THEME_TOKENS ? global.SN_THEME_TOKENS.motionFactor(document) : 1;

      const layer = document.createElement('div');
      layer.className = 'sn-fb-credit-fly';
      global.SN_FILO_UI?.mark(layer);
      layer.setAttribute('aria-hidden', 'true');
      Object.assign(layer.style, {
        position: 'fixed', inset: '0', zIndex: '2147483647',
        pointerEvents: 'none', overflow: 'hidden',
      });
      document.documentElement.appendChild(layer);

      const r = originRect && originRect.width
        ? originRect
        : { left: window.innerWidth / 2 - 20, top: window.innerHeight - 80, width: 40, height: 40 };
      const ox = r.left + r.width / 2;
      const oy = r.top + r.height / 2;
      // Bersaglio: il profilo, in fondo alla barra laterale sul bordo sinistro (#871).
      const tx = 24;
      const ty = Math.max(26, window.innerHeight - 64);
      const GOLD = '#e0a93f';

      const label = document.createElement('div');
      label.className = 'sn-fb-credit-label';
      label.textContent = `+${n}`;
      Object.assign(label.style, {
        position: 'fixed', left: ox + 'px', top: (oy - 8) + 'px',
        font: '700 16px system-ui, sans-serif', color: GOLD,
        textShadow: '0 1px 3px rgba(0,0,0,.45)', whiteSpace: 'nowrap',
      });
      layer.appendChild(label);

      let coinSvg = '';
      try { coinSvg = typeof Icons.credits === 'function' ? Icons.credits(22) : ''; } catch (_) {}
      coinSvg = coinSvg || '●';
      const coins = [];
      const count = reduce || !k ? 0 : Math.min(7, Math.max(4, n));
      for (let i = 0; i < count; i++) {
        const c = document.createElement('div');
        c.className = 'sn-fb-coin';
        c.innerHTML = coinSvg;
        Object.assign(c.style, {
          position: 'fixed', left: '0', top: '0', width: '22px', height: '22px',
          color: GOLD, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.4))',
          willChange: 'transform, opacity',
        });
        layer.appendChild(c);
        coins.push(c);
      }

      let maxEnd = 900 * k;
      coins.forEach((c, i) => {
        const sx = ox + (Math.random() - 0.5) * 80;
        const sy = oy + (Math.random() - 0.5) * 30;
        // Punto intermedio: si alza in un arco prima di puntare in alto a destra.
        const mx = (sx + tx) / 2 + (Math.random() - 0.5) * 60;
        const my = Math.min(sy, ty) - 40 - Math.random() * 40;
        const delay = i * 40 * k;
        const dur = (650 + i * 50 + Math.random() * 120) * k;
        maxEnd = Math.max(maxEnd, delay + dur);
        c.animate([
          { transform: `translate(${sx}px,${sy}px) scale(.6)`, opacity: 0 },
          { transform: `translate(${sx}px,${sy}px) scale(1)`, opacity: 1, offset: 0.12 },
          { transform: `translate(${mx}px,${my}px) scale(1.05)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${tx}px,${ty}px) scale(.35)`, opacity: 0 },
        ], { duration: dur, delay, easing: 'cubic-bezier(.45,0,.25,1)', fill: 'forwards' });
      });

      if (k) {
        label.animate([
          { transform: 'translate(-50%,-50%) scale(.7)', opacity: 0 },
          { transform: 'translate(-50%,-110%) scale(1)', opacity: 1, offset: 0.25 },
          { transform: 'translate(-50%,-200%) scale(1)', opacity: 0 },
        ], { duration: reduce ? 900 * k : Math.max(900 * k, maxEnd), easing: 'ease-out', fill: 'forwards' });
      } else {
        label.style.transform = 'translate(-50%,-110%)';
      }

      const total = k ? (reduce ? 900 * k : maxEnd) + 120 : 1200;
      setTimeout(() => { try { layer.remove(); } catch (_) {} }, total);
    } catch (_) {}
  }

  global.SN_FB_MONETE = { vola };
})(typeof globalThis !== 'undefined' ? globalThis : self);
