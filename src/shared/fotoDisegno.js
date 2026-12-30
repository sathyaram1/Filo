// Disegna una foto con le sue modifiche su un canvas (#3489): la stessa funzione per l'anteprima e per la copia che esce,
// così quello che si vede è quello che si manda. Le modifiche come dati: src/shared/fotoModifiche.js.

(function (global) {
  'use strict';

  const F = () => global.SN_FOTO_MODIFICHE;
  const CARATTERE = '600 {px}px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  const RIGA_TESTO = 1.25;

  // I punti di un segno o di una copertura, in pixel del canvas dove si disegna.
  function versoTela(bitmap, s, ow, oh) {
    const M = F();
    return (pt) => { const q = M.alPiano(bitmap.width, bitmap.height, s, pt); return [q[0] * ow, q[1] * oh]; };
  }

  function poligono(ctx, pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
  }

  // La tinta è sempre piena e va un pixel oltre: sul bordo sfumato resterebbe una traccia di quello che copre.
  function copri(ctx, c, verso) {
    const pts = c.p.map(verso);
    ctx.globalAlpha = 1;
    ctx.fillStyle = c.colore;
    ctx.strokeStyle = c.colore;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'miter';
    poligono(ctx, pts);
    ctx.fill();
    ctx.stroke();
  }

  const chiaro = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150;
  };

  // Una riga più larga della foto va a capo fra le parole, o dentro una parola che da sola non ci sta.
  function aCapo(ctx, riga, largo) {
    if (ctx.measureText(riga).width <= largo) return [riga];
    const out = [];
    let r = '';
    for (const pezzo of riga.split(/(?<= )/)) {
      if (r && ctx.measureText((r + pezzo).trimEnd()).width > largo) { out.push(r.trimEnd()); r = ''; }
      r += pezzo;
      while (r.length > 1 && ctx.measureText(r.trimEnd()).width > largo) {
        let n = r.length - 1;
        while (n > 1 && ctx.measureText(r.slice(0, n)).width > largo) n--;
        out.push(r.slice(0, n));
        r = r.slice(n);
      }
    }
    return [...out, r.trimEnd()];
  }
  function misureTesto(ctx, testo, px, area) {
    for (let k = px; ; k *= 0.85) {
      ctx.font = CARATTERE.replace('{px}', String(k));
      const righe = String(testo).split('\n').flatMap((r) => aCapo(ctx, r, Math.max(k, area.w - 2 * bordo(k))));
      const h = righe.length * k * RIGA_TESTO;
      if (h <= area.h || k <= 8) return { righe, px: k, w: Math.max(...righe.map((r) => ctx.measureText(r).width), 1), h };
    }
  }
  // Il contorno delle lettere sporge dal loro rettangolo.
  const bordo = (px) => px * 0.15;

  // Dove sta la scritta di un segno: dov'è stata messa a mano, o accanto alla coda della freccia, dalla parte opposta alla
  // punta. Torna il rettangolo in pixel del canvas, sempre dentro `area` ({ w, h }: ciò che si vede della foto).
  function postoTesto(ctx, segno, verso, unita, area) {
    const m = misureTesto(ctx, segno.testo || ' ', Math.max(8, unita * 5), area);
    const pts = (segno.q ? [segno.q] : segno.p).map(verso);
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    let x = xs[0];
    let y = ys[0];
    if (!segno.q && segno.forma === 'freccia') {
      const [coda, punta] = pts;
      const d = Math.hypot(coda[0] - punta[0], coda[1] - punta[1]) || 1;
      const ux = (coda[0] - punta[0]) / d;
      const uy = (coda[1] - punta[1]) / d;
      const stacco = unita * 2;
      x += ux * stacco + (ux < 0 ? -m.w : 0) * Math.abs(ux) - (1 - Math.abs(ux)) * m.w / 2;
      y += uy * stacco + (uy < 0 ? -m.h : 0) * Math.abs(uy) - (1 - Math.abs(uy)) * m.h / 2;
    } else if (!segno.q && segno.forma !== 'testo') {
      x = Math.min(...xs);
      y = Math.max(...ys) + unita;
    }
    // Di un segno rimasto tutto fuori dal ritaglio la scritta non rientra: parlerebbe di una cosa che non c'è più.
    const tocca = (x1, y1, x2, y2) => x2 > 0 && y2 > 0 && x1 < area.w && y1 < area.h;
    if (tocca(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)) || tocca(x, y, x + m.w, y + m.h)) {
      const b = bordo(m.px);
      x = Math.max(b, Math.min(x, area.w - m.w - b));
      y = Math.max(0, Math.min(y, area.h - m.h));
    }
    return { x, y, w: m.w, h: m.h, px: m.px, righe: m.righe };
  }

  function segna(ctx, s, verso, lato, area) {
    const M = F();
    const unita = Math.max(1, (M.SPESSORI.find((x) => x.id === s.spessore) || M.SPESSORI[1]).v * lato);
    const pts = s.p.map(verso);
    ctx.strokeStyle = s.colore;
    ctx.fillStyle = s.colore;
    ctx.lineWidth = unita;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.forma === 'penna') {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) {
        ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      }
      ctx.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
      ctx.stroke();
    } else if (s.forma === 'freccia') {
      const [a, b] = pts;
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const punta = Math.min(unita * 5, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.6);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0] - Math.cos(ang) * punta * 0.7, b[1] - Math.sin(ang) * punta * 0.7);
      ctx.stroke();
      poligono(ctx, [b, [b[0] - Math.cos(ang - 0.45) * punta, b[1] - Math.sin(ang - 0.45) * punta], [b[0] - Math.cos(ang + 0.45) * punta, b[1] - Math.sin(ang + 0.45) * punta]]);
      ctx.fill();
    } else if (s.forma === 'riquadro') {
      poligono(ctx, pts);
      ctx.stroke();
    }
    if (!s.testo) return;
    // La scritta resta dritta anche se la foto è girata o specchiata: si legge sempre.
    const t = postoTesto(ctx, s, verso, unita, area);
    ctx.font = CARATTERE.replace('{px}', String(t.px));
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineWidth = t.px * 0.18;
    ctx.strokeStyle = chiaro(s.colore) ? 'rgba(0, 0, 0, 0.75)' : 'rgba(255, 255, 255, 0.9)';
    t.righe.forEach((r, i) => {
      const y = t.y + (i + 0.5) * t.px * RIGA_TESTO;
      ctx.strokeText(r, t.x, y);
      ctx.fillText(r, t.x, y);
    });
  }

  // La foto girata, raddrizzata, regolata, coperta, segnata e (se chiesto) ritagliata, su un canvas. `maxLato` la
  // rimpicciolisce; `tela` è un canvas da riusare (l'anteprima di un gesto).
  function rendi(bitmap, stato, { maxLato = 0, senzaRitaglio = false, senzaOggetti = false, tela = null } = {}) {
    const M = F();
    const p = M.normalizza(stato);
    const o = M.misureOrientate(bitmap.width, bitmap.height, p);
    const r = !senzaRitaglio && p.ritaglio ? p.ritaglio : { x: 0, y: 0, w: 1, h: 1 };
    // Il lato chiesto vale per ciò che esce: una foto ritagliata e ridotta a 1600 pixel è lunga 1600, non meno.
    const scala = maxLato ? Math.min(1, maxLato / Math.max(o.w * r.w, o.h * r.h)) : 1;
    const ow = o.w * scala;
    const oh = o.h * scala;
    const x = Math.round(r.x * ow);
    const y = Math.round(r.y * oh);
    const w = Math.max(1, Math.min(Math.ceil(ow) - x, Math.round(r.w * ow)));
    const h = Math.max(1, Math.min(Math.ceil(oh) - y, Math.round(r.h * oh)));
    const c = tela || document.createElement('canvas');
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
    const ctx = c.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, w, h);
    ctx.imageSmoothingQuality = 'high';
    const m = M.matrice(bitmap.width, bitmap.height, p);
    const posa = () => {
      ctx.setTransform(scala * m[0], scala * m[1], scala * m[2], scala * m[3], scala * m[4] - x, scala * m[5] - y);
      ctx.drawImage(bitmap.im || bitmap, 0, 0, bitmap.width, bitmap.height);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    ctx.filter = M.filtroCanvas(p);
    posa();
    ctx.filter = 'none';
    const vel = M.velaturaCalore(p);
    if (vel) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = vel.colore;
      ctx.fillRect(0, 0, w, h);
      // La velatura non colora il trasparente: la forma resta quella della foto.
      ctx.globalCompositeOperation = 'destination-in';
      posa();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (!senzaOggetti && (p.coperture.length || p.segni.length)) {
      const inPiano = versoTela(bitmap, p, ow, oh);
      const verso = (pt) => { const q = inPiano(pt); return [q[0] - x, q[1] - y]; };
      for (const v of p.coperture) copri(ctx, v, verso);
      for (const v of p.segni) segna(ctx, v, verso, Math.max(ow, oh), { w, h });
    }
    return c;
  }

  global.SN_FOTO_DISEGNO = Object.freeze({ rendi, postoTesto, versoTela });
})(typeof globalThis !== 'undefined' ? globalThis : this);
