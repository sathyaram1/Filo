// L'app di messaggi osservata chat per chat (#2984): lo scatto della pagina, la chat aperta che cambia, i messaggi delle
// chat non aperte (dall'anteprima, o aprendo la chat e tornando a quella di prima). La chiama solo osservaScheda.js;
// la logica pura sta in src/shared/osservaChat.js, le prove in tests/osserva-chat.spec.mjs.

'use strict';

const OC = () => globalThis.SN_OSSERVA_CHAT;
// Lo stesso mondo isolato del contatore dei cambi: la pagina non vede lo script.
const MONDO = 2876;
const APRI_MS = 3000;
const PASSO_MS = 120;
// Chi sta scrivendo nella scheda in vista non si vede cambiare la chat sotto le dita: la lettura aspetta.
const TASTI_MS = 5000;

async function esegui(wc, cmd) {
  let timer = null;
  const tace = new Promise((ok) => { timer = setTimeout(() => ok(null), 3000); });
  try {
    return await Promise.race([wc.executeJavaScriptInIsolatedWorld(MONDO, [{ code: OC().codice(cmd) }]), tace]);
  } catch (_) { return null; } finally { clearTimeout(timer); }
}

const scatto = (wc) => esegui(wc, { fai: 'leggi' });

// La scelta chiesta all'accensione diventa quella vera sul primo scatto: «solo questa chat» è la chat aperta adesso,
// i nomi a parole diventano quelli dell'elenco.
function sceltaIniziale(chiesta, s) {
  const nomi = (s.elenco || []).map((r) => r.nome);
  if (chiesta && chiesta.tutte === true) return { tutte: true, chat: [] };
  if (chiesta && Array.isArray(chiesta.chat) && chiesta.chat.length) return OC().scelta({ chat: OC().risolvi(chiesta.chat, nomi) });
  return OC().scelta({ chat: s.aperta ? [s.aperta] : [] });
}

function avvia(st, s) {
  st.app = {
    profilo: s.profilo, nome: s.app, aperta: s.aperta,
    elenco: OC().novitaDallElenco(null, s.elenco).memoria,
    scelta: sceltaIniziale(st.sceltaChiesta, s),
  };
}

// true se la chat aperta non è più quella di prima: la sua conversazione diventa la base nuova, e l'osservazione resta
// sulle chat scelte. Senza una chat scelta, la prima che l'utente apre diventa quella osservata.
function cambioDiChat(st, s) {
  if (!st.app || !s || OC().norma(s.aperta) === OC().norma(st.app.aperta)) return false;
  st.app.aperta = s.aperta;
  if (!st.app.scelta.tutte && !st.app.scelta.chat.length && s.aperta) st.app.scelta = OC().scelta({ chat: [s.aperta] });
  return true;
}

async function attendiAperta(wc, nome) {
  const fine = Date.now() + APRI_MS;
  while (Date.now() < fine) {
    const s = await scatto(wc);
    if (s && OC().norma(s.aperta) === OC().norma(nome)) return s;
    await new Promise((ok) => setTimeout(ok, PASSO_MS));
  }
  return null;
}

// Apre la chat, ne legge gli ultimi messaggi e torna alla chat che era aperta (o a nessuna).
async function leggiAprendo(st, wc, n, prima) {
  if (!(await esegui(wc, { fai: 'apri', id: st.app.profilo, nome: n.nome }))) return null;
  const s = await attendiAperta(wc, n.nome);
  const msgs = s ? OC().ultimi(s.messaggi, n.nuovi, { daContatore: n.daContatore }) : [];
  if (prima) {
    await esegui(wc, { fai: 'apri', id: st.app.profilo, nome: prima });
    await attendiAperta(wc, prima);
  } else await esegui(wc, { fai: 'chiudi', id: st.app.profilo });
  if (!msgs.length) return null;
  return { righe: msgs.map(OC().riga), chat: n.nome, da: msgs.map((m) => (m.mio ? 'Tu' : m.chi)) };
}

// I messaggi arrivati nelle chat ammesse che non sono aperte. `disturba()`: l'utente sta scrivendo nella scheda in
// vista, e una chat da aprire aspetta il giro dopo (`rinviati`).
async function dallElenco(st, wc, s, { disturba = () => false } = {}) {
  const vecchia = st.app.elenco;
  const { novita, memoria } = OC().novitaDallElenco(vecchia, s.elenco, { aperta: s.aperta, scelta: st.app.scelta });
  st.app.elenco = memoria;
  const messaggi = [];
  let rinviati = false;
  for (const n of novita) {
    if (OC().bastaLAnteprima(n)) {
      messaggi.push({ righe: [n.anteprima], chat: n.nome, da: [OC().autoreAnteprima(n.anteprima, n.nome)] });
      continue;
    }
    if (disturba()) {
      if (vecchia.has(n.chiave)) memoria.set(n.chiave, vecchia.get(n.chiave)); else memoria.delete(n.chiave);
      rinviati = true;
      continue;
    }
    const letti = await leggiAprendo(st, wc, n, s.aperta);
    if (letti) messaggi.push(letti);
    else if (n.anteprima) messaggi.push({ righe: [n.anteprima], chat: n.nome, da: [OC().autoreAnteprima(n.anteprima, n.nome)] });
  }
  return { messaggi, rinviati };
}

// Cambia le chat osservate: { modo: 'aperta' | 'tutte' } o { aggiungi | togli: nome } o { chat: [...], tutte }.
function cambiaScelta(st, op) {
  if (!st.app) {
    st.sceltaChiesta = op && (op.chat || op.tutte) ? OC().scelta(op) : op && op.modo === 'tutte' ? { tutte: true, chat: [] } : st.sceltaChiesta;
    return;
  }
  if (op && (Array.isArray(op.chat) || op.tutte === true)) {
    const nomi = [...st.app.elenco.keys()];
    const veri = [...(st.scatto && st.scatto.elenco ? st.scatto.elenco.map((r) => r.nome) : [])];
    st.app.scelta = op.tutte === true ? { tutte: true, chat: [] } : OC().scelta({ chat: OC().risolvi(op.chat, veri.length ? veri : nomi) });
    return;
  }
  st.app.scelta = OC().cambia(st.app.scelta, { ...op, aperta: st.app.aperta });
}

const descrizione = (st) => (st.app ? OC().descrivi(st.app.scelta) : '');

module.exports = { MONDO, TASTI_MS, scatto, avvia, cambioDiChat, dallElenco, cambiaScelta, descrizione };
