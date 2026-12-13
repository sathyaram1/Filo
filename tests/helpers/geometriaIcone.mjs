// La forma di un'icona di src/shared/icons.js come nuvola di punti sul suo tratto, e la distanza fra due forme (Hausdorff,
// in unità della griglia 24×24): serve alla sentinella dei disegni uguali (tests/unit/iconeDisegniUnici.test.mjs).
// Legge path (tutti i comandi, archi compresi), rect, circle, ellipse, line, polyline, polygon; niente transform.

const PASSO = 0.25;
const CELLA = 0.5;

function attributi(s) {
  const a = {};
  for (const m of s.matchAll(/([a-zA-Z-]+)\s*=\s*"([^"]*)"/g)) a[m[1]] = m[2];
  return a;
}

function segmento(punti, x0, y0, x1, y1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / PASSO));
  for (let i = 0; i <= n; i++) punti.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
}

function curva(punti, f, lunghezzaStimata) {
  const n = Math.max(2, Math.ceil(lunghezzaStimata / PASSO));
  for (let i = 0; i <= n; i++) punti.push(f(i / n));
}

function cubica(punti, p0, p1, p2, p3) {
  const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) + Math.hypot(p3[0] - p2[0], p3[1] - p2[1]);
  curva(punti, (t) => {
    const u = 1 - t;
    return [0, 1].map((k) => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]);
  }, l);
}

function quadratica(punti, p0, p1, p2) {
  const l = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
  curva(punti, (t) => { const u = 1 - t; return [0, 1].map((k) => u * u * p0[k] + 2 * u * t * p1[k] + t * t * p2[k]); }, l);
}

// Arco da estremi a centro (SVG 1.1, appendice F.6.5).
function arco(punti, x1, y1, rx, ry, fi, grande, orario, x2, y2) {
  if (x1 === x2 && y1 === y2) return;
  rx = Math.abs(rx); ry = Math.abs(ry);
  if (!rx || !ry) { segmento(punti, x1, y1, x2, y2); return; }
  const r = (fi * Math.PI) / 180;
  const c = Math.cos(r), s = Math.sin(r);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const xp = c * dx + s * dy, yp = -s * dx + c * dy;
  const l = (xp * xp) / (rx * rx) + (yp * yp) / (ry * ry);
  if (l > 1) { rx *= Math.sqrt(l); ry *= Math.sqrt(l); }
  const num = rx * rx * ry * ry - rx * rx * yp * yp - ry * ry * xp * xp;
  let k = Math.sqrt(Math.max(0, num / (rx * rx * yp * yp + ry * ry * xp * xp)));
  if (grande === orario) k = -k;
  const cxp = (k * rx * yp) / ry, cyp = (-k * ry * xp) / rx;
  const cx = c * cxp - s * cyp + (x1 + x2) / 2, cy = s * cxp + c * cyp + (y1 + y2) / 2;
  const ang = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = ang(1, 0, (xp - cxp) / rx, (yp - cyp) / ry);
  let dt = ang((xp - cxp) / rx, (yp - cyp) / ry, (-xp - cxp) / rx, (-yp - cyp) / ry);
  if (!orario && dt > 0) dt -= 2 * Math.PI;
  if (orario && dt < 0) dt += 2 * Math.PI;
  curva(punti, (t) => {
    const a = t1 + dt * t;
    return [cx + rx * Math.cos(a) * c - ry * Math.sin(a) * s, cy + rx * Math.cos(a) * s + ry * Math.sin(a) * c];
  }, Math.abs(dt) * Math.max(rx, ry));
}

const ARGOMENTI = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };

function numeriDelPercorso(testo, comando) {
  // Le bandiere degli archi possono stare attaccate («011»): si leggono una cifra alla volta.
  const out = [];
  let i = 0;
  const arco = comando.toUpperCase() === 'A';
  while (i < testo.length) {
    const ch = testo[i];
    if (/[\s,]/.test(ch)) { i++; continue; }
    if (arco && (out.length % 7 === 3 || out.length % 7 === 4) && (ch === '0' || ch === '1')) { out.push(Number(ch)); i++; continue; }
    const m = /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/.exec(testo.slice(i));
    if (!m) throw new Error(`numero illeggibile in «${testo}»`);
    out.push(Number(m[0]));
    i += m[0].length;
  }
  return out;
}

export function puntiDelPercorso(d, punti = []) {
  let x = 0, y = 0, sx = 0, sy = 0;
  let cc = null, cq = null; // ultimo punto di controllo, per S e T
  for (const m of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
    const cmd = m[1];
    const U = cmd.toUpperCase();
    const rel = cmd !== U;
    const nums = numeriDelPercorso(m[2], cmd);
    if (U === 'Z') { segmento(punti, x, y, sx, sy); x = sx; y = sy; cc = cq = null; continue; }
    const n = ARGOMENTI[U];
    for (let j = 0; j + n <= nums.length; j += n) {
      const a = nums.slice(j, j + n);
      const ox = rel ? x : 0, oy = rel ? y : 0;
      if (U === 'M') {
        const nx = a[0] + ox, ny = a[1] + oy;
        if (j === 0) { sx = nx; sy = ny; punti.push([nx, ny]); } else segmento(punti, x, y, nx, ny);
        x = nx; y = ny; cc = cq = null;
        continue;
      }
      if (U === 'L' || U === 'H' || U === 'V' || U === 'T') {
        let nx = x, ny = y;
        if (U === 'L' || U === 'T') { nx = a[0] + ox; ny = a[1] + oy; }
        if (U === 'H') nx = a[0] + (rel ? x : 0);
        if (U === 'V') ny = a[0] + (rel ? y : 0);
        if (U === 'T') {
          const c1 = cq ? [2 * x - cq[0], 2 * y - cq[1]] : [x, y];
          quadratica(punti, [x, y], c1, [nx, ny]);
          cq = c1;
        } else { segmento(punti, x, y, nx, ny); cq = null; }
        x = nx; y = ny; cc = null;
        continue;
      }
      if (U === 'C' || U === 'S') {
        const [c1, c2, p] = U === 'C'
          ? [[a[0] + ox, a[1] + oy], [a[2] + ox, a[3] + oy], [a[4] + ox, a[5] + oy]]
          : [cc ? [2 * x - cc[0], 2 * y - cc[1]] : [x, y], [a[0] + ox, a[1] + oy], [a[2] + ox, a[3] + oy]];
        cubica(punti, [x, y], c1, c2, p);
        cc = c2; cq = null; [x, y] = p;
        continue;
      }
      if (U === 'Q') {
        const c1 = [a[0] + ox, a[1] + oy], p = [a[2] + ox, a[3] + oy];
        quadratica(punti, [x, y], c1, p);
        cq = c1; cc = null; [x, y] = p;
        continue;
      }
      if (U === 'A') {
        const nx = a[5] + ox, ny = a[6] + oy;
        arco(punti, x, y, a[0], a[1], a[2], a[3], a[4], nx, ny);
        x = nx; y = ny; cc = cq = null;
      }
    }
  }
  return punti;
}

function puntiRettangolo(punti, x, y, w, h, rx, ry) {
  rx = Math.min(rx, w / 2); ry = Math.min(ry, h / 2);
  const d = `M${x + rx} ${y}H${x + w - rx}A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}V${y + h - ry}A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}` +
    `H${x + rx}A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}V${y + ry}A${rx} ${ry} 0 0 1 ${x + rx} ${y}Z`;
  puntiDelPercorso(d, punti);
}

function puntiEllisse(punti, cx, cy, rx, ry) {
  curva(punti, (t) => [cx + rx * Math.cos(2 * Math.PI * t), cy + ry * Math.sin(2 * Math.PI * t)], 2 * Math.PI * Math.max(rx, ry));
}

/** Il disegno (l'interno di un <svg>) → punti del tratto, uno per cella di mezza unità. */
export function forma(svgInterno) {
  const punti = [];
  const n = (v) => Number(v || 0);
  for (const m of String(svgInterno).matchAll(/<(path|rect|circle|ellipse|line|polyline|polygon)\b([^>]*?)\/?>/g)) {
    const a = attributi(m[2]);
    switch (m[1]) {
      case 'path': puntiDelPercorso(a.d || '', punti); break;
      case 'rect': puntiRettangolo(punti, n(a.x), n(a.y), n(a.width), n(a.height), n(a.rx ?? a.ry), n(a.ry ?? a.rx)); break;
      case 'circle': puntiEllisse(punti, n(a.cx), n(a.cy), n(a.r), n(a.r)); break;
      case 'ellipse': puntiEllisse(punti, n(a.cx), n(a.cy), n(a.rx), n(a.ry)); break;
      case 'line': segmento(punti, n(a.x1), n(a.y1), n(a.x2), n(a.y2)); break;
      default: {
        const v = (a.points || '').trim().split(/[\s,]+/).map(Number);
        const d = v.reduce((s, c, i) => s + (i % 2 ? ` ${c}` : `${i ? 'L' : 'M'}${c}`), '') + (m[1] === 'polygon' ? 'Z' : '');
        puntiDelPercorso(d, punti);
      }
    }
  }
  const celle = new Map();
  for (const [x, y] of punti) {
    const k = `${Math.round(x / CELLA)},${Math.round(y / CELLA)}`;
    if (!celle.has(k)) celle.set(k, [x, y]);
  }
  return [...celle.values()];
}

/** L'interno di un <svg> uscito da SN_ICONS.<nome>(size). */
export function interno(svg) {
  return String(svg).replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
}

// Vero se ogni punto di A ha un punto di B entro `soglia`.
function copre(a, b, soglia) {
  const s2 = soglia * soglia;
  for (const [x, y] of a) {
    let ok = false;
    for (const [u, v] of b) {
      const dx = x - u, dy = y - v;
      if (dx * dx + dy * dy <= s2) { ok = true; break; }
    }
    if (!ok) return false;
  }
  return true;
}

/** Due forme sono lo stesso disegno se ognuna sta entro `soglia` unità dall'altra (Hausdorff ≤ soglia). */
export function stessoDisegno(a, b, soglia) {
  return a.length > 0 && b.length > 0 && copre(a, b, soglia) && copre(b, a, soglia);
}

/** La distanza di Hausdorff fra due forme, in unità della griglia. */
export function distanza(a, b) {
  const lato = (p, q) => {
    let peggio = 0;
    for (const [x, y] of p) {
      let meglio = Infinity;
      for (const [u, v] of q) meglio = Math.min(meglio, Math.hypot(x - u, y - v));
      peggio = Math.max(peggio, meglio);
    }
    return peggio;
  };
  return Math.max(lato(a, b), lato(b, a));
}
