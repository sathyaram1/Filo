// Il preload delle pagine web in un file solo: nella sandbox di Chromium `require` conosce solo electron, events,
// timers e url, quindi i moduli che page-preload.js richiede, e i fogli che i content script leggono, viaggiano dentro.
// Sentinella: tests/unit/preloadPacchetto.test.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { MONDO } = require('../preload/mondo-esente.js');
const { colNumero } = require('./codiceInsieme');
const vm = require('node:vm');

const RADICE = path.join(__dirname, '..', '..');
const INGRESSO = 'src/preload/page-preload.js';
// Il file che il pacchetto di Filo porta con sé: lo scrive beforePack qui sotto prima che nasca l'asar. Fuori da src/,
// perché chi legge i sorgenti (sentinelle, mappe) non trovi tutto due volte.
const NEL_PACCHETTO = path.join(RADICE, 'generato', 'page-preload.js');
// Ogni preload che gira in sandbox e il file che il pacchetto porta per lui: anche lo strato dei riquadri sopra un sito.
const PACCHETTI = Object.freeze({
  [INGRESSO]: NEL_PACCHETTO,
  'src/preload/internal-preload.js': path.join(RADICE, 'generato', 'internal-preload.js'),
  'src/preload/riquadri-preload.js': path.join(RADICE, 'generato', 'riquadri-preload.js'),
});
// Il pacchetto è diviso: il nucleo parte col documento, il resto arriva a pezzi dopo il primo disegno, o tutto insieme
// alla prima require che lo tocca. Intero, ogni pagina e ogni riquadro lo leggeva prima di cominciare: 5 MB.
// `dopo`: le funzioni del preload che girano a pagina disegnata; quello che chiedono solo loro sta nel resto.
const DOPO = Object.freeze({
  [INGRESSO]: 'loadScripts',
  'src/preload/internal-preload.js': 'loadContentScripts',
});
// Moduli grossi che il nucleo sa chiedere ma prima del disegno non usa: metterne uno qui di troppo costa solo tempo.
const MAI_NEL_NUCLEO = new Set(['/src/shared/prompts.js', '/src/shared/pavimento.js', '/src/shared/guardianoStatico.js',
  '/src/shared/urlExfil.js', '/src/shared/riservatiNelTesto.js', '/src/shared/chatArchive.js', '/src/shared/carteHome.js',
  '/src/shared/contenutoEsterno.js', '/src/shared/filoMarkdown.js']);
// Le pagine di Filo hanno già il loro constants.js, coi modelli.
const NON_NELLE_INTERNE = new Set(['/src/shared/constants.js']);
const PEZZO = 400_000;
const TAGLIO = '\n//--- pezzo ---\n';
// La sandbox li dà solo al preload, come argomenti: i pezzi che arrivano dopo li ricevono dal nucleo, o un modulo crederebbe
// di non essere in una pagina e caricherebbe gli elenchi interi dell'antiphishing.
const DAL_NUCLEO = ['process', 'Buffer', 'global', 'setImmediate', 'clearImmediate'];
// Una proprietà vera: un elemento della pagina con quell'id si leggerebbe al suo posto.
const POSTO_DEL_RESTO = "Object.defineProperty(globalThis, '__filoResto', { value: [], configurable: true });";
// Quelli che la sandbox dà da sé: li chiede il preload vero, a chiamata.
const DELLA_SANDBOX = new Set(['electron', 'events', 'timers', 'url']);
// Quelli di Node che il pacchetto rifà: `path` sui suoi percorsi, `fs` in sola lettura sui testi che porta; `url` lo completa.
const RIFATTI = new Set(['path', 'fs']);
const ESTENSIONI = ['', '.js', '.json', '/index.js'];

const posix = path.posix;

function riga(src, indice) {
  return src.slice(0, indice).split('\n').length;
}

// Fuori dalle righe di commento: «via require()» in un'intestazione non è una dipendenza.
function inCommento(src, indice) {
  const inizio = src.lastIndexOf('\n', indice) + 1;
  return /^\s*(\/\/|\*|\/\*)/.test(src.slice(inizio, indice));
}

// Gli argomenti di un path.join() fatto di __dirname, stringhe e costanti dello stesso file definite allo stesso modo.
function valutaJoin(argomenti, src, cartella, profondita = 0) {
  if (profondita > 4) return null;
  const pezzi = [];
  for (const a of argomenti.split(',').map((s) => s.trim()).filter(Boolean)) {
    const lett = a.match(/^(['"])([^'"]*)\1$/);
    if (lett) { pezzi.push(lett[2]); continue; }
    if (a === '__dirname') { pezzi.push(cartella); continue; }
    if (!/^[A-Za-z_$][\w$]*$/.test(a)) return null;
    const def = src.match(new RegExp(`\\bconst\\s+${a.replace(/\$/g, '\\$')}\\s*=\\s*path\\.join\\(([^()]*)\\)`));
    if (!def) return null;
    const base = valutaJoin(def[1], src, cartella, profondita + 1);
    if (base == null) return null;
    pezzi.push(base);
  }
  return posix.join(...pezzi);
}

function risolviFile(radice, assoluto) {
  for (const e of ESTENSIONI) {
    const p = assoluto + e;
    try { if (fs.statSync(path.join(radice, p)).isFile()) return p; } catch (_) {}
  }
  return null;
}

// I testi che un modulo legge con fs.readFileSync(path.join(__dirname, …, nome)): ogni stringa del file che nomina un
// file di quella cartella. Più del necessario costa qualche KB; uno in meno lascia senza stile un pannello.
function testiLetti(src, cartella, radice) {
  const out = new Set();
  for (const m of src.matchAll(/readFileSync\(\s*path\.join\(([^()]*)\)/g)) {
    const argomenti = m[1].split(',').map((s) => s.trim());
    const fisse = argomenti.slice(0, -1).join(', ');
    const dir = valutaJoin(fisse, src, cartella);
    if (dir == null) continue;
    let nomi = [];
    try { nomi = fs.readdirSync(path.join(radice, dir)); } catch (_) { continue; }
    for (const s of src.matchAll(/(['"])([\w.-]+\.[a-z]+)\1/g)) {
      if (nomi.includes(s[2])) out.add(posix.join(dir, s[2]));
    }
  }
  return out;
}

// Ogni pagina tiene una copia di questo testo. In String.raw il numero resta scritto, e va bene perché diventa un RegExp.
const soloAscii = (testo) => colNumero(testo, /(\\*)([^\x00-\x7f])/g);
// Il sorgente come viaggia: senza le righe di solo commento (restano vuote, così gli errori portano la riga vera).
const snellisci = (src) => soloAscii(src
  .replace(/^[ \t]*\/\*(?:(?!\*\/)[^])*\*\/[ \t]*$/gm, (m) => m.replace(/[^\n]+/g, ''))
  .replace(/^[ \t]*\/\/.*$/gm, ''));

// Dove comincia e finisce una funzione di primo livello.
function corpoDi(src, nome) {
  const da = nome ? src.indexOf(`\nfunction ${nome}(`) : -1;
  if (da < 0) return null;
  const a = src.indexOf('\n}', da);
  return a < 0 ? null : [da, a];
}

/**
 * Compone il preload impacchettato: `codice` è il nucleo, `resto` i pezzi che arrivano dopo; `moduli` e `testi` cosa porta; `assenti` i moduli di Node che
 * qualcuno chiede e la sandbox non ha (a chiamata la sandbox li rifiuta, come farebbe senza pacchetto); `dinamici` le
 * require() che non si leggono da ferme; `rotti` i file con un errore di sintassi. PURA a parte la lettura dei sorgenti.
 * Senza argomenti è quello di Filo impacchettato: i workflow confrontano il file nell'asar con `componi().codice`.
 */
function componi({ radice = RADICE, ingresso = INGRESSO, perIlPacchetto = true } = {}) {
  const moduli = new Map();
  const testi = new Set();
  const figli = new Map();
  const testiDi = new Map();
  const assenti = new Set();
  const dinamici = [];
  const coda = ['/' + ingresso];
  while (coda.length) {
    const chiave = coda.shift();
    if (moduli.has(chiave)) continue;
    const src = fs.readFileSync(path.join(radice, chiave), 'utf8');
    moduli.set(chiave, src);
    if (chiave.endsWith('.json')) continue;
    const cartella = posix.dirname(chiave);
    const chiesti = [];
    figli.set(chiave, chiesti);
    const dopo = chiave === '/' + ingresso ? corpoDi(src, DOPO[ingresso]) : null;
    let usaFs = false;
    for (const m of src.matchAll(/\brequire\(([^()]*(?:\([^()]*\))?[^()]*)\)/g)) {
      if (inCommento(src, m.index)) continue;
      const arg = m[1].trim();
      if (!arg) continue;
      let spec = null;
      const lett = arg.match(/^(['"])([^'"]+)\1$/);
      if (lett) spec = lett[2];
      else {
        const join = arg.match(/^path\.join\(([^()]*)\)$/);
        if (join) spec = valutaJoin(join[1], src, cartella);
      }
      if (spec == null) { dinamici.push(`${chiave.slice(1)}:${riga(src, m.index)} require(${arg})`); continue; }
      if (spec.startsWith('.') || spec.startsWith('/')) {
        const voluto = spec.startsWith('/') ? posix.normalize(spec) : posix.join(cartella, spec);
        // I modelli finti delle prove: nel pacchetto di Filo non entrano, e lì nessuno li chiede.
        if (perIlPacchetto && voluto.startsWith('/tests/')) continue;
        // Nelle pagine l'esame di un link lo fa il main (#1816): qui il controllo dei siti pericolosi e i suoi elenchi, oltre
        // un megabyte, stanno dietro una guardia sempre chiusa.
        if (chiave === '/src/shared/linkSospetto.js' && voluto.startsWith('/src/main/')) continue;
        const trovato = risolviFile(radice, voluto);
        if (!trovato) throw new Error(`[preload impacchettato] ${chiave.slice(1)}:${riga(src, m.index)} chiede ${spec}, che non esiste`);
        coda.push(trovato);
        // I modelli delle prove li vuole subito ogni pagina: nel resto, sotto prova, si porterebbero dietro tutto.
        if (!dopo || m.index < dopo[0] || m.index > dopo[1] || trovato.startsWith('/tests/')) chiesti.push(trovato);
        continue;
      }
      const nome = spec.replace(/^node:/, '');
      if (RIFATTI.has(nome)) { if (nome === 'fs') usaFs = true; continue; }
      if (!DELLA_SANDBOX.has(nome)) assenti.add(`${chiave.slice(1)} → ${spec}`);
    }
    if (usaFs) {
      const suoi = testiLetti(src, cartella, radice);
      testiDi.set(chiave, suoi);
      for (const t of suoi) testi.add(t);
    }
  }
  const nucleo = new Set();
  const daVedere = ['/' + ingresso];
  while (daVedere.length) {
    const chiave = daVedere.shift();
    if (nucleo.has(chiave) || (DOPO[ingresso] && MAI_NEL_NUCLEO.has(chiave))) continue;
    if (ingresso !== INGRESSO && DOPO[ingresso] && NON_NELLE_INTERNE.has(chiave)) continue;
    nucleo.add(chiave);
    daVedere.push(...(figli.get(chiave) || []));
  }
  const testiSubito = new Set([...nucleo].flatMap((k) => [...(testiDi.get(k) || [])]));
  const rotti = [];
  const voce = (chiave) => {
    const src = moduli.get(chiave);
    const corpo = chiave.endsWith('.json') ? `module.exports = ${src.trim()};` : `\n${snellisci(src)}\n`;
    const testa = 'function (exports, require, module, __filename, __dirname) {';
    // Come da disco: un file che non si legge cade da solo, al suo require, invece di spegnere tutto il pacchetto.
    try {
      new vm.Script(`void ${testa}${corpo}}`, { filename: chiave.slice(1) });
      return `// ${chiave.slice(1)}\n${JSON.stringify(chiave)}: ${testa}${corpo}},`;
    } catch (e) {
      const motivo = `${chiave.slice(1)}: ${e.message}`;
      rotti.push(motivo);
      console.error('[preload impacchettato] non si legge, resta fuori:', motivo);
      return `// ${chiave.slice(1)}\n${JSON.stringify(chiave)}: function () { throw new SyntaxError(${JSON.stringify(motivo)}); },`;
    }
  };
  const foglio = (t) => `${JSON.stringify(t)}: ${JSON.stringify(fs.readFileSync(path.join(radice, t), 'utf8'))},`;
  const chiavi = [...moduli.keys()];
  const nelResto = chiavi.filter((k) => !nucleo.has(k));
  const testiDopo = [...testi].sort().filter((t) => !testiSubito.has(t));
  const parti = [
    '// Generato da src/main/preloadPacchetto.js da ' + ingresso + ': non si modifica, si rigenera.',
    '(function (richiestaDellaSandbox) {',
    'const MODULI = {', ...chiavi.filter((k) => nucleo.has(k)).map(voce), '};',
    'const TESTI = {', ...[...testiSubito].sort().map(foglio), '};',
    `const RESTO = ${JSON.stringify({ ingresso, mondo: MONDO, moduli: nelResto, testi: testiDopo })};`,
    `(${snellisci(runtime.toString())})(MODULI, TESTI, richiestaDellaSandbox, RESTO)(${JSON.stringify('/' + ingresso)});`,
    '})(require);',
  ];
  const pezzi = [];
  let pezzo = [];
  let peso = 0;
  const chiudi = () => {
    if (pezzo.length) pezzi.push(soloAscii(`globalThis.__filoResto.push((${DAL_NUCLEO.join(', ')}) => ({ MODULI: {\n${pezzo.filter((v) => v[0]).map((v) => v[1]).join('\n')}\n}, TESTI: {\n${pezzo.filter((v) => !v[0]).map((v) => v[1]).join('\n')}\n} }));0`));
    pezzo = [];
    peso = 0;
  };
  for (const v of [...nelResto.map((k) => [true, voce(k)]), ...testiDopo.map((t) => [false, foglio(t)])]) {
    if (peso && peso + v[1].length > PEZZO) chiudi();
    pezzo.push(v);
    peso += v[1].length;
  }
  chiudi();
  return {
    codice: soloAscii(parti.join('\n') + '\n'),
    resto: pezzi.join(TAGLIO),
    moduli: chiavi.map((k) => k.slice(1)),
    nucleo: [...nucleo].map((k) => k.slice(1)),
    testi: [...testi].sort().map((k) => k.slice(1)),
    assenti: [...assenti].sort(),
    dinamici,
    rotti,
  };
}

// Gira DENTRO il preload, nella sandbox: non vede niente di questo file, solo i suoi argomenti.
function runtime(MODULI, TESTI, richiestaDellaSandbox, RESTO) {
  const manca = new Set(RESTO ? RESTO.moduli : []);
  const testiMancanti = new Set(RESTO ? RESTO.testi : []);
  let presi = 0;
  let quanti = null;
  const accogli = () => {
    const arrivati = Object.getOwnPropertyDescriptor(globalThis, '__filoResto')?.value;
    if (!Array.isArray(arrivati)) return;
    delete globalThis.__filoResto;
    for (const pezzo of arrivati) {
      const a = pezzo(
        typeof process === 'undefined' ? undefined : process, typeof Buffer === 'undefined' ? undefined : Buffer,
        typeof global === 'undefined' ? undefined : global,
        typeof setImmediate === 'undefined' ? undefined : setImmediate,
        typeof clearImmediate === 'undefined' ? undefined : clearImmediate,
      );
      Object.assign(MODULI, a.MODULI);
      Object.assign(TESTI, a.TESTI);
      for (const k of Object.keys(a.MODULI)) manca.delete(k);
      for (const k of Object.keys(a.TESTI)) testiMancanti.delete(k);
    }
  };
  // Un riquadro ospitato riceve tutto insieme (riquadriOspitati.js).
  accogli();
  // Nel mondo del preload, se la pagina ha il suo: lì la CSP della pagina non vale, e gira subito.
  const esegui = (codice) => {
    const { webFrame } = richiestaDellaSandbox('electron');
    const url = 'filo-resto.js';
    Object.defineProperty(globalThis, '__filoResto', { value: [], configurable: true });
    const p = process.contextIsolated ? webFrame.executeJavaScriptInIsolatedWorld(RESTO.mondo, [{ code: codice, url }]) : webFrame.executeJavaScript(codice);
    if (p && p.catch) p.catch(() => {});
    accogli();
  };
  // Quello che manca, adesso: qualcuno lo chiede.
  const tutto = () => {
    if (quanti !== null && presi >= quanti) return;
    const r = richiestaDellaSandbox('electron').ipcRenderer.sendSync('filo:resto-del-preload', RESTO.ingresso, presi);
    if (!r || !Array.isArray(r.pezzi)) throw new Error('[Filo pacchetto] il resto del preload non arriva');
    quanti = r.quanti;
    for (const c of r.pezzi) { presi += 1; esegui(c); }
  };
  // Un pezzo alla volta, cedendo il passo alla pagina fra uno e l'altro.
  const prepara = async () => {
    const { ipcRenderer } = richiestaDellaSandbox('electron');
    while ((manca.size || testiMancanti.size) && (quanti === null || presi < quanti)) {
      const mio = presi;
      const r = await ipcRenderer.invoke('filo:resto-del-preload', RESTO.ingresso, mio);
      if (!r || typeof r.pezzo !== 'string') return;
      // Nel frattempo qualcuno può averlo chiesto tutto.
      if (presi !== mio) continue;
      quanti = r.quanti;
      presi += 1;
      esegui(r.pezzo);
    }
  };
  const normalizza = (p) => {
    const fuori = [];
    for (const pezzo of String(p).split('/')) {
      if (!pezzo || pezzo === '.') continue;
      if (pezzo === '..') fuori.pop();
      else fuori.push(pezzo);
    }
    return '/' + fuori.join('/');
  };
  const percorso = {
    sep: '/',
    join: (...pezzi) => normalizza(pezzi.join('/')),
    normalize: normalizza,
    resolve: (...pezzi) => normalizza(pezzi.join('/')),
    dirname: (p) => { const n = normalizza(p); return n.slice(0, n.lastIndexOf('/')) || '/'; },
    basename: (p, est) => { const b = normalizza(p).split('/').pop(); return est && b.endsWith(est) ? b.slice(0, -est.length) : b; },
    extname: (p) => { const b = normalizza(p).split('/').pop(); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; },
  };
  percorso.posix = percorso;
  const archivio = {
    readFileSync(p) {
      const chiave = normalizza(p);
      if (testiMancanti.has(chiave)) tutto();
      if (Object.prototype.hasOwnProperty.call(TESTI, chiave)) return TESTI[chiave];
      const e = new Error(`ENOENT: ${chiave} non è nel preload impacchettato (src/main/preloadPacchetto.js)`);
      e.code = 'ENOENT';
      console.error('[Filo pacchetto]', e.message);
      throw e;
    },
    existsSync(p) {
      const chiave = normalizza(p);
      return testiMancanti.has(chiave) || manca.has(chiave) || Object.prototype.hasOwnProperty.call(TESTI, chiave) || Object.prototype.hasOwnProperty.call(MODULI, chiave);
    },
  };
  // Il `url` della sandbox è quello vecchio (parse, format): domainToASCII e domainToUnicode, che il controllo dei link
  // chiede, li rifà il parser di Chromium, con lo stesso IDNA di Node; il ritorno da xn-- è la RFC 3492.
  const PUNY = { base: 36, tMin: 1, tMax: 26, skew: 38, damp: 700 };
  const adatta = (delta, punti, prima) => {
    let k = 0;
    delta = prima ? Math.floor(delta / PUNY.damp) : delta >> 1;
    delta += Math.floor(delta / punti);
    for (; delta > ((PUNY.base - PUNY.tMin) * PUNY.tMax) >> 1; k += PUNY.base) delta = Math.floor(delta / (PUNY.base - PUNY.tMin));
    return Math.floor(k + ((PUNY.base - PUNY.tMin + 1) * delta) / (delta + PUNY.skew));
  };
  const decodifica = (testo) => {
    const out = [];
    const trattino = Math.max(0, testo.lastIndexOf('-'));
    for (let j = 0; j < trattino; j++) {
      if (testo.charCodeAt(j) >= 0x80) throw new RangeError('punycode');
      out.push(testo.charCodeAt(j));
    }
    let n = 128, bias = 72, i = 0;
    for (let indice = trattino > 0 ? trattino + 1 : 0; indice < testo.length;) {
      const prima = i;
      for (let w = 1, k = PUNY.base; ; k += PUNY.base) {
        if (indice >= testo.length) throw new RangeError('punycode');
        const c = testo.charCodeAt(indice++);
        const cifra = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : PUNY.base;
        if (cifra >= PUNY.base) throw new RangeError('punycode');
        i += cifra * w;
        const t = k <= bias ? PUNY.tMin : k >= bias + PUNY.tMax ? PUNY.tMax : k - bias;
        if (cifra < t) break;
        w *= PUNY.base - t;
        if (w > 0x7fffffff) throw new RangeError('punycode');
      }
      const lunghezza = out.length + 1;
      bias = adatta(i - prima, lunghezza, prima === 0);
      n += Math.floor(i / lunghezza);
      i %= lunghezza;
      if (n > 0x10ffff) throw new RangeError('punycode');
      out.splice(i++, 0, n);
    }
    return String.fromCodePoint(...out);
  };
  const inAscii = (dominio) => {
    const d = String(dominio);
    // Come Node: spazi, credenziali e porte non fanno un dominio; quello che segue / ? # cade.
    if (!d || /[\s@]/.test(d) || (d.includes(':') && !d.startsWith('['))) return '';
    try { return new URL('http://' + d).hostname; } catch (_) { return ''; }
  };
  const inUnicode = (dominio) => {
    const ascii = inAscii(dominio);
    if (!ascii) return '';
    // Un'etichetta xn-- che non si decodifica resta com'è, come nel Node 24 di Electron.
    return ascii.split('.').map((e) => {
      if (!/^xn--/i.test(e)) return e;
      try { return decodifica(e.slice(4)) || e; } catch (_) { return e; }
    }).join('.');
  };
  let indirizzi = null;
  const moduloUrl = () => {
    if (indirizzi) return indirizzi;
    let della = {};
    try { della = richiestaDellaSandbox('url') || {}; } catch (_) {}
    indirizzi = Object.assign({}, della, {
      URL, URLSearchParams,
      domainToASCII: typeof della.domainToASCII === 'function' ? della.domainToASCII : inAscii,
      domainToUnicode: typeof della.domainToUnicode === 'function' ? della.domainToUnicode : inUnicode,
    });
    return indirizzi;
  };
  const caricati = Object.create(null);
  const risolvi = (spec, cartella) => {
    const base = normalizza(spec.startsWith('/') ? spec : cartella + '/' + spec);
    for (const e of ['', '.js', '.json', '/index.js']) {
      if (manca.has(base + e) || Object.prototype.hasOwnProperty.call(MODULI, base + e)) return base + e;
    }
    return null;
  };
  const richiedi = (spec, cartella) => {
    spec = String(spec);
    const nome = spec.replace(/^node:/, '');
    if (nome === 'path') return percorso;
    if (nome === 'fs') return archivio;
    if (nome === 'url') return moduloUrl();
    if (!spec.startsWith('.') && !spec.startsWith('/')) return richiestaDellaSandbox(spec);
    const chiave = risolvi(spec, cartella);
    if (!chiave) {
      const e = new Error(`Cannot find module '${spec}': non è nel preload impacchettato (src/main/preloadPacchetto.js)`);
      e.code = 'MODULE_NOT_FOUND';
      throw e;
    }
    if (caricati[chiave]) return caricati[chiave].exports;
    if (manca.has(chiave)) tutto();
    const module = { id: chiave, filename: chiave, exports: {}, loaded: false };
    caricati[chiave] = module;
    const dir = percorso.dirname(chiave);
    try {
      const sua = (s) => richiedi(s, dir);
      sua.preparaResto = prepara;
      MODULI[chiave].call(module.exports, module.exports, sua, module, chiave, dir);
    } catch (e) {
      // Come Node: un modulo caduto a metà non resta in memoria mezzo fatto.
      delete caricati[chiave];
      throw e;
    }
    module.loaded = true;
    return module.exports;
  };
  return (ingresso) => richiedi(ingresso, '/');
}

// Scrive solo se cambia, e mai a metà: più Filo che partono insieme (i test in parallelo) leggono un file intero.
function scrivi(dest, opzioni) {
  const pacchetto = componi(opzioni);
  scriviTesto(fileDelResto(dest), pacchetto.resto);
  scriviTesto(dest, pacchetto.codice);
  return pacchetto;
}

const fileDelResto = (dest) => dest.replace(/\.js$/, '.resto.js');

function scriviTesto(dest, codice) {
  let uguale = false;
  try { uguale = fs.readFileSync(dest, 'utf8') === codice; } catch (_) {}
  if (uguale) return dest;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const prov = `${dest}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(prov, codice);
  try {
    fs.renameSync(prov, dest);
  } catch (e) {
    try { fs.unlinkSync(prov); } catch (_) {}
    let ora = '';
    try { ora = fs.readFileSync(dest, 'utf8'); } catch (_) {}
    if (ora !== codice) throw e;
  }
  return dest;
}

// Dai sorgenti: se nessuno dei file dentro è cambiato vale quello dell'avvio prima, come nel pacchetto.
function daiSorgenti(dest, ingresso, perIlPacchetto) {
  const firma = dest.replace(/\.js$/, '.firma.json');
  const segno = (f) => { const s = fs.statSync(path.join(RADICE, f)); return `${s.mtimeMs}:${s.size}`; };
  try {
    const f = JSON.parse(fs.readFileSync(firma, 'utf8'));
    if (f.radice === RADICE && Object.entries(f.file).every(([k, v]) => segno(k) === v) && fs.existsSync(dest) && fs.existsSync(fileDelResto(dest))) return dest;
  } catch (_) {}
  const { moduli, testi } = scrivi(dest, { ingresso, perIlPacchetto });
  const file = Object.fromEntries([...moduli, ...testi, 'src/main/preloadPacchetto.js'].map((k) => [k, segno(k)]));
  scriviTesto(firma, JSON.stringify({ radice: RADICE, file }));
  return dest;
}

const scelti = new Map();
// Il pacchetto di Filo usa il suo file e basta; senza (npm start, i test) si compone dai sorgenti di adesso.
function percorsoDelPreload(ingresso = INGRESSO) {
  if (scelti.has(ingresso)) return scelti.get(ingresso);
  const nelPacchetto = Object.hasOwn(PACCHETTI, ingresso) ? PACCHETTI[ingresso] : null;
  if (!nelPacchetto) throw new Error(`[preload impacchettato] ${ingresso} non è fra i preload in sandbox`);
  const { app } = require('electron');
  let scelto = null;
  if (app.isPackaged && fs.existsSync(nelPacchetto) && fs.existsSync(fileDelResto(nelPacchetto))) scelto = nelPacchetto;
  else {
    if (app.isPackaged) console.error('[preload impacchettato] manca nel pacchetto:', nelPacchetto, '— lo compongo adesso');
    scelto = daiSorgenti(path.join(app.getPath('userData'), 'preload-pacchetto', path.basename(nelPacchetto)), ingresso, app.isPackaged);
  }
  scelti.set(ingresso, scelto);
  return scelto;
}

const resti = new Map();
/** I pezzi del resto di un preload; letti una volta sola, un byte a carattere. */
function pezziDelResto(ingresso) {
  if (!Object.hasOwn(PACCHETTI, ingresso)) return [];
  if (!resti.has(ingresso)) resti.set(ingresso, fs.readFileSync(fileDelResto(percorsoDelPreload(ingresso)), 'latin1').split(TAGLIO));
  return resti.get(ingresso);
}

// build.beforePack di electron-builder, che chiama il `default` di questo modulo: scrive dai sorgenti di adesso, sempre
// uguale a sé stesso (il Mac universale impacchetta due copie che devono coincidere).
async function beforePack(contesto) {
  for (const [ingresso, dest] of Object.entries(PACCHETTI)) {
    scrivi(dest, { ingresso, perIlPacchetto: true });
    console.log(`[preload impacchettato] scritto per il pacchetto: ${dest}`);
  }
  console.log(`[codice insieme] scritto per il pacchetto: ${require('./codiceInsieme').perIlPacchetto()} moduli`);
  await require('../../scripts/compila-codice').perIlPacchetto(require('./codiceInsieme').NEL_PACCHETTO, contesto);
  console.log(`[script insieme] scritti per il pacchetto: ${require('./fileDiretti').perIlPacchetto()} file`);
}

/** Cosa non torna nei preload di un pacchetto già fatto; `estrai(percorso)` ne legge un file. Lo chiedono i workflow. */
function guastiNelPacchetto(estrai) {
  const guasti = [];
  for (const [ingresso, dest] of Object.entries(PACCHETTI)) {
    const voluto = componi({ ingresso, perIlPacchetto: true });
    for (const [file, testo] of [[dest, voluto.codice], [fileDelResto(dest), voluto.resto]]) {
      const nome = path.relative(RADICE, file).split(path.sep).join('/');
      let dentro = null;
      try { dentro = estrai(nome); } catch (_) {}
      if (dentro === null) guasti.push(`nel pacchetto manca ${nome}: quelle pagine resterebbero senza Filo`);
      else if (dentro !== testo) guasti.push(`${nome} nel pacchetto non è quello dei sorgenti`);
    }
  }
  return guasti;
}

/** Un preload tutto insieme, per chi non può chiedere il resto (i riquadri ospitati). */
function tuttoInsieme(ingresso = INGRESSO) {
  return [POSTO_DEL_RESTO, ...pezziDelResto(ingresso), fs.readFileSync(percorsoDelPreload(ingresso), 'utf8')].join('\n;');
}

module.exports = { componi, scrivi, snellisci, tuttoInsieme, POSTO_DEL_RESTO, guastiNelPacchetto, fileDelResto, pezziDelResto, percorsoDelPreload, runtime, beforePack, default: beforePack, NEL_PACCHETTO, INGRESSO, PACCHETTI };
