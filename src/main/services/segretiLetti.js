// I segreti che Filo ha letto da fuori, da qualunque superficie (#810): l'uscita che ne porta uno si ferma in ogni
// conversazione, anche dopo un riavvio, perché le frasi di Filo che li ripetono restano (azioni recenti, home, appunti).
// Mai a un modello. Regole: src/shared/urlExfil.js (valutaUscita); chi legge chiama `ricorda`, la porta `tutti`.

// Largo: una pagina di codici di recupero ne ha decine, e il costo per uscita resta di pochi millisecondi.
const MAX_LETTI = 50000;
// Quanto un segreto letto resta ricordato fra un avvio e l'altro: ben oltre la vita di un codice e delle azioni recenti.
const GIORNI_RICORDO = 30;
const inizioRicordo = (ora = Date.now()) => ora - GIORNI_RICORDO * 24 * 3600 * 1000;

// Pieno, si toglie dal lotto che ha portato più voci: una pagina che nasconde migliaia di codici finti, o un elenco di
// dati incollato, consuma solo il proprio posto, e quello arrivato altrove resta. Vale per i segreti letti e per le
// impronte di quello che l'utente ha scritto (#810.30). Prova: tests/unit/usciteSegreti.test.mjs.
// `voci`: chiave → { lotto }; `lotti`: lotto → Set delle chiavi, nell'ordine in cui sono arrivate.
function sfoltisciPerLotti(voci, lotti, max) {
  const pieno = voci.size > max;
  while (voci.size > max) {
    let piu = null;
    for (const [lotto, chiavi] of lotti) if (!piu || chiavi.size > piu.chiavi.size) piu = { lotto, chiavi };
    for (const k of piu.chiavi) {
      if (voci.size <= max) break;
      voci.delete(k);
      piu.chiavi.delete(k);
    }
    if (!piu.chiavi.size) lotti.delete(piu.lotto);
  }
  return pieno;
}

// `saturo`: il registro ha tolto voci, o è arrivato un testo con più segreti di quanti se ne raccolgano (#1474).
function registro(max = MAX_LETTI, { cambiato = () => {}, saturo = () => {} } = {}) {
  const voci = new Map();
  const lotti = new Map();
  let ultimo = 0;

  function metti(x, fonte, lotto, at = Date.now()) {
    if (!x || typeof x.valore !== 'string' || !x.valore) return false;
    const k = `${x.regola}:${x.valore.toLowerCase()}`;
    // La prima fonte è quella vera: una frase di Filo che lo ripete dopo non la cambia.
    if (voci.has(k)) return false;
    voci.set(k, { valore: x.valore, regola: x.regola, fonte: fonte || x.fonte || 'da fuori', lotto, at });
    if (!lotti.has(lotto)) lotti.set(lotto, new Set());
    lotti.get(lotto).add(k);
    return true;
  }

  const sfoltisci = () => sfoltisciPerLotti(voci, lotti, max);
  const avvisa = () => { try { saturo(); } catch (_) {} };

  return {
    aggiungi(x, fonte) { const nuovo = metti(x, fonte, ++ultimo); if (sfoltisci()) avvisa(); if (nuovo) cambiato(); },
    aggiungiTutti(lista, fonte) {
      const lotto = ++ultimo;
      let nuovi = false;
      for (const x of Array.isArray(lista) ? lista : []) nuovi = metti(x, fonte, lotto) || nuovi;
      if (sfoltisci() || (lista && lista.saturo)) avvisa();
      if (nuovi) cambiato();
    },
    tutti: () => [...voci.values()].map(({ valore, regola, fonte }) => ({ valore, regola, fonte })),
    svuota() { voci.clear(); lotti.clear(); },
    togli(scarta) {
      let tolti = false;
      for (const [k, v] of voci) {
        if (!scarta(v)) continue;
        voci.delete(k);
        const chiavi = lotti.get(v.lotto);
        if (chiavi) { chiavi.delete(k); if (!chiavi.size) lotti.delete(v.lotto); }
        tolti = true;
      }
      if (tolti) cambiato();
    },
    esporta: () => [...voci.values()].map(({ valore, regola, fonte, lotto, at }) => ({ valore, regola, fonte, lotto, at })),
    // Le voci salvate, meno quelle più vecchie del ricordo: tornano coi loro lotti, così lo sfoltimento resta giusto.
    ripristina(lista, ora = Date.now()) {
      const limite = inizioRicordo(ora);
      for (const x of Array.isArray(lista) ? lista : []) {
        const lotto = Number(x && x.lotto) || 0;
        const at = Number(x && x.at) || 0;
        if (at < limite || !x || typeof x.regola !== 'string') continue;
        if (metti({ valore: x.valore, regola: x.regola }, String(x.fonte || ''), lotto, at)) ultimo = Math.max(ultimo, lotto);
      }
      sfoltisci();
    },
  };
}

// Solo cifrato: senza portachiavi il registro resta in memoria finché Filo è aperto, come l'accesso (#1550). Un file
// cifrato che oggi non si apre resta intatto per quando il portachiavi torna; uno in chiaro di prima si carica, poi si
// cifra o si cancella. `cifratura`: { disponibile(), cifra(testo) → Buffer, decifra(Buffer) → testo }. `pronto()`: prima
// di `ready` il portachiavi risulta assente anche dove c'è, e chi usa il deposito non lo apre. Prove: usciteSegreti.test.mjs.
function depositoSuDisco({ percorso, cifratura, pronto = () => true, fs = require('node:fs') }) {
  const Disco = require('./scritturaAtomica');
  const file = () => (typeof percorso === 'function' ? percorso() : percorso);
  const disponibile = () => { try { return !!cifratura.disponibile(); } catch (_) { return false; } };
  // Un file che c'è ma non si è riusciti a leggere non finisce sotto un registro parziale.
  let illeggibile = false;
  function scriviCifrato(testo) {
    Disco.scriviSync(file(), cifratura.cifra(testo), { mode: 0o600 });
  }
  return {
    pronto,
    leggi() {
      let raw;
      try { raw = Disco.leggiSync(file()); } catch (e) {
        illeggibile = true;
        console.warn('[Filo] segreti letti non letti dal disco', e?.code || e?.message || e);
        return null;
      }
      illeggibile = false;
      if (!raw || !raw.length) return null;
      if (raw.subarray(0, 1).toString() !== '[') {
        if (!disponibile()) return null;
        try { return cifratura.decifra(raw); } catch (_) { return null; }
      }
      const testo = raw.toString('utf8');
      try {
        if (disponibile()) scriviCifrato(testo);
        else fs.rmSync(file(), { force: true });
      } catch (e) { console.warn('[Filo] segreti letti in chiaro non migrati', e?.code || e?.message || e); }
      return testo;
    },
    scrivi(testo) {
      if (illeggibile || !disponibile()) return;
      scriviCifrato(testo);
    },
  };
}

// Su Linux `basic_text` cifra con una chiave scritta nel codice di Chromium: vale quanto il chiaro.
function portachiaviVero(safeStorage, platform = process.platform) {
  try {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) return false;
    if (platform === 'linux') return safeStorage.getSelectedStorageBackend() !== 'basic_text';
    // Su Windows e Mac la cifratura disponibile è sempre quella del sistema (DPAPI, Portachiavi).
    return true;
  } catch (_) { return false; }
}

// L'unico punto legato a Electron. Fuori da Electron (unit test) non c'è, e il registro resta in memoria.
function depositoDiSistema() {
  let electron = null;
  try { electron = require('electron'); } catch (_) { return null; }
  if (!electron || !electron.app || typeof electron.app.getPath !== 'function') return null;
  const { app, safeStorage } = electron;
  const path = require('node:path');
  return depositoSuDisco({
    percorso: () => path.join(app.getPath('userData'), 'segreti-letti.bin'),
    cifratura: {
      disponibile: () => portachiaviVero(safeStorage),
      cifra: (testo) => safeStorage.encryptString(testo),
      decifra: (raw) => safeStorage.decryptString(raw),
    },
    pronto: () => typeof app.isReady !== 'function' || app.isReady(),
  });
}

let deposito;
let caricato = false;
let inAttesa = null;

function salvaOra() {
  if (inAttesa) { clearTimeout(inAttesa); inAttesa = null; }
  // Prima del caricamento si coprirebbe il file con le sole voci di adesso.
  if (!deposito || !caricato) return;
  const voci = [...letti.esporta(), ...(suoi.size ? [{ sale }] : []), ...[...suoi].map(([suo, { at, lotto }]) => ({ suo, at, lotto })),
    ...[...neiFile].map(([file, t]) => ({ file, ...t }))];
  try { deposito.scrivi(JSON.stringify(voci)); } catch (e) { console.warn('[Filo] segreti letti non salvati', e?.message || e); }
}

function salvaPresto() {
  if (inAttesa || !deposito) return;
  inAttesa = setTimeout(salvaOra, 300);
  if (typeof inAttesa.unref === 'function') inAttesa.unref();
}

// Dove un comando di Filo ha messo un segreto letto: file → la sua traccia (codiciNeiFile.js). Sta qui perché vive quanto
// il segreto, cifrata nello stesso file.
const neiFile = new Map();

const letti = registro(MAX_LETTI, {
  cambiato: salvaPresto,
  saturo: () => require('./contatoriSicurezza').misura('tetto', 'segreti_saturo'),
});

function carica() {
  if (caricato) return;
  if (deposito === undefined) {
    deposito = depositoDiSistema();
    if (deposito) process.once('exit', () => { ricordaSuoi(true); if (inAttesa) salvaOra(); });
  }
  // Fino a `ready` il registro vive in memoria; alla prima domanda dopo, quello di adesso si unisce a quello salvato.
  if (deposito && typeof deposito.pronto === 'function' && !deposito.pronto()) return;
  caricato = true;
  if (!deposito) return;
  if (suoi.size || neiFile.size || letti.esporta().length) salvaPresto();
  let lista = null;
  try { lista = JSON.parse(deposito.leggi() || 'null'); } catch (_) { lista = null; }
  if (!Array.isArray(lista)) return;
  letti.ripristina(lista.filter((x) => x && typeof x.regola === 'string'));
  const limite = inizioRicordo();
  for (const x of lista) {
    if (!x || typeof x.file !== 'string' || !Array.isArray(x.valori) || !(Number(x.quando) >= limite) || neiFile.has(x.file)) continue;
    const { file, ...traccia } = x;
    neiFile.set(file, traccia);
  }
  const s = lista.find((x) => x && typeof x.sale === 'string' && x.sale);
  if (!s) return;
  sale = s.sale;
  for (const x of lista) {
    if (!x || typeof x.suo !== 'string' || !(Number(x.at) >= limite) || suoi.has(x.suo)) continue;
    // Le impronte salvate prima dei lotti: quelle prese insieme hanno la stessa ora.
    mettiSuo(x.suo, Number(x.at), typeof x.lotto === 'string' && x.lotto ? x.lotto : String(Number(x.at)));
  }
  sfoltisciPerLotti(suoi, lottiSuoi, MAX_SUOI);
}

function ricorda(testo, fonte) {
  const G = globalThis.SN_GUARDIANO_STATICO;
  if (!G || typeof testo !== 'string' || !testo.trim()) return;
  aggiungiTutti(G.segretiNelTesto(testo), fonte);
}

// Quello che l'utente ha immesso in una pagina in questa sessione (#810.8): i suoi tasti, incolla e trascina in un campo,
// in una casella libera o nella chat dell'assistente, e i testi che Filo vi mette per lui. Dove una pagina lo mostra non
// è letto da fuori. Mai da quello che sta nella pagina: un sito ci metterebbe ogni codice. Solo in memoria.
const MAX_IMMESSI = 5000;
const MAX_CARATTERI_IMMESSI = 20000000;
const immessi = new Map();
let caratteriImmessi = 0;
const compatto = (t) => String(t || '').replace(/[\s-]/g, '').toLowerCase();
// Chi compone la provenienza di una pagina e chi la riconosce sono la stessa regola, in src/shared/urlExfil.js.
const daPagina = (fonte) => !!globalThis.SN_URL_EXFIL?.fonteDiPagina?.(fonte);
// Suo è un pezzo di quello che ha scritto (pezziScritti, src/shared/guardianoStatico.js): la stessa regola nella sessione
// e, per impronta, dopo un riavvio (#810.29). Calcolati alla prima domanda, una volta per testo.
// Il conto di un testo lungo ferma l'app: si rifà solo attorno a quello che è cambiato dall'ultimo testo contato dello
// stesso elemento, e un testo nuovo si conta a finestre (#810.29 giro 1). I pezzi del testo tolto restano suoi.
// MARGINE copre il contesto di un pezzo (dieci parole, l'etichetta prima del valore, l'elenco sotto il suo titolo); la
// parola intera la danno i tagli agli spazi.
const MARGINE = 600;
const PASSO = 4000;
const calcolati = new Map();
function bordoIndietro(t, i) { while (i > 0 && !/\s/.test(t[i - 1])) i--; return i; }
function bordoAvanti(t, i) { while (i < t.length && !/\s/.test(t[i])) i++; return i; }
function regioniCambiate(a, b) {
  const tratto = (x, y, o) => {
    const max = Math.min(x.length, y.length);
    let p = 0;
    while (p < max && x.charCodeAt(p) === y.charCodeAt(p)) p++;
    let q = 0;
    while (q < max - p && x.charCodeAt(x.length - 1 - q) === y.charCodeAt(y.length - 1 - q)) q++;
    return [o + p, o + y.length - q];
  };
  // Il preload unisce con \u0001 le parti di un elemento (la parte cambiata e i suoi tasti): crescono ognuna in fondo.
  const pa = a.split('\u0001');
  const pb = b.split('\u0001');
  if (pa.length !== pb.length) return [tratto(a, b, 0)];
  const out = [];
  let o = 0;
  pb.forEach((y, k) => { if (y !== pa[k]) out.push(tratto(pa[k], y, o)); o += y.length + 1; });
  return out;
}
function finestre(t, regioni) {
  const out = [];
  for (const [da, a] of regioni) {
    for (let x = da; ; x += PASSO) {
      const fine = Math.min(a, x + PASSO);
      out.push([bordoIndietro(t, Math.max(0, x - MARGINE)), bordoAvanti(t, Math.min(t.length, fine + MARGINE))]);
      if (fine >= a) break;
    }
  }
  return out;
}
function preparaConto(voce) {
  // Fra le parti un a capo: una carta scritta in quattro caselle si legge intera.
  const t = voce.testo.replace(/\u0001/g, '\n');
  const prima = calcolati.get(voce.chiave);
  const regioni = prima ? regioniCambiate(prima.testo, voce.testo) : [[0, t.length]];
  return { t, prima, pezzi: new Set(prima ? prima.pezzi : []), finestre: finestre(t, regioni) };
}
// A passi anche dentro una finestra: una di un registro costava da sola quasi un decimo di secondo (#810.30).
function* contaFinestra(conto, [da, a]) {
  let trovati = [];
  try { trovati = yield* globalThis.SN_GUARDIANO_STATICO.pezziScrittiAPassi(conto.t.slice(da, a)); } catch (_) {}
  for (let k = 0; k < trovati.length; k++) {
    if (k % 2000 === 1999) yield;
    const v = compatto(trovati[k] && trovati[k].valore);
    if (v) conto.pezzi.add(v);
  }
}
const finoInFondo = (passi) => { while (!passi.next().done); };
function chiudiConto(voce, conto) {
  voce.pezzi = conto.pezzi;
  voce.compatto = undefined;
  voce.vicini = null;
  if (immessi.has(voce.chiave) && calcolati.get(voce.chiave) === conto.prima) {
    calcolati.set(voce.chiave, { testo: voce.testo, pezzi: conto.pezzi });
  }
}
function pezziDi(voce) {
  if (!voce.pezzi) {
    const conto = preparaConto(voce);
    for (const f of conto.finestre) finoInFondo(contaFinestra(conto, f));
    chiudiConto(voce, conto);
  }
  return voce.pezzi;
}
// La posizione nel testo di ogni indice del suo compatto (`punti` in ordine crescente).
function nelTesto(t, punti) {
  const out = [];
  let n = 0;
  let k = 0;
  for (let i = 0; i < t.length && k < punti.length;) {
    const ch = String.fromCodePoint(t.codePointAt(i));
    if (!/[\s-]/.test(ch)) {
      const l = ch.toLowerCase().length;
      while (k < punti.length && punti[k] < n + l) out[k++] = i;
      n += l;
    }
    i += ch.length;
  }
  while (k < punti.length) out[k++] = t.length;
  return out;
}
// Una domanda che arriva prima del conto non lo fa tutto adesso: con un testo lungo appena incollato una lettura fermava
// l'app quasi due secondi (#810.30). Un pezzo è un tratto del testo compatto: si conta solo attorno a dove il valore
// compare, con lo stesso margine delle finestre; tutto solo se quei tratti coprono più di metà del testo.
function pezzoVicino(voce, v) {
  const t = voce.testo.replace(/\u0001/g, '\n');
  if (voce.compatto === undefined) voce.compatto = compatto(t);
  const c = voce.compatto;
  const dove = [];
  for (let i = c.indexOf(v); i >= 0; i = c.indexOf(v, i + 1)) dove.push(i);
  if (!dove.length) return false;
  const punti = [...new Set(dove.flatMap((i) => [i, i + v.length - 1]))].sort((a, b) => a - b);
  const pos = new Map(nelTesto(t, punti).map((p, k) => [punti[k], p]));
  const tratti = [];
  for (const i of dove) {
    const da = bordoIndietro(t, Math.max(0, pos.get(i) - MARGINE));
    const a = bordoAvanti(t, Math.min(t.length, pos.get(i + v.length - 1) + 1 + MARGINE));
    const ultimo = tratti[tratti.length - 1];
    if (ultimo && da <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], a);
    else tratti.push([da, a]);
  }
  if (tratti.reduce((s, [da, a]) => s + a - da, 0) > t.length / 2) return pezziDi(voce).has(v);
  for (const [da, a] of tratti) {
    let trovati = [];
    try { trovati = globalThis.SN_GUARDIANO_STATICO.pezziScritti(t.slice(da, a)); } catch (_) {}
    if (trovati.some((x) => compatto(x && x.valore) === v)) return true;
  }
  return false;
}
const MAX_VICINI = 1000;
function copre(voce, x) {
  const v = compatto(x && x.valore);
  if (!v) return false;
  if (voce.pezzi) return voce.pezzi.has(v);
  // I pezzi del testo tolto restano suoi, come nel conto.
  const prima = calcolati.get(voce.chiave);
  if (prima && prima.pezzi.has(v)) return true;
  if (voce.vicini && voce.vicini.has(v)) return voce.vicini.get(v);
  const si = pezzoVicino(voce, v);
  if (voce.pezzi) return si;
  if (!voce.vicini || voce.vicini.size >= MAX_VICINI) voce.vicini = new Map();
  voce.vicini.set(v, si);
  return si;
}

// Dei segreti che l'utente ha immesso resta, fra un avvio e l'altro e quanto i letti, un'impronta col sale di questa
// cartella dati: una bozza o un modulo che il sito gli rimette davanti dopo un riavvio non li fa letti (#810.24). Il sale
// sta nello stesso file: un valore corto si ritrova provando, e la pagina della privacy lo dice (#810.28).
const MAX_SUOI = 20000;
const ATTESA_SUOI_MS = 2000;
// impronta → { at, lotto }: un lotto è un testo contato in una volta, e pieno si toglie dal più grosso (sfoltisciPerLotti).
const suoi = new Map();
const lottiSuoi = new Map();
let ultimoLottoSuo = 0;
function mettiSuo(k, at, lotto) {
  const prima = suoi.get(k);
  if (prima) {
    const chiavi = lottiSuoi.get(prima.lotto);
    if (chiavi) { chiavi.delete(k); if (!chiavi.size) lottiSuoi.delete(prima.lotto); }
    suoi.delete(k);
  }
  suoi.set(k, { at, lotto });
  if (!lottiSuoi.has(lotto)) lottiSuoi.set(lotto, new Set());
  lottiSuoi.get(lotto).add(k);
}
let sale = '';
const daRicordare = new Map();
let ricordoInAttesa = null;
function impronta(v) {
  const crypto = require('node:crypto');
  if (!sale) sale = crypto.randomBytes(16).toString('hex');
  return crypto.createHash('sha256').update(`${sale}\u0000${v}`).digest('hex').slice(0, 32);
}
// Fuori dal giro dei tasti, e a passi di pochi millisecondi: il conto di un documento lungo fermerebbe l'app.
// `subito`: all'uscita e a un riavvio, tutto adesso.
const PASSO_MS = 12;
let contoInCorso = null;
function ricordaSuoi(subito = false) {
  if (ricordoInAttesa) { clearTimeout(ricordoInAttesa); ricordoInAttesa = null; }
  if (subito) {
    if (contoInCorso) { clearImmediate(contoInCorso.giro); contoInCorso = null; }
    const voci = [...daRicordare.values()];
    daRicordare.clear();
    prendiImpronte(voci);
    return;
  }
  if (contoInCorso || !daRicordare.size) return;
  const voci = [...daRicordare.entries()];
  const passi = (function* passi() {
    for (const [, voce] of voci) {
      if (voce.pezzi) continue;
      const conto = preparaConto(voce);
      for (const f of conto.finestre) { yield* contaFinestra(conto, f); yield; if (voce.pezzi) break; }
      if (!voce.pezzi) chiudiConto(voce, conto);
    }
    yield* prendiImpronteAPassi(voci.map(([, voce]) => voce));
  }());
  const stato = { giro: null };
  contoInCorso = stato;
  const giro = () => {
    if (contoInCorso !== stato) return;
    const t0 = Date.now();
    while (Date.now() - t0 < PASSO_MS) {
      if (!passi.next().done) continue;
      contoInCorso = null;
      for (const [chiave, voce] of voci) if (daRicordare.get(chiave) === voce) daRicordare.delete(chiave);
      if (daRicordare.size) ricordaPresto();
      return;
    }
    stato.giro = setImmediate(giro);
  };
  stato.giro = setImmediate(giro);
}
function ricordaPresto() {
  if (ricordoInAttesa) return;
  ricordoInAttesa = setTimeout(ricordaSuoi, ATTESA_SUOI_MS);
  if (typeof ricordoInAttesa.unref === 'function') ricordoInAttesa.unref();
}
// Anche le impronte a passi: le decine di migliaia di pezzi di un registro sono altrettante impronte da calcolare.
function* prendiImpronteAPassi(voci) {
  if (!voci.length) return;
  carica();
  // Un codice letto prima che l'utente lo scrivesse resta letto, anche dopo un riavvio.
  const giaLetti = new Set(letti.tutti().map((y) => compatto(y.valore)));
  const ora = Date.now();
  let cambiato = false;
  let n = 0;
  for (const voce of voci) {
    const lotto = `${ora}.${++ultimoLottoSuo}`;
    for (const v of pezziDi(voce)) {
      if (++n % 1000 === 0) yield;
      if (giaLetti.has(v)) continue;
      const k = impronta(v);
      const prima = suoi.get(k);
      if (prima && ora - prima.at < 24 * 3600 * 1000) continue;
      mettiSuo(k, ora, lotto);
      cambiato = true;
    }
  }
  sfoltisciPerLotti(suoi, lottiSuoi, MAX_SUOI);
  if (cambiato) salvaPresto();
}
const prendiImpronte = (voci) => finoInFondo(prendiImpronteAPassi(voci));

// Un pezzo di un valore suo letto insieme a lui è suo: la carta scritta in quattro caselle che il sito mostra a gruppi
// si legge anche a coppie di gruppi, che non cominciano dove l'utente ha messo un segno. `interi`: i suoi, compatti.
const pezzoDiUnSuo = (x, interi) => { const v = compatto(x && x.valore); return !!v && interi.some((u) => u.includes(v)); };
function dellUtente(x, fonte) {
  if ((!immessi.size && !suoi.size) || !daPagina(fonte)) return false;
  for (const r of immessi.values()) if (copre(r, x)) return true;
  const v = compatto(x && x.valore);
  return !!v && suoi.size > 0 && suoi.has(impronta(v));
}
// `desde`: quando è partito il pezzo che l'utente ha appena immesso. Un codice letto prima resta letto: riscriverlo non
// lo fa diventare suo (giri 5 e 6).
function tieni(chiave, voce, desde = 0) {
  const prima = immessi.get(chiave);
  if (prima && prima.testo === voce.testo) return prima;
  if (prima !== undefined) { immessi.delete(chiave); caratteriImmessi -= prima.testo.length; }
  immessi.set(chiave, voce);
  caratteriImmessi += voce.testo.length;
  while (immessi.size > 1 && (immessi.size > MAX_IMMESSI || caratteriImmessi > MAX_CARATTERI_IMMESSI)) {
    const [k, v] = immessi.entries().next().value;
    immessi.delete(k);
    calcolati.delete(k);
    caratteriImmessi -= v.testo.length;
  }
  // Quello che una lettura ha messo da parte mentre il testo era in viaggio si toglie adesso, coi pezzi letti insieme.
  carica();
  const da = Number.isFinite(desde) ? desde : 0;
  const tolti = new Map();
  letti.togli((v) => {
    if (!daPagina(v.fonte) || (Number(v.at) || 0) < da || !copre(voce, v)) return false;
    if (!tolti.has(v.lotto)) tolti.set(v.lotto, []);
    tolti.get(v.lotto).push(compatto(v.valore));
    return true;
  });
  if (tolti.size) letti.togli((v) => tolti.has(v.lotto) && pezzoDiUnSuo(v, tolti.get(v.lotto)));
  return voce;
}
// `chiave` è l'elemento della pagina: il suo testo cresce mentre l'utente scrive, e sostituisce il precedente.
function immessoDallUtente(chiave, testo, desde) {
  if (!compatto(testo)) return;
  const k = `immesso:${chiave}`;
  const voce = tieni(k, { testo: String(testo), pezzi: null, chiave: k }, Number(desde));
  daRicordare.set(chiave, voce);
  ricordaPresto();
}
// Chi legge una scheda lo chiama prima: quello che l'utente ha appena immesso, fermo nell'attesa del preload, parte e
// arriva qui prima della lettura, che viaggia dopo sullo stesso canale di ogni frame (#2641).
function primaDiLeggere(wc) {
  let frames = [];
  try { frames = (wc && !wc.isDestroyed?.() && wc.mainFrame && wc.mainFrame.framesInSubtree) || []; } catch (_) {}
  for (const f of frames) { try { f.send('filo:immessi-subito'); } catch (_) {} }
}

// Il testo scritto da altri entra in un modello dentro una busta (src/shared/contenutoEsterno.js), da qualunque
// strada arrivi (titoli delle schede, risultati, pagine, comandi): i segreti dentro le buste contano come letti.
// Memoria, stile e conversazioni archiviate no: ci sono le parole dell'utente e le proposte di Filo (una password che
// Filo propone resta sua), e una conversazione porta già con sé quello che aveva letto da fuori.
// La frase di una pagina e quella di contestoDaAzioni sono le stesse: chi ha letto lo stesso testo dice la stessa cosa.
require('../../shared/contestoAzioni.js');
const { FONTI_DI_PAGINA, fonteDallaPagina, hostDi } = globalThis.SN_CONTESTO_AZIONI;
const FONTI_BUSTA = Object.freeze({
  PAGINA_WEB: FONTI_DI_PAGINA.letta,
  COMMENTI_PAGINA: 'da una pagina',
  FINESTRA_GUARDATA: 'da una finestra guardata sullo schermo',
  FINESTRE_APERTE: 'da una finestra guardata sullo schermo',
  CONTROLLI_FINESTRA: "da una finestra di un'altra applicazione",
  DOCUMENTI_TROVATI: 'dai documenti trovati sul disco',
  RICERCA_WEB: 'dai risultati di una ricerca',
  ELEMENTO_PAGINA: 'da una pagina',
  DATI_PAGINA: 'da una pagina',
  TESTO_IN_PAGINA: 'da una pagina',
  OUTLINE_PAGINA: 'da una pagina',
  ISTRUZIONI_SITO: 'da un sito',
  DATI_LINK: 'da un collegamento',
  DOCUMENTO_ESTERNO: 'da un documento',
  ESITO_SERVIZIO: 'da un servizio esterno',
  ESITO_COMANDO: "dall'output di un comando",
  PERCORSI_CONDIVISI: 'da percorsi condivisi da altri',
});
const BUSTA = /<<<([A-Z_]+)>>>\n([\s\S]*?)\n<<<FINE_\1>>>/g;

// Il sito di una pagina imbustata sta nei campi in testa, su una riga sua (imbustaCampi): il corpo, che lo scrive il
// sito, viene dopo una riga vuota e non ne può dichiarare un altro.
function fonteDellaBusta(testo) {
  const url = /^Indirizzo: (https?:\/\/\S+)/m.exec(testo.split('\n\n')[0]);
  return fonteDallaPagina(url ? hostDi(url[1]) : '', FONTI_BUSTA.PAGINA_WEB);
}

function ricordaBuste(valore) {
  const testi = [];
  const giro = (v, n) => {
    if (typeof v === 'string') { if (v.includes('<<<')) testi.push(v); return; }
    if (n > 12 || !v || typeof v !== 'object') return;
    for (const x of Array.isArray(v) ? v : Object.values(v)) giro(x, n + 1);
  };
  giro(valore, 0);
  for (const t of testi) {
    for (const m of t.matchAll(BUSTA)) {
      const fonte = m[1] === 'PAGINA_WEB' ? fonteDellaBusta(m[2]) : FONTI_BUSTA[m[1]];
      if (fonte) ricorda(m[2], fonte);
    }
  }
}

function tutti() { carica(); return letti.tutti(); }
function aggiungi(x, fonte) { carica(); if (dellUtente(x, fonte)) return; letti.aggiungi(x, fonte); }
function aggiungiTutti(lista, fonte) {
  carica();
  if (!(immessi.size || suoi.size) || !Array.isArray(lista)) { letti.aggiungiTutti(lista, fonte); return; }
  const interi = [];
  const altri = [];
  for (const x of lista) {
    if (dellUtente(x, fonte)) interi.push(compatto(x && x.valore));
    else altri.push(x);
  }
  const resto = altri.filter((x) => !pezzoDiUnSuo(x, interi));
  if (lista.saturo) Object.defineProperty(resto, 'saturo', { value: true });
  letti.aggiungiTutti(resto, fonte);
}
// Come a un riavvio: la memoria si svuota e alla prossima lettura torna quello che era salvato.
function svuota() { ricordaSuoi(true); if (inAttesa) salvaOra(); letti.svuota(); suoi.clear(); lottiSuoi.clear(); neiFile.clear(); sale = ''; caricato = false; }
// Per gli unit test, come un avvio nuovo su un deposito finto (null = nessuno).
function usaDeposito(d) {
  if (ricordoInAttesa) { clearTimeout(ricordoInAttesa); ricordoInAttesa = null; }
  if (contoInCorso) { clearImmediate(contoInCorso.giro); contoInCorso = null; }
  deposito = d; caricato = false; letti.svuota(); immessi.clear(); caratteriImmessi = 0;
  suoi.clear(); lottiSuoi.clear(); neiFile.clear(); sale = ''; daRicordare.clear(); calcolati.clear();
}

// Chi cambia la mappa chiama `salvaPresto`.
function tracceNeiFile() { carica(); return neiFile; }

module.exports = {
  ricorda, ricordaBuste, registro, aggiungi, aggiungiTutti, tutti, svuota, usaDeposito, immessoDallUtente, tracceNeiFile, salvaPresto,
  primaDiLeggere, FONTI_BUSTA, GIORNI_RICORDO, depositoSuDisco, portachiaviVero,
};
