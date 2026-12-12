// Il volo dei crediti della Bacheca (#871): dal pulsante di voto verso il profilo, in fondo alla barra laterale.
// Decorativo e best-effort: non decide premi, li mostra. Stesso spirito di flyCreditsToAccount (dashboard.avvio.js).

(function () {
  'use strict';

  function daPulsante(originRect, amount) {
    try {
      const n = Math.max(1, Math.round(Number(amount) || 0));
      const reduce = !!(window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      // Token `motion`: moltiplica le durate; a 0 l'etichetta resta ferma il tempo di leggerla.
      const k = window.SN_THEME_TOKENS ? window.SN_THEME_TOKENS.motionFactor(document) : 1;

      const r = originRect && originRect.width
        ? originRect
        : { left: window.innerWidth / 2 - 20, top: window.innerHeight - 80, width: 40, height: 40 };
      const ox = r.left + r.width / 2;
      const oy = r.top + r.height / 2;
      const tx = 24;
      const ty = Math.max(26, window.innerHeight - 64);
      const GOLD = '#e0a93f';

      const layer = document.createElement('div');
      layer.className = 'bd-credit-fly';
      layer.setAttribute('aria-hidden', 'true');
      Object.assign(layer.style, {
        position: 'fixed', inset: '0', zIndex: '2147483647',
        pointerEvents: 'none', overflow: 'hidden',
      });
      document.body.appendChild(layer);

      const label = document.createElement('div');
      label.textContent = `+${n}`;
      Object.assign(label.style, {
        position: 'fixed', left: ox + 'px', top: (oy - 8) + 'px',
        font: '700 16px system-ui, sans-serif', color: GOLD,
        textShadow: '0 1px 3px rgba(0,0,0,.45)', whiteSpace: 'nowrap',
      });
      layer.appendChild(label);
      try {
        if (k) {
          label.animate(
            [{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-22px)', opacity: 0 }],
            { duration: 900 * k, easing: 'ease-out', fill: 'forwards' }
          );
        }
      } catch (_) {}

      let maxEnd = k ? 900 * k : 1000;
      if (!reduce && k) {
        const coinSvg = (window.SN_ICONS?.credits?.(20)) || '●';
        const count = Math.min(7, Math.max(4, n));
        for (let i = 0; i < count; i++) {
          const c = document.createElement('div');
          c.innerHTML = coinSvg;
          Object.assign(c.style, {
            position: 'fixed', left: '0', top: '0', width: '20px', height: '20px',
            color: GOLD, filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.4))',
            willChange: 'transform, opacity',
          });
          layer.appendChild(c);
          const sx = ox + (Math.random() - 0.5) * 60;
          const sy = oy + (Math.random() - 0.5) * 20;
          const mx = (sx + tx) / 2 + (Math.random() - 0.5) * 60;
          const my = Math.min(sy, ty) - 40 - Math.random() * 40;
          const delay = i * 40 * k;
          const dur = (650 + i * 50 + Math.random() * 120) * k;
          maxEnd = Math.max(maxEnd, delay + dur);
          try {
            c.animate([
              { transform: `translate(${sx}px,${sy}px) scale(.6)`, opacity: 0 },
              { transform: `translate(${mx}px,${my}px) scale(1.05)`, opacity: 1, offset: 0.5 },
              { transform: `translate(${tx}px,${ty}px) scale(.45)`, opacity: 0 },
            ], { duration: dur, delay, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
          } catch (_) {}
        }
      }
      setTimeout(() => { try { layer.remove(); } catch (_) {} }, maxEnd + 200);
    } catch (_) {}
  }

  window.SN_BOARD_VOLO = { daPulsante };
})();
