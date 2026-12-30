// icone-logo.mjs — le icone dell'app (i PNG e l'.ico di assets/icons/) disegnate dai due SVG del logo, senza dipendenze.
// Legge solo l'SVG che il logo usa (cerchi, tratti a capi tondi, gruppi ruotati): il resto lancia col nome, mai un disegno a metà.
// Regole: tests/unit/iconeLogo.test.mjs; si rilancia con `node scripts/rigenera-icone.mjs`.

import { inflateSync } from 'node:zlib';
import { png } from './bmp-png.mjs';

export const DISEGNI = { grande: 'filo-logo.svg', piccolo: 'filo-logo-piccolo.svg' };

// Fino a 32 px il disegno piccolo: col grande, a quelle misure filo e buchi si impastano.
export const disegnoPer = (lato) => (lato <= 32 ? 'piccolo' : 'grande');

// Il 1024 lo usano Mac e Linux. Sul Mac il disegno sta nel quadrato di 824 px che la griglia delle icone di macOS lascia
// al centro: a tutta tela il bottone uscirebbe più grande delle altre icone del Dock.
export const PNG = [
  { lato: 16 }, { lato: 32 }, { lato: 48 }, { lato: 128 }, { lato: 256 }, { lato: 1024, margine: 100 },
];
export const ICO = [16, 24, 32, 48, 64, 128, 256];
// Il telefono ritaglia l'icona nella sua forma: il disegno sta nel cerchio di 66 su 108 che nessuna forma tocca, e il fondo
// (mipmap-anydpi/icona.xml) è a parte. Il Play Store la vuole di 512 px, quadrata e piena, e gli angoli li taglia lui.
export const FONDO = '#C45A3B';
export const TELEFONO = [
  { nome: '../../android/app/src/main/res/drawable-xxxhdpi/icona_filo.png', lato: 432, margine: 86 },
  { nome: '../../android/play/immagini/icona-512.png', lato: 512, margine: 52, fondo: FONDO },
];

const ATTRIBUTI = new Set(['xmlns', 'xmlns:xlink', 'version', 'id', 'viewBox', 'width', 'height', 'transform', 'fill',
  'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'cx', 'cy', 'r', 'd']);
const EREDITATI = ['fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin'];

function colore(v, dove) {
  if (v == null || v === 'none') return null;
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
  m = /^#([0-9a-f]{3})$/i.exec(v);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16) / 255);
  throw new Error(`${dove}: colore «${v}» non letto (solo #rgb, #rrggbb o none)`);
}

const numeri = (s) => (s.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || []).map(Number);
const per = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3],
  a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
const applica = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

function trasformazione(testo) {
  let m = [1, 0, 0, 1, 0, 0];
  const re = /(\w+)\s*\(([^)]*)\)/g;
  let t;
  let resto = testo;
  while ((t = re.exec(testo))) {
    resto = resto.replace(t[0], '');
    const n = numeri(t[2]);
    let q;
    if (t[1] === 'translate') q = [1, 0, 0, 1, n[0], n[1] || 0];
    else if (t[1] === 'scale') q = [n[0], 0, 0, n.length > 1 ? n[1] : n[0], 0, 0];
    else if (t[1] === 'matrix' && n.length === 6) q = n;
    else if (t[1] === 'rotate') {
      const a = (n[0] * Math.PI) / 180;
      const c = Math.cos(a);
      const s = Math.sin(a);
      const [cx, cy] = [n[1] || 0, n[2] || 0];
      q = per(per([1, 0, 0, 1, cx, cy], [c, s, -s, c, 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else throw new Error(`trasformazione «${t[0]}» non letta`);
    m = per(m, q);
  }
  if (resto.replace(/[\s,]/g, '')) throw new Error(`trasformazione «${testo}» non letta`);
  return m;
}

function attributi(testo, tag) {
  const out = {};
  const re = /([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let a;
  while ((a = re.exec(testo))) {
    if (!ATTRIBUTI.has(a[1])) throw new Error(`<${tag}>: l'attributo «${a[1]}» non lo so disegnare`);
    out[a[1]] = a[2] ?? a[3];
  }
  if (testo.replace(re, '').trim()) throw new Error(`<${tag}>: attributi non letti «${testo.trim()}»`);
  return out;
}

// I punti di un tracciato, con le curve spezzate in segmenti: abbastanza fitti da non vedersi nemmeno a 1024 px.
function tracciato(d) {
  const linee = [];
  let cur = null;
  let x = 0, y = 0, x0 = 0, y0 = 0, cx2 = null, cy2 = null;
  const re = /([a-zA-Z])([^a-zA-Z]*)/g;
  let t;
  const via = (px, py) => { cur.push(px, py); x = px; y = py; };
  const cubica = (ax, ay, bx, by, ex, ey) => {
    const sx = x, sy = y;
    for (let i = 1; i <= 64; i++) {
      const u = i / 64, v = 1 - u;
      via(v * v * v * sx + 3 * v * v * u * ax + 3 * v * u * u * bx + u * u * u * ex,
        v * v * v * sy + 3 * v * v * u * ay + 3 * v * u * u * by + u * u * u * ey);
    }
    cx2 = bx; cy2 = by;
  };
  while ((t = re.exec(d))) {
    const c = t[1];
    const n = numeri(t[2]);
    const rel = c === c.toLowerCase();
    const C = c.toUpperCase();
    const bx = () => (rel ? x : 0), by = () => (rel ? y : 0);
    const passo = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Z: 0 }[C];
    if (passo == null) throw new Error(`tracciato: il comando «${c}» non lo so disegnare`);
    if (passo === 0) {
      if (n.length) throw new Error(`tracciato: numeri dopo «${c}»`);
      if (cur) via(x0, y0);
      cx2 = null;
      continue;
    }
    if (!n.length || n.length % passo) throw new Error(`tracciato: «${c}» vuole i numeri a gruppi di ${passo}`);
    for (let i = 0; i < n.length; i += passo) {
      const p = n.slice(i, i + passo);
      if (C === 'M' && i === 0) {
        cur = [];
        linee.push(cur);
        via(p[0] + bx(), p[1] + by());
        x0 = x; y0 = y; cx2 = null;
      } else if (!cur) throw new Error('tracciato: deve cominciare con M');
      else if (C === 'M' || C === 'L') { via(p[0] + bx(), p[1] + by()); cx2 = null; }
      else if (C === 'H') { via(p[0] + bx(), y); cx2 = null; }
      else if (C === 'V') { via(x, p[0] + by()); cx2 = null; }
      else if (C === 'C') cubica(p[0] + bx(), p[1] + by(), p[2] + bx(), p[3] + by(), p[4] + bx(), p[5] + by());
      else {
        const [ax, ay] = cx2 == null ? [x, y] : [2 * x - cx2, 2 * y - cy2];
        cubica(ax, ay, p[0] + bx(), p[1] + by(), p[2] + bx(), p[3] + by());
      }
    }
  }
  return linee;
}

/** Le forme dell'SVG, già trasformate, nell'ordine in cui si dipingono. PURA. */
export function leggiSvg(testo) {
  const pulito = testo.replace(/<!--[\s\S]*?-->/g, '').replace(/<\?[\s\S]*?\?>/g, '');
  const re = /<\s*(\/)?\s*([a-zA-Z][\w:-]*)([^>]*?)(\/)?\s*>/g;
  const pila = [{ m: [1, 0, 0, 1, 0, 0], st: {} }];
  const forme = [];
  let box = null;
  let t;
  let fine = 0;
  while ((t = re.exec(pulito))) {
    if (pulito.slice(fine, t.index).trim()) throw new Error(`testo fuori dai tag: «${pulito.slice(fine, t.index).trim().slice(0, 40)}»`);
    fine = re.lastIndex;
    const [, chiude, tag, resto, vuoto] = t;
    if (chiude) {
      if (pila.length < 2 || pila[pila.length - 1].tag !== tag) throw new Error(`</${tag}> senza apertura`);
      pila.pop();
      continue;
    }
    if (!['svg', 'g', 'circle', 'path'].includes(tag)) throw new Error(`l'elemento <${tag}> non lo so disegnare`);
    const a = attributi(resto, tag);
    const su = pila[pila.length - 1];
    const m = a.transform ? per(su.m, trasformazione(a.transform)) : su.m;
    const st = { ...su.st };
    for (const k of EREDITATI) if (a[k] != null) st[k] = a[k];
    if (tag === 'svg') {
      const v = numeri(a.viewBox || '');
      if (v.length !== 4 || v[2] !== v[3] || !(v[2] > 0)) throw new Error('<svg>: serve un viewBox quadrato');
      box = { x: v[0], y: v[1], lato: v[2] };
    } else if (!box) throw new Error(`<${tag}> fuori da <svg>`);
    if (tag === 'circle' || tag === 'path') {
      if (Math.abs(m[0] - m[3]) > 1e-9 || Math.abs(m[1] + m[2]) > 1e-9) throw new Error(`<${tag}>: solo rotazioni, spostamenti e scale uguali sui due assi`);
      const k = Math.sqrt(m[0] * m[0] + m[1] * m[1]);
      const pieno = colore(st.fill ?? '#000', `<${tag}> fill`);
      const tratto = colore(st.stroke, `<${tag}> stroke`);
      const w = Number(st['stroke-width'] ?? 1) * k;
      if (tag === 'circle') {
        const [cx, cy] = applica(m, Number(a.cx || 0), Number(a.cy || 0));
        const r = Number(a.r) * k;
        if (!(r >= 0)) throw new Error('<circle>: raggio non letto');
        if (pieno) forme.push({ tipo: 'disco', cx, cy, r, colore: pieno });
        if (tratto) forme.push({ tipo: 'anello', cx, cy, r, w, colore: tratto });
      } else {
        if (pieno) throw new Error('<path>: un tracciato pieno non lo so disegnare (fill="none")');
        if (tratto) {
          if (st['stroke-linecap'] !== 'round' || st['stroke-linejoin'] !== 'round') throw new Error('<path>: solo tratti con capi e giunti tondi');
          for (const linea of tracciato(a.d || '')) {
            const punti = [];
            for (let i = 0; i < linea.length; i += 2) punti.push(...applica(m, linea[i], linea[i + 1]));
            forme.push({ tipo: 'tratto', punti, w, colore: tratto });
          }
        }
      }
    }
    if (!vuoto) pila.push({ tag, m, st });
  }
  if (pulito.slice(fine).trim()) throw new Error('testo dopo l\'ultimo tag');
  if (pila.length !== 1) throw new Error(`<${pila[pila.length - 1].tag}> senza chiusura`);
  if (!box) throw new Error('manca <svg>');
  return { box, forme };
}

// Quanto di un pixel largo 1 copre la fascia [-hw, hw], a distanza d dal suo centro.
const fascia = (d, hw) => Math.max(0, Math.min(d + 0.5, hw) - Math.max(d - 0.5, -hw));

function dipingi(buf, L, f, s, ox, oy) {
  const [cr, cg, cb] = f.colore;
  const posa = (i, a) => {
    if (a <= 0) return;
    const q = 1 - a;
    buf[i] = cr * a + buf[i] * q;
    buf[i + 1] = cg * a + buf[i + 1] * q;
    buf[i + 2] = cb * a + buf[i + 2] * q;
    buf[i + 3] = a + buf[i + 3] * q;
  };
  const hw = (f.w || 0) * s / 2;
  const bordo = (f.tipo === 'disco' ? 0 : hw) + 1;
  if (f.tipo !== 'tratto') {
    const X = ox + f.cx * s, Y = oy + f.cy * s, R = f.r * s;
    const x0 = Math.max(0, Math.floor(X - R - bordo)), x1 = Math.min(L - 1, Math.ceil(X + R + bordo));
    const y0 = Math.max(0, Math.floor(Y - R - bordo)), y1 = Math.min(L - 1, Math.ceil(Y + R + bordo));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - X, dy = y + 0.5 - Y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const a = f.tipo === 'disco' ? Math.min(1, Math.max(0, R - dist + 0.5)) : fascia(Math.abs(dist - R), hw);
        posa((y * L + x) * 4, a);
      }
    }
    return;
  }
  const P = f.punti.map((v, i) => (i % 2 ? oy : ox) + v * s);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < P.length; i += 2) {
    x0 = Math.min(x0, P[i]); x1 = Math.max(x1, P[i]); y0 = Math.min(y0, P[i + 1]); y1 = Math.max(y1, P[i + 1]);
  }
  x0 = Math.max(0, Math.floor(x0 - bordo)); y0 = Math.max(0, Math.floor(y0 - bordo));
  x1 = Math.min(L - 1, Math.ceil(x1 + bordo)); y1 = Math.min(L - 1, Math.ceil(y1 + bordo));
  if (x1 < x0 || y1 < y0) return;
  const W = x1 - x0 + 1;
  const dist = new Float64Array(W * (y1 - y0 + 1)).fill(Infinity);
  // Un tratto a capi e giunti tondi è l'insieme dei punti a meno di mezza larghezza dalla linea.
  for (let i = 0; i + 2 < P.length || i === 0; i += 2) {
    const ax = P[i], ay = P[i + 1];
    const bx = i + 2 < P.length ? P[i + 2] : ax, by = i + 2 < P.length ? P[i + 3] : ay;
    const vx = bx - ax, vy = by - ay, vv = vx * vx + vy * vy;
    const sx0 = Math.max(x0, Math.floor(Math.min(ax, bx) - bordo)), sx1 = Math.min(x1, Math.ceil(Math.max(ax, bx) + bordo));
    const sy0 = Math.max(y0, Math.floor(Math.min(ay, by) - bordo)), sy1 = Math.min(y1, Math.ceil(Math.max(ay, by) + bordo));
    for (let y = sy0; y <= sy1; y++) {
      for (let x = sx0; x <= sx1; x++) {
        const px = x + 0.5 - ax, py = y + 0.5 - ay;
        const u = vv ? Math.min(1, Math.max(0, (px * vx + py * vy) / vv)) : 0;
        const dx = px - u * vx, dy = py - u * vy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const j = (y - y0) * W + (x - x0);
        if (d < dist[j]) dist[j] = d;
      }
    }
    if (P.length <= 2) break;
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) posa((y * L + x) * 4, fascia(dist[(y - y0) * W + (x - x0)], hw));
  }
}

// Le misure piccole si disegnano più fitte e si riducono: un pixel solo non basta a dire quanto un buco ne copre.
const fitto = (lato) => (lato <= 64 ? 4 : lato <= 256 ? 2 : 1);

/** I pixel RGBA (8 bit, alfa non premoltiplicata, righe dall'alto) del disegno a lato x lato. PURA. */
export function disegna(svg, lato, margine = 0) {
  const { box, forme } = leggiSvg(svg);
  const k = fitto(lato);
  const L = lato * k;
  const s = ((lato - 2 * margine) * k) / box.lato;
  const ox = margine * k - box.x * s, oy = margine * k - box.y * s;
  const buf = new Float64Array(L * L * 4);
  for (const f of forme) dipingi(buf, L, f, s, ox, oy);
  const out = Buffer.alloc(lato * lato * 4);
  const n = k * k;
  for (let y = 0; y < lato; y++) {
    for (let x = 0; x < lato; x++) {
      const somma = [0, 0, 0, 0];
      for (let j = 0; j < k; j++) {
        for (let i = 0; i < k; i++) {
          const o = ((y * k + j) * L + x * k + i) * 4;
          for (let c = 0; c < 4; c++) somma[c] += buf[o + c];
        }
      }
      const a = somma[3] / n;
      const o = (y * lato + x) * 4;
      const a8 = Math.round(a * 255);
      if (!a8) continue;
      for (let c = 0; c < 3; c++) out[o + c] = Math.round(Math.min(1, somma[c] / n / a) * 255);
      out[o + 3] = a8;
    }
  }
  return out;
}

/** Il PNG di pixel RGBA. PURA. */
export function inPng(lato, pixel) {
  const riga = lato * 4 + 1;
  const dati = Buffer.alloc(riga * lato);
  for (let y = 0; y < lato; y++) pixel.copy(dati, y * riga + 1, y * lato * 4, (y + 1) * lato * 4);
  return png(lato, lato, dati, true);
}

/** Un .ico con una voce PNG per misura, dalla più piccola. PURA. */
export function inIco(voci) {
  const testa = Buffer.alloc(6 + 16 * voci.length);
  testa.writeUInt16LE(1, 2);
  testa.writeUInt16LE(voci.length, 4);
  let posto = testa.length;
  voci.forEach(({ lato, png: dati }, i) => {
    const o = 6 + 16 * i;
    testa[o] = lato >= 256 ? 0 : lato;
    testa[o + 1] = lato >= 256 ? 0 : lato;
    testa.writeUInt16LE(1, o + 4);
    testa.writeUInt16LE(32, o + 6);
    testa.writeUInt32LE(dati.length, o + 8);
    testa.writeUInt32LE(posto, o + 12);
    posto += dati.length;
  });
  return Buffer.concat([testa, ...voci.map((v) => v.png)]);
}

/** Le voci di un .ico: misura e PNG. PURA. */
export function leggiIco(buf) {
  if (buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) throw new Error('non è un .ico');
  const voci = [];
  for (let i = 0; i < buf.readUInt16LE(4); i++) {
    const o = 6 + 16 * i;
    const da = buf.readUInt32LE(o + 12);
    voci.push({ lato: buf[o] || 256, alto: buf[o + 1] || 256, png: buf.subarray(da, da + buf.readUInt32LE(o + 8)) });
  }
  return voci;
}

/** Misure e pixel RGBA di un PNG a 8 bit RGBA, non interlacciato. PURA. */
export function leggiPng(buf) {
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('non è un PNG');
  let o = 8, w = 0, h = 0;
  const idat = [];
  while (o < buf.length) {
    const len = buf.readUInt32BE(o);
    const tipo = buf.toString('ascii', o + 4, o + 8);
    const dati = buf.subarray(o + 8, o + 8 + len);
    if (tipo === 'IHDR') {
      w = dati.readUInt32BE(0); h = dati.readUInt32BE(4);
      if (dati[8] !== 8 || dati[9] !== 6 || dati[12] !== 0) throw new Error('PNG non RGBA a 8 bit');
    } else if (tipo === 'IDAT') idat.push(dati);
    o += 12 + len;
  }
  const grezzo = inflateSync(Buffer.concat(idat));
  const riga = w * 4;
  const pixel = Buffer.alloc(riga * h);
  for (let y = 0; y < h; y++) {
    const f = grezzo[y * (riga + 1)];
    for (let x = 0; x < riga; x++) {
      const v = grezzo[y * (riga + 1) + 1 + x];
      const a = x >= 4 ? pixel[y * riga + x - 4] : 0;
      const b = y ? pixel[(y - 1) * riga + x] : 0;
      const c = x >= 4 && y ? pixel[(y - 1) * riga + x - 4] : 0;
      let p = 0;
      if (f === 1) p = a;
      else if (f === 2) p = b;
      else if (f === 3) p = (a + b) >> 1;
      else if (f === 4) {
        const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c);
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      pixel[y * riga + x] = (v + p) & 0xff;
    }
  }
  return { w, h, pixel };
}

/** I pixel RGBA posati su un colore pieno: non resta niente di trasparente. */
function su(pixel, fondo) {
  const c = colore(fondo, 'fondo').map((v) => v * 255);
  const out = Buffer.alloc(pixel.length, 255);
  for (let o = 0; o < pixel.length; o += 4) {
    const a = pixel[o + 3] / 255;
    for (let i = 0; i < 3; i++) out[o + i] = Math.round(pixel[o + i] * a + c[i] * (1 - a));
  }
  return out;
}

/** Tutti i file che nascono dai due SVG: nome (da assets/icons/), dati e, per confrontarli, i pixel di ogni misura. PURA. */
export function fileDelleIcone(svgDi) {
  const fatti = new Map();
  const pixel = (lato, margine = 0) => {
    const chiave = `${lato}/${margine}`;
    if (!fatti.has(chiave)) fatti.set(chiave, disegna(svgDi(disegnoPer(lato)), lato, margine));
    return fatti.get(chiave);
  };
  const file = PNG.map(({ lato, margine }) => {
    const px = pixel(lato, margine);
    return { nome: `icon-${lato}.png`, dati: inPng(lato, px), misure: [{ lato, pixel: px }] };
  });
  const voci = ICO.map((lato) => ({ lato, pixel: pixel(lato) }));
  file.push({ nome: 'icon.ico', dati: inIco(voci.map((v) => ({ lato: v.lato, png: inPng(v.lato, v.pixel) }))), misure: voci });
  for (const { nome, lato, margine, fondo } of TELEFONO) {
    const px = fondo ? su(pixel(lato, margine), fondo) : pixel(lato, margine);
    file.push({ nome, dati: inPng(lato, px), misure: [{ lato, pixel: px }] });
  }
  return file;
}
