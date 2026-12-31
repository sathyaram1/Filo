// Audio veri fatti a mano per le prove del lettore (#3492): una batteria con un accordo, che Filo riconosce come musica,
// e una voce finta coi suoi silenzi. WAV mono a 16 bit, così Chromium li decodifica ovunque.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const RATE = 16000;

function wav(campioni) {
  const b = Buffer.alloc(44 + campioni.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + campioni.length * 2, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(RATE, 24); b.writeUInt32LE(RATE * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(campioni.length * 2, 40);
  campioni.forEach((v, i) => b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2));
  return b;
}

// Un caso ripetibile: la stessa prova suona sempre uguale.
function caso(seme) {
  let s = seme;
  return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 1073741824 - 1; };
}

export function musica(secondi, { nota = 220 } = {}) {
  const r = caso(7);
  return wav(Float64Array.from({ length: secondi * RATE }, (_, i) => {
    const t = i / RATE;
    const colpo = t % 0.5;
    const accordo = [1, 1.25, 1.5].reduce((x, k) => x + Math.sin(2 * Math.PI * nota * k * t), 0) * 0.09;
    return accordo + Math.exp(-colpo * 22) * (0.4 * Math.sin(2 * Math.PI * 70 * colpo) + 0.12 * r());
  }));
}

/** Sillabe (vocali e consonanti) di lunghezza diversa, con una pausa ogni frase. */
export function parlato(secondi, { seme = 3 } = {}) {
  const r = caso(seme);
  const out = new Float64Array(secondi * RATE);
  for (let i = 0; i < out.length;) {
    const vocale = Math.round((0.09 + 0.05 * Math.abs(r())) * RATE);
    const sorda = Math.round((0.05 + 0.05 * Math.abs(r())) * RATE);
    const f0 = 115 + 25 * r();
    const forte = 0.25 + 0.15 * Math.abs(r());
    for (let k = 0; k < vocale && i < out.length; k++, i++) {
      const t = k / RATE;
      out[i] = forte * Math.sin(Math.PI * k / vocale) * [1, 2, 3, 5].reduce((x, a) => x + Math.sin(2 * Math.PI * f0 * a * t) / a, 0) * 0.5;
    }
    for (let k = 0; k < sorda && i < out.length; k++, i++) out[i] = 0.05 * r();
    if (Math.abs(r()) > 0.88) i += Math.round(0.45 * RATE);
  }
  return wav(out);
}

export function scriviAudio(file, byte) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, byte);
  return file;
}
