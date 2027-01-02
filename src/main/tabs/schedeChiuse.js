// La pila delle schede chiuse che Ctrl/Cmd+Shift+T riapre, dalla più recente (#1476). Pura, senza Electron: tabs.js
// le consegna le schede che chiude e riapre quello che lei restituisce; finita la pila si scende nell'archivio.
// Sentinella: tests/unit/schedeChiuse.test.mjs.

const { perConservare } = require('./storia');

// Le più vecchie oltre il tetto restano nell'archivio, e la discesa le ritrova nello stesso ordine.
const TETTO = 500;

// Si riaprono le pagine web e i file del computer (#1905: tabs.js le riapre con la loro sessione). Unica regola per
// pila, archivio e REOPEN_ARCHIVED_TAB (#1905.9).
const riapribile = (url) => /^(?:https?:\/\/|file:)/i.test(String(url || ''));

// Una home senza niente dietro né davanti, riaperta, non ridà niente: Chrome fa lo stesso con la sua.
function daRicordare(url, storia) {
  const s = String(url || '');
  if (!s || s === 'about:blank') return false;
  let u = null;
  try { u = new URL(s); } catch (_) { return true; }
  const vuota = u.protocol === 'filo:' && u.hostname === 'newtab' && !u.search;
  return !vuota || !!(storia && (storia.prima.length || storia.dopo.length));
}

// Una voce dell'archivio nella forma della pila, cronologia compresa (#2886.3); il posto nella fila solo per quelle
// chiuse in blocco.
function daArchivio(e) {
  const g = gruppoDi(e);
  const storia = perConservare(e.storia);
  return {
    ...(storia ? { storia } : {}),
    url: e.url,
    scroll: typeof e.scrollPosition === 'number' ? e.scrollPosition : null,
    proxy: e.proxy && e.proxy.country ? { country: e.proxy.country, tier: e.proxy.tier || null } : null,
    colore: e.identityColor || null,
    titolo: typeof e.title === 'string' && !e.titleTagliato ? e.title : '',
    ...(/^data:image\//.test(e.favicon || '') ? { icona: e.favicon } : {}),
    ...(Date.parse(e.audioAt) > 0 ? { audioAt: Date.parse(e.audioAt) } : {}),
    ...(g && g.posto >= 0 ? { indice: g.posto } : {}),
    ...(typeof e.fileBase === 'string' && e.fileBase ? { fileBase: e.fileBase } : {}),
  };
}

// Le schede chiuse con un gesto solo (chiudi tutte, chiudi le altre, il riordino) tornano con una pressione sola, nei
// loro posti (#2376). `id` le tiene insieme, `n` è l'ordine di chiusura, `seq` l'ultima volta davanti: torna davanti
// quella guardata per ultima. Sulla voce della pila e su quella d'archivio, così vale anche dopo un riavvio.
const intero = (v) => (Number.isInteger(v) && v >= 0 ? v : -1);
function gruppoDi(v) {
  const g = v && v.gruppo;
  if (!g || typeof g.id !== 'string' || !g.id || g.id.length > 64) return null;
  return { id: g.id, n: intero(g.n), posto: intero(g.posto), seq: Math.max(0, intero(g.seq)) };
}

// Quella che torna davanti in un gruppo: la guardata per ultima, a pari la chiusa per ultima.
function davantiFra(voci) {
  let scelta = null;
  let seq = -1;
  for (const v of voci) {
    const s = (gruppoDi(v) || { seq: 0 }).seq;
    if (s >= seq) { scelta = v; seq = s; }
  }
  return scelta;
}

// Il segno che una voce d'archivio è tornata, scritto sulla voce stessa: dopo un riavvio la discesa non la ridà
// (#1476.3). Una nuova chiusura fa una voce nuova, senza segno.
const segnoTornata = (adesso = Date.now()) => ({ riapertaAt: new Date(adesso).toISOString() });
const tornataSulDisco = (v) => Date.parse(v && v.riapertaAt) > 0;

// Il posto di una scheda che si chiude, contate solo quelle che restano: una chiusura in blocco ricorda i posti come
// tante chiusure una alla volta, e le riaperture a ritroso rimettono la fila com'era (#1476.4).
function posto(fila, scheda, inUscita) {
  let n = 0;
  for (const t of fila) {
    if (t === scheda) return n;
    if (!inUscita(t)) n += 1;
  }
  return -1;
}

function crea({ tetto = TETTO } = {}) {
  const pila = [];
  // Gli id d'archivio già riaperti, da qualunque porta: la discesa nell'archivio non li ripropone.
  const riaperte = new Set();
  let contate = 0;

  function togliDove(prova) {
    for (let i = pila.length - 1; i >= 0; i--) if (prova(pila[i])) pila.splice(i, 1);
  }

  // `chiave`: la voce per nome, senza aspettare l'id d'archivio (in incognito non arriva mai).
  function ricorda(voce) {
    contate += 1;
    pila.push({ ...voce, n: contate, chiave: `pila-${contate}`, archivio: null, voceArchivio: null, riaperta: false });
    if (pila.length > tetto) pila.splice(0, pila.length - tetto);
    return pila[pila.length - 1];
  }

  // `e` è la voce d'archivio (o il suo id), che `prendi` ridà con la scheda per contarla fra le riaperte. Vero se la
  // scheda è tornata prima della risposta dell'archivio: chi conta la conta adesso. Senza voce l'archivio l'ha
  // rifiutata (le sue pagine erano state tolte dal filo): la pila non la ridà.
  function archiviata(voce, e) {
    if (!voce) return false;
    const id = e && typeof e === 'object' ? e.id : e;
    if (!id) { togliDove((v) => v === voce); return false; }
    voce.archivio = id;
    if (e && typeof e === 'object') voce.voceArchivio = e;
    if (voce.riaperta) riaperte.add(id);
    return voce.riaperta;
  }

  function prendi() {
    const voce = pila.pop() || null;
    if (voce) {
      voce.riaperta = true;
      if (voce.archivio) riaperte.add(voce.archivio);
    }
    return voce;
  }

  // Le voci che `prendiGruppo` darebbe adesso, lasciate dove sono: quella in cima e le sorelle chiuse dallo stesso
  // gesto che le stanno sotto, dalla chiusa per ultima.
  function guardaGruppo() {
    const voci = [];
    for (let i = pila.length - 1; i >= 0; i--) {
      const g = voci.length ? gruppoDi(voci[0]) : null;
      if (voci.length && (!g || (gruppoDi(pila[i]) || {}).id !== g.id)) break;
      voci.push(pila[i]);
    }
    return voci;
  }

  function prendiGruppo() {
    return guardaGruppo().map(() => prendi());
  }

  // Dalla pila lo dice la voce; dall'archivio (il filo della home, un collegamento in chat) il suo id fra le riaperte.
  const eTornata = (voce) => voce.riaperta || (!!voce.archivio && riaperte.has(voce.archivio));

  // La pagina di `voce` è tornata da una strada che non passa da qui (l'indirizzo scritto nella barra) ed è stata
  // richiusa: in pila c'è una chiusura più recente che `stessa(url)` riconosce.
  function richiusaDopo(voce, stessa) {
    return pila.some((v) => v.n > voce.n && stessa(v));
  }

  // Come `prendi`, ma per una voce precisa (il «Riapri» dell'avviso della pulizia): esce dalla pila e conta fra le
  // riaperte. Null se un'altra porta l'ha già riaperta.
  function riprendi(voce) {
    if (!voce || eTornata(voce)) return null;
    togliDove((v) => v === voce);
    voce.riaperta = true;
    if (voce.archivio) riaperte.add(voce.archivio);
    return voce;
  }

  function segnaRiaperta(id) {
    if (!id) return;
    riaperte.add(id);
    togliDove((v) => v.archivio === id);
  }

  // La riapertura segnata non è riuscita: la voce torna fra quelle che l'archivio può ridare.
  function annullaRiaperta(id) {
    if (id) riaperte.delete(id);
  }

  // Schede cancellate dall'archivio: non tornano nemmeno da qui. `null` = l'archivio svuotato tutto.
  function dimentica(ids) {
    if (ids == null) { pila.length = 0; return; }
    const via = new Set(ids);
    togliDove((v) => v.archivio && via.has(v.archivio));
  }

  // La scheda d'archivio chiusa più di recente che non è già stata riaperta e che si può riaprire com'era. Con
  // `suonata` (#1397) solo quelle che hanno suonato, dalla più recente a suonare: una regola sola per le due porte.
  function dallArchivio(voci, { suonata = false } = {}) {
    let scelta = null;
    let quando = -Infinity;
    for (const v of Array.isArray(voci) ? voci : []) {
      if (!v || typeof v.id !== 'string' || riaperte.has(v.id) || tornataSulDisco(v) || v.urlTagliato || !riapribile(v.url)) continue;
      if (suonata && !(Date.parse(v.audioAt) > 0)) continue;
      const t = Date.parse(suonata ? v.audioAt : v.closedAt);
      const c = Number.isFinite(t) ? t : -Infinity;
      if (!scelta || c > quando) { scelta = v; quando = c; }
    }
    return scelta;
  }

  // La scelta di `dallArchivio` con le sorelle chiuse dallo stesso gesto che si possono ancora riaprire, dalla chiusa
  // per ultima: l'ordine di `prendiGruppo`.
  function gruppoDallArchivio(voci, scelta) {
    const g = gruppoDi(scelta);
    if (!scelta || !g) return scelta ? [scelta] : [];
    const sorelle = (Array.isArray(voci) ? voci : []).filter((v) => v === scelta || (v && typeof v.id === 'string'
      && (gruppoDi(v) || {}).id === g.id && !riaperte.has(v.id) && !tornataSulDisco(v) && !v.urlTagliato && riapribile(v.url)));
    return sorelle.sort((a, b) => gruppoDi(b).n - gruppoDi(a).n);
  }

  // La voce che ha suonato per ultima (#1397): «rimettimi la musica» con la scheda già chiusa.
  function ultimaCheSuonava() {
    let scelta = null;
    for (const v of pila) if (!v.riaperta && v.audioAt > 0 && riapribile(v.url) && (!scelta || v.audioAt > scelta.audioAt)) scelta = v;
    return scelta;
  }

  return {
    ricorda, archiviata, prendi, guardaGruppo, prendiGruppo, richiusaDopo, riprendi, segnaRiaperta, annullaRiaperta, dimentica, dallArchivio,
    gruppoDallArchivio, ultimaCheSuonava,
    eRiaperta: (id) => riaperte.has(id),
    get quante() { return pila.length; },
  };
}

module.exports = { crea, daRicordare, daArchivio, posto, segnoTornata, gruppoDi, davantiFra, riapribile, TETTO };
