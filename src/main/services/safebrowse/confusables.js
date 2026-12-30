// Scheletro UTS-39: due stringhe sono confondibili se, sostituendo ogni carattere col suo
// prototipo visivo, collassano sulla stessa sequenza («раура1» sullo scheletro di «paypal»).
// Solo il sottoinsieme degli attacchi reali; leetspeak e refusi li prende signals.js.

'use strict';

// Aggiungere righe è sicuro: serve solo coerenza, lo stesso char sempre allo stesso
// prototipo.
const MAP = new Map(Object.entries({
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y',
  'і': 'i', 'ј': 'j', 'к': 'k', 'м': 'm', 'н': 'h', 'т': 't', 'в': 'b',
  'ѕ': 's', 'ԁ': 'd', 'һ': 'h', 'ӏ': 'l', 'ԛ': 'q', 'ԝ': 'w', 'ɡ': 'g',
  'ё': 'e', 'ў': 'y', 'я': 'r',
  'α': 'a', 'ο': 'o', 'ρ': 'p', 'ϲ': 'c', 'τ': 't', 'υ': 'u', 'ν': 'v',
  'κ': 'k', 'ι': 'i', 'χ': 'x', 'γ': 'y', 'η': 'n', 'μ': 'u', 'ω': 'w',
  'β': 'b', 'ε': 'e',
  'ո': 'n', 'օ': 'o', 'ս': 'u', 'գ': 'g', 'զ': 'q',
  'ａ': 'a', 'ｂ': 'b', 'ｃ': 'c', 'ｄ': 'd', 'ｅ': 'e', 'ｆ': 'f', 'ｇ': 'g',
  'ｈ': 'h', 'ｉ': 'i', 'ｊ': 'j', 'ｋ': 'k', 'ｌ': 'l', 'ｍ': 'm', 'ｎ': 'n',
  'ｏ': 'o', 'ｐ': 'p', 'ｑ': 'q', 'ｒ': 'r', 'ｓ': 's', 'ｔ': 't', 'ｕ': 'u',
  'ｖ': 'v', 'ｗ': 'w', 'ｘ': 'x', 'ｙ': 'y', 'ｚ': 'z',
  '0': 'o', '1': 'l', '|': 'l', '$': 's', '5': 's', '3': 'e', '4': 'a',
  '7': 't', '@': 'a',
  'à': 'a', 'á': 'a', 'â': 'a', 'ã': 'a', 'ä': 'a', 'å': 'a',
  'è': 'e', 'é': 'e', 'ê': 'e', 'ë': 'e',
  'ì': 'i', 'í': 'i', 'î': 'i', 'ï': 'i',
  'ò': 'o', 'ó': 'o', 'ô': 'o', 'õ': 'o', 'ö': 'o', 'ø': 'o',
  'ù': 'u', 'ú': 'u', 'û': 'u', 'ü': 'u',
  'ñ': 'n', 'ç': 'c', 'ý': 'y', 'ß': 'b',
}));

// I separatori non alfanumerici si rimuovono: un attaccante può spezzare la parola con
// trattini o punti («p-a-y-p-a-l»).
function skeleton(s) {
  if (!s || typeof s !== 'string') return '';
  const norm = s.normalize('NFC').toLowerCase();
  let out = '';
  for (const ch of norm) {
    const mapped = MAP.get(ch);
    if (mapped !== undefined) { out += mapped; continue; }
    if (/[a-z0-9]/.test(ch)) out += ch;
  }
  return out;
}

// Le coppie che a occhio fanno una lettera sola (arnazon, tvvitter): l'unico posto che le elenca, per il sosia e per
// il blocco a pagina piena.
function coppie(s) {
  return s.replace(/rn/g, 'm').replace(/vv/g, 'w');
}

// Lo scheletro con le coppie. Solo per l'uguaglianza: dentro una parola più lunga la coppia è quasi sempre vera
// (stearns non contiene steam).
function skeletonCoppie(s) {
  if (!s || typeof s !== 'string') return '';
  return skeleton(coppie(s.normalize('NFC').toLowerCase()));
}

// Vero se hanno lo stesso scheletro senza essere identiche: si somigliano otticamente.
function looksLike(a, b) {
  if (!a || !b) return false;
  const sa = skeleton(a);
  const sb = skeleton(b);
  return sa.length > 0 && sa === sb;
}

// Damerau-Levenshtein: la trasposizione di due adiacenti conta 1, così «amzaon» dista 1 da «amazon». La usano i domini
// sosia e i nomi di pacchetto simili a uno famoso del terminale (#1313): un posto solo.
function osaDistance(a, b) {
  const al = a.length, bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;
  const d = [];
  for (let i = 0; i <= al; i++) { d[i] = new Array(bl + 1).fill(0); d[i][0] = i; }
  for (let j = 0; j <= bl; j++) d[0][j] = j;
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[al][bl];
}

// Nomi corti: distanza 1 e solo da 5 lettere in su (evita «wise»↔«wine»); nomi lunghi fino a 2.
function typoThreshold(tokenLen) {
  if (tokenLen < 5) return 0;     // troppo corto: il typo è indistinguibile dal caso
  if (tokenLen >= 8) return 2;
  return 1;
}

module.exports = { skeleton, skeletonCoppie, coppie, looksLike, MAP, osaDistance, typoThreshold };
