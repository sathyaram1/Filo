// Se nella zona di un campo la scheda disegna qualcosa che l'utente riconosce come campo (#1124.3): guarda i pixel,
// non gli stili, così un modo nuovo di nasconderlo (colori uguali, bordi, ombre, ::before) non passa.
// Non decide altro: chi lo chiama sa cosa farne. Prova: tests/unit/campoDisegnato.test.mjs.

// Attorno al campo: uno senza bordo si riconosce dal fondo diverso dai dintorni.
const MARGINE = 3;
// Somma delle differenze dei tre canali oltre cui un pixel si distingue dal colore dominante.
const SOGLIA = 24;

// Riconoscibile = abbastanza pixel diversi dal colore dominante (bordo, fondo sui dintorni, testo, segnaposto). Il
// cursore che lampeggia, largo un pixel e alto quanto il campo, da solo non basta: il minimo è il doppio del suo.
function riconoscibile({ dati, larghezza, altezza, minimo }) {
  const n = larghezza * altezza;
  if (!dati || !(n > 0) || dati.length < n * 4) return false;
  const conta = new Uint32Array(4096);
  for (let i = 0; i < n * 4; i += 4) conta[((dati[i] >> 4) << 8) | ((dati[i + 1] >> 4) << 4) | (dati[i + 2] >> 4)]++;
  let q = 0;
  for (let j = 1; j < 4096; j++) if (conta[j] > conta[q]) q = j;
  let a = 0; let b = 0; let c = 0;
  for (let i = 0; i < n * 4; i += 4) {
    if ((((dati[i] >> 4) << 8) | ((dati[i + 1] >> 4) << 4) | (dati[i + 2] >> 4)) !== q) continue;
    a += dati[i]; b += dati[i + 1]; c += dati[i + 2];
  }
  a /= conta[q]; b /= conta[q]; c /= conta[q];
  let diversi = 0;
  for (let i = 0; i < n * 4; i += 4) {
    if (Math.abs(dati[i] - a) + Math.abs(dati[i + 1] - b) + Math.abs(dati[i + 2] - c) > SOGLIA && ++diversi >= minimo) return true;
  }
  return false;
}

// `campo` e `vista` in px della vista (CSS per lo zoom). false anche quando la cattura non riesce: nel dubbio niente.
async function disegnato(wc, campo, vista) {
  const x = Math.max(0, Math.floor(campo.x - MARGINE));
  const y = Math.max(0, Math.floor(campo.y - MARGINE));
  const width = Math.min(vista.width, Math.ceil(campo.x + campo.width + MARGINE)) - x;
  const height = Math.min(vista.height, Math.ceil(campo.y + campo.height + MARGINE)) - y;
  if (!(width > 0 && height > 0)) return false;
  try {
    let img = await wc.capturePage({ x, y, width, height });
    if (!img || img.isEmpty()) return false;
    const sz = img.getSize();
    let dati = img.toBitmap();
    let scala = Math.sqrt(dati.length / 4 / (sz.width * sz.height));
    let larghezza = Math.round(sz.width * scala);
    if (!(larghezza > 0) || (dati.length / 4) % larghezza) {
      img = img.resize({ width: sz.width, height: sz.height });
      dati = img.toBitmap();
      scala = 1;
      larghezza = sz.width;
    }
    const altezza = dati.length / 4 / larghezza;
    const alto = Math.min(campo.height, height) * scala;
    return riconoscibile({ dati, larghezza, altezza, minimo: Math.max(16, Math.round(2 * Math.ceil(scala) * alto)) });
  } catch (_) {
    return false;
  }
}

module.exports = { disegnato, riconoscibile, MARGINE, SOGLIA };
