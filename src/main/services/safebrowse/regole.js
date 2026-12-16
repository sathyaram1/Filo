// Le regole scritte che giudicavano le imitazioni prima del classificatore (imitazioni.js), sui marchi che conoscevano:
// ripiego quando il modello non si carica (D-16) e pavimento sotto il suo verdetto (D-167, signals.js). Non si
// ritoccano: una forma nuova si insegna al modello. Prove: tests/unit/linkSospetto.test.mjs, imitazioni.test.mjs.

'use strict';

const { BRANDS, MARCHI_PAROLA, PAROLE_TRUFFA, soloTruffa, legitBrandOf } = require('./brands');
const { skeleton, skeletonCoppie, coppie } = require('./confusables');
const { esente } = require('./piuVisitati');

const MARCHI_DELLE_REGOLE = new Set(('paypal stripe venmo wise revolut chase wellsfargo bankofamerica unicredit intesa '
  + 'intesasanpaolo isybank poste bancoposta nexi bper bancobpm bnl montepaschi mediolanum fineco inps agenziaentrate '
  + 'agenziadelleentrate spid aruba telepass brt gls dhl coinbase binance metamask kraken ledger google gmail microsoft '
  + 'outlook office365 apple icloud dropbox yahoo proton facebook instagram whatsapp twitter linkedin tiktok telegram '
  + 'discord netflix youtube steam amazon ebay aliexpress shopify github gitlab').split(' '));
const MARCHI = BRANDS.filter((b) => MARCHI_DELLE_REGOLE.has(b.token));

// Le regole conoscevano solo il marchio-parola di quattro lettere o meno senza voce (bperfect, thebay).
const CORTO = 4;

// Damerau-Levenshtein: la trasposizione di due adiacenti conta 1, così «amzaon» dista 1 da «amazon».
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

// Brand corti: distanza 1 e solo da 5 lettere in su (evita «wise»↔«wine»); brand lunghi fino a 2.
function typoThreshold(tokenLen) {
  if (tokenLen < 5) return 0;
  if (tokenLen >= 8) return 2;
  return 1;
}

// Un indirizzo ufficiale intero davanti a un dominio altrui: posteitaliane.it.accesso.net, login-office-com.x.net.
function ufficialeNelSottodominio(subLabels, brand) {
  const punti = '.' + subLabels.join('.') + '.';
  const trattini = punti.replace(/-/g, '.');
  return brand.domains.some((d) => punti.includes('.' + d + '.')
    || (d.split('.')[0].length >= 4 && trattini.includes('.' + d + '.')));
}

// #728 — il typo da solo blocca solo a una lettera da un brand lungo: sotto, o a due lettere, è quasi sempre una parola
// comune (team/steam, email/gmail, telegraph/telegram). «rn» e «vv» a occhio sono una lettera sola (instagrarn).
const TYPO_BLOCCO_MIN_LEN = 8;
function typoBloccante(sld, brand, dist) {
  if (brand.token.length < TYPO_BLOCCO_MIN_LEN || brand.unaLetteraAvvisa) return false;
  return dist === 1 || osaDistance(coppie(sld), brand.token) <= 1;
}

// #1816 — fra i siti più visitati ci finisce qualche sosia popolare: il marchio nel nome resta un avviso se il resto è
// quello di una truffa (netflixsurveys, payindia-google, b2bamazon186).
const PAROLE_TRUFFA_VISITATI = [...PAROLE_TRUFFA, 'survey', 'safety', 'safe', 'club'].filter((w) => w.length >= 3);
function restoDaTruffa(sld, token) {
  const unito = sld.replace(/-/g, '');
  const i = unito.indexOf(token);
  if (i < 0) return false;
  const resto = unito.slice(0, i) + unito.slice(i + token.length);
  return resto.length <= 2 || /\d{2}/.test(resto)
    || PAROLE_TRUFFA_VISITATI.some((w) => resto.startsWith(w) || resto.endsWith(w) || resto.endsWith(w + 's'))
    || MARCHI.some((b) => b.token !== token && b.token.length >= 5 && resto.includes(b.token));
}
// …e il marchio distintivo con una lettera sbagliata (winance, googll), o due in mezzo a un marchio lungo che tiene testa
// e coda (cocbase). Non un marchio `unaLetteraAvvisa`, che a una lettera ha già banche vere (isbank, ariba).
function refusoDiMarchio(brand, dist, sld) {
  const t = brand.token;
  if (t.length < 6 || MARCHI_PAROLA.has(t) || brand.unaLetteraAvvisa) return false;
  return dist === 1 || (dist === 2 && t.length >= 8 && sld[0] === t[0] && sld.slice(-3) === t.slice(-3));
}

// Un marchio-parola di quattro lettere conta solo davanti a parole da truffa (wiselogin sì, shopwise no); un numero da
// solo non è una parola da truffa (steam2024); un nome corto che non è una parola conta anche dopo (myebay).
function attaccatoATruffa(pezzo, tok, ancheDopo = false) {
  const parola = (x) => !/^\d*$/.test(x);
  if (tok.length < 5 && !ancheDopo) {
    const dopo = pezzo.slice(tok.length);
    return pezzo.startsWith(tok) && parola(dopo) && soloTruffa(dopo, true);
  }
  for (let i = pezzo.indexOf(tok); i >= 0; i = pezzo.indexOf(tok, i + 1)) {
    const prima = pezzo.slice(0, i);
    const dopo = pezzo.slice(i + tok.length);
    if ((parola(prima) || parola(dopo)) && soloTruffa(prima) && soloTruffa(dopo)) return true;
  }
  return false;
}

// Gli errori di chi scrive in fretta o vuole sembrare il sito vero: una lettera in più o in meno, due vicine scambiate,
// una che a schermo ne sembra un'altra (communlty, povered).
const SOMIGLIANTI = new Set(['il', 'li', 'ij', 'ji', 'lj', 'jl', 'iy', 'yi', 'vw', 'wv', 'uv', 'vu', 'mn', 'nm']);
function costoScambio(f, j, c) {
  return SOMIGLIANTI.has(f[j] + c) || f[j - 1] === c || f[j + 1] === c ? 1 : 2;
}
function distanzaErrori(p, f) {
  const d = Array.from({ length: p.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= f.length; j++) d[0][j] = j;
  for (let i = 1; i <= p.length; i++) {
    for (let j = 1; j <= f.length; j++) {
      const sub = p[i - 1] === f[j - 1] ? 0 : costoScambio(f, j - 1, p[i - 1]);
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + sub);
      if (i > 1 && j > 1 && p[i - 1] === f[j - 2] && p[i - 2] === f[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[p.length][f.length];
}

// La forma tipica conta col seguito che vuole (steamcommunityoffer), ma davanti solo parole da truffa: in
// purchaseonline c'è chaseonline, ed è un'altra parola.
function formaIntera(pezzo, forma) {
  for (let i = pezzo.indexOf(forma); i >= 0; i = pezzo.indexOf(forma, i + 1)) {
    if (soloTruffa(pezzo.slice(0, i))) return true;
  }
  return false;
}

// La forma tipica con un errore, col marchio intero (steamcommunlty, posteitalia), e intorno solo parole da truffa.
// Con due sole lettere oltre il marchio, solo una al posto di un'altra: posted non è posteid.
function formaConErrore(pezzo, forma, token) {
  const oltre = forma.length - token.length;
  const soglia = oltre >= 8 ? 2 : oltre >= 2 ? 1 : 0;
  if (!soglia || !pezzo.includes(token)) return false;
  const inizi = [];
  const fini = [];
  for (let k = 0; k <= pezzo.length; k++) {
    if (soloTruffa(pezzo.slice(0, k))) inizi.push(k);
    if (soloTruffa(pezzo.slice(k))) fini.push(k);
  }
  for (const a of inizi) {
    for (const b of fini) {
      const parte = pezzo.slice(a, b);
      if (parte === forma || !parte.includes(token) || Math.abs(parte.length - forma.length) > soglia) continue;
      if (oltre === 2 && parte.length !== forma.length) continue;
      if (distanzaErrori(parte, forma) <= soglia) return true;
    }
  }
  return false;
}

// Parole che contengono un marchio distintivo senza c'entrare (amazonia, rosebay): si tolgono prima di cercarlo (#732).
const PAROLE_CON_MARCHIO = ['amazonian', 'amazonia', 'amazonite', 'amazonstone', 'stramazon', 'rosebay', 'forebay', 'bebay'];

// Vero se `nome` (una o più etichette) porta il marchio: i marchi-parola solo da soli o con parole da truffa, gli altri
// anche attaccati (paypallogin). `scheletro` porta ogni pezzo alla forma con cui si legge a schermo.
function nominaMarchio(nome, token, scheletro = (x) => x) {
  if (!nome || !token || token.length < 3) return false;
  const tok = scheletro(token);
  const forme = MARCHI_PAROLA.get(token) || (token.length <= CORTO ? [] : null);
  if (forme) {
    const letture = nome.split(/[.-]/).filter(Boolean).flatMap((p) => [p, scheletro(p)]);
    return letture.some((p) => p === token || attaccatoATruffa(p, token, !MARCHI_PAROLA.has(token)))
      || forme.some((f) => letture.some((p) => formaIntera(p, f) || formaConErrore(p, f, token)));
  }
  // Il trattino non spezza un marchio distintivo: pay-pal resta paypal.
  return nome.split('.').some((l) => {
    const unito = PAROLE_CON_MARCHIO.reduce((x, w) => x.split(w).join(' '), l.replace(/-/g, ''));
    return unito.includes(token) || scheletro(unito).includes(tok);
  });
}

// Il verdetto delle regole: { strict, weak, broad }, al più uno non nullo, { brand, reason, sld, distance }.
function regole(norm) {
  const vuoto = { strict: null, weak: null, broad: null };
  if (!norm || !norm.ok || norm.isIp || norm.single || norm.suffixOnly) return vuoto;
  const sld = (norm.sldUnicode || norm.sld || '').toLowerCase();
  const sldSkel = skeleton(sld);
  const sldCoppie = skeletonCoppie(sld);
  const uLabels = (norm.hostUnicode || norm.host || '').split('.');
  const regLabelCount = norm.registrable ? norm.registrable.split('.').length : 1;
  const subLabels = uLabels.slice(0, Math.max(0, uLabels.length - regLabelCount));
  if (legitBrandOf(norm.registrable, norm.hostUnicode || norm.host)) return vuoto;
  // #1304 — un sito fra i più visitati non imita il marchio che ha nel nome; restano lettere finte, sottodominio e nomi
  // da truffa (#1816).
  const visitato = esente(norm);
  const leggi = (x) => skeletonCoppie(skeleton(x));

  let strict = null;
  let weak = null;
  let broad = null;
  for (const brand of MARCHI) {
    const gestori = brand.gestori || brand.omonimi;
    if (gestori && gestori.includes(norm.registrable)) continue;
    const token = brand.token;
    const tokenSkel = skeleton(token);
    if (!strict && sld !== token && sldSkel && (sldSkel === tokenSkel || sldCoppie === tokenSkel)) {
      strict = { brand, reason: 'confusable', sld };
      continue;
    }
    // Non sul nome di un sito ospitato: lì è una parola scelta dall'utente (email.github.io, team.netlify.app).
    if (!strict && sld !== token && !norm.ospitato) {
      const th = typoThreshold(token.length);
      if (th > 0 && Math.abs(sld.length - token.length) <= th) {
        const dist = osaDistance(sld, token);
        if (dist > 0 && dist <= th && !(visitato && !refusoDiMarchio(brand, dist, sld))) {
          const hit = { brand, reason: 'typo', sld, distance: dist };
          if (typoBloccante(sld, brand, dist)) strict = hit;
          else if (!weak) weak = hit;
          continue;
        }
      }
    }
    // Una sigla di tre lettere è il nome di troppe cose (bnl.gov è un laboratorio).
    if (!broad && sld === token && token.length > 3 && !visitato) { broad = { brand, reason: 'exact_other_tld', sld }; continue; }
    if (!broad && sld.length > token.length && nominaMarchio(sld, token, leggi)
      && !(visitato && sld.replace(/-/g, '').includes(token) && !restoDaTruffa(sld, token))) {
      broad = { brand, reason: 'combosquat', sld }; continue;
    }
    // Nel sottodominio: da solo, fra trattini, attaccato ad altre parole o come indirizzo ufficiale intero (#725.8).
    if (!broad && subLabels.length) {
      const lbl = subLabels.find((l) => nominaMarchio(l, token, leggi));
      if (lbl) { broad = { brand, reason: 'subdomain', sld: lbl }; continue; }
      if (ufficialeNelSottodominio(subLabels, brand)) { broad = { brand, reason: 'subdomain', sld: subLabels.join('.') }; continue; }
    }
  }
  return { strict, weak: strict ? null : weak, broad: (strict || weak) ? null : broad };
}

module.exports = { regole, osaDistance, nominaMarchio, MARCHI_DELLE_REGOLE };
