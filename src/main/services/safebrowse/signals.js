// Stage 3: segnali deterministici locali (sincroni, istantanei).
//
// Calcola, dal solo dominio normalizzato (+ opzionali indizi di pagina), i
// segnali su cui poggia il giudizio. I segnali nel CONTENUTO della pagina
// (password, modulo in chiaro) sono solo RINFORZO: arrivano dal chiamante via
// `ctx` e non sono mai l'unica base di un avviso ad alta gravità.
//
// Tipi di impersonazione (vedi spec):
//   strict    — confusable (omoglifi UTS-39) o typo di una lettera su un brand lungo.
//               Da solo basta per "Pericoloso".
//   weak_typo — typo su un brand corto, di due lettere su uno lungo, o su un marchio
//               `unaLetteraAvvisa`: da solo vale "Sospetto".
//   broad     — combosquat (brand + altre parole), nome esatto su suffisso non
//               ufficiale, o brand nel sottodominio con eTLD+1 altro. → "Sospetto".

'use strict';

const { BRANDS, nominaMarchio, legitBrandOf, restoDaTruffa, refusoDiMarchio } = require('./brands');
const { skeleton, skeletonCoppie, coppie } = require('./confusables');
const { esente } = require('./piuVisitati');

// Damerau-Levenshtein: la trasposizione di due adiacenti conta 1, così «amzaon» dista 1 da
// «amazon».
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

// Brand corti: distanza 1 e solo da 5 lettere in su (evita «wise»↔«wine»); brand lunghi fino
// a 2.
function typoThreshold(tokenLen) {
  if (tokenLen < 5) return 0;     // troppo corto: il typo è indistinguibile dal caso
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

// #728 — il typo da solo blocca solo a una lettera da un brand lungo: sotto, o a due
// lettere, è quasi sempre una parola comune (team/steam, email/gmail, telegraph/telegram)
// e avvisa, bloccando solo con un secondo segnale.
const TYPO_BLOCCO_MIN_LEN = 8;

// «rn» e «vv» a occhio sono «m» e «w»: sono una lettera sola anche per il blocco (instagrarn, rnicrosoft).
function typoBloccante(sld, brand, dist) {
  const token = brand.token;
  if (token.length < TYPO_BLOCCO_MIN_LEN || brand.unaLetteraAvvisa) return false;
  return dist === 1 || osaDistance(coppie(sld), token) <= 1;
}

// Il confronto coi marchi è la parte cara del verdetto, e dipende solo dal nome: una pagina con migliaia di link ne ha
// pochi siti (#965). Tetto largo, il più vecchio esce per primo.
const MEMO_MAX = 20000;
const memo = new Map();
function matchBrands(norm) {
  const k = [norm.hostUnicode || norm.host, norm.registrable, norm.sldUnicode || norm.sld, norm.ospitato ? 1 : 0].join('|');
  const noto = memo.get(k);
  if (noto) return noto;
  const r = cercaMarchi(norm);
  memo.set(k, r);
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
  return r;
}

// Cerca la migliore corrispondenza di impersonazione fra i brand noti.
// Ritorna { strict, weak, broad } dove ciascuno è null o { brand, reason, ... }.
function cercaMarchi(norm) {
  // Confronti SEMPRE sulla forma Unicode decodificata (un dominio camuffato in
  // punycode, es. xn--80ak6aa92e, va confrontato per ciò che mostra: "аррӏе").
  const sld = (norm.sldUnicode || norm.sld || '').toLowerCase();
  const sldSkel = skeleton(sld);
  const sldCoppie = skeletonCoppie(sld);
  const uLabels = (norm.hostUnicode || norm.host || '').split('.');
  const regLabelCount = norm.registrable ? norm.registrable.split('.').length : 1;
  const subLabels = uLabels.slice(0, Math.max(0, uLabels.length - regLabelCount));
  // Il sito vero di un marchio non imita nessun altro marchio (paypal.poste.it non esiste, ma nemmeno il suo avviso).
  if (legitBrandOf(norm.registrable, norm.hostUnicode || norm.host)) return { strict: null, weak: null, broad: null };
  // #1304 — un sito fra i più visitati non imita il marchio che ha nel nome. Restano il marchio scritto con lettere finte
  // (goog1e3111.com è fra i più visitati), il sottodominio, che sceglie chi ci pubblica, e i nomi da truffa (#1816).
  const visitato = esente(norm);
  const leggi = (x) => skeletonCoppie(skeleton(x));

  let strict = null;
  let weak = null;
  let broad = null;

  for (const brand of BRANDS) {
    if (brand.gestori && brand.gestori.includes(norm.registrable)) continue;
    const token = brand.token;
    const tokenSkel = skeleton(token);

    if (!strict && sld !== token && sldSkel && (sldSkel === tokenSkel || sldCoppie === tokenSkel)) {
      strict = { brand, reason: 'confusable', sld };
      continue;
    }
    // ── TYPO puro (bassa distanza di edit sulla label) ──────────────────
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
    // ── BROAD: combosquat (il marchio insieme ad altro; regola in brands.js) ────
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
  // Il segnale più forte prevale: gli altri dello stesso giro si ignorano.
  return { strict, weak: strict ? null : weak, broad: (strict || weak) ? null : broad };
}

// Un programma con il nome di un documento (fattura.pdf.exe): conta l'ultima estensione, decisa dalla stessa lista che
// mette la domanda sugli scaricamenti (#588), e quella prima deve essere di un file che si apre per leggerlo.
const ESE = globalThis.SN_ESEGUIBILI || (require('../../../shared/eseguibili.js'), globalThis.SN_ESEGUIBILI);
// Le estensioni dei file che si aprono per guardarli (documenti, immagini, audio, video, archivi): un elenco largo, perché
// il travestimento usa quella che ispira fiducia; i pezzi di versione (setup.2.1.exe, x64) non ci sono.
const DOCUMENTO = new Set((
  'pdf doc docx docm dot dotx xls xlsx xlsm xlsb ppt pptx pptm pps ppsx odt ods odp odg rtf txt csv tsv md xml json ' +
  'htm html xps oxps epub mobi pages numbers key eml msg ics vcf ' +
  'jpg jpeg jpe png gif bmp tif tiff webp heic heif avif svg ico psd raw cr2 nef ' +
  'mp3 wav flac aac ogg oga m4a wma opus aif aiff mid midi ' +
  'mp4 m4v mkv avi mov wmv flv webm mpg mpeg 3gp vob m2ts srt ' +
  'zip rar 7z tar gz tgz bz2 xz'
).split(' '));

// I file di codice che il browser apre come testo: dal solo indirizzo non scende niente (icone.svg.js su GitHub, #1308).
// Per loro il travestimento conta quando lo scaricamento parte davvero; exe, msi e gli altri il browser non li mostra.
const MOSTRATI_COME_TESTO = new Set((
  'js jse py pyw sh bash zsh csh ksh command ps1 psm1 psd1 ps1xml vbs vb wsf bat cmd reg inf desktop applescript'
).split(' '));

function doppiaEstensione(nome) {
  const pulito = ESE.nomeVero(nome);
  if (!ESE.eEseguibile(pulito)) return false;
  // Spazi e punti in più prima dell'estensione vera (fattura.pdf      .exe, fattura.pdf..exe) non la nascondono qui.
  const parti = pulito.split('.').map((p) => p.replace(/[\s\u00a0]+/g, ''));
  const prima = parti.slice(0, -1).filter(Boolean);
  return prima.length >= 2 && DOCUMENTO.has(prima[prima.length - 1].toLowerCase());
}

// Il percorso può portare anche i parametri che nominano un file (`/dl?file=fattura.pdf.exe`, links.js): conta il nome
// che chiude ogni pezzo.
function nomiNelPercorso(percorso, scarica = false) {
  let p = String(percorso || '');
  try { p = decodeURIComponent(p); } catch (_) {}
  return p.split(/[?#&]/).map((x) => {
    const pezzi = x.split(/[/=]/);
    // Sotto una ricerca o un'etichetta il nome è testo cercato, non un file (#965.2): conta solo se scende davvero.
    if (!scarica && pezzi.slice(0, -1).some((s) => SEGMENTI_DI_RICERCA.has(s.toLowerCase()))) return '';
    return pezzi.pop() || '';
  });
}
const SEGMENTI_DI_RICERCA = new Set(('search searches cerca ricerca ricerche buscar busca busqueda recherche suche '
  + 'tag tags hashtag hashtags etichetta etichette label labels topic topics q query find results risultati').split(' '));

// Un nome nell'indirizzo che fa scendere un programma travestito: `scarica` se lo scaricamento è già partito.
function travestitoNellIndirizzo(nome, scarica) {
  return doppiaEstensione(nome) && (scarica || !MOSTRATI_COME_TESTO.has(ESE.estensione(nome)));
}

// Calcola i segnali deterministici locali. `norm` = output di normalize(). `ctx` = indizi della pagina e della scheda:
// { hasPassword, hasPayment, insecureForm, autoDownload (nome del programma partito da solo), downloadName (un file
// che la pagina ha fatto scaricare), urlPath, scaricamento (dall'indirizzo sta scendendo un file) }.
function localSignals(norm, ctx = {}) {
  const out = [];
  if (!norm || !norm.ok) return out;

  if (!norm.isIp && !norm.single && !norm.suffixOnly) {
    const { strict, weak, broad } = matchBrands(norm);
    if (strict) out.push({ kind: 'strict_impersonation', ...strict });
    else if (weak) out.push({ kind: 'weak_typo', ...weak });
    else if (broad) out.push({ kind: 'broad_impersonation', ...broad });
  }

  // Trasporto non sicuro (rinforzo). Gli IP locali/loopback non contano.
  if (!norm.secure && norm.protocol === 'http') {
    out.push({ kind: 'insecure_transport' });
  }

  const nell = nomiNelPercorso(ctx.urlPath, !!ctx.scaricamento).find((n) => travestitoNellIndirizzo(n, !!ctx.scaricamento));
  if (nell) out.push({ kind: 'double_extension', name: nell, where: 'url' });
  else {
    const scaricato = [ctx.downloadName, ctx.autoDownload].find((n) => typeof n === 'string' && doppiaEstensione(n));
    if (scaricato) out.push({ kind: 'double_extension', name: scaricato, where: 'download' });
  }
  if (ctx.autoDownload) out.push({ kind: 'auto_download', name: typeof ctx.autoDownload === 'string' ? ctx.autoDownload : '' });

  // Indizi di pagina: solo rinforzo.
  if (ctx.hasPassword) out.push({ kind: 'sensitive_input', field: 'password' });
  else if (ctx.hasPayment) out.push({ kind: 'sensitive_input', field: 'payment' });
  if (ctx.insecureForm) out.push({ kind: 'insecure_form' });

  return out;
}

module.exports = { localSignals, matchBrands, osaDistance, doppiaEstensione };
