// Stage 3: segnali deterministici locali (sincroni, istantanei).
//
// Calcola, dal solo dominio normalizzato (+ opzionali indizi di pagina), i
// segnali su cui poggia il giudizio. I segnali nel CONTENUTO della pagina
// (password, modulo in chiaro) sono solo RINFORZO: arrivano dal chiamante via
// `ctx` e non sono mai l'unica base di un avviso ad alta gravità.
//
// L'imitazione di un marchio la giudica il classificatore (imitazioni.js); le regole di prima (regole.js) fanno da
// ripiego e da pavimento. Tipi: strict (travestimento o refuso a una lettera su un marchio lungo: «Pericoloso»),
// weak_typo (un nome che solo somiglia: «Sospetto»), broad (il nome del marchio dove non è suo: «Sospetto»).

'use strict';

const { legitBrandOf } = require('./brands');
const { esamina } = require('./imitazioni');
const { regole } = require('./regole');
const { esente } = require('./piuVisitati');

// D-167 — le regole di prima restano sotto il modello: un loro avviso cade solo se il modello è sicuro che il sito è
// vero (punteggio sotto PAVIMENTO_SOGLIA sul marchio delle regole). Su tests/unit/dati/imitazioni-prova.tsv la misura
// sta in tests/unit/imitazioni.test.mjs. Spento, decide il solo modello e le regole servono quando non si carica.
const PAVIMENTO = true;
const PAVIMENTO_SOGLIA = 0.15;

// Il confronto coi marchi è la parte cara del verdetto, e dipende solo dal nome: una pagina con migliaia di link ne ha
// pochi siti (#965). Tetto largo, il più vecchio esce per primo.
const MEMO_MAX = 20000;
const memo = new Map();
function matchBrands(norm, esca = [], opzioni = {}) {
  const pavimento = opzioni.pavimento ?? PAVIMENTO;
  const k = [norm.hostUnicode || norm.host, norm.registrable, norm.sldUnicode || norm.sld, norm.ospitato ? 1 : 0, esca.join('.'),
    pavimento ? 1 : 0].join('|');
  const noto = memo.get(k);
  if (noto) return noto;
  const r = cercaMarchi(norm, esca, pavimento);
  memo.set(k, r);
  if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
  return r;
}

// Le parole del verdetto del modello tradotte in quelle del resto del controllo (engine.js, i contatori).
function ragioneDi(v) {
  if (v.tipo === 'omografo' || v.tipo === 'sosia') return 'confusable';
  if (v.tipo === 'typo') return 'typo';
  // Il marchio con una lettera in più attaccata (apples, arubas) a schermo è un refuso, non il nome con altre parole.
  const nome = String(v.nome || '').replace(/-/g, '');
  if (v.zona === 'sld' && nome.length === v.brand.token.length + 1 && nome.includes(v.brand.token)) return 'typo';
  if (v.zona === 'sotto') return 'subdomain';
  return v.zona === 'sld' && v.intero ? 'exact_other_tld' : 'combosquat';
}

// Ritorna { strict, weak, broad }: al più uno non nullo, { brand, reason, sld, ..., punteggio }, con `marchi` (marchio →
// punteggio, anche senza imitazione, per la fascia di dubbio di Jev) e `giudice` (modello o regole).
function cercaMarchi(norm, esca, pavimento) {
  const vuoto = { strict: null, weak: null, broad: null, marchi: new Map(), giudice: 'modello' };
  // Il sito vero di un marchio non imita nessun altro marchio (amazon.com.be compreso).
  if (legitBrandOf(norm.registrable, norm.hostUnicode || norm.host)) return vuoto;
  const e = esamina(norm, { esca });
  if (!e.pronto) return { ...regole(norm), marchi: e.marchi, giudice: 'regole' };
  // #1304 — un sito fra i più visitati non imita il marchio che ha nel nome: lì decidono le regole, che tengono solo
  // le lettere finte e i nomi da truffa (#1816). Il sottodominio e le parole prima della chiocciola no.
  // Lo stesso per il refuso sul nome di un sito ospitato: lì è una parola scelta da chi l'ha aperto (googly.github.io).
  const visitato = esente(norm);
  const d = e.verdetto;
  const v = d && d.zona === 'sld' && ((visitato && (d.tipo === 'typo' || d.tipo === 'nome')) || (norm.ospitato && d.tipo === 'typo'))
    ? null : d;
  if (v) {
    const hit = {
      brand: v.brand, reason: ragioneDi(v), tipo: v.tipo, sld: v.nome, zona: v.zona, segue: v.segue, distance: v.distanza,
      punteggio: v.punteggio,
    };
    const out = { ...vuoto, marchi: e.marchi };
    if (v.forte) return { ...out, strict: hit };
    // Col pavimento, lo stesso marchio scritto con lettere finte (st3am, раураl) resta il blocco delle regole: il
    // travestimento si legge, non si stima.
    if (pavimento) {
      const r = regole(norm).strict;
      if (r && r.reason === 'confusable' && r.brand.token === v.brand.token) return { ...out, strict: hit };
    }
    // #728 — un nome che solo somiglia avvisa e non blocca: accusare un sito vero di essere un falso è peggio del rischio.
    if (hit.reason === 'typo' || hit.reason === 'confusable') return { ...out, weak: hit };
    return { ...out, broad: hit };
  }
  if (pavimento) {
    const r = regole(norm);
    const hit = r.strict || r.weak || r.broad;
    if (hit && (visitato || (e.marchi.get(hit.brand.token) ?? 1) >= PAVIMENTO_SOGLIA)) return { ...r, marchi: e.marchi, giudice: 'regole' };
  }
  return { ...vuoto, marchi: e.marchi };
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
// che la pagina ha fatto scaricare), urlPath, scaricamento (dall'indirizzo sta scendendo un file), esca (le parole
// prima della chiocciola) }.
function localSignals(norm, ctx = {}) {
  const out = [];
  if (!norm || !norm.ok) return out;

  if (!norm.single && !norm.suffixOnly) {
    const { strict, weak, broad } = matchBrands(norm, ctx.esca || []);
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

module.exports = { localSignals, matchBrands, doppiaEstensione, PAVIMENTO, PAVIMENTO_SOGLIA };
