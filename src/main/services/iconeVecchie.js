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
// Un indirizzo più lungo non è un'icona: la voce chiede quello solito del sito.
const MAX_INDIRIZZO = 4096;
// `iconaAssente` vale ASSENTE quando il sito ha detto «non c'è» anche nella sua home; il `true` della 0.3.1 non l'aveva letta,
// e quella voce si richiede una volta (#1273.11).
const ASSENTE = 2;
// I siti che dicono se a mancare è la connessione: più d'uno, perché anche un sito che rispondeva può morire.
const MAX_CONTROLLI = 3;
// Il loro silenzio scusa i tentativi solo se la rete si è vista da meno di un giorno: senza, anche i controlli possono
// essere morti, e un sito morto si richiederebbe ogni dieci minuti per sempre.
const FIDUCIA_MS = 24 * 60 * 60 * 1000;
// Anche la pagina d'accesso di un Wi-Fi dà un'icona: la ripartenza che non trova risposta lascia aperta l'attesa della rete.
// Le icone ravvicinate (le pagine del portale) fanno una ripartenza sola, e dopo MAX_RIPARTENZE a vuoto l'attesa si chiude:
// con siti e controlli morti ogni pagina aperta richiederebbe i siti morti.
const PAUSA_RIPARTENZE_MS = 10 * 1000;
const MAX_RIPARTENZE = 10;

const fuoriIncognito = (fn) => { try { return require('../shim/storage').runNormale(fn); } catch (_) { return fn(); } };

const indirizzoWeb = (u) => (typeof u === 'string' && u.length <= MAX_INDIRIZZO && /^https?:\/\//i.test(u) ? u : '');
const origine = (u) => { try { const x = new URL(String(u || '')); return /^https?:$/.test(x.protocol) ? x.origin : ''; } catch (_) { return ''; } };

// Il primo indirizzo web che la scheda dichiarava come icona della pagina `url` (#1273.11): la voce che nasce da una scheda
// senza la sua copia lo chiede prima di quello solito. Da una scheda col proxy niente: uscirebbe dalla connessione vera.
function dichiarataDa(tab, url) {
  const d = tab && !tab.proxy ? tab._iconeDichiarate : null;
  if (!d || !Array.isArray(d.lista) || !origine(url) || origine(d.pagina) !== origine(url)) return '';
  return d.lista.find(indirizzoWeb) || '';
}

// Gli indirizzi da chiedere, nell'ordine: quello che la pagina dichiarava, poi quello solito del sito. Vuoto se il sito ha
// già detto che non c'è (`iconaAssente`), un guasto aspetta la sua ora (`iconaRiprova` oltre `adesso`), la voce è nata col
// proxy o non è un sito web. `iconaMancante` non ferma: fino alla 0.3.0 segnava anche i guasti, e la voce si richiede (#1273.2).
const chiusa = (v) => !!v.iconaAssente && v.iconaAssente !== true;
function indirizziDi(v, adesso = Date.now()) {
  if (!v || Copie.eLocale(v.favicon) || v.proxy || chiusa(v)) return [];
  if (Number(v.iconaRiprova) > adesso) return [];
  const sito = origine(v.url);
  return [...new Set([indirizzoWeb(v.faviconDaChiedere), sito && `${sito}/favicon.ico`].filter(Boolean))];
}
const daChiedere = (v, adesso = Date.now()) => indirizziDi(v, adesso)[0] || '';

// Quello che il giro ha letto della voce: se nel frattempo è cambiato, il suo esito non vale più.
const statoIcona = (v) => `${(v && v.favicon) || ''}|${(v && v.faviconDaChiedere) || ''}|${v && v.iconaAssente ? 1 : 0}|${v && v.iconaMancante ? 1 : 0}|${(v && v.iconaTentativi) || 0}`;

// `e`: { a, passeggero, adesso } dal giro, o { dichiarata } da una scheda che la risalva. Trovata, la voce tiene la copia;
// il sito ha risposto che non c'è, non la si chiede più (salvo la scheda col proxy, che non la chiede comunque); un guasto
// passeggero la lascia da chiedere, più tardi; un indirizzo dichiarato nuovo la riapre.
function esitoIcona(v, { a = '', passeggero = false, adesso = Date.now(), dichiarata = '' } = {}) {
  const via = { faviconDaChiedere: undefined, iconaAssente: undefined, iconaMancante: undefined, iconaTentativi: undefined, iconaRiprova: undefined };
  if (a) return { ...via, favicon: a };
  if (dichiarata) return { ...via, favicon: '', faviconDaChiedere: dichiarata };
  if (passeggero) {
    const n = (Number(v && v.iconaTentativi) || 0) + 1;
    return { ...via, favicon: '', faviconDaChiedere: (v && v.faviconDaChiedere) || undefined, iconaTentativi: n, iconaRiprova: adesso + ritardo(n) };
  }
  return { ...via, favicon: '', iconaAssente: v && v.proxy ? undefined : ASSENTE };
}

// La voce con l'esito applicato, senza i campi rimasti vuoti: lo usano tutti i magazzini e chi risalva la voce.
function conEsito(v, e) {
  const out = { ...v };
  for (const [k, x] of Object.entries(esitoIcona(v, e))) { if (x === undefined) delete out[k]; else out[k] = x; }
  return out;
}

async function inParallelo(lista, fn) {
  const coda = [...lista];
  const lavoratore = async () => { for (let x = coda.shift(); x; x = coda.shift()) await fn(x); };
  await Promise.all(Array.from({ length: Math.min(IN_PARALLELO, coda.length) }, lavoratore));
}

function crea({
  iconaPer = IconaScheda.iconaPer,
  dichiarate = IconaScheda.dichiarateDalSito,
  sessione = () => require('electron').session.defaultSession,
  inLinea = () => require('electron').net.isOnline(),
  reteVista = IconaScheda.reteVistaAlle,
  quandoRete = IconaScheda.quandoRete,
  salvate = () => globalThis.SN_SAVED_PAGES,
  archivio = () => globalThis.SN_ARCHIVED_TABS,
  regole = ProxyTab.leggiRegole,
  adesso = () => Date.now(),
  aspetta = (fn, ms) => setTimeout(fn, ms),
  annulla = (t) => clearTimeout(t),
} = {}) {
  let corsa = null;
  let seguente = null;
  let forzaSeguente = [];
  let timer = null;
  let scade = 0;
  const nato = adesso();
  // Le finestre `[da, a)` sono i momenti in cui un guasto va richiesto fuori dalla sua ora: prima dell'avvio, o durante giri
  // senza risposta. Un guasto visto adesso non si richiede due volte.
  const fallitaAlle = (v) => Number(v.iconaRiprova) - ritardo(Number(v.iconaTentativi) || 1);
  const forzata = (v, finestre) => finestre.some(([da, a]) => fallitaAlle(v) >= da && fallitaAlle(v) < a);
  const finestreDi = (forza) => (forza === true ? [[-Infinity, nato]] : Array.isArray(forza) ? forza : []);
  // Da quando i giri non hanno avuto risposta, e le finestre che dovevano forzare (#1273.12): ripartono alla prima rete vista.
  let silenzio = null;
  let staccaRete = null;
  let ripartenze = 0;
  let ultimaRipartenza = -Infinity;
  let rinvio = null;

  const chiudiAttesa = () => {
    silenzio = null;
    if (staccaRete) { staccaRete(); staccaRete = null; }
    if (rinvio) { annulla(rinvio); rinvio = null; }
  };
  // `risposta`: un sito del giro ha risposto davvero; senza, è l'icona di una scheda, che può essere quella del portale.
  function reteTornata({ risposta = false } = {}) {
    if (risposta) ripartenze = 0;
    if (!silenzio) return;
    if (risposta) { /* la rete c'è davvero: si riparte subito */ }
    else if (ripartenze >= MAX_RIPARTENZE) { ripartenze = 0; chiudiAttesa(); return; }
    else {
      const fra = ultimaRipartenza + PAUSA_RIPARTENZE_MS - adesso();
      if (fra > 0) {
        if (!rinvio) { rinvio = aspetta(() => { rinvio = null; reteTornata(); }, fra); rinvio?.unref?.(); }
        return;
      }
      ripartenze += 1;
      ultimaRipartenza = adesso();
    }
    // Fino a questo istante compreso: con l'orologio fermo delle prove il giro e il ritorno cadono nello stesso millisecondo.
    const finestre = [...silenzio.finestre, [silenzio.da, adesso() + 1]];
    chiudiAttesa();
    completa({ forza: finestre }).catch(() => {});
  }
  // Una rete che va e viene non allunga l'elenco: le finestre che si toccano diventano una.
  const unisci = (finestre) => [...finestre].sort((x, y) => x[0] - y[0]).reduce((out, [da, a]) => {
    const ultima = out[out.length - 1];
    if (ultima && da <= ultima[1]) ultima[1] = Math.max(ultima[1], a); else out.push([da, a]);
    return out;
  }, []);
  function attendiRete(da, finestre) {
    if (!silenzio) silenzio = { da, finestre: [] };
    silenzio.finestre = unisci([...silenzio.finestre, ...finestre]);
    if (!staccaRete) staccaRete = quandoRete(() => reteTornata());
  }

  // `forza`: le voci che un guasto delle finestre rimanda si chiedono, una volta; se il guasto c'è ancora restano come erano.
  async function giro({ forza = [] } = {}) {
    const S = salvate();
    const A = archivio();
    const gruppi = [[S, S ? await S.list() : [], new Map()], [A, A ? await A.list() : [], new Map()]];
    const perChiave = new Map();
    const online = inLinea();
    const ora = adesso();
    // Il primo momento in cui una voce lasciata da chiedere torna buona: lì parte il giro dopo.
    let prossimo = Infinity;
    let saltate = 0;
    // Siti che hanno già risposto (con l'icona, o dicendo che non c'è): se nessun altro risponde, dicono se a mancare è la
    // connessione di chi usa Filo. Prima quelli con l'icona.
    const controlli = { copia: new Set(), assente: new Set() };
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
        const tipo = Copie.eCopia(v.favicon) ? 'copia' : chiusa(v) ? 'assente' : '';
        if (tipo && !v.proxy && origine(v.url) && controlli[tipo].size < MAX_CONTROLLI) controlli[tipo].add(`${origine(v.url)}/favicon.ico`);
        const attesa = Number(v.iconaRiprova) || 0;
        const inAttesa = attesa > ora && !v.iconaAssente && !v.proxy;
        if (inAttesa && !forzata(v, forza)) { prossimo = Math.min(prossimo, attesa); continue; }
        const lista = indirizziDi(v, inAttesa ? Infinity : ora);
        // Un indirizzo di prima di una scheda passata dal proxy non si segue: si toglie, e resta l'icona generica.
        if (!lista.length) { if (v.faviconDaChiedere) esiti.set(v.id, { prima, a: '' }); continue; }
        // Senza rete il tentativo non vale e non conta: resta da fare al prossimo giro.
        if (!online) { saltate += 1; prossimo = Math.min(prossimo, inAttesa ? attesa : ora + RIPROVA_PRIMA_MS); continue; }
        const pagina = origine(v.url) ? `${origine(v.url)}/` : '';
        const chiave = JSON.stringify([lista, pagina]);
        if (!perChiave.has(chiave)) perChiave.set(chiave, { lista, pagina, voci: [] });
        perChiave.get(chiave).voci.push({ esiti, id: v.id, prima, tentativi: Number(v.iconaTentativi) || 0, inAttesa: inAttesa ? attesa : 0 });
      }
    }
    const ses = sessione();
    const chiedi = async (lista) => { try { return await iconaPer(ses, lista, { cookie: false, sonda: true }); } catch (_) { return { passeggero: true }; } };
    const richieste = [...perChiave.values()];
    await inParallelo(richieste, async (g) => { g.r = await chiedi(g.lista); });
    // Se nessun sito ha risposto e nemmeno uno che rispondeva risponde, il guasto è della connessione (un Wi-Fi che non porta
    // fuori, un portale): i tentativi non contano, e la pagina del sito non si legge, perché sarebbe quella del portale.
    let reteViva = richieste.some((g) => g.r.dato || !g.r.passeggero);
    if (!reteViva && richieste.length) {
      const vista = Number(reteVista()) || 0;
      const lista = [...new Set([...controlli.copia, ...controlli.assente])].slice(0, MAX_CONTROLLI);
      const eta = adesso() - vista;
      if (lista.length && vista && eta <= FIDUCIA_MS) {
        reteViva = false;
        for (const c of lista) if (!(await chiedi([c])).passeggero) { reteViva = true; break; }
      }
      // Senza controlli, o senza aver visto la rete da un giorno, non si sa: il guasto conta. Conta anche quando i controlli
      // tacciono subito dopo l'icona di una scheda: o sono morti, o quell'icona era del portale, e l'attesa della rete resta.
      if (!reteViva && (!lista.length || !vista || eta > FIDUCIA_MS || eta < RIPROVA_PRIMA_MS)) reteViva = null;
    }

    // Il sito che non tiene l'icona all'indirizzo chiesto dice nella sua home dove la tiene (#1273.11): una lettura per sito.
    const perPagina = new Map();
    const dallaPagina = (g) => {
      if (!perPagina.has(g.pagina)) {
        perPagina.set(g.pagina, (async () => {
          const d = await dichiarate(ses, g.pagina);
          const nuove = (d.candidati || []).filter((u) => u !== `${g.pagina}favicon.ico`);
          const r = nuove.length ? await chiedi(nuove) : {};
          return { dato: r.dato || '', passeggero: !!d.passeggero || !!r.passeggero };
        })().catch(() => ({ dato: '', passeggero: true })));
      }
      return perPagina.get(g.pagina);
    };
    await inParallelo(richieste, async (g) => {
      let { dato = '', passeggero = false } = g.r;
      if (!dato && g.pagina && reteViva) {
        const p = await dallaPagina(g);
        dato = p.dato;
        passeggero = passeggero || p.passeggero;
      }
      const a = dato ? await Copie.conserva(dato) : '';
      // Scaricata ma non scritta (disco pieno, file bloccato): il sito ha risposto, il guasto è qui.
      passeggero = !a && (!!dato || passeggero);
      for (const { esiti, id, prima, tentativi, inAttesa } of g.voci) {
        if (!passeggero) { esiti.set(id, { prima, a, adesso: ora }); continue; }
        // Chiesta fuori dalla sua ora, o col guasto della connessione: la voce resta com'era, e si riprova presto.
        if (inAttesa) { prossimo = Math.min(prossimo, inAttesa); continue; }
        if (reteViva === false) { prossimo = Math.min(prossimo, ora + RIPROVA_PRIMA_MS); continue; }
        esiti.set(id, { prima, a: '', passeggero: true, adesso: ora });
        prossimo = Math.min(prossimo, ora + ritardo(tentativi + 1));
      }
    });
    let cambiate = 0;
    for (const [M, , esiti] of gruppi) if (M && esiti.size) cambiate += await M.aggiornaIcone(esiti);
    // Senza risposta non si sa se i siti sono morti o manca la rete (Filo aperto su un portale, il risveglio dopo giorni):
    // le voci rimandate e quelle da forzare ripartono una volta, alla prima rete vista.
    if ((richieste.length || saltate) && reteViva !== true) attendiRete(ora, forza);
    else if (reteViva === true) reteTornata({ risposta: true });
    return { chieste: perChiave.size, cambiate, prossimo };
  }

  // Chi chiede mentre un giro è in corso aspetta il giro dopo, che vede anche le voci arrivate nel frattempo.
  function completa({ forza = false } = {}) {
    const finestre = finestreDi(forza);
    if (corsa) {
      forzaSeguente.push(...finestre);
      if (!seguente) seguente = corsa.then(() => { const f = forzaSeguente; forzaSeguente = []; seguente = null; return completa({ forza: f }); });
      return seguente;
    }
    corsa = fuoriIncognito(() => giro({ forza: finestre })).catch(() => ({ chieste: 0, cambiate: 0, prossimo: Infinity })).finally(() => { corsa = null; });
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

  // All'avvio: prima le icone da completare, anche quelle che un guasto rimandava (era magari la connessione, che adesso
  // va), poi via i file che nessuna voce nomina più.
  function avvio(ms = ATTESA_AVVIO_MS) {
    aspetta(() => completa({ forza: true }).then(() => Copie.pulisci()).catch(() => {}), ms)?.unref?.();
  }

  return { completa, pianifica, avvio };
}

module.exports = {
  crea, daChiedere, indirizziDi, dichiarataDa, indirizzoWeb, statoIcona, esitoIcona, conEsito,
  RIPROVA_PRIMA_MS, RIPROVA_MAX_MS, ASSENTE, ...crea(),
};
if (process.env.NODE_ENV === 'test') globalThis.__filoIconeVecchie = module.exports;
