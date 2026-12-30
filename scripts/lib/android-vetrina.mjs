// Le immagini della pagina di Filo nel Play Store: da quelle disegnate dalle viste Vetrina* a come le vuole Google.
// Le misure sono in ATTESE; android/play/GUIDA.md dice dove si caricano.

import { basename, join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileSotto } from './android.mjs';
import { png } from './bmp-png.mjs';
import { leggiPng } from './icone-logo.mjs';

export const ATTESE = {
  VetrinaGrafica: ['grafica-1024x500.png', 1024, 500],
  ...Object.fromEntries(['Casa', 'Trova', 'Chiedi', 'Fai', 'Notifiche', 'SopraLeApp', 'Parla', 'Permessi'].map((n, i) => [`Vetrina${i + 1}${n}`, [`schermata-${i + 1}.png`, 1080, 1920]])),
};

/** Lo stesso PNG senza trasparenza, che Google rifiuta: tre canali invece di quattro. PURA. */
export function senzaAlfa(buf) {
  const { w, h, pixel } = leggiPng(buf);
  const riga = w * 3 + 1;
  const dati = Buffer.alloc(riga * h);
  for (let i = 0; i < w * h; i += 1) {
    if (pixel[i * 4 + 3] !== 255) throw new Error('l\'immagine ha dei punti trasparenti');
    pixel.copy(dati, Math.floor(i / w) * riga + 1 + (i % w) * 3, i * 4, i * 4 + 3);
  }
  return { w, h, dati: png(w, h, dati, false) };
}

/** Le porta da `disegnate` a `dove`. Una che manca o di un'altra misura ferma tutto prima di scriverne una. → i nomi. */
export function portaVetrina(disegnate, dove) {
  const file = fileSotto(disegnate);
  const pronte = Object.entries(ATTESE).map(([vista, [nome, w, h]]) => {
    const trovato = file.find((f) => basename(f).startsWith(`${vista}_`));
    if (!trovato) throw new Error(`manca la vista ${vista} (app/src/screenshotTest/kotlin/red/filo/app/Vetrina.kt)`);
    const fatta = senzaAlfa(readFileSync(join(disegnate, trovato)));
    if (fatta.w !== w || fatta.h !== h) throw new Error(`${vista} è ${fatta.w}×${fatta.h}, e Google la vuole ${w}×${h}`);
    return [nome, fatta.dati];
  });
  mkdirSync(dove, { recursive: true });
  for (const [nome, dati] of pronte) writeFileSync(join(dove, nome), dati);
  return pronte.map(([nome]) => nome);
}
