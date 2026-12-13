// Come partono le azioni di un giro della chat: aperture di pagina e letture di fila insieme, il resto una dopo l'altra
// perché i suoi esiti decidono i passi dopo; quando un giro chiude il turno, e quando una nota era la risposta.
// Prove: tests/unit/giroAzioni.test.mjs.
'use strict';

// Le letture si controllano contro quello che il modello aveva davanti a inizio giro (#1097.2): gli esiti di questo giro
// non li ha ancora visti, quindi non possono essere finiti in una sua query. Le altre azioni vedono anche quelli.
//   avvia(azione, { contesto, fonti }) → promessa dell'esito
//   dopo(azione, esito)                → lo consegna (e di solito lo aggiunge a `contesto`)
//   fermo()                            → vero se l'utente ha fermato: le azioni non ancora partite non partono
async function eseguiGiro(azioni, { contesto, fonti, avvia, dopo, fermo = () => false, apertura, lettura }) {
  const inizio = { contesto: contesto.slice(), fonti: fonti.slice() };
  const esiti = new Map();
  // Un guasto di un'azione partita insieme alle altre risale quando tocca a lei, non prima e non perso.
  const lancia = (a, ctx) => { const p = avvia(a, ctx); p.catch(() => {}); esiti.set(a, p); };
  for (let i = 0; i < azioni.length; i++) {
    const a = azioni[i];
    if (!esiti.has(a)) {
      if (fermo()) return { fermato: true };
      if (apertura(a)) for (let j = i; j < azioni.length && apertura(azioni[j]); j++) lancia(azioni[j], { contesto, fonti });
      else if (lettura(a)) for (let j = i; j < azioni.length && lettura(azioni[j]); j++) lancia(azioni[j], inizio);
      else lancia(a, { contesto, fonti });
    }
    await dopo(a, await esiti.get(a));
  }
  return { fermato: false };
}

// Un giro chiude il turno senza richiamare il modello quando ogni sua azione ha già detto tutto (#1130): riuscita fra
// quelle che parlano da sé (SN_ACTION_LEVELS.TERMINALI), o ferma sulla conferma dell'utente, col suo pulsante in chat.
// Un esito da leggere, un errore, un rifiuto o una domanda in un'azione qualunque e il modello riparte. Così anche una
// conferma col testo del giro: scritto prima di sapere che serviva l'OK, poteva dare per fatto quello che aspetta.
//   esiti     → [{ action, res, rendered }] nell'ordine del giro
//   daLeggere → vero se l'esito porta al modello qualcosa da leggere
//   testo     → quello che il modello ha scritto insieme alle azioni
//   messaggio → quello che ha scritto l'utente: se c'è anche una domanda, l'azione secca non le risponde (#2349)
function chiudeIlTurno(esiti, { daLeggere = () => false, testo = '', messaggio = '' } = {}) {
  const L = globalThis.SN_ACTION_LEVELS;
  if (!L || !Array.isArray(esiti) || !esiti.length) return false;
  const AF = globalThis.SN_AUTO_FEEDBACK;
  if (AF && AF.domandaOltreAlComando(messaggio)) return false;
  if (String(testo || '').trim() && esiti.some((e) => e && e.res && e.res.needsConfirm)) return false;
  return esiti.every((e) => {
    const res = e && e.res;
    if (!res || res.rejected || res.no || res.domanda || (res.output && res.output.blocked) || daLeggere(e)) return false;
    return !!res.needsConfirm || !!res.ripetuta || L.parlaDaSe(e.action && e.action.type, res);
  });
}

// Una proposta che farebbe la stessa modifica (stessa `firma`, SN_ACTION_LEVELS.firmaModifica) di una che in questo turno
// aspetta già l'OK non aggiunge niente (#2796.1, #2796.2): non riparte, non si rimostra, e un giro che non porta niente di
// nuovo chiude il turno, o il modello la riproporrebbe fino al budget.
const RIPETUTA = Object.freeze({ executed: false, kept: false, ripetuta: true });
function proposteInAttesa(firma) {
  const inAttesa = new Set();
  const firme = new Map();
  // Gli esiti già dati al modello in questo turno, con la firma dell'azione: una lettura rifatta uguale non è nuova.
  const dati = new Set();
  // La firma si prende dall'azione com'è arrivata, prima che l'esecuzione la tocchi.
  const firmaDi = (a) => { if (!firme.has(a)) firme.set(a, firma(a)); return firme.get(a); };
  const giaInAttesa = (a) => inAttesa.has(firmaDi(a));
  // Dopo l'esito: la copia partita insieme alla prima (letture e aperture partono insieme).
  const ripetuta = (a, res) => {
    if (!res || !res.needsConfirm) return false;
    const f = firmaDi(a);
    if (inAttesa.has(f)) return true;
    inAttesa.add(f);
    return false;
  };
  return {
    // I passi del giro della chat attorno ai suoi `avvia` e `dopo` (contratto di eseguiGiro): la copia vista prima di
    // partire non parte, quella partita si riconosce dal suo esito, e tutte e due vanno a `ritira` invece che a `dopo`.
    passi({ avvia, dopo, ritira }) {
      return {
        avvia: (a, ctx) => (a && !a._argsError && giaInAttesa(a) ? Promise.resolve(RIPETUTA) : avvia(a, ctx)),
        dopo: (a, esito) => ((esito && esito.ripetuta) || ripetuta(a, esito) ? ritira(a, RIPETUTA) : dopo(a, esito)),
      };
    },
    // Si chiama a ogni giro, perché ricorda cosa ha visto il modello. Vero se il giro ripropone almeno una modifica
    // in attesa e tutto il resto il modello l'aveva già avuto, con lo stesso esito (`testo`: quello che gli torna).
    senzaNovita(esiti, testo) {
      if (!Array.isArray(esiti) || !esiti.length) return false;
      let copie = 0;
      let nuovi = 0;
      for (const e of esiti) {
        if (e && e.res && e.res.ripetuta) { copie += 1; continue; }
        const k = `${firmaDi(e && e.action)}\n${testo(e)}`;
        if (!dati.has(k)) { nuovi += 1; dati.add(k); }
      }
      return copie > 0 && nuovi === 0;
    },
  };
}

// Alcuni modelli ripetono l'id di una chiamata a ogni giro (`functions.LEGGI:0`), e diario, archivio e scheda riconoscono
// un'azione dal suo `_callId`: nel turno ogni giro ha i suoi, o il diario scrive l'esito sul giro prima e dice «Non
// partita» di questo (#2796.3). Al modello torna l'id che ha scritto lui (`perIlModello`).
function idDelleChiamate() {
  const usati = new Set();
  let giro = new Map();
  const id = (x) => {
    const s = String(x || '');
    if (!s) return s;
    if (!giro.has(s)) {
      let v = s;
      for (let n = 2; usati.has(v) || [...giro.values()].includes(v); n++) v = `${s}~${n}`;
      giro.set(s, v);
    }
    return giro.get(s);
  };
  return {
    // L'id che vedono la scheda e il diario: lo stesso per l'avvio in diretta e per l'esito del giro.
    id,
    // Sull'azione nata dalla chiamata: `_callId` unico nel turno, `_idModello` quello del modello se diverso.
    assegna(a) {
      if (!a || !a._callId) return a;
      const v = id(a._callId);
      if (v !== a._callId) { a._idModello = a._callId; a._callId = v; }
      return a;
    },
    // Dopo gli esiti del giro: i suoi id sono presi. Un tentativo rifatto nello stesso giro tiene i suoi.
    chiudiGiro() { for (const [k, v] of giro) { usati.add(k); usati.add(v); } giro = new Map(); },
  };
}
const perIlModello = (a) => String((a && (a._idModello || a._callId)) || '');

// La risposta scritta insieme alle azioni, finita fra le note e non riscritta dall'ultimo giro (#1921.1): GLM a volte
// chiude con la sola battuta che segue («Torniamo a noi: chi sei?»). Misurato con GLM: le riscritte stavano sopra il
// 90% della nota, le battute sole sotto il 15%; le note di lavoro vere («Guardo il documento…») sotto i 100 caratteri.
const NOTA_DA_RISPOSTA = 150;
const FINALE_CHE_NON_LA_RIPORTA = 1 / 2;
function rispostaFraLeNote(note, finale) {
  const lunga = (Array.isArray(note) ? note : []).map((n) => String(n || '').trim())
    .reduce((a, n) => (n.length > a.length ? n : a), '');
  if (lunga.length < NOTA_DA_RISPOSTA) return '';
  return String(finale || '').trim().length < lunga.length * FINALE_CHE_NON_LA_RIPORTA ? lunga : '';
}

module.exports = { eseguiGiro, chiudeIlTurno, rispostaFraLeNote, RIPETUTA, proposteInAttesa, idDelleChiamate, perIlModello };
