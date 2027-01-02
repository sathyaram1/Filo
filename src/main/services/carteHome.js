// La disposizione delle carte della home (#870): la legge e la scrive solo da qui, una mossa alla volta.
// Le mosse sono quelle di src/shared/carteHome.js; chi chiama annuncia il cambio alle pagine di Filo.

function Carte() { return globalThis.SN_CARTE_HOME; }
function chiave() { return globalThis.SN_CONST.STORAGE_KEYS.FILO_CARTE_HOME; }

async function leggi() {
  let raw = null;
  try { raw = (await chrome.storage.local.get(chiave()))[chiave()]; } catch (_) {}
  return Carte().normalizza(raw);
}

// Due mosse quasi insieme (due schede della home, la chat e un trascinamento) leggerebbero la stessa
// disposizione e la seconda cancellerebbe la prima: si mettono in fila.
let coda = Promise.resolve();
async function modifica(mossa) {
  const tutta = !!mossa && (mossa.tipo === 'ripristina' || mossa.tipo === 'riprendi');
  const giro = coda.then(async () => {
    const prima = await leggi();
    const tipo = mossa && mossa.tipo;
    const voci = tutta ? { spente: Carte().vociNelPiu(prima, await vociVisibili()) } : {};
    const spente = CON_LE_SPENTE.includes(tipo) ? { spente: await vociSpente() } : voci;
    const esito = Carte().applica(prima, { ...mossa, ...spente });
    if (esito.cambiato) await chrome.storage.local.set({ [chiave()]: esito.layout });
    if (esito.cambiato && !DA_SOLE.includes(tipo)) ricorda({ layout: { ...prima, ...voci }, carta: mossa.carta });
    if (!esito.errore) contaMossa(mossa);
    // Una mossa che toglie dal «+» la sua carta la rimette in vista, comunque la si chieda.
    const inVista = !tutta && prima.riposti.some((id) => !esito.layout.riposti.includes(id));
    return { ...esito, ...(inVista ? { inVista } : {}), prima: { ...prima, ...voci } };
  });
  coda = giro.catch(() => {});
  const esito = await giro;
  // Fuori dalla fila: accendere una voce passa a sua volta da qui (`mostraVoce`).
  if (esito.spente) {
    const cambi = {};
    for (const id of Carte().ID_SISTEMA) {
      if (esito.prima.spente.includes(id) !== esito.spente.includes(id)) cambi[id] = !esito.spente.includes(id);
    }
    // Chi scrive l'impostazione ricorderebbe ogni voce come un gesto a sé: la mossa è una, e si annulla in un colpo.
    const mosse = pila().slice();
    await require('./impostazioniEffettive').applySettingsUpdate({ homeSistema: cambi });
    pila().splice(0, Infinity, ...mosse);
    esito.layout = await leggi();
  }
  return esito;
}
const vociVisibili = async () => globalThis.SN_SISTEMA.vociVisibili(await globalThis.SN_STORAGE.getSettings());

// Il posto di una voce del computer nascosta dall'utente si vede vuoto: le mosse che guardano i posti lo devono sapere.
const CON_LE_SPENTE = ['sposta', 'aggiungi', 'misura', 'rinnova'];
async function vociSpente() {
  try {
    const visibili = await vociVisibili();
    return Carte().ID_SISTEMA.filter((v) => visibili[v] === false);
  } catch (_) { return []; }
}

// «Annulla» (#4310): la home com'era prima di ogni mossa dell'utente, da qualunque strada sia venuta, finché Filo resta
// aperto. Le mosse che la home fa da sé non ci stanno. Oltre il tetto cade la più vecchia.
const DA_SOLE = ['colloca', 'collegamenti', 'rinnova'];
const TETTO_ANNULLA = 30;
const indietro = { normale: [], incognito: [] };
const pila = () => indietro[require('../shim/storage').inIncognito() ? 'incognito' : 'normale'];
function ricorda(mossa) {
  const p = pila();
  p.push(mossa);
  if (p.length > TETTO_ANNULLA) p.shift();
}
const ultimaMossa = () => pila()[pila().length - 1] || null;
// Una voce del computer si toglie e si rimette con la sua impostazione: la ricorda chi la scrive. Rimettere una voce
// nascosta la porta anche in un posto, ed è un gesto solo: si annulla in un colpo.
function ricordaVoce(voce, mostrata) {
  const ultima = ultimaMossa();
  if (!mostrata && ultima && ultima.carta === voce && !('mostrata' in ultima)) ultima.mostrata = mostrata;
  else ricorda({ carta: voce, mostrata });
}
const ricordaLucchetto = (bloccato) => ricorda({ bloccato });
// Uno alla volta, come le mosse: due Ctrl+Z di fila disferebbero due volte la stessa.
let ritorni = Promise.resolve();
function annulla() {
  const giro = ritorni.then(ritorna);
  ritorni = giro.catch(() => {});
  return giro;
}
async function ritorna() {
  const ultima = ultimaMossa();
  if (!ultima) return { layout: await leggi(), cambiato: false, errore: 'da quando Filo è aperto la home non è cambiata: non c\'è niente da annullare' };
  // Il ritorno passa dalle stesse porte delle mosse, che lo ricorderebbero: un altro «annulla» va alla mossa prima.
  const resto = pila().slice(0, -1);
  try {
    if ('bloccato' in ultima) await require('./pannelliApp').modifica('home', { op: 'blocca', bloccato: ultima.bloccato });
    if ('mostrata' in ultima) await require('./impostazioniEffettive').applySettingsUpdate({ homeSistema: { [ultima.carta]: ultima.mostrata } });
    if (ultima.layout) return await modifica({ tipo: 'riprendi', layout: ultima.layout });
    return { layout: await leggi(), cambiato: true, ...('bloccato' in ultima ? { bloccato: ultima.bloccato } : {}) };
  } finally { pila().splice(0, Infinity, ...resto); }
}

// Alla prima home dopo l'aggiornamento chi non aveva mai toccato la griglia riceve quella nuova (#4310).
async function rinnova() {
  const esito = await modifica({ tipo: 'rinnova' });
  return { ...esito, rinnovata: !!esito.layout.partenza && !esito.prima.partenza };
}

// I collegamenti dell'utente (#2711) sono app della griglia: dopo ogni cambio delle voci, e alla lettura per chi le
// aveva prima che ci stessero. `voci`: quelle di src/main/services/barraSiti.js, se chi chiama le ha già.
async function allineaCollegamenti(voci) {
  const elenco = Array.isArray(voci) ? voci : await require('./barraSiti').leggi();
  return modifica({ tipo: 'collegamenti', ids: elenco.map((v) => Carte().PREFISSO_COLLEGAMENTO + v.id) });
}
// Una voce del computer da mostrare che è finita nel «+» perché la griglia era piena prende il primo posto libero: la sua
// impostazione è già accesa, e da sola non la sposterebbe. Vale per ogni strada che la accende (applySettingsUpdate).
async function mostraVoce(id) {
  const layout = await leggi();
  if (layout.griglia.includes(id) || layout.assenti.includes(id)) return { layout, cambiato: false };
  return modifica({ tipo: 'aggiungi', carta: id });
}
// Il nome di ogni collegamento per id della griglia, per chi descrive la home al modello.
async function nomiCollegamenti() {
  const nomi = {};
  for (const v of await require('./barraSiti').leggi()) nomi[Carte().PREFISSO_COLLEGAMENTO + v.id] = v.nome;
  return nomi;
}
// Le app che una mossa ha lasciato nel «+» (`spinte`), coi nomi che vede l'utente: le dicono la riga della chat e Filo
// (osservazioniPerModello). L'id dice se il nome è dell'utente o di un sito, e va recintato; `mossa` segna l'app che la
// richiesta voleva in vista (`chiesta`), che di sé non può dire «ora è fra le app».
async function nomiSpinte(spinte, chiesta = null) {
  if (!Array.isArray(spinte) || !spinte.length) return {};
  const nomi = await nomiCollegamenti().catch(() => ({}));
  return { finiteNelPiu: spinte.map((id) => ({ id, nome: Carte().titoloDi(id, nomi), ...(id === chiesta ? { mossa: true } : {}) })) };
}

// Per i contatori (#1471): la mossa, e la carta che muove (del catalogo, o il tipo di una carta di sinistra).
function contaMossa(mossa) {
  const K = globalThis.SN_CONTATORI_MAIN;
  const v = K && globalThis.SN_CONTATORI?.cartaDellaMossa(mossa);
  if (!v) return;
  try {
    K.gesto('carta_home', v);
    if (v.mossa === 'ripristina') K.gesto('ripristino', { cosa: 'carte_home' });
  } catch (_) {}
}

// In incognito il segno «già accolto» arriva dal disco per regola dello storage (#1661, #2578).
async function primoIncontro(settings) {
  try {
    const K = globalThis.SN_CONST;
    const onb = await globalThis.SN_FILO_MEMORY.getOnboarding();
    return Carte().primoIncontro(onb, K.whyCannotServe(settings, [K.ACTIONS.FILO_DASHBOARD, K.ACTIONS.FILO_CHAT]));
  } catch (_) { return false; }
}

module.exports = { leggi, modifica, annulla, ricordaVoce, ricordaLucchetto, ultimaMossa, rinnova, mostraVoce, primoIncontro, allineaCollegamenti, nomiCollegamenti, nomiSpinte };
