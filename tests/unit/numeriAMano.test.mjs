// Sentinella (#1261): un numero che l'utente legge passa da SN_NUMERI (src/shared/numeri.js). Un toFixed scritto a mano,
// col punto lasciato o sostituito dalla virgola, perde il punto delle migliaia e sfugge a numeriItaliani.test.mjs.
// Restano ammessi gli arrotondamenti (parseFloat) e le cifre per la macchina: SVG, CSS, argomenti, firme.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Cifre che non legge nessuno, riconosciute dalla riga in cui stanno.
const MACCHINA = [
  /\bsetAttribute\(/, // coordinate di un SVG
  /\.setProperty\(/, // valore di una variabile CSS
  /\bd="M/, // tracciato di un'icona
  /`[^`]*\b[MLA]\$\{[^`]*\.toFixed\(/, // tracciato SVG composto a pezzi
  /style="[^"]*\$\{[^}]*\.toFixed\(/, // misura in uno stile
  /\bparseFloat\([^;]*\.toFixed\(/, // arrotondamento che torna numero
];

// Quelle che la riga da sola non dice: file, un pezzo della riga, il perché.
const ECCEZIONI = [
  ['src/main/services/clipVideo.js', "'-ss', da.toFixed(3)", 'argomenti di ffmpeg, che vuole il punto'],
  ['src/main/services/downloads.js', 'const firma = ', 'firma interna dello zoom, mai mostrata'],
  ['src/pages/manage/manageAndamento.js', 'tratto.push(', 'punti della linea SVG del grafico'],
  ['src/pages/dashboard/filo-attesa.js', "d += `${i ? 'L' : 'M'}", 'tracciato SVG del filo che aspetta'],
  ['src/shared/calcMarkers.js', '? n.toFixed(2)', 'la calcolatrice raggruppa da sé: sotto 10.000 un numero nudo è spesso un anno'],
];

function sorgenti(dir = join(ROOT, 'src'), out = []) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) sorgenti(p, out);
    else if (/\.(js|html)$/.test(nome)) out.push(p);
  }
  return out;
}

// Le righe con un toFixed che scrive una cifra per l'utente.
export function scrittiAMano(src) {
  const righe = src.split('\n');
  const fuori = [];
  righe.forEach((riga, i) => {
    if (!riga.includes('.toFixed(')) return;
    if (/^\s*(\/\/|\*)/.test(riga)) return;
    if (MACCHINA.some((re) => re.test(riga))) return;
    fuori.push({ numero: i + 1, riga });
  });
  return fuori;
}

test('nessun numero mostrato è scritto a mano con toFixed: passa da SN_NUMERI', () => {
  const trovati = [];
  const eccezioniUsate = new Set();
  for (const p of sorgenti()) {
    const file = relative(ROOT, p).replace(/\\/g, '/');
    for (const { numero, riga } of scrittiAMano(readFileSync(p, 'utf8'))) {
      const e = ECCEZIONI.find(([f, pezzo]) => f === file && riga.includes(pezzo));
      if (e) { eccezioniUsate.add(e); continue; }
      trovati.push(`${file}:${numero}  ${riga.trim().slice(0, 120)}`);
    }
  }
  assert.deepEqual(trovati, [], 'qui una cifra per l\'utente è scritta a mano: usa SN_NUMERI.cifra/euro/byte/secondi/percento');
  const orfane = ECCEZIONI.filter((e) => !eccezioniUsate.has(e)).map(([f, pezzo]) => `${f}: ${pezzo}`);
  assert.deepEqual(orfane, [], 'eccezione che non trova più la sua riga: toglila');
});

test('il controllo vede il toFixed col punto lasciato o sostituito, e lascia stare SVG, CSS e arrotondamenti', () => {
  const quanti = (s) => scrittiAMano(s).length;
  assert.equal(quanti("const s = `${n.toFixed(2).replace('.', ',')} €`;"), 1);
  assert.equal(quanti('return `${(b / 1048576).toFixed(1)} MB`;'), 1);
  assert.equal(quanti('cost.textContent = `€${it.costEur.toFixed(4)}`;'), 1);
  assert.equal(quanti('const pct = (hits / iters * 100).toFixed(1);'), 1);
  assert.equal(quanti("el.setAttribute('cx', x.toFixed(2));"), 0);
  assert.equal(quanti("b.style.setProperty('--livello', v.toFixed(2));"), 0);
  assert.equal(quanti('return `M${x.toFixed(2)} ${y.toFixed(2)} Z`;'), 0);
  assert.equal(quanti('const s = String(parseFloat(n.toFixed(3)));'), 0);
  assert.equal(quanti('// un commento che parla di toFixed(2)'), 0);
});
