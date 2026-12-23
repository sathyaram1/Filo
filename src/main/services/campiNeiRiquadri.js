// I campi segreti che il content script della pagina non vede (#810.7): nei riquadri incorporati di un altro sito
// (la carta di un servizio di pagamento) e dentro i componenti chiusi, che raggiunge solo il protocollo d'ispezione.
// Coordinate della finestra della pagina principale; le regole dei campi stanno in src/shared/campiSegreti.js.

const { riquadroArrivato } = require('./riquadroArrivato');
const { chiediAlFrame } = require('./domandeAiFrame');
const { RE_CON_PRELOAD } = require('../../preload/vie-dei-riquadri.js');

const ATTESA_MS = 1000;
const ATTESA_COMPONENTI_MS = 2500;

function entro(promessa, ms) {
  return Promise.race([Promise.resolve(promessa).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), ms))]);
}

function preambolo() {
  const G = globalThis.SN_GUARDIANO_STATICO;
  return `const luhn = ${G.luhn}; const cartaValida = ${G.cartaValida};
    const etichette = ${JSON.stringify(globalThis.SN_CAMPI_SEGRETI.etichette())};`;
}

function codiceMisura() {
  return `(function () { ${preambolo()}
    try { return (${globalThis.SN_CAMPI_SEGRETI.crea})(window, cartaValida, { etichette }).campiInVista(); } catch (_) { return []; } })()`;
}

// Per il protocollo d'ispezione: `this` è la radice di un componente chiuso.
function codiceMisuraRadice() {
  return `function () { ${preambolo()}
    try { return (${globalThis.SN_CAMPI_SEGRETI.crea})(window, cartaValida, { etichette }).campiInVista(this); } catch (_) { return []; } }`;
}

// Dove un riquadro mostra il suo documento, nel documento che lo ospita: dentro bordo e margine interno. `sx`/`sy`:
// quanto la pagina lo disegna più grande o più piccolo (transform), e le misure di dentro vanno in quella scala.
// `storto`: ruotato, inclinato o capovolto, e una scala non basta a riportarle (#1721, giro 3).
function misuraRiquadro(el) {
  const r = el.getBoundingClientRect();
  const win = el.ownerDocument.defaultView;
  const cs = win.getComputedStyle(el);
  const pl = parseFloat(cs.paddingLeft) || 0, pt = parseFloat(cs.paddingTop) || 0;
  const pr = parseFloat(cs.paddingRight) || 0, pb = parseFloat(cs.paddingBottom) || 0;
  const sx = el.offsetWidth > 0 ? r.width / el.offsetWidth : 1;
  const sy = el.offsetHeight > 0 ? r.height / el.offsetHeight : 1;
  let storto = false;
  for (let n = el; n && n.nodeType === 1 && !storto; n = n.parentElement || (n.getRootNode() && n.getRootNode().host)) {
    const s = win.getComputedStyle(n);
    if ((s.rotate && s.rotate !== 'none') || (s.scale && /-/.test(s.scale))) { storto = true; break; }
    if (!s.transform || s.transform === 'none') continue;
    try {
      const m = new DOMMatrixReadOnly(s.transform);
      storto = !m.is2D || Math.abs(m.b) > 1e-6 || Math.abs(m.c) > 1e-6 || m.a <= 0 || m.d <= 0;
    } catch (_) { storto = true; }
  }
  return { left: r.left + (el.clientLeft + pl) * sx, top: r.top + (el.clientTop + pt) * sy,
    width: (el.clientWidth - pl - pr) * sx, height: (el.clientHeight - pt - pb) * sy, sx, sy, storto };
}

// Il riquadro che contiene `figlio`, misurato nel documento che lo ospita: il genitore riconosce il mittente di
// un messaggio, e il messaggio porta solo un segnale usa e getta.
async function boxNelGenitore(figlio) {
  const genitore = figlio.parent;
  // Un genitore ancora in arrivo perderebbe Filo per uno script: meglio la foto ferma che un riquadro muto.
  if (!riquadroArrivato(genitore)) return null;
  const segnale = `filo-riquadro-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const risposta = genitore.executeJavaScript(`new Promise((ok) => {
    const misura = ${misuraRiquadro};
    const fine = setTimeout(() => { removeEventListener('message', h, true); ok(null); }, ${ATTESA_MS - 100});
    function h(e) {
      if (e.data !== ${JSON.stringify(segnale)}) return;
      e.stopImmediatePropagation();
      for (const el of document.querySelectorAll('iframe, frame')) {
        if (el.contentWindow !== e.source) continue;
        clearTimeout(fine);
        removeEventListener('message', h, true);
        return ok(misura(el));
      }
    }
    addEventListener('message', h, true);
  })`);
  // Gli script di uno stesso riquadro girano in ordine: quando questo risponde, l'ascolto è già acceso.
  if ((await entro(genitore.executeJavaScript('0'), ATTESA_MS)) === null) return null;
  await entro(figlio.executeJavaScript(`parent.postMessage(${JSON.stringify(segnale)}, '*')`), ATTESA_MS);
  return entro(risposta, ATTESA_MS);
}

function interseca(a, b) {
  const left = Math.max(a.left, b.left);
  const top = Math.max(a.top, b.top);
  const right = Math.min(a.left + a.width, b.left + b.width);
  const bottom = Math.min(a.top + a.height, b.top + b.height);
  return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : null;
}

// Dai riquadri annidati alla pagina (`scatole` dal più interno): ogni livello sposta e scala le coordinate e ritaglia
// quello che il riquadro non mostra. Null se un livello non mostra niente.
function componi(scatole) {
  let dx = 0, dy = 0, sx = 1, sy = 1;
  let vista = null;
  for (const box of scatole) {
    const bx = box.sx == null ? 1 : Number(box.sx), by = box.sy == null ? 1 : Number(box.sy);
    const qui = { left: box.left, top: box.top, width: box.width, height: box.height };
    vista = vista ? interseca({ left: box.left + vista.left * bx, top: box.top + vista.top * by,
      width: vista.width * bx, height: vista.height * by }, qui) : qui;
    dx = box.left + dx * bx;
    dy = box.top + dy * by;
    sx *= bx;
    sy *= by;
    if (!vista) return null;
  }
  return { dx, dy, sx, sy, vista };
}

function nellaPagina(campi, posa) {
  const sx = posa.sx == null ? 1 : posa.sx, sy = posa.sy == null ? 1 : posa.sy;
  const out = [];
  for (const c of campi) {
    const spostato = { left: posa.dx + c.left * sx, top: posa.dy + c.top * sy, width: c.width * sx, height: c.height * sy };
    const r = posa.vista ? interseca(spostato, posa.vista) : spostato;
    if (r) out.push({ ...c, ...r });
  }
  return out;
}

// Un riquadro ruotato o capovolto nella catena: i campi di dentro non si sanno mettere al posto giusto.
const storta = (scatole) => scatole.some((b) => b && b.storto);

// ─── I riquadri lasciati in vista (lo screenshot del feedback, #2116.3) ─────────────────────────────────────────────
// Nella foto per un modello un riquadro di un altro sito è grigio, e una misura mancata non scopre niente. Qui sì:
// ognuno deve rispondere, col testo che ripete i valori e coi campi che erano una password prima di mostrarsi.

const ATTESA_IN_VISTA_MS = 2500;

// Nel mondo della pagina, come codiceMisura. I valori di un altro documento si leggono solo se è della stessa origine
// (il numero in un riquadro, l'anteprima in quello accanto); quella della pagina principale la misura già lei.
function codiceMisuraInVista() {
  const S = globalThis.SN_CAMPI_SEGRETI;
  return `(function () { ${preambolo()}
    const crea = ${S.crea}; const rettangoliRipetuti = ${S.rettangoliRipetuti};
    const vicini = [];
    let dellaPagina = false;
    try { dellaPagina = !!window.top.document; } catch (_) {}
    (function giu(w) {
      if (dellaPagina) return;
      for (let i = 0; i < w.length; i++) {
        try { if (w[i] !== window && w[i].document) vicini.push(w[i]); } catch (_) {}
        giu(w[i]);
      }
    })(window.top);
    const altri = [];
    for (const w of vicini) { try { altri.push(...crea(w, cartaValida, { etichette }).valoriSegreti()); } catch (_) {} }
    return (${S.misuraConRipetuti})(window, crea(window, cartaValida, { etichette }), rettangoliRipetuti, altri);
  })()`;
}

const LATI = ['left', 'top', 'width', 'height'];
const rettangoli = (l) => l.every((r) => r && LATI.every((k) => Number.isFinite(r[k])));
const misuraBuona = (r) => !!r && Array.isArray(r.campi) && Array.isArray(r.ripetuti) && rettangoli(r.campi) && rettangoli(r.ripetuti);

// `{ campi, ripetuti, soloFilo? }` di un riquadro, o null se non si sa cosa c'è dentro. Filo ricorda le password rese
// visibili, e vede anche dove gli script della pagina sono vietati (`soloFilo`); lo si sveglia solo quando serve.
async function misuraInVista(webContents, f, codice) {
  let rifiutata = false;
  const r = await entro(f.executeJavaScript(codice).catch(() => { rifiutata = true; return null; }), ATTESA_IN_VISTA_MS);
  const dalSito = misuraBuona(r);
  if (!dalSito && !rifiutata) return null;
  if (dalSito && (!r.compilate || !RE_CON_PRELOAD.test(String(f.url || '')))) return r;
  const m = await chiediAlFrame(webContents, f, { type: globalThis.SN_MSG.MSG.RIQUADRO_SEGRETI }, ATTESA_IN_VISTA_MS);
  if (!misuraBuona(m)) return null;
  return dalSito ? { campi: r.campi.concat(m.campi), ripetuti: r.ripetuti.concat(m.ripetuti) }
    : { campi: m.campi, ripetuti: m.ripetuti, soloFilo: true };
}

// `{ campi, ripetuti, nonCoperti, misurati }`: `nonCoperti` quando un riquadro ha campi segreti ma non si è riusciti a
// ritrovarlo nella pagina, e l'immagine non deve partire. Con `inVista` i riquadri resteranno scoperti: `misurati` dice
// se di ognuno si sa cosa c'è dentro.
async function campiSegretiNeiRiquadri(webContents, { inVista = false } = {}) {
  let riquadri = [];
  let misurati = true;
  // Un riquadro in arrivo non ha ancora campi da coprire.
  try { riquadri = webContents.mainFrame.framesInSubtree.filter((f) => f !== webContents.mainFrame && riquadroArrivato(f)); }
  catch (_) { misurati = false; }
  const campi = [], ripetuti = [];
  if (!riquadri.length) return { campi, ripetuti, nonCoperti: false, misurati };
  const codice = inVista ? codiceMisuraInVista() : codiceMisura();
  let nonCoperti = false;
  await Promise.all(riquadri.map(async (f) => {
    let dentro;
    if (inVista) dentro = await misuraInVista(webContents, f, codice);
    else {
      const lista = await entro(f.executeJavaScript(codice), ATTESA_MS);
      dentro = Array.isArray(lista) ? { campi: lista, ripetuti: [] } : null;
    }
    if (!dentro) { misurati = false; return; }
    if (!dentro.campi.length && !dentro.ripetuti.length) return;
    const scatole = [];
    for (let cur = f; cur.parent; cur = cur.parent) {
      const box = await boxNelGenitore(cur);
      if (!box) {
        // Coi suoi script vietati il riquadro non può farsi ritrovare: torna grigio, e la foto parte.
        if (dentro.soloFilo) misurati = false; else nonCoperti = true;
        return;
      }
      scatole.push(box);
    }
    if (storta(scatole)) { nonCoperti = true; return; }
    const posa = componi(scatole);
    if (!posa) return;
    campi.push(...nellaPagina(dentro.campi, posa));
    ripetuti.push(...nellaPagina(dentro.ripetuti, posa));
  }));
  return { campi, ripetuti, nonCoperti, misurati };
}

// Le radici dei componenti chiusi in un albero di DOM.getDocument(pierce), con la catena dei riquadri dello stesso
// processo che le contengono (dal più esterno); e, per ogni riquadro, la sua catena col riquadro in fondo.
function radiciChiuse(radice) {
  const chiuse = [];
  const riquadri = new Map();
  const pila = [[radice, []]];
  while (pila.length) {
    const [n, catena] = pila.pop();
    if (!n) continue;
    if (n.shadowRootType === 'closed') chiuse.push({ id: n.backendNodeId, catena });
    if (n.nodeType === 1 && n.frameId) riquadri.set(n.frameId, [...catena, n.backendNodeId]);
    for (const f of n.children || []) pila.push([f, catena]);
    for (const f of n.shadowRoots || []) pila.push([f, catena]);
    if (n.contentDocument) pila.push([n.contentDocument, [...catena, n.backendNodeId]]);
  }
  return { chiuse, riquadri };
}

// I nomi dei campi delle regole comuni: la ricerca e il conto degli script non ne tengono una copia loro.
let nomi = null;
function nomiDeiCampi() {
  if (!nomi) nomi = globalThis.SN_CAMPI_SEGRETI.crea({}, () => false).NOMI_DEI_CAMPI;
  return nomi;
}

// L'albero intero di una pagina grande ferma Filo per secondi: si legge solo per un campo segreto compilato in un
// componente chiuso (#810.18). Prima, a costo fisso, i risultati della ricerca del protocollo contro quelli che gli
// script di ogni riquadro sanno contare con le sue regole.
const codiceConta = () => `(function () {
  var nomi = ${JSON.stringify(nomiDeiCampi())}, n = 0;
  function conta(nodo) {
    var t = nodo.nodeType;
    if (t === 3 || t === 4 || t === 8) {
      var d = nodo.data;
      if (d.indexOf('<') < 0) return;
      d = d.toLowerCase();
      for (var i = 0; i < nomi.length; i++) if (d.indexOf('<' + nomi[i] + '>') >= 0) n++;
      return;
    }
    if (t !== 1) return;
    var nome = nodo.nodeName.toLowerCase(), at = nodo.attributes;
    for (var j = 0; j < nomi.length; j++) {
      if (nome === nomi[j]) { n++; continue; }
      for (var k = 0; k < at.length; k++) if (at[k].value.toLowerCase().indexOf('<' + nomi[j] + '>') >= 0) { n++; break; }
    }
  }
  function giro(radice) {
    var w = document.createTreeWalker(radice, 1 | 4 | 8 | 128);
    for (var nodo = w.currentNode; nodo; nodo = w.nextNode()) {
      conta(nodo);
      if (nodo.nodeType === 1 && nodo.shadowRoot) giro(nodo.shadowRoot);
    }
  }
  if (document.documentElement) giro(document.documentElement);
  return n;
})()`;

async function quantiVistiDagliScript(webContents) {
  let cornici = [];
  try { cornici = webContents.mainFrame.framesInSubtree.filter((f) => f === webContents.mainFrame || riquadroArrivato(f)); } catch (_) {}
  const codice = codiceConta();
  const conti = await Promise.all(cornici.map((f) => entro(f.executeJavaScript(codice), ATTESA_MS)));
  return conti.every(Number.isFinite) ? conti.reduce((s, c) => s + c, 0) : null;
}

// Null se la ricerca non risponde: nel dubbio si guardano i componenti chiusi.
async function quantiTrovaLaRicerca(cmd, sid) {
  try {
    await cmd('DOM.getDocument', { depth: 0 }, sid);
    let n = 0;
    for (const nome of nomiDeiCampi()) {
      const { searchId, resultCount } = await cmd('DOM.performSearch', { query: `<${nome}>`, includeUserAgentShadowDOM: false }, sid);
      cmd('DOM.discardSearchResults', { searchId }, sid).catch(() => {});
      n += resultCount;
    }
    return n;
  } catch (_) { return null; }
}

// Una sessione d'ispezione per ogni radice locale dei riquadri: con una in meno, i campi che gli script vedono lì
// compenserebbero un campo chiuso altrove.
function radiciLocali(webContents) {
  try {
    return webContents.mainFrame.framesInSubtree
      .filter((f) => f === webContents.mainFrame || (f.parent && f.parent.processId !== f.processId)).length;
  } catch (_) { return Infinity; }
}

// I conti tornano solo se coincidono esattamente, con la ricerca rifatta dopo gli script: una pagina che toglie un
// campo fra un conto e l'altro farebbe sparire un campo chiuso (#810.18).
async function contiTornano(webContents, cmd, sessioni, prima) {
  if (prima.includes(null) || sessioni.length < radiciLocali(webContents)) return false;
  const visti = await quantiVistiDagliScript(webContents);
  if (visti === null) return false;
  const dopo = await Promise.all(sessioni.map((s) => quantiTrovaLaRicerca(cmd, s.sid)));
  const somma = (l) => l.reduce((a, b) => a + b, 0);
  return !dopo.includes(null) && somma(prima) === visti && somma(dopo) === visti;
}

// Quando i conti non tornano: la strada verso ogni risultato della ricerca passa dai componenti chiusi che lo
// contengono, e il protocollo la manda da sé. Si misurano quei componenti, non i campi uno per uno.
async function chiusiConSegreti(dbg, cmd, sid) {
  const chiuse = new Set();
  const raccogli = (n) => {
    if (!n) return;
    if (n.shadowRootType === 'closed') chiuse.add(n.nodeId);
    for (const f of n.children || []) raccogli(f);
    for (const f of n.shadowRoots || []) raccogli(f);
    raccogli(n.contentDocument);
  };
  const suEvento = (_e, metodo, p, sessione) => {
    if ((sessione || '') !== sid || !p) return;
    if (metodo === 'DOM.setChildNodes') (p.nodes || []).forEach(raccogli);
    else if (metodo === 'DOM.shadowRootPushed') raccogli(p.root);
  };
  const gruppo = 'filo-campi-cerca';
  dbg.on('message', suEvento);
  try {
    await cmd('DOM.getDocument', { depth: 0 }, sid);
    for (const nome of nomiDeiCampi()) {
      const { searchId, resultCount } = await cmd('DOM.performSearch', { query: `<${nome}>`, includeUserAgentShadowDOM: false }, sid);
      try { if (resultCount) await cmd('DOM.getSearchResults', { searchId, fromIndex: 0, toIndex: resultCount }, sid); }
      finally { cmd('DOM.discardSearchResults', { searchId }, sid).catch(() => {}); }
    }
    const radice = codiceMisuraRadice();
    const esiti = await Promise.all([...chiuse].map(async (nodeId) => {
      const { object } = await cmd('DOM.resolveNode', { nodeId, objectGroup: gruppo }, sid);
      const { result } = await cmd('Runtime.callFunctionOn',
        { objectId: object.objectId, functionDeclaration: radice, returnByValue: true }, sid);
      return !(result && Array.isArray(result.value) && !result.value.length);
    }));
    return esiti.some(Boolean);
  } catch (_) {
    return true;
  } finally {
    dbg.removeListener('message', suEvento);
    cmd('Runtime.releaseObjectGroup', { objectGroup: gruppo }, sid).catch(() => {});
  }
}

// Una sessione d'ispezione per ogni processo dei riquadri (sessione '' = la pagina): i riquadri di un altro sito
// vivono in un processo loro, e il loro albero non sta in quello della pagina.
// In fila per pagina: chi trova l'ispettore già attaccato da una misura in corso non deve vederselo staccare sotto.
const inFila = new WeakMap();
function campiSegretiNeiComponentiChiusi(webContents) {
  const ora = (inFila.get(webContents) || Promise.resolve()).then(() => misuraComponentiChiusi(webContents));
  inFila.set(webContents, ora.catch(() => {}));
  return ora;
}

async function misuraComponentiChiusi(webContents) {
  const dbg = webContents.debugger;
  const nostro = !dbg.isAttached();
  if (nostro) { try { dbg.attach('1.3'); } catch (_) { return { campi: [], nonCoperti: false, misurati: false }; } }
  const cmd = (metodo, parametri = {}, sid = '') => (sid ? dbg.sendCommand(metodo, parametri, sid) : dbg.sendCommand(metodo, parametri));
  const sessioni = [{ sid: '', frameId: null }];
  const attese = [];
  const segui = (sid) => cmd('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true }, sid).catch(() => {});
  const suMessaggio = (_e, metodo, p) => {
    if (metodo !== 'Target.attachedToTarget' || !p || !p.targetInfo || p.targetInfo.type !== 'iframe') return;
    sessioni.push({ sid: p.sessionId, frameId: p.targetInfo.targetId });
    attese.push(segui(p.sessionId));
  };
  dbg.on('message', suMessaggio);
  try {
    attese.push(segui(''));
    while (attese.length) await Promise.all(attese.splice(0));
    const trovati = await Promise.all(sessioni.map((s) => quantiTrovaLaRicerca(cmd, s.sid)));
    if (trovati.every((n) => n === 0)) return { campi: [], nonCoperti: false };
    if (await contiTornano(webContents, cmd, sessioni, trovati)) return { campi: [], nonCoperti: false };
    const conCampi = await Promise.all(sessioni.map((s) => chiusiConSegreti(dbg, cmd, s.sid)));
    if (!conCampi.some(Boolean)) return { campi: [], nonCoperti: false };
    const alberi = await Promise.all(sessioni.map(async (s) => {
      try { return { ...s, ...radiciChiuse((await cmd('DOM.getDocument', { depth: -1, pierce: true }, s.sid)).root) }; }
      catch (_) { return { ...s, chiuse: [], riquadri: new Map(), rotto: true }; }
    }));
    const misurati = !alberi.some((a) => a.rotto);
    if (!alberi.some((a) => a.chiuse.length)) return { campi: [], nonCoperti: false, misurati };

    const chiama = async (sid, backendNodeId, funzione) => {
      try {
        const { object } = await cmd('DOM.resolveNode', { backendNodeId, objectGroup: 'filo-campi' }, sid);
        const { result } = await cmd('Runtime.callFunctionOn',
          { objectId: object.objectId, functionDeclaration: funzione, returnByValue: true }, sid);
        return result ? result.value : null;
      } catch (_) { return null; }
    };
    const misura = `function () { return (${misuraRiquadro})(this); }`;
    // Le scatole dal riquadro più interno alla pagina, attraverso i processi; null se un pezzo non si ritrova.
    const scatole = async (albero, catena, giri = 0) => {
      const out = [];
      for (const id of [...catena].reverse()) {
        const box = await chiama(albero.sid, id, misura);
        if (!box) return null;
        out.push(box);
      }
      if (!albero.sid) return out;
      const ospite = giri < 12 && alberi.find((a) => a.riquadri.has(albero.frameId));
      if (!ospite) return null;
      const su = await scatole(ospite, ospite.riquadri.get(albero.frameId), giri + 1);
      return su && out.concat(su);
    };

    const campi = [];
    let nonCoperti = false;
    const radice = codiceMisuraRadice();
    await Promise.all(alberi.flatMap((albero) => albero.chiuse.map(async ({ id, catena }) => {
      const dentro = await chiama(albero.sid, id, radice);
      if (!Array.isArray(dentro) || !dentro.length) return;
      const lista = await scatole(albero, catena);
      if (!lista || storta(lista)) { nonCoperti = true; return; }
      const posa = componi(lista);
      if (posa) campi.push(...nellaPagina(dentro, posa));
    })));
    return { campi, nonCoperti, misurati };
  } finally {
    dbg.removeListener('message', suMessaggio);
    if (nostro) { try { dbg.detach(); } catch (_) {} }
    else {
      await Promise.all(sessioni.map((s) => cmd('Runtime.releaseObjectGroup', { objectGroup: 'filo-campi' }, s.sid).catch(() => {})));
      await cmd('Target.setAutoAttach', { autoAttach: false, waitForDebuggerOnStart: false }).catch(() => {});
      await Promise.all(sessioni.filter((s) => s.sid).map((s) => cmd('Target.detachFromTarget', { sessionId: s.sid }).catch(() => {})));
    }
  }
}

// Le due misure insieme. Senza risposta dal protocollo in tempo la foto parte coperta come prima: le pagine coi
// componenti chiusi sono rare, una foto che non parte mai no.
async function campiSegretiFuoriPagina(webContents, { inVista = false } = {}) {
  const vuoto = { campi: [], ripetuti: [], nonCoperti: false, misurati: false };
  const [riquadri, chiusi] = await Promise.all([
    campiSegretiNeiRiquadri(webContents, { inVista }).catch(() => vuoto),
    entro(campiSegretiNeiComponentiChiusi(webContents), ATTESA_COMPONENTI_MS).then((r) => r || vuoto),
  ]);
  return {
    campi: riquadri.campi.concat(chiusi.campi), ripetuti: riquadri.ripetuti,
    nonCoperti: riquadri.nonCoperti || chiusi.nonCoperti,
    misurati: riquadri.misurati && chiusi.misurati !== false,
  };
}

module.exports = {
  campiSegretiFuoriPagina, campiSegretiNeiRiquadri, campiSegretiNeiComponentiChiusi, codiceMisura, codiceMisuraInVista, radiciChiuse, componi,
  misuraRiquadro, interseca,
};
