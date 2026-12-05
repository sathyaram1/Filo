// Se nella zona di un campo la scheda disegna qualcosa che l'utente riconosce come campo (#1124.3): guarda i pixel,
// non gli stili, e vuole la forma del campo (un suo lato o il suo fondo), non un contrasto qualunque nella zona.
// Non decide altro: chi lo chiama sa cosa farne. Prova: tests/unit/campoDisegnato.test.mjs.

// Attorno al campo: dove finiscono le sue linee e di che colore sono i dintorni.
const MARGINE = 3;
// Somma delle differenze dei tre canali oltre cui un pixel si distingue da un colore.
const SOGLIA = 24;
// Un lato è una linea se copre quasi tutto il lato del campo e lì finisce: testo della pagina sotto un campo
// trasparente non fa una riga piena, un motivo a righe disegnato sopra continua oltre il campo.
const LINEA = 0.7;
const OLTRE = 0.5;
// Un fondo conta se colora gran parte del campo ed è diverso dal colore di gran parte dei dintorni.
const FONDO = 0.6;
const DINTORNI = 0.5;

const chiave = (d, i) => ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);

// Il colore più frequente fra i pixel per cui `scelto(x, y)` è vero, con la sua quota; null se non ce ne sono.
function dominante({ dati, larghezza, altezza }, scelto) {
  const conta = new Uint32Array(4096);
  const somme = new Float64Array(4096 * 3);
  let n = 0;
  for (let y = 0; y < altezza; y++) {
    for (let x = 0; x < larghezza; x++) {
      if (!scelto(x, y)) continue;
      const i = (y * larghezza + x) * 4;
      const k = chiave(dati, i);
      conta[k]++; n++;
      somme[k * 3] += dati[i]; somme[k * 3 + 1] += dati[i + 1]; somme[k * 3 + 2] += dati[i + 2];
    }
  }
  if (!n) return null;
  let q = 0;
  for (let j = 1; j < 4096; j++) if (conta[j] > conta[q]) q = j;
  return { r: somme[q * 3] / conta[q], g: somme[q * 3 + 1] / conta[q], b: somme[q * 3 + 2] / conta[q], quota: conta[q] / n };
}

const lontani = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b) > SOGLIA;

// Una delle righe (o colonne) della fascia è piena dentro il campo e, oltre almeno uno dei suoi estremi, non
// continua col suo colore: accanto a un campo può esserci un pulsante col bordo uguale, non da tutti e due i lati.
function lato(t, c, fascia, da, a, prima, dopo, verticale) {
  const at = (u, v) => (verticale ? (u * t.larghezza + v) * 4 : (v * t.larghezza + u) * 4);
  const lontano = (i, k) => Math.abs(t.dati[i] - k.r) + Math.abs(t.dati[i + 1] - k.g) + Math.abs(t.dati[i + 2] - k.b) > SOGLIA;
  const limite = verticale ? t.larghezza : t.altezza;
  for (const v of fascia) {
    if (v < 0 || v >= limite || !(a > da)) continue;
    let pieni = 0; const l = { r: 0, g: 0, b: 0 };
    for (let u = da; u < a; u++) {
      const i = at(u, v);
      if (!lontano(i, c)) continue;
      pieni++; l.r += t.dati[i]; l.g += t.dati[i + 1]; l.b += t.dati[i + 2];
    }
    if (pieni < LINEA * (a - da)) continue;
    l.r /= pieni; l.g /= pieni; l.b /= pieni;
    const finisce = (oltre) => oltre.length > 0 && oltre.filter((u) => !lontano(at(u, v), l)).length < OLTRE * oltre.length;
    if (finisce(prima) || finisce(dopo)) return true;
  }
  return false;
}

// `campo` in pixel della cattura ({ x0, y0, x1, y1 }, estremi esclusi); `spessore` la fascia attorno a ogni suo lato.
function riconoscibile({ dati, larghezza, altezza, campo, spessore = 2 }) {
  const t = { dati, larghezza, altezza };
  if (!dati || !(larghezza > 0 && altezza > 0) || dati.length < larghezza * altezza * 4 || !campo) return false;
  const { x0, y0, x1, y1 } = campo;
  if (!(x1 > x0 && y1 > y0)) return false;
  const s = Math.max(1, Math.round(spessore));
  const fuori = (x, y) => x < x0 || x >= x1 || y < y0 || y >= y1;
  const c = dominante(t, fuori);
  if (!c) return false;
  const f = dominante(t, (x, y) => x >= x0 + s && x < x1 - s && y >= y0 + s && y < y1 - s);
  if (f && f.quota >= FONDO && c.quota >= DINTORNI && lontani(f, c)) return true;
  const fascia = (e) => Array.from({ length: 2 * s }, (_, i) => e - s + i);
  const colonneFuori = [];
  for (let x = 0; x < larghezza; x++) if (x < x0 - 1 || x > x1) colonneFuori.push(x);
  const righeFuori = [];
  for (let y = 0; y < altezza; y++) if (y < y0 - 1 || y > y1) righeFuori.push(y);
  const sopra = lato(t, c, fascia(y0), x0, x1, colonneFuori, false);
  const sotto = lato(t, c, fascia(y1), x0, x1, colonneFuori, false);
  if (sopra || sotto) return true;
  // Un lato verticale da solo può essere il cursore: ne servono due.
  return lato(t, c, fascia(x0), y0, y1, righeFuori, true) && lato(t, c, fascia(x1), y0, y1, righeFuori, true);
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
    const px = (v, max) => Math.max(0, Math.min(max, Math.round(v * scala)));
    const box = {
      x0: px(campo.x - x, larghezza), y0: px(campo.y - y, altezza),
      x1: px(campo.x + campo.width - x, larghezza), y1: px(campo.y + campo.height - y, altezza),
    };
    return riconoscibile({ dati, larghezza, altezza, campo: box, spessore: 2 * scala });
  } catch (_) {
    return false;
  }
}

module.exports = { disegnato, riconoscibile, MARGINE, SOGLIA };
