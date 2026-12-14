// Sentinella (#1261): un numero che l'utente legge passa da SN_NUMERI (src/shared/numeri.js). Un toFixed scritto a mano,
// col punto lasciato o sostituito dalla virgola, perde il punto delle migliaia e sfugge a numeriItaliani.test.mjs.
// Si giudica ogni toFixed da solo, non la riga (#1261.1): restano ammesse solo le cifre per la macchina che gli stanno attorno.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Attributi che portano una misura o una forma, mai un testo: title, aria-label, alt restano fuori apposta.
const GEOMETRIA = 'cx|cy|r|rx|ry|x|y|x1|y1|x2|y2|d|width|height|points|viewBox|transform|offset|stroke-width|stroke-dasharray|stroke-dashoffset';
const ATTRIBUTO_DI_MARKUP = new RegExp(`\\b(?:style|${GEOMETRIA})="[^"]*$`);
const SET_ATTRIBUTE = new RegExp(`^setAttribute\\(\\s*['"](?:${GEOMETRIA})['"]\\s*,[^;]*$`);

// Quelle che il contorno da solo non dice: file, un pezzo della riga, il perché.
const ECCEZIONI = [
  ['src/main/services/clipVideo.js', "'-ss', da.toFixed(3)", 'argomenti di ffmpeg, che vuole il punto'],
  ['src/main/services/downloads.js', 'const firma = ', 'firma interna dello zoom, mai mostrata'],
  ['src/main/services/fxRates.js', 'String(parseFloat(n.toFixed(cifre)))', 'tassi scritti nel prompt del modello, col punto'],
  ['src/pages/manage/manageAndamento.js', 'tratto.push(', 'punti della linea SVG del grafico'],
  ['src/pages/dashboard/filo-attesa.js', "d += `${i ? 'L' : 'M'}", 'tracciato SVG del filo che aspetta'],
  ['src/shared/calcMarkers.js', '? n.toFixed(2)', 'la calcolatrice raggruppa da sé: sotto 10.000 un numero nudo è spesso un anno'],
  ['src/shared/calcMarkers.js', 'String(parseFloat(intere ?', 'cifra di passaggio: la calcolatrice la riscrive all\'italiana subito dopo'],
];

function sorgenti(dir = join(ROOT, 'src'), out = []) {
  for (const nome of readdirSync(dir)) {
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) sorgenti(p, out);
    else if (/\.(js|html)$/.test(nome)) out.push(p);
  }
  return out;
}

// La parentesi aperta più vicina che racchiude `fino`, o -1.
function parentesiAperta(riga, fino) {
  let profondita = 0;
  for (let j = fino - 1; j >= 0; j--) {
    if (riga[j] === ')') profondita++;
    else if (riga[j] === '(') {
      if (profondita === 0) return j;
      profondita--;
    }
  }
  return -1;
}

// La parentesi che chiude quella aperta in `aperta`, o -1.
function parentesiChiusa(riga, aperta) {
  let profondita = 0;
  for (let j = aperta; j < riga.length; j++) {
    if (riga[j] === '(') profondita++;
    else if (riga[j] === ')' && --profondita === 0) return j;
  }
  return -1;
}

// Il testo dopo l'arrotondamento, saltando le parentesi che lo lasciano numero: raggruppamenti e Math.*.
// Una funzione qualunque (SN_NUMERI.cifra) può già renderlo testo: lì ci si ferma.
function dopoIlNumero(riga, chiusa) {
  let k = chiusa;
  for (;;) {
    const m = /^\s*\)/.exec(riga.slice(k + 1));
    if (!m) return riga.slice(k + 1);
    const fine = k + m[0].length;
    const apre = parentesiAperta(riga, fine);
    if (apre < 0 || !/(?:\bMath\.\w+|^|[^\w$.\])])\s*$/.test(riga.slice(0, apre))) return riga.slice(k + 1);
    k = fine;
  }
}

// parseFloat(x.toFixed(n)) torna numero: è un arrotondamento finché il numero non diventa testo lì stesso,
// prima della chiamata o dopo la sua parentesi di chiusura (#1261.2: «parseFloat(…) + ' MB'»).
function arrotondamento(riga, i) {
  const aperta = parentesiAperta(riga, i);
  if (aperta < 0) return false;
  const chi = /(?:\bparseFloat|\bNumber)\s*$/.exec(riga.slice(0, aperta));
  if (!chi) return false;
  const prima = riga.slice(0, chi.index);
  const chiusa = parentesiChiusa(riga, aperta);
  const dopo = chiusa < 0 ? '' : dopoIlNumero(riga, chiusa);
  const diventaTesto = /\$\{[^}]*$/.test(prima)
    || /\bString\(\s*$/.test(prima)
    || /(?:['"`]\s*\+|\+=)\s*$/.test(prima)
    || /\.(?:textContent|innerText|innerHTML|title|value|placeholder)\s*=\s*$/.test(prima)
    || /^\s*(?:\+\s*['"`]|\.(?:toString|concat)\s*\()/.test(dopo);
  return !diventaTesto;
}

function perLaMacchina(riga, i) {
  const prima = riga.slice(0, i);
  // Tracciato SVG composto a pezzi dentro un template: M${x} ${y} L${…}.
  if (/\b[MLA]\$\{/.test(prima.slice(prima.lastIndexOf('`') + 1))) return true;
  if (ATTRIBUTO_DI_MARKUP.test(prima)) return true;
  const k = prima.lastIndexOf('setAttribute(');
  if (k >= 0 && SET_ATTRIBUTE.test(prima.slice(k))) return true;
  if (/\.setProperty\([^;]*$/.test(prima) || /\.style\.[\w-]+\s*=[^;]*$/.test(prima)) return true;
  return arrotondamento(riga, i);
}

// Le righe con almeno un toFixed che scrive una cifra per l'utente.
export function scrittiAMano(src) {
  const fuori = [];
  src.split('\n').forEach((riga, n) => {
    if (/^\s*(\/\/|\*)/.test(riga)) return;
    for (let i = riga.indexOf('.toFixed('); i >= 0; i = riga.indexOf('.toFixed(', i + 1)) {
      if (!perLaMacchina(riga, i)) { fuori.push({ numero: n + 1, riga }); return; }
    }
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
  assert.equal(quanti("rect.setAttribute('width', w.toFixed(1));"), 0);
  assert.equal(quanti("b.style.setProperty('--livello', v.toFixed(2));"), 0);
  assert.equal(quanti('bar.style.width = `${p.toFixed(1)}%`;'), 0);
  assert.equal(quanti('return `M${x.toFixed(2)} ${y.toFixed(2)} Z`;'), 0);
  assert.equal(quanti('return `<path d="M6.5 12H${fine.toFixed(2)}"/>`;'), 0);
  assert.equal(quanti('h += `<i style="width:${p.toFixed(1)}%"></i>`;'), 0);
  assert.equal(quanti('const mb = parseFloat((b / 1048576).toFixed(1));'), 0);
  assert.equal(quanti('const x = Math.max(0, Number(v.toFixed(2)));'), 0);
  assert.equal(quanti('// un commento che parla di toFixed(2)'), 0);
});

// #1261.1: le eccezioni per le cifre della macchina coprivano tutta la riga, compreso il numero mostrato accanto.
test('un toFixed mostrato si vede anche accanto a un arrotondamento, a un attributo o a uno stile', () => {
  const quanti = (s) => scrittiAMano(s).length;
  assert.equal(quanti('el.textContent = `${parseFloat((b / 1048576).toFixed(1))} MB`;'), 1);
  assert.equal(quanti("el.textContent = 'Peso: ' + parseFloat(mb.toFixed(1));"), 1);
  assert.equal(quanti('el.textContent = parseFloat(mb.toFixed(1));'), 1);
  assert.equal(quanti('const s = String(parseFloat(n.toFixed(3)));'), 1);
  assert.equal(quanti("el.setAttribute('title', `Costo ${c.toFixed(4)} €`);"), 1);
  assert.equal(quanti("el.setAttribute('aria-label', `${(b / 1048576).toFixed(1)} MB`);"), 1);
  assert.equal(quanti("el.setAttribute('cx', x.toFixed(2)); el.setAttribute('title', `${c.toFixed(4)} €`);"), 1);
  assert.equal(quanti('box.innerHTML = `<i style="width:${p.toFixed(1)}%"></i> ${eur.toFixed(2)} €`;'), 1);
  assert.equal(quanti('bar.style.width = `${p}%`; lbl.textContent = `${p.toFixed(1)}%`;'), 1);
});

// #1261.2: l'arrotondamento che diventa testo dopo la sua parentesi di chiusura.
test('un arrotondamento seguito da un più con un testo è un numero mostrato', () => {
  const quanti = (s) => scrittiAMano(s).length;
  assert.equal(quanti("return parseFloat((b / 1048576).toFixed(1)) + ' MB';"), 1);
  assert.equal(quanti("const s = parseFloat((b / 1048576).toFixed(1)) + ' MB';"), 1);
  assert.equal(quanti("toast(parseFloat(mb.toFixed(1)) + ' MB');"), 1);
  assert.equal(quanti("const s = Number(c.toFixed(4)) + ' €';"), 1);
  assert.equal(quanti('const s = Number(c.toFixed(4)) + ` €`;'), 1);
  assert.equal(quanti('const s = Number(c.toFixed(4))+"€";'), 1);
  assert.equal(quanti("const s = Math.max(0, parseFloat(v.toFixed(2))) + ' MB';"), 1);
  assert.equal(quanti("const s = (parseFloat(v.toFixed(2))) + ' MB';"), 1);
  assert.equal(quanti('const s = parseFloat(v.toFixed(2)).toString();'), 1);
  // Resta numero: un conto, un confronto, o una funzione che lo formatta prima del testo.
  assert.equal(quanti('const tot = parseFloat(v.toFixed(2)) + extra;'), 0);
  assert.equal(quanti('const tot = parseFloat(v.toFixed(2)) + 1;'), 0);
  assert.equal(quanti("if (parseFloat(v.toFixed(2)) > 0) log('ok');"), 0);
  assert.equal(quanti("const s = SN_NUMERI.cifra(parseFloat(v.toFixed(2))) + ' MB';"), 0);
});
