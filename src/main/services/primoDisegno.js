// Quando una scheda appena arrivata ha messo la prima cosa a schermo: lo dicono le sue foto, mai i suoi stili (#3423.1).
// La foto resta in memoria e non esce da qui. Regole: patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md.
'use strict';

const FRA_DUE_FOTO_MS = 50;
const FRA_DUE_FOTO_FALLITE_MAX_MS = 400;
// Prima del primo fotogramma la foto resta appesa finché arriva; quella di una scheda passata dietro può non tornare.
const FOTO_APPESA_MS = 1000;
// Un foglio bianco è uguale a niente; sotto questi punti chi guarda non vede ancora la pagina.
const QUASI_BIANCO = 250;
const PUNTI_MIN = 12;
// Un documento vuoto e alto ha già le barre di scorrimento, grigie, a destra (a sinistra se si legge da lì) e in fondo.
const BARRE_DIP = 20;

const pausa = (ms) => new Promise((ok) => { const t = setTimeout(ok, ms); t.unref?.(); });

function siVedeQualcosa(img, scala = 1) {
  if (!img || img.isEmpty()) return false;
  const { width, height } = img.getSize();
  const b = img.toBitmap();
  const punti = new Uint32Array(b.buffer, b.byteOffset, b.byteLength >> 2);
  const bordo = Math.ceil(BARRE_DIP * scala);
  let n = 0;
  for (let y = 0; y < height - bordo; y++) {
    for (let i = y * width + bordo, fine = (y + 1) * width - bordo; i < fine; i++) {
      const p = punti[i];
      if (p === 0xffffffff) continue;
      if (((p & 255) < QUASI_BIANCO || ((p >> 8) & 255) < QUASI_BIANCO || ((p >> 16) & 255) < QUASI_BIANCO) && ++n >= PUNTI_MIN) return true;
    }
  }
  return false;
}

function scalaMassima() {
  try { return Math.max(1, ...require('electron').screen.getAllDisplays().map((d) => d.scaleFactor)); } catch (_) { return 1; }
}

// `stayHidden`: a una scheda di dietro la foto non deve far credere di essere davanti.
async function foto(wc) {
  try { return await Promise.race([wc.capturePage(undefined, { stayHidden: true }), pausa(FOTO_APPESA_MS)]) || null; } catch (_) { return null; }
}

// Se la scheda mostra qualcosa adesso.
const siVedeOra = async (wc) => siVedeQualcosa(await foto(wc), scalaMassima());

// Risponde con l'istante in cui la scheda si vede, o 0 se `ancora()` cade prima.
async function primoDisegno(wc, ancora) {
  if (typeof wc.capturePage !== 'function') return 0;
  const scala = scalaMassima();
  let attesa = FRA_DUE_FOTO_MS;
  while (ancora()) {
    const img = await foto(wc);
    const scattata = Date.now();
    if (!ancora()) return 0;
    if (siVedeQualcosa(img, scala)) return scattata;
    // Leggere i punti tiene fermo Filo: su uno schermo grande si scatta più di rado.
    attesa = img ? Math.max(FRA_DUE_FOTO_MS, 5 * (Date.now() - scattata)) : Math.min(2 * attesa, FRA_DUE_FOTO_FALLITE_MAX_MS);
    await pausa(attesa);
  }
  return 0;
}

module.exports = { primoDisegno, siVedeOra, siVedeQualcosa };
