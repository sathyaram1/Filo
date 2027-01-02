// I comandi scritti a mano (la «/» della home, «Esegui» del codice): una shell persistente per scheda. Chiusa la home, il
// comando di una conversazione va avanti come quelli di Filo (#4313): lo prende la home che la mostra, o qui se ne scrive
// l'esito. Chi può lanciarli lo decide ipc.js. Pattern: patterns/la-home-e-la-coda-del-filo.md.

'use strict';

const { createSession } = require('./shell');
const { resolveShell } = require('./terminal');
const { raccogli } = require('./raccoltaUscita');
const ComandiInCorso = require('./comandiInCorso');
const SegretiLetti = require('./segretiLetti');

// Quanto dell'uscita si tiene: la legge chi riprende il comando, e il registro dei segreti letti (#810).
const MAX_STAMPATO = 8000000;

const sessioni = new Map(); // webContents.id → sessione
const inCorso = new Set(); // { id, wc, execId, sessione, voce, chat, ambito, comando, raccolta, partito, fermato, vita }
const seguite = new WeakSet();
let seq = 0;

const trova = (wc, execId) => [...inCorso].find((c) => c.wc === wc && c.execId === execId) || null;

function manda(c, suffisso, dati) {
  if (!c.wc || c.wc.isDestroyed()) return false;
  try { c.wc.send(`shell:${c.execId}:${suffisso}`, dati); return true; } catch (_) { return false; }
}

function spegni(chiave, s) {
  try { s.kill(); } catch (_) {}
  if (sessioni.get(chiave) === s) sessioni.delete(chiave);
}
function spegniSeLibera(s) {
  if (s.orfana && ![...inCorso].some((c) => c.sessione === s)) spegni(s.chiave, s);
}

// Ferma la shell intera: su Windows è l'unico modo sicuro di interrompere un comando. Uno ancora in coda esce solo dalla
// coda, e quello che gira continua (#892.6). L'esito arriva da `onExit`, a processo chiuso.
function fermaComando(c) {
  c.fermato = true;
  if (c.sessione.togli(c.voce)) finito(c, 'exit', { code: 0 });
  else spegni(c.sessione.chiave, c.sessione);
}

// La riga sotto l'uscita, uguale se la scrive la home o il main.
function etichettaDi(c, suffisso, { code, avanzi } = {}) {
  if (c.fermato) return '(interrotto)';
  if (suffisso === 'error') return '(comando non avviato)';
  const scartate = avanzi > 0
    ? `(il comando non ha letto ${avanzi === 1 ? '1 riga che gli hai mandato: scartata' : `${avanzi} righe che gli hai mandato: scartate`})`
    : '';
  return [code ? '(non riuscito)' : '', scartate].filter(Boolean).join(' ');
}

function finito(c, suffisso, dati) {
  if (!inCorso.delete(c)) return;
  c.vita.fine();
  const testo = c.raccolta.testo().text;
  SegretiLetti.ricorda(testo, "dall'output di un comando");
  const etichetta = etichettaDi(c, suffisso, dati);
  if (!manda(c, suffisso, { ...dati, etichetta }) && c.chat) {
    scriviEsito(c, [testo, suffisso === 'error' ? dati.message : '', etichetta].filter(Boolean).join('\n'))
      .catch((e) => console.warn('[Filo] esito del comando:', e?.message || e));
  }
  spegniSeLibera(c.sessione);
}

// Nessuna home a raccoglierlo: l'esito entra nella conversazione come l'avrebbe scritto la pagina.
function scriviEsito(c, testo) {
  const scrivi = async () => {
    if (!(await globalThis.SN_FILO_CHATS.get(c.chat))) return;
    const pulito = ComandiInCorso.senzaColori(testo).trimEnd();
    await require('./notaDellaChat').scrivi({
      id: c.chat, role: 'filo', esterno: 'comando', text: globalThis.SN_CHAT_ARCHIVE.clampOutput(pulito || '(nessun esito)'),
    }, { ambito: c.ambito });
  };
  return c.ambito ? require('../shim/storage').runIncognito(scrivi) : scrivi();
}

function segui(wc) {
  if (seguite.has(wc)) return;
  seguite.add(wc);
  const chiave = wc.id;
  const lascia = () => {
    for (const c of inCorso) {
      if (c.wc !== wc || !c.chat) continue;
      c.wc = null;
      const { broadcastToFiloPages } = require('./broadcast');
      const { MSG } = globalThis.SN_MSG;
      broadcastToFiloPages((a) => (a === c.ambito ? { type: MSG.FILO_TURNO_LASCIATO, chat: c.chat } : null));
    }
  };
  wc.on('did-navigate', lascia);
  wc.once('destroyed', () => {
    lascia();
    // Senza una conversazione non c'è da dove ritrovarlo: si ferma con la sua scheda.
    for (const c of [...inCorso]) if (c.wc === wc) fermaComando(c);
    const s = sessioni.get(chiave);
    if (s) { s.orfana = true; spegniSeLibera(s); }
  });
}

// Dove girerebbe adesso un comando di quella scheda: un `cd` resta nella sessione.
function cartella(chiave, shell, cwd) {
  const s = sessioni.get(chiave);
  return s && !s.dead && s.shell === resolveShell(shell) ? s.cwd : cwd;
}

function lancia({ wc, execId, command, cwd, shell, chat, ambito }) {
  // La shell EFFETTIVA: fuori da Windows «powershell» e «cmd» non esistono, e confrontare quella chiesta ricreerebbe la
  // sessione a ogni comando (addio `cd`).
  const voluta = resolveShell(shell);
  let sessione = sessioni.get(wc.id);
  if (!sessione || sessione.dead || sessione.shell !== voluta) {
    if (sessione) spegni(wc.id, sessione);
    sessione = Object.assign(createSession({ shell: voluta, cwd }), { chiave: wc.id });
    sessioni.set(wc.id, sessione);
  }
  segui(wc);
  const c = {
    id: `mano-${++seq}`, wc, execId, sessione, voce: null, chat: typeof chat === 'string' ? chat : '', ambito: String(ambito || ''), comando: command,
    raccolta: raccogli(MAX_STAMPATO), partito: false, fermato: false, vita: null,
  };
  c.vita = ComandiInCorso.avvia({ comando: command, chat: c.chat, ambito: c.ambito });
  c.vita.segnale.addEventListener('abort', () => fermaComando(c), { once: true });
  inCorso.add(c);
  c.voce = sessione.exec(command, {
    // La casella del testo al comando compare quando il comando parte, non quando entra in coda (#892.6).
    onStart: () => { c.partito = true; manda(c, 'start', { testoAlComando: sessione.testoAlComando === true }); },
    onData: (d) => {
      const pezzo = String((d && d.chunk) || '');
      c.raccolta.aggiungi(pezzo);
      c.vita.suUscita(pezzo);
      manda(c, 'data', d);
    },
    onExit: (e) => finito(c, 'exit', e),
    onError: (e) => finito(c, 'error', e),
  });
  return { testoAlComando: sessione.testoAlComando === true };
}

// Testo grezzo verso lo stdin del comando della casella, e di nessun altro (#892.6).
function scrivi(wc, execId, testo) {
  const c = trova(wc, execId);
  if (!c) return;
  c.raccolta.aggiungi(testo); // a schermo c'è anche quello che si è scritto al comando
  c.sessione.write(testo, c.voce);
}
function ferma(wc, execId) {
  const c = trova(wc, execId);
  if (!c) return;
  c.chat = ''; // «(interrotto)» l'ha già scritto la pagina
  fermaComando(c);
}

// I comandi rimasti senza la loro home, per quelle dello stesso lato.
const lasciati = (ambito) => [...inCorso].filter((c) => !c.wc && c.ambito === ambito).map(({ id, chat, comando }) => ({ id, chat, comando }));

// La home che lo mostra ne prende l'uscita, lo Stop e la casella. L'uscita di prima parte per prima, sullo stesso canale
// di quella nuova: nella risposta potrebbe arrivare dopo.
function riprendi(wc, ambito, { id, execId }) {
  const c = [...inCorso].find((x) => x.id === id && !x.wc && x.ambito === ambito);
  if (!c) return false;
  c.wc = wc;
  c.execId = execId;
  segui(wc);
  manda(c, 'data', { chunk: c.raccolta.testo().text, stream: 'stdout' });
  if (c.partito) manda(c, 'start', { testoAlComando: c.sessione.testoAlComando === true });
  return true;
}

// Niente shell orfane dopo l'uscita: alla riapertura si riparte puliti.
function fermaTutte() {
  for (const c of inCorso) c.fermato = true;
  for (const [chiave, s] of sessioni) spegni(chiave, s);
}

module.exports = { cartella, lancia, scrivi, ferma, lasciati, riprendi, fermaTutte };
