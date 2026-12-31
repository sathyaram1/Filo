// La porta delle pagine nelle bolle (#2385): l'archivio delle pagine scritte e quello che una pagina chiede a Filo.
// Non apre né posa le pagine (src/main/pagineNelleBolle.js); le regole pure stanno in src/shared/pagineBolle.js e la
// decisione su ogni azione resta del dispatch (eseguiAzioneFilo), col turno che ha scritto la pagina.

const crypto = require('node:crypto');

const PB = () => globalThis.SN_PAGINE_BOLLE;
const MSG = () => globalThis.SN_MSG.MSG;

// Le pagine scritte in questa sessione, anche in incognito dove l'archivio non scrive su disco; le altre si cercano
// nella loro chat. Oltre il tetto si scordano le più vecchie: l'archivio le ha.
const scritte = new Map();
const SCRITTE_MAX = 500;

function nuova({ html, titolo, stato, chatId = '' }) {
  stato.indirizzi = indirizziVisti(html, stato);
  const p = { id: crypto.randomBytes(16).toString('hex'), titolo, html, stato, chatId };
  scritte.set(p.id, p);
  while (scritte.size > SCRITTE_MAX) scritte.delete(scritte.keys().next().value);
  return p;
}
const daSalvare = (ids) => ids.map((id) => scritte.get(id)).filter(Boolean);

// La pagina come l'ha scritta il turno: mai dalla home, che dice solo quale.
async function trova(id, chatId) {
  if (!PB().idValido(id)) return null;
  if (scritte.has(id)) return scritte.get(id);
  if (typeof chatId !== 'string' || !chatId) return null;
  let c = null;
  try { c = await globalThis.SN_FILO_CHATS.get(chatId); } catch (_) { c = null; }
  for (const m of (c && Array.isArray(c.messages)) ? c.messages : []) {
    const p = m && m.role === 'filo' && Array.isArray(m.pagine) ? m.pagine.find((x) => x && x.id === id) : null;
    if (p) return { ...p, chatId };
  }
  return null;
}

// ── la porta ───────────────────────────────────────────────────────────────
// `vivo` è la pagina aperta (src/main/pagineNelleBolle.js): `pagina`, `host` (la home), `fonti` (quello che ha letto da
// quando è partita), `compito` (le uscite che le restano), `gesti`.

const senzaSegniDelMain = (o) => Object.fromEntries(Object.entries(o && typeof o === 'object' && !Array.isArray(o) ? o : {})
  .filter(([k]) => !k.startsWith('_') && k !== 'type'));

// Lo strumento come lo chiama il modello ("impostazioni", { azione: "estetica", … }) o il tipo del registro.
function azioneDa(tipo, parametri) {
  const T = globalThis.SN_ACTION_TOOLS;
  const L = globalThis.SN_ACTION_LEVELS;
  const p = senzaSegniDelMain(parametri);
  const nome = String(tipo || '').trim();
  const viaStrumento = T && T.AZIONI[nome] && typeof p.azione === 'string' ? T.AZIONI[nome][p.azione] : '';
  if (viaStrumento) {
    const { azione: _a, ...resto } = p;
    return { type: viaStrumento, ...resto };
  }
  const up = nome.toUpperCase();
  return L && L.REGISTRY[up] ? { ...p, type: up } : null;
}

function nonPuo(errore) { return { ok: false, errore }; }

async function contesto(vivo) {
  const host = vivo.host;
  if (!host || host.isDestroyed()) return null;
  return require('../ipc').comeDallaPagina(host);
}

const FRASE_NATA = 'Il valore che uscirebbe non l\'hai scritto tu e non era nella pagina com\'è stata scritta: l\'ha digitato '
  + 'qualcuno nella pagina o l\'ha calcolato il suo codice.';
const FRASE_LETTO = 'Quando ha scritto la pagina Filo aveva letto testi di altri, e quei testi non li conserva: non può '
  + 'controllare se questo valore viene da lì.';
// Quello che il turno aveva letto più quello che la pagina ha letto dalla porta, come il modello l'avrebbe davanti:
// le azioni coi loro esiti e gli indirizzi che ne vengono (regola dell'indirizzo scritto, #553).
function davanti({ pagina: { stato, html }, letti }) {
  const delTurno = Array.isArray(stato.contesto) ? stato.contesto : [];
  const parole = typeof stato.parole === 'string' ? stato.parole : String(stato.richiesta || '');
  const PageRead = require('./pageRead');
  const provenienza = PageRead.contestoChat();
  PageRead.annotaLink(provenienza, parole);
  for (const a of delTurno) PageRead.annotaAzione(provenienza, a);
  for (const u of Array.isArray(stato.indirizzi) ? stato.indirizzi : []) PageRead.annotaLink(provenienza, u);
  // Il codice l'ha scritto il modello: un sito che la pagina legge e che ripete un suo indirizzo non lo rende visto.
  PageRead.annotaAzione(provenienza, { type: 'MOSTRA_PAGINA', html: leggibile(html) });
  for (const a of letti) PageRead.annotaAzione(provenienza, a);
  return { azioni: [...delTurno, ...letti], parole, provenienza };
}
const leggibile = (html) => String(html || '').replace(/&amp;/gi, '&');
function indirizziVisti(html, stato) {
  const PageRead = require('./pageRead');
  const { provenienza } = davanti({ pagina: { stato, html }, letti: [] });
  return [...new Set(PageRead.linkNelTesto(leggibile(html)))].filter((u) => PageRead.verificaIndirizzo(provenienza, u).compare);
}
// Un valore che esce da una pagina riaperta dal disco, dove i testi letti non ci sono più: il freno sui dati letti non
// ha con cosa confrontarlo, e decide l'utente. Restano fuori le sue parole e gli indirizzi già visti.
function nonControllabile(action, valore, { azioni, parole, provenienza }) {
  if (!valore || !azioni.some((a) => a && a.type === PB().SEGNO_TAGLIO.type) || parole.includes(valore)) return false;
  const u = globalThis.SN_ACTION_LEVELS.indirizzoDi(action);
  return !u || !require('./pageRead').verificaIndirizzo(provenienza, u).compare;
}

const LETTE_MAX = 100;
// Come per il turno: una lettura dimenticata lascia il segno di testo di altri, mai una pagina più pulita.
function ricordaLetta(vivo, a) {
  const S = PB().SEGNO_TAGLIO;
  vivo.letti.push(...PB().contestoDelTurno([a]));
  if (vivo.letti.length > LETTE_MAX) vivo.letti = [S, ...vivo.letti.slice(-(LETTE_MAX - 1)).filter((x) => x.type !== S.type)];
}

async function azione(vivo, tipo, parametri) {
  if (!vivo.gesti.consuma()) return nonPuo('Serve un clic nella pagina: un\'azione parte solo da un gesto dell\'utente.');
  const action = azioneDa(tipo, parametri);
  if (!action) return nonPuo('Azione sconosciuta.');
  if (PB().TIPI_ESCLUSI.includes(action.type)) return nonPuo('Questa azione si chiede nella chat, non da una pagina.');
  const ctx = await contesto(vivo);
  if (!ctx) return nonPuo('La chat che contiene la pagina non è più aperta.');
  const { pagina } = vivo;
  const fontiLette = [...pagina.stato.fonti, ...vivo.fonti];
  const richiesta = pagina.stato.richiesta;
  const { azioni, parole, provenienza } = davanti(vivo);
  // Il resto lo giudica il dispatch come per il modello; qui solo la regola dei valori nati nella pagina, che il
  // modello non ha: un valore che esce e non sta né nel codice né nelle parole dell'utente vale scritto dal nulla.
  const L = globalThis.SN_ACTION_LEVELS;
  const esce = L.testoInUscita(action);
  const valore = action.type === 'ESEGUI_COMANDO' ? String(action.comando ?? action.command ?? action.cmd ?? '') : esce;
  const nata = !!esce && PB().nataNellaPagina(valore, { html: pagina.html, richiesta: parole });
  if (nata) action._nonCompare = true;
  const perche = nata ? FRASE_NATA : nonControllabile(action, esce && valore, { azioni, parole, provenienza }) ? FRASE_LETTO : '';
  // Il perimetro delle uscite (#533) è quello del turno che ha scritto la pagina, e dura quanto la pagina aperta.
  const Compiti = require('./perimetroCompiti');
  const compito = await ctx.esegui(() => {
    if (!vivo.compito) vivo.compito = Compiti.dellaPagina(pagina.stato.compito, pagina.titolo);
    return Compiti.aggiorna(vivo.compito, { sender: ctx.sender, contesto: azioni, fontiLette });
  });
  const opzioni = {
    sender: ctx.sender, contesto: azioni, provenienza, fontiLette, compito, parole, richiesta, domanda: '', chatNelFilo: pagina.chatId || '',
    origine: 'chat', chiesta: true, daPagina: true, confermaPerche: nata ? FRASE_NATA : '',
  };
  const { executeFiloAction } = require('./autonomiaFonti');
  let r = await ctx.esegui(() => executeFiloAction({ ...action }, opzioni));
  if (r && r.needsConfirm) {
    const ok = await chiediConferma(vivo, r);
    if (!ok) return { ok: false, rifiutata: true, errore: 'L\'utente ha detto no.' };
    r = await ctx.esegui(() => executeFiloAction({ ...action }, { ...opzioni, confirmed: true }));
  }
  // Quello che entra dalla porta conta come una lettura del modello, per tutta la vita del processo.
  const letta = { ...action, _output: r && r.output };
  const f = L.fonteDi(letta);
  if (f) { segnaLettura(vivo, f); ricordaLetta(vivo, letta); }
  if (!r || !r.executed) {
    const out = r && r.output;
    return nonPuo(String((out && (out.error || out.frase)) || (r && r.error) || 'L\'azione non è partita.'));
  }
  return { ok: true, esito: copiabile(r.output) };
}

function segnaLettura(vivo, f) {
  const voce = { classe: f.classe, campo: f.campo || null, chiave: String(f.chiave || ''), motivo: String(f.motivo || '') };
  if (!vivo.fonti.some((x) => x.chiave === voce.chiave && x.classe === voce.classe)) vivo.fonti.push(voce);
}

const copiabile = (x) => {
  try { return x === undefined ? null : JSON.parse(JSON.stringify(x)); } catch (_) { return null; }
};

// La conferma la mostra la home, fuori dalla pagina, e dice da dove viene la richiesta.
const attese = new Map(); // id → { host, risolvi }
function chiediConferma(vivo, r) {
  const host = vivo.host;
  const id = crypto.randomBytes(8).toString('hex');
  const da = `La richiesta viene dalla pagina «${vivo.pagina.titolo}» nella chat, non da un tuo messaggio.\n\n`;
  return new Promise((risolvi) => {
    const chiudi = (ok) => {
      if (!attese.has(id)) return;
      attese.delete(id);
      try { host.removeListener('destroyed', via); host.removeListener('did-navigate', via); } catch (_) {}
      risolvi(ok === true);
    };
    const via = () => chiudi(false);
    attese.set(id, { host, chiudi });
    try { host.once('destroyed', via); host.once('did-navigate', via); } catch (_) {}
    try {
      require('./impostazioniPerOrigine').spingiAllaScheda(host, {
        type: MSG().PAGINE_BOLLE_CONFERMA, id, pagina: vivo.pagina.id, livello: r.needsConfirm,
        testo: `${da}${r.describe || ''}`, parti: [da, ...(Array.isArray(r.parti) ? r.parti : [])], avviso: r.avviso || '',
      });
    } catch (_) { chiudi(false); }
  });
}
// La risposta vale solo dalla home a cui è stata chiesta.
function rispostaConferma(wc, id, ok) {
  const a = attese.get(String(id || ''));
  if (!a || a.host !== wc) return false;
  a.chiudi(ok === true);
  return true;
}

async function chiedi(vivo, t) {
  if (!vivo.gesti.consuma()) return nonPuo('Serve un clic nella pagina: un messaggio parte solo da un gesto dell\'utente.');
  const c = PB().controllaChiedi(t);
  if (!c.ok) return nonPuo(c.errore);
  const host = vivo.host;
  if (!host || host.isDestroyed()) return nonPuo('La chat che contiene la pagina non è più aperta.');
  require('./impostazioniPerOrigine').spingiAllaScheda(host, {
    type: MSG().PAGINE_BOLLE_CHIEDI, id: vivo.pagina.id, chatId: vivo.pagina.chatId || '', testo: c.testo,
    messaggio: PB().perIlModello(c.testo, vivo.pagina.titolo),
  });
  return { ok: true };
}

const FONTE_SCHEDE = Object.freeze({ classe: 3, campo: 'web', chiave: 'pagina:schede', motivo: 'la pagina ha letto i titoli delle schede aperte, scritti dai siti' });
async function leggi(vivo, cosa) {
  const k = String(cosa || '').trim().toLowerCase();
  if (!PB().LETTURE.includes(k)) return nonPuo(`Si può leggere solo ${PB().LETTURE.join(' o ')}.`);
  const ctx = await contesto(vivo);
  if (!ctx) return nonPuo('La chat che contiene la pagina non è più aperta.');
  if (k === 'tema') {
    let s = {};
    try { s = await ctx.esegui(() => globalThis.SN_STORAGE.getSettings()); } catch (_) {}
    const { resolveTheme } = require('./impostazioniEffettive');
    return { ok: true, esito: { scuro: resolveTheme(s) === 'dark', token: copiabile(s.themeTokens || {}) || {} } };
  }
  const tm = ctx.sender.win && ctx.sender.win._filoTabs;
  const schede = tm ? tm.tabs.filter((t) => !t.isInternal).map((t) => ({ titolo: String(t.title || ''), url: String(t.url || '') })) : [];
  if (schede.length) {
    segnaLettura(vivo, FONTE_SCHEDE);
    const testo = schede.map((s) => `${s.titolo}\n${s.url}`).join('\n');
    ricordaLetta(vivo, { type: 'LEGGI_SCHEDE_PAGINA', _output: { daFuori: [{ testo, fonte: 'dai titoli delle schede aperte' }] } });
  }
  return { ok: true, esito: schede };
}

module.exports = { nuova, daSalvare, trova, azione, chiedi, leggi, rispostaConferma, azioneDa };
