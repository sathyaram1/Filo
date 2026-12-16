// Il compito che agisce fuori da Filo (#782): i suoi passi, il tetto di 40, lo stop e la striscia che lo mostra. Solo in
// memoria: niente va su disco né nella memoria di Filo. Lo stop non disfa niente: dice a che passo è arrivato.
// Prove: tests/unit/lavoroFuori.test.mjs, tests/striscia-lavoro.spec.mjs.
'use strict';

const TETTO_PASSI = 40;
// Dopo l'ultimo turno la striscia aspetta un poco: il seguito dopo un OK riparte subito e non la fa lampeggiare.
const GRAZIA_MS = 4000;
const FERMATO_MS = 3000;
// I registri dei compiti finiti restano per «Cosa ho fatto» finché Filo è aperto: pochi KB, oltre escono i più vecchi.
const TETTO_REGISTRI = 50;

let vista = null;
const vistaDi = () => vista || require('../../strisciaLavoro');

const compiti = new Map(); // chiave della chat → compito vivo
const registri = new Map(); // id → compito, anche finito
let numero = 0;
let mostrato = null;
let timerNascondi = null;

// La posizione può tornare da una pagina con la conferma: vale solo se sono quattro numeri.
function rettangolo(p) {
  if (!p || typeof p !== 'object') return null;
  const n = [p.x, p.y, p.w, p.h].map(Number);
  return n.every(Number.isFinite) && n[2] > 0 && n[3] > 0 ? { x: n[0], y: n[1], w: n[2], h: n[3] } : null;
}

function chiaveDi({ chatId, chatNelFilo, sender } = {}) {
  const c = String(chatId || chatNelFilo || '');
  if (c) return `chat:${c}`;
  const wc = sender && sender.wc;
  return wc && wc.id != null ? `wc:${wc.id}` : 'senza';
}

function nuovo(chiave) {
  numero += 1;
  const c = { id: `fuori${Date.now().toString(36)}${numero}`, chiave, passi: [], tetto: TETTO_PASSI, fermato: false, chiuso: false, turni: new Set(), gesti: 0, posizione: null, inCorso: null };
  compiti.set(chiave, c);
  registri.set(c.id, c);
  while (registri.size > TETTO_REGISTRI) registri.delete(registri.keys().next().value);
  return c;
}

const attivo = (c) => !!c && !c.chiuso && !c.fermato && (c.gesti > 0 || (c.passi.length > 0 && c.turni.size > 0));

function chiudi(c) {
  if (!c || c.chiuso) return;
  c.chiuso = true;
  if (compiti.get(c.chiave) === c) compiti.delete(c.chiave);
  aggiorna();
}

/** Un turno della chat comincia. `nuovo`: un messaggio dell'utente apre un compito nuovo; un seguito (dopo un OK, Continua,
 *  Riprendi) continua quello di prima e lo riprende se era fermato. `ferma` interrompe il turno come il quadrato (#578). */
function turno(chiave, { nuovo: daCapo = false, ferma = () => {} } = {}) {
  let c = compiti.get(chiave) || null;
  if (daCapo && c) { chiudi(c); c = null; }
  if (c) c.fermato = false;
  const h = { chiave, ferma, passiPrima: c ? c.passi.length : 0, compito: c, finito: false };
  if (c) c.turni.add(h);
  h.alTetto = () => { const x = compiti.get(chiave); return !!x && x.passi.length >= x.tetto && !x.fermato; };
  h.esito = () => esitoPer(h);
  h.passiFatti = () => { const x = compiti.get(chiave); return x ? x.passi.length : 0; };
  h.fine = () => {
    if (h.finito) return;
    h.finito = true;
    const x = h.compito;
    if (x) x.turni.delete(h);
    aggiorna();
  };
  if (c) aggiorna();
  return h;
}

// Il turno che fa il primo passo entra nel compito appena nato: lo stop della striscia lo deve poter fermare.
function aggancia(c) {
  for (const h of turniSenzaCompito) {
    if (!h.finito && h.chiave === c.chiave && !h.compito) { h.compito = c; c.turni.add(h); }
  }
}
const turniSenzaCompito = new Set();

/** Quello che la chat mostra a fine turno, se il compito ha fatto passi: anche quelli partiti da un OK fra due turni. */
function esitoPer(h) {
  const c = h.compito;
  if (!c || !c.passi.length) return null;
  const ultimo = c.passi[c.passi.length - 1];
  return {
    compito: c.id, passi: c.passi.length, fermato: c.fermato, alTetto: c.passi.length >= c.tetto,
    ultima: ultimo ? ultimo.testo : '', registro: c.passi.map((p) => ({ ...p })),
  };
}

/** Il gesto può partire? → { ok:true } | { fermato:true } | { tetto:n }. */
function puoPartire(chiave) {
  const c = compiti.get(chiave);
  if (!c) return { ok: true };
  if (c.fermato) return { fermato: true, passo: c.passi.length };
  if (c.passi.length >= c.tetto) return { tetto: c.tetto };
  return { ok: true };
}

/** Un gesto parte: la striscia compare (o resta) e si sposta via dalla finestra toccata. */
function inizia(chiave, { posizione = null, testo = '', applicazione = '' } = {}) {
  const c = compiti.get(chiave) || nuovo(chiave);
  aggancia(c);
  c.gesti += 1;
  const p = rettangolo(posizione);
  if (p) c.posizione = p;
  c.inCorso = { testo: String(testo || '').slice(0, 300), applicazione: String(applicazione || '').slice(0, 200) };
  aggiorna();
  let finito = false;
  return (riga) => {
    if (finito) return;
    finito = true;
    c.gesti = Math.max(0, c.gesti - 1);
    if (!c.gesti) c.inCorso = null;
    if (riga && riga.testo) {
      c.passi.push({ numero: c.passi.length + 1, testo: String(riga.testo).slice(0, 300), applicazione: String(riga.applicazione || '').slice(0, 200), ora: riga.ora || Date.now(), riuscito: riga.riuscito !== false });
    }
    aggiorna();
  };
}

/** La striscia e la scorciatoia: ferma il compito che la striscia mostra, fra un passo e l'altro, come il quadrato della chat. */
function ferma() {
  const c = mostrato && compiti.get(mostrato.chiave) === mostrato ? mostrato : null;
  if (!c || c.fermato) return { ok: false };
  c.fermato = true;
  for (const h of c.turni) { try { h.ferma(); } catch (_) {} }
  aggiorna();
  return { ok: true, passo: c.passi.length };
}

/** «Continua» dopo il tetto: altri 40 passi. «Basta così»: il compito finisce. */
function continua(chiave) {
  const c = compiti.get(chiave);
  if (!c) return { ok: false };
  c.tetto = c.passi.length + TETTO_PASSI;
  c.fermato = false;
  return { ok: true, tetto: c.tetto };
}
function basta(chiave) {
  const c = compiti.get(chiave);
  if (!c) return { ok: false };
  chiudi(c);
  return { ok: true };
}

/** La striscia mostra il compito che sta agendo; fermato, dice per poco a che passo era. */
function aggiorna() {
  let c = null;
  for (const x of compiti.values()) if (attivo(x)) c = x;
  const fermatoOra = !c && mostrato && mostrato.fermato && !mostrato.chiuso ? mostrato : null;
  if (c || fermatoOra) {
    clearTimeout(timerNascondi);
    timerNascondi = null;
    const x = c || fermatoOra;
    mostrato = x;
    // Mentre un gesto è in volo la striscia dice quello, col numero che avrà; poi l'ultimo fatto.
    const ora = !x.fermato && x.inCorso && x.inCorso.testo ? x.inCorso : null;
    const ultimo = ora || x.passi[x.passi.length - 1];
    try {
      vistaDi().mostra({
        passo: x.passi.length + (ora ? 1 : 0), testo: ultimo ? ultimo.testo : '', applicazione: ultimo ? ultimo.applicazione : '',
        fermato: x.fermato, posizione: x.posizione,
      });
    } catch (e) { console.warn('[Filo] striscia del lavoro:', e && e.message); }
    if (fermatoOra) timerNascondi = dopo(FERMATO_MS);
    return;
  }
  if (mostrato && !timerNascondi) timerNascondi = dopo(GRAZIA_MS);
}
function dopo(ms) {
  const t = setTimeout(nascondi, ms);
  if (t.unref) t.unref();
  return t;
}
function nascondi() {
  timerNascondi = null;
  for (const x of compiti.values()) if (attivo(x)) return;
  mostrato = null;
  try { vistaDi().nascondi(); } catch (_) {}
}

// Un turno che parte prima del primo passo non ha ancora un compito: lo aggancia il primo gesto.
const turnoBase = turno;
function turnoConAggancio(chiave, opz) {
  const h = turnoBase(chiave, opz);
  if (!h.compito) {
    turniSenzaCompito.add(h);
    const fine = h.fine;
    h.fine = () => { turniSenzaCompito.delete(h); fine(); };
  }
  return h;
}

const fraseTetto = (n = TETTO_PASSI) => `Ho fatto ${n} passi nelle altre applicazioni senza finire. Vado avanti?`;

function registro(id) {
  const c = registri.get(String(id || ''));
  return c ? c.passi.map((p) => ({ ...p })) : null;
}

/** La striscia è a schermo per questo compito? (le prove e il gestore della scorciatoia) */
function stato() {
  return mostrato ? { chiave: mostrato.chiave, passo: mostrato.passi.length, fermato: mostrato.fermato } : null;
}

module.exports = {
  TETTO_PASSI, GRAZIA_MS, fraseTetto, chiaveDi, turno: turnoConAggancio, puoPartire, inizia, ferma, continua, basta, registro, stato,
  _usaVista: (v) => { vista = v; },
  _azzera: () => { compiti.clear(); registri.clear(); turniSenzaCompito.clear(); mostrato = null; clearTimeout(timerNascondi); timerNascondi = null; },
};
