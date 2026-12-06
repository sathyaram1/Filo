// Le icone delle voci rimaste senza copia (salvate o archiviate prima del #1273, un link salvato, una scheda chiusa prima
// che l'icona arrivasse): si chiedono senza cookie finché il sito risponde, poi si tengono; mai per una voce nata da una scheda
// col proxy o di un sito con la regola del paese. Un data: URL rimasto diventa una copia. Prove: tests/unit/copieIcone.test.mjs.

'use strict';

const IconaScheda = require('./iconaScheda');
const Copie = require('./copieIcone');
const ProxyTab = require('./proxyTab');

const IN_PARALLELO = 4;
// L'avvio non aspetta le icone: partono dopo, e una voce nuova da completare si unisce al giro dopo qualche secondo.
const ATTESA_AVVIO_MS = 15000;
const ATTESA_NUOVA_MS = 3000;
// Un guasto passeggero non chiude la voce (#1273.2): si riprova sempre più di rado, fino a una volta a settimana, finché il
// sito risponde; un sito morto costa una richiesta a settimana.
const RIPROVA_PRIMA_MS = 10 * 60 * 1000;
const RIPROVA_MAX_MS = 7 * 24 * 60 * 60 * 1000;
const ritardo = (tentativi) => Math.min(RIPROVA_MAX_MS, RIPROVA_PRIMA_MS * 4 ** Math.max(0, tentativi - 1));

const fuoriIncognito = (fn) => { try { return require('../shim/storage').runNormale(fn); } catch (_) { return fn(); } };

// L'indirizzo da chiedere, o '' se il sito ha già detto che non c'è (`iconaAssente`), un guasto aspetta la sua ora
// (`iconaRiprova`), la voce è nata col proxy o non è un sito web. Di una voce di prima, l'icona che la sua pagina dichiarava.
// `iconaMancante` non ferma: fino alla 0.3.0 segnava anche i guasti passeggeri, e quella voce si richiede una volta (#1273.2).
function daChiedere(v, adesso = Date.now()) {
  if (!v || Copie.eLocale(v.favicon) || v.proxy || v.iconaAssente) return '';
  if (Number(v.iconaRiprova) > adesso) return '';
  if (typeof v.faviconDaChiedere === 'string' && /^https?:\/\//i.test(v.faviconDaChiedere)) return v.faviconDaChiedere;
  try {
    const u = new URL(String(v.url || ''));
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.origin}/favicon.ico` : '';
  } catch (_) { return ''; }
}

// Quello che il giro ha letto della voce: se nel frattempo è cambiato, il suo esito non vale più.
const statoIcona = (v) => `${(v && v.favicon) || ''}|${(v && v.faviconDaChiedere) || ''}|${v && v.iconaAssente ? 1 : 0}|${v && v.iconaMancante ? 1 : 0}|${(v && v.iconaTentativi) || 0}`;

// `e`: { a, passeggero, adesso } dal giro. Trovata, la voce tiene la copia; il sito ha risposto che non c'è, non la si chiede
// più (salvo la scheda col proxy, che non la chiede comunque); un guasto passeggero la lascia da chiedere, più tardi.
function esitoIcona(v, { a = '', passeggero = false, adesso = Date.now() } = {}) {
  const via = { faviconDaChiedere: undefined, iconaAssente: undefined, iconaMancante: undefined, iconaTentativi: undefined, iconaRiprova: undefined };
  if (a) return { ...via, favicon: a };
  if (passeggero) {
    const n = (Number(v && v.iconaTentativi) || 0) + 1;
    return { ...via, favicon: '', faviconDaChiedere: (v && v.faviconDaChiedere) || undefined, iconaTentativi: n, iconaRiprova: adesso + ritardo(n) };
  }
  return { ...via, favicon: '', iconaAssente: v && v.proxy ? undefined : true };
}

// La voce con l'esito applicato, senza i campi rimasti vuoti: lo usano tutti i magazzini e chi risalva la voce.
function conEsito(v, e) {
  const out = { ...v };
  for (const [k, x] of Object.entries(esitoIcona(v, e))) { if (x === undefined) delete out[k]; else out[k] = x; }
  return out;
}

function crea({
  iconaPer = IconaScheda.iconaPer,
  sessione = () => require('electron').session.defaultSession,
  inLinea = () => require('electron').net.isOnline(),
  salvate = () => globalThis.SN_SAVED_PAGES,
  archivio = () => globalThis.SN_ARCHIVED_TABS,
  regole = ProxyTab.leggiRegole,
  adesso = () => Date.now(),
  aspetta = (fn, ms) => setTimeout(fn, ms),
  annulla = (t) => clearTimeout(t),
} = {}) {
  let corsa = null;
  let seguente = null;
  let timer = null;
  let scade = 0;

  async function giro() {
    const S = salvate();
    const A = archivio();
    const gruppi = [[S, S ? await S.list() : [], new Map()], [A, A ? await A.list() : [], new Map()]];
    const perIndirizzo = new Map();
    const online = inLinea();
    const ora = adesso();
    // Il primo momento in cui una voce lasciata da chiedere torna buona: lì parte il giro dopo.
    let prossimo = Infinity;
    // Senza le regole dei siti non si sa chi esce solo dal proxy: si convertono i dati, e la rete aspetta il giro dopo.
    let leRegole = null;
    try { leRegole = await regole(); } catch (_) {}
    for (const [, voci, esiti] of gruppi) {
      for (const v of voci) {
        const prima = statoIcona(v);
        if (/^data:/i.test(typeof v.favicon === 'string' ? v.favicon : '')) {
          const a = await Copie.conserva(v.favicon);
          // Un'immagine che il disco non ha scritto resta com'è, e si riprova al giro dopo.
          if (a || !Copie.eImmagine(v.favicon)) esiti.set(v.id, { prima, a });
          continue;
        }
        // Un sito con la regola del paese esce solo dal proxy, da qualunque scheda sia nata la voce; la voce resta com'è,
        // da chiedere se la regola cade.
        if (!v.proxy && (!leRegole || ProxyTab.regolaPer(v.url, leRegole))) continue;
        const attesa = Number(v.iconaRiprova) || 0;
        if (attesa > ora && !v.iconaAssente && !v.proxy) { prossimo = Math.min(prossimo, attesa); continue; }
        const u = daChiedere(v, ora);
        // Un indirizzo di prima di una scheda passata dal proxy non si segue: si toglie, e resta l'icona generica.
        if (!u) { if (v.faviconDaChiedere) esiti.set(v.id, { prima, a: '' }); continue; }
        // Senza rete il tentativo non vale e non conta: resta da fare al prossimo giro.
        if (!online) { prossimo = Math.min(prossimo, ora + RIPROVA_PRIMA_MS); continue; }
        if (!perIndirizzo.has(u)) perIndirizzo.set(u, []);
        perIndirizzo.get(u).push({ esiti, id: v.id, prima, tentativi: Number(v.iconaTentativi) || 0 });
      }
    }
    const coda = [...perIndirizzo.entries()];
    const lavoratore = async () => {
      for (let x = coda.shift(); x; x = coda.shift()) {
        const [u, voci] = x;
        let a = '';
        let passeggero = false;
        try {
          const r = await iconaPer(sessione(), [u], { cookie: false });
          a = r.dato ? await Copie.conserva(r.dato) : '';
          // Scaricata ma non scritta (disco pieno, file bloccato): il sito ha risposto, il guasto è qui.
          passeggero = !a && (!!r.dato || !!r.passeggero);
        } catch (_) { passeggero = true; }
        for (const { esiti, id, prima, tentativi } of voci) {
          esiti.set(id, { prima, a, passeggero, adesso: ora });
          if (passeggero) prossimo = Math.min(prossimo, ora + ritardo(tentativi + 1));
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(IN_PARALLELO, coda.length) }, lavoratore));
    let cambiate = 0;
    for (const [M, , esiti] of gruppi) if (M && esiti.size) cambiate += await M.aggiornaIcone(esiti);
    return { chieste: perIndirizzo.size, cambiate, prossimo };
  }

  // Chi chiede mentre un giro è in corso aspetta il giro dopo, che vede anche le voci arrivate nel frattempo.
  function completa() {
    if (corsa) {
      if (!seguente) seguente = corsa.then(() => { seguente = null; return completa(); });
      return seguente;
    }
    corsa = fuoriIncognito(giro).catch(() => ({ chieste: 0, cambiate: 0, prossimo: Infinity })).finally(() => { corsa = null; });
    corsa.then((r) => { if (r && r.prossimo < Infinity) pianifica(Math.max(1000, r.prossimo - adesso())); });
    return corsa;
  }

  // Tiene il giro più vicino: una voce nuova non aspetta il riprovo di un guasto lontano.
  function pianifica(ms = ATTESA_NUOVA_MS) {
    const quando = adesso() + ms;
    if (timer && scade <= quando) return;
    if (timer) annulla(timer);
    scade = quando;
    timer = aspetta(() => { timer = null; return completa(); }, ms);
    if (timer && timer.unref) timer.unref();
  }

  // All'avvio: prima le icone da completare, poi via i file che nessuna voce nomina più.
  function avvio(ms = ATTESA_AVVIO_MS) {
    setTimeout(() => { completa().then(() => Copie.pulisci()).catch(() => {}); }, ms).unref?.();
  }

  return { completa, pianifica, avvio };
}

module.exports = { crea, daChiedere, statoIcona, esitoIcona, conEsito, RIPROVA_PRIMA_MS, RIPROVA_MAX_MS, ...crea() };
if (process.env.NODE_ENV === 'test') globalThis.__filoIconeVecchie = module.exports;
