// I collegamenti dell'utente, app della griglia della home (#1803, #2711): li legge e li scrive solo da qui, una mossa
// alla volta, per i gesti e per la chat. Avvia solo un programma che è già un collegamento, cercato per id: mai un
// percorso arrivato con la richiesta di avvio. Mosse in src/shared/barraSiti.js; regole in tests/unit/barraSiti.test.mjs.

const fs = require('fs');
const path = require('path');

function Barra() { return globalThis.SN_BARRA_SITI; }
function chiave() { return globalThis.SN_CONST.STORAGE_KEYS.FILO_BARRA_SITI; }

async function leggi() {
  let raw = null;
  try { raw = (await chrome.storage.local.get(chiave()))[chiave()]; } catch (_) {}
  return Barra().normalizza(raw);
}

// Un file che un clic sa avviare su questa piattaforma, o il perché no. Un ramo per piattaforma, tutti interi.
function controllaProgramma(percorso, piattaforma = process.platform) {
  const p = String(percorso || '');
  if (!p || !path.isAbsolute(p)) return { errore: 'serve il percorso intero del programma' };
  let st;
  try { st = fs.statSync(p); } catch (_) { return { errore: 'il programma non c\'è più in quel punto del computer' }; }
  const ext = Barra().estensione(p);
  if (piattaforma === 'win32') {
    if (st.isFile() && ['lnk', 'exe', 'url', 'appref-ms'].includes(ext)) return { ok: true };
    return { errore: 'fra le app va un programma o un suo collegamento (.exe, .lnk, .url)' };
  }
  if (piattaforma === 'darwin') {
    if (ext === 'app' && st.isDirectory()) return { ok: true };
    if (st.isFile() && (st.mode & 0o111)) return { ok: true };
    return { errore: 'fra le app va un\'applicazione (.app)' };
  }
  if (st.isFile() && (ext === 'desktop' || (st.mode & 0o111))) return { ok: true };
  return { errore: 'fra le app va un programma, un suo lanciatore (.desktop) o un file eseguibile' };
}

async function iconaDelProgramma(percorso) {
  try {
    const img = await require('electron').app.getFileIcon(percorso, { size: 'normal' });
    return img && !img.isEmpty() ? img.toDataURL() : '';
  } catch (_) { return ''; }
}

// Due mosse quasi insieme (due home, la chat e un trascinamento) leggerebbero la stessa barra e la seconda
// cancellerebbe la prima: si mettono in fila.
let coda = Promise.resolve();
async function modifica(mossa, { piattaforma = process.platform } = {}) {
  const m = mossa && typeof mossa === 'object' ? { ...mossa } : {};
  // Il posto chiesto a parole si controlla prima di aggiungere: rifiutato dopo, lascerebbe il sito altrove.
  const posto = m.tipo === 'aggiungi' ? await postoDetto(m) : {};
  if (posto.errore) return { voci: await leggi(), cambiato: false, errore: posto.errore };
  if (m.tipo === 'aggiungi' && m.percorso) {
    const c = controllaProgramma(m.percorso, piattaforma);
    if (c.errore) return { voci: await leggi(), cambiato: false, errore: c.errore };
    if (!m.icona) m.icona = await iconaDelProgramma(m.percorso);
  }
  const giro = coda.then(async () => {
    const esito = Barra().applica(await leggi(), m);
    if (esito.cambiato) await chrome.storage.local.set({ [chiave()]: esito.voci });
    return esito;
  });
  coda = giro.catch(() => {});
  const esito = await giro;
  // «Mettilo prima di Memorie» detto di uno che c'è già lo porta lì, come trascinandolo.
  if (esito.gia && posto.dove) {
    const s = await spostaNellaGriglia({ voce: esito.voce.id, ...posto.dove });
    return s.cambiato || s.errore ? s : { ...s, gia: true };
  }
  // Le voci stanno nella griglia delle app (#2711): una nuova prende il posto in cui l'ha voluta l'utente (`cella` dal
  // trascinamento, `posto` a parole: la stessa mossa), o il primo libero; una tolta lo lascia. `carte` è la disposizione da
  // annunciare, se è cambiata; `nelPiu` dice che la nuova è finita nel «+» chiuso perché la griglia è piena, `spinte` le
  // app a cui ha preso il posto e che ci sono finite loro: chi le mostra lo deve dire. Uno che c'è già ma sta nel «+» si
  // rimette in vista allo stesso modo: chi lo chiede di nuovo non lo vede.
  const CH = require('./carteHome');
  const id = m.tipo === 'aggiungi' && esito.voce ? globalThis.SN_CARTE_HOME.PREFISSO_COLLEGAMENTO + esito.voce.id : '';
  const daRimettere = !!esito.gia && (await CH.leggi()).riposti.includes(id);
  if (daRimettere || (esito.cambiato && (m.tipo === 'aggiungi' || m.tipo === 'togli'))) {
    const c = await CH.allineaCollegamenti(esito.voci).catch(() => null);
    let ora = c && c.layout;
    let carte = c && c.cambiato ? c.layout : null;
    let spinte = null;
    const dove = Number.isInteger(m.cella) ? { cella: m.cella } : posto.dove;
    if (id && (dove || daRimettere)) {
      const s = await CH.modifica({ tipo: dove ? 'sposta' : 'aggiungi', carta: id, ...dove }).catch(() => null);
      if (s && s.layout) ora = s.layout;
      if (s && s.cambiato) carte = s.layout;
      if (s && s.spinte) ({ spinte } = s);
    }
    const nelPiu = !!(id && ora && ora.riposti.includes(id));
    return {
      ...esito, ...(daRimettere && !nelPiu ? { gia: false, cambiato: true } : {}),
      ...(carte ? { carte } : {}), ...(nelPiu ? { nelPiu } : {}), ...(spinte ? { spinte } : {}),
    };
  }
  return esito;
}

// L'app della griglia nominata come riferimento («prima di Memorie») → id, o null: un nome intero vince su un pezzo di
// nome, e un collegamento dell'utente su un'app di Filo.
function riferimento(voci, nome) {
  const B = Barra();
  const CH = globalThis.SN_CARTE_HOME;
  const id = (v) => v && CH.PREFISSO_COLLEGAMENTO + v.id;
  return id(B.trova(voci, nome, { esatto: true })) || CH.risolvi(nome, { esatto: true })
    || id(B.trova(voci, nome)) || CH.risolviRiferimento(nome);
}

// Il posto che la chat chiede per una voce nuova: `prima` o la cima e il fondo. → { dove? } o { errore }
async function postoDetto(m) {
  const CH = globalThis.SN_CARTE_HOME;
  if (m.prima) {
    const rif = riferimento(await leggi(), m.prima);
    if (rif && CH.vista(await require('./carteHome').leggi()).includes(rif)) return { dove: { prima: rif } };
    const nome = String(m.prima).replace(/\s+/g, ' ').trim().slice(0, 80);
    return { errore: `fra le app in vista non c'è «${nome}», quindi non è stato aggiunto niente: riprova con un'app in vista, o senza dire il posto` };
  }
  const { verso, carta } = CH.leggiVerso(m.verso);
  if (carta) return { errore: CH.rifiutoVerso(m.verso, true) };
  return verso === 'cima' || verso === 'fondo' ? { dove: { verso } } : {};
}

// Lo spostamento di una voce è uno spostamento nella griglia delle app (#2711): `voce` e `prima` si cercano fra le
// voci, poi fra le app della griglia per nome.
async function spostaNellaGriglia(m) {
  const B = Barra();
  const voci = await leggi();
  const v = B.trova(voci, m.voce);
  if (!v) return { voci, cambiato: false, errore: voci.length ? 'fra le app della home non c\'è questo collegamento' : 'non hai ancora collegamenti fra le app della home' };
  const CH = globalThis.SN_CARTE_HOME;
  const id = (x) => CH.PREFISSO_COLLEGAMENTO + x.id;
  // Le parole del verso le capisce la mossa della griglia, la stessa della strada delle carte.
  const verso = String(m.verso || '').trim() || undefined;
  const prima = m.prima ? riferimento(voci.filter((x) => x !== v), m.prima) || m.prima : null;
  const esito = await require('./carteHome').modifica({ tipo: 'sposta', carta: id(v), ...(verso ? { verso } : {}), ...(prima ? { prima } : {}) });
  if (esito.errore) return { voci, cambiato: false, errore: esito.errore };
  return { voci, cambiato: esito.cambiato, voce: v, ...(esito.cambiato ? { carte: esito.layout } : {}), ...(esito.spinte ? { spinte: esito.spinte } : {}) };
}

// L'azione BARRA_SITI della chat: la stessa mossa dei gesti, dallo stesso `modifica`. Torna l'esito per il dispatch
// e, se la barra è cambiata, le voci da annunciare. `invariata` lo dice alla riga e al modello: senza, una mossa che
// lascia la barra com'era si racconta come fatta.
async function daChat(action) {
  const B = Barra();
  const a = action && typeof action === 'object' ? action : {};
  const tipo = B.operazione(a);
  if (!tipo) return { executed: false, kept: false, output: { error: 'operazione sconosciuta' } };
  if (tipo === 'elenca') return { executed: true, kept: false, output: { voci: B.descrivi(await leggi()) } };
  const mossa = B.mossaDaChat(a);
  const esito = tipo === 'sposta' ? await spostaNellaGriglia(mossa) : await modifica(mossa);
  const voci = B.descrivi(esito.voci);
  if (esito.errore) return { executed: false, kept: false, output: { error: esito.errore, voci } };
  const suo = esito.voce ? globalThis.SN_CARTE_HOME.PREFISSO_COLLEGAMENTO + esito.voce.id : null;
  // Di uno che c'era già, che sta nel «+» lo dice la frase del «già» (B.giaCosi).
  const finite = [...(esito.nelPiu && !esito.gia ? [suo] : []), ...(esito.spinte || [])];
  return {
    executed: true,
    kept: true,
    output: {
      voci, ...(esito.voce ? { voce: esito.voce.nome } : {}), ...(esito.gia ? { gia: true } : {}), ...(esito.nelPiu ? { nelPiu: true } : {}),
      ...await require('./carteHome').nomiSpinte(finite, suo), ...(esito.cambiato ? {} : { invariata: true }),
    },
    ...(esito.cambiato && tipo !== 'sposta' ? { cambiate: esito.voci } : {}),
    ...(esito.carte ? { carte: esito.carte } : {}),
  };
}

// `dip` (shell di Electron, spawn, execFile) lo passano solo le prove, per vedere il ramo di un'altra piattaforma.
function lancia(percorso, piattaforma = process.platform, dip = {}) {
  const shell = dip.shell || require('electron').shell;
  const spawn = dip.spawn || require('child_process').spawn;
  const execFile = dip.execFile || require('child_process').execFile;
  const staccato = (cmd, args) => new Promise((resolve) => {
    try {
      const figlio = spawn(cmd, args, { detached: true, stdio: 'ignore', cwd: path.dirname(percorso), windowsHide: false });
      figlio.once('error', (e) => resolve(e && e.message ? e.message : 'non partito'));
      figlio.once('spawn', () => { figlio.unref(); resolve(''); });
    } catch (e) { resolve(e.message); }
  });
  if (piattaforma === 'win32') return shell.openPath(percorso);
  if (piattaforma === 'darwin') {
    if (Barra().estensione(percorso) === 'app') return shell.openPath(percorso);
    return staccato(percorso, []);
  }
  // Linux: un lanciatore .desktop lo avvia gio, che legge Exec come il desktop; un eseguibile parte da sé.
  if (Barra().estensione(percorso) === 'desktop') {
    return new Promise((resolve) => {
      execFile('gio', ['launch', percorso], { timeout: 15000, windowsHide: true }, (err) => {
        if (!err) return resolve('');
        resolve(err.code === 'ENOENT' ? 'manca «gio» per avviare i lanciatori .desktop' : (err.message || 'non partito'));
      });
    });
  }
  return staccato(percorso, []);
}

// Il clic su una voce-programma: il percorso viene dalla barra salvata, l'id dalla pagina.
async function avvia(id, { lanciatore = lancia, piattaforma = process.platform } = {}) {
  const voce = (await leggi()).find((v) => v.id === String(id || ''));
  if (!voce || voce.tipo !== 'app') return { ok: false, error: 'questo collegamento non è un programma' };
  const c = controllaProgramma(voce.percorso, piattaforma);
  if (c.errore) return { ok: false, error: c.errore };
  const e = await lanciatore(voce.percorso, piattaforma);
  const r = e ? { ok: false, error: `${voce.nome} non è partito: ${e}` } : { ok: true, nome: voce.nome };
  // Come ogni file aperto col sistema, l'avvio entra nel filo (#1561).
  try { require('./accaduti').fileAperto({ percorso: voce.percorso }, r, { incognito: require('../shim/storage').inIncognito() }); } catch (_) {}
  return r;
}

module.exports = { leggi, modifica, riferimento, daChat, avvia, controllaProgramma, iconaDelProgramma, lancia };
