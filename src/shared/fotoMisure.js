// Cosa si misura di una foto senza un modello (#3489): inclinazione, cornice uniforme, luce. Nel dubbio non dice niente:
// una proposta sbagliata costa più di una mancata. Ingresso { data (RGBA), width, height }, già ridotta (LATO).

(function (global) {
  'use strict';

  const LATO = 900;
  const RAD = Math.PI / 180;
  const MAX_STORTA = 15;
  // Sotto questo angolo l'occhio non lo vede, sotto queste concordanze le linee potrebbero essere della scena.
  const MIN_STORTA = 0.7;
  const PASSO = 0.25;

  function grigi(im) {
    const n = im.width * im.height;
    const g = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = 0.299 * im.data[j] + 0.587 * im.data[j + 1] + 0.114 * im.data[j + 2];
    return g;
  }

  // Le linee lunghe quasi orizzontali o quasi verticali votano il proprio angolo (Hough sui soli bordi netti con quella
  // direzione). Conta la lunghezza di ogni linea, non il numero dei bordi: l'erba ne ha tanti e nessuna linea.
  function inclinazione(im) {
    const { width: w, height: h } = im;
    if (w < 60 || h < 60) return 0;
    const g = grigi(im);
    const nAng = Math.round((2 * MAX_STORTA) / PASSO) + 1;
    const seni = Array.from({ length: nAng }, (_, k) => Math.sin((-MAX_STORTA + k * PASSO) * RAD));
    const coseni = Array.from({ length: nAng }, (_, k) => Math.cos((-MAX_STORTA + k * PASSO) * RAD));
    const semi = Math.ceil(Math.hypot(w, h));
    const nRho = semi * 2;
    const voti = [new Uint16Array(nAng * nRho), new Uint16Array(nAng * nRho)];
    const forti = [];
    let somma = 0;
    let n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const gx = g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1];
        const gy = g[i + w - 1] + 2 * g[i + w] + g[i + w + 1] - g[i - w - 1] - 2 * g[i - w] - g[i - w + 1];
        const m = Math.abs(gx) + Math.abs(gy);
        somma += m; n += 1;
        if (m > 60) forti.push(x, y, gx, gy, m);
      }
    }
    const soglia = Math.max(90, (somma / n) * 2.2);
    for (let k = 0; k < forti.length; k += 5) {
      if (forti[k + 4] < soglia) continue;
      const [x, y, gx, gy] = [forti[k], forti[k + 1], forti[k + 2], forti[k + 3]];
      // La direzione della linea è perpendicolare al gradiente; 0 = orizzontale (verso 0) o verticale (verso 1).
      const vert = Math.abs(gx) > Math.abs(gy) ? 1 : 0;
      const a = vert ? Math.atan(gy / gx) / RAD : -Math.atan(gx / gy) / RAD;
      if (Math.abs(a) > MAX_STORTA) continue;
      const da = Math.max(0, Math.round((a - 2.5 + MAX_STORTA) / PASSO));
      const fino = Math.min(nAng - 1, Math.round((a + 2.5 + MAX_STORTA) / PASSO));
      for (let t = da; t <= fino; t++) {
        const rho = vert ? x * coseni[t] + y * seni[t] : y * coseni[t] - x * seni[t];
        voti[vert][t * nRho + Math.round(rho) + semi] += 1;
      }
    }
    const peso = new Float64Array(nAng);
    const linee = [];
    for (const vert of [0, 1]) {
      const minimo = (vert ? h : w) * 0.22;
      for (let t = 0; t < nAng; t++) {
        for (let r = 1; r < nRho - 1; r++) {
          const v = voti[vert][t * nRho + r];
          if (v < minimo || v < voti[vert][t * nRho + r - 1] || v < voti[vert][t * nRho + r + 1]) continue;
          // La stessa linea vota anche gli angoli accanto: vale solo dove è più netta.
          if (t && v <= voti[vert][(t - 1) * nRho + r] - 1 && v < voti[vert][(t - 1) * nRho + r]) continue;
          if (t < nAng - 1 && v < voti[vert][(t + 1) * nRho + r]) continue;
          const lunga = v / (vert ? h : w);
          peso[t] += lunga ** 2;
          linee.push({ vert, t, lunga, dove: (r - semi) / (vert ? w : h) });
        }
      }
    }
    const lisce = peso.map((_, t) => (peso[t - 2] || 0) * 0.4 + (peso[t - 1] || 0) * 0.8 + peso[t] + (peso[t + 1] || 0) * 0.8 + (peso[t + 2] || 0) * 0.4);
    let meglio = 0;
    let totale = 0;
    for (let t = 0; t < nAng; t++) { totale += peso[t]; if (lisce[t] > lisce[meglio]) meglio = t; }
    if (!totale || lisce[meglio] < 0.25) return 0;
    let vicini = 0;
    let media = 0;
    let vicinoAZero = 0;
    for (let t = 0; t < nAng; t++) {
      const a = -MAX_STORTA + t * PASSO;
      if (Math.abs(t - meglio) <= 4) { vicini += peso[t]; media += peso[t] * a; }
      if (Math.abs(a) <= 0.5) vicinoAZero += peso[t];
    }
    const angolo = media / vicini;
    // Poche linee d'accordo, o linee già dritte in mezzo a quelle storte (un tetto, una scala): non è la foto a essere storta.
    // Verticali che convergono (una torre dal basso) hanno angoli sparsi: per questo la quota è alta.
    if (vicini / totale < 0.65 || Math.abs(angolo) < MIN_STORTA || vicinoAZero > vicini * 0.35) return 0;
    // Una linea sola e corta è un oggetto, come una sottolineatura: servono due linee lontane, o una che attraversa la foto.
    const sue = linee.filter((l) => Math.abs(l.t - meglio) <= 4);
    if (!sue.some((l) => l.lunga >= 0.5 || sue.some((o) => o.vert !== l.vert || Math.abs(o.dove - l.dove) > 0.1))) return 0;
    if (Math.abs(angolo) > MAX_STORTA - 1) return 0;
    return Math.round(angolo * 100) / 100;
  }

  // La cornice di un colore solo attorno alla foto, come ritaglio in frazioni; null se non c'è.
  function bordi(im) {
    const { width: w, height: h, data: d } = im;
    if (w < 40 || h < 40) return null;
    const rif = [d[0], d[1], d[2]];
    const uguale = (x, y) => { const i = (y * w + x) * 4; return Math.abs(d[i] - rif[0]) < 14 && Math.abs(d[i + 1] - rif[1]) < 14 && Math.abs(d[i + 2] - rif[2]) < 14; };
    const piena = (vert, k) => {
      const n = vert ? h : w;
      let no = 0;
      for (let j = 0; j < n; j++) if (!(vert ? uguale(k, j) : uguale(j, k))) { no += 1; if (no > n * 0.004) return false; }
      return true;
    };
    const lato = (vert, dalFondo) => { const n = vert ? w : h; let k = 0; while (k < n && piena(vert, dalFondo ? n - 1 - k : k)) k += 1; return k; };
    const su = lato(false, false);
    if (su >= h) return null;
    const giu = lato(false, true);
    const sx = lato(true, false);
    const dx = lato(true, true);
    const parti = [su / h, giu / h, sx / w, dx / w];
    // Una cornice sta almeno su due lati opposti; un solo lato vuoto è cielo, muro, foglio.
    const coppia = (a, b) => a >= 0.025 && b >= 0.025;
    if (!coppia(parti[0], parti[1]) && !coppia(parti[2], parti[3])) return null;
    const r = { x: sx / w, y: su / h, w: 1 - (sx + dx) / w, h: 1 - (su + giu) / h };
    return r.w < 0.2 || r.h < 0.2 ? null : r;
  }

  // Quanto alzare la luce (il valore del cursore, 0 = niente): solo se la foto è scura nel suo insieme e c'è un dettaglio
  // da tirare fuori, senza bruciare i chiari.
  function schiarita(im) {
    const isto = new Uint32Array(256);
    const g = grigi(im);
    for (let i = 0; i < g.length; i++) isto[Math.min(255, Math.round(g[i]))] += 1;
    const quota = (q) => { let s = 0; for (let v = 0; v < 256; v++) { s += isto[v]; if (s >= g.length * q) return v; } return 255; };
    const [basso, meta, alto] = [quota(0.05), quota(0.5), quota(0.985)];
    if (meta > 72 || alto > 200 || alto - basso < 25 || meta < 4) return 0;
    const fattore = Math.min(235 / Math.max(1, alto), 112 / Math.max(1, meta), 1.8);
    const luce = Math.round((fattore - 1) / 0.8 * 100);
    return luce >= 15 ? luce : 0;
  }

  // C'è del testo? File di blocchetti con un fondo quasi uniforme e tratti sottili che lo interrompono più volte. Non legge
  // niente: dice solo se vale la pena cercarci dei dati.
  function scritte(im) {
    const { width: w, height: h } = im;
    const g = grigi(im);
    const L = 14;
    const cols = Math.floor(w / L);
    const rows = Math.floor(h / L);
    let file = 0;
    let lunga = 0;
    const isto = new Uint16Array(32);
    for (let r = 0; r < rows; r++) {
      let fila = 0;
      for (let c = 0; c <= cols; c++) {
        let si = false;
        if (c < cols) {
          isto.fill(0);
          for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) isto[g[(r * L + y) * w + c * L + x] >> 3] += 1;
          let moda = 0;
          for (let k = 1; k < 32; k++) if (isto[k] > isto[moda]) moda = k;
          const fondo = moda * 8 + 4;
          let vicini = 0; let salti = 0; let forti = 0;
          for (let y = 0; y < L; y++) {
            let prima = false;
            for (let x = 0; x < L; x++) {
              const d = Math.abs(g[(r * L + y) * w + c * L + x] - fondo);
              if (d < 14) vicini += 1;
              const tratto = d > 42;
              if (d > 60) forti += 1;
              if (tratto !== prima) salti += 1;
              prima = tratto;
            }
          }
          si = vicini > L * L * 0.5 && forti >= 6 && salti >= L * 0.9;
        }
        if (si) fila += 1;
        else { if (fila >= 3) file += fila; lunga = Math.max(lunga, fila); fila = 0; }
      }
    }
    // Un traliccio o una ringhiera danno file corte e sparse, una riga di testo ne dà una lunga.
    return file >= 20 || lunga >= 6;
  }

  // Quanto è nitida: la varianza del laplaciano, come rapporto col contrasto. Serve a dire «mossa», non a correggere.
  function nitidezza(im) {
    const { width: w, height: h } = im;
    const g = grigi(im);
    let s = 0; let s2 = 0; let n = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; const v = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += v; s2 += v * v; n += 1; }
    return n ? s2 / n - (s / n) ** 2 : 0;
  }

  global.SN_FOTO_MISURE = Object.freeze({ LATO, inclinazione, bordi, schiarita, scritte, nitidezza });
})(typeof globalThis !== 'undefined' ? globalThis : this);
