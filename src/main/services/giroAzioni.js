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
//   messaggio → quello che ha scritto l'utente: se chiede anche altro, le azioni fatte non bastano (#2349, #3760)
//   cose      → quante cose chiede il messaggio secondo la corsia (SN_DOMANDE_TURNO), o null
function chiudeIlTurno(esiti, { daLeggere, testo, messaggio = '', cose = null } = {}) {
  return parlanoDaSe(esiti, { daLeggere, testo }) && !restaAltro(esiti, { messaggio, cose, testo });
}

const inAttesaDellOk = (esiti) => esiti.some((e) => e && e.res && e.res.needsConfirm);

// Il classificatore dove è sicuro; la regola sulle parole, che ha una coda di frasi che non conosce, solo senza di lui.
// Eccezione a filo_design.txt § CHI DECIDE, per la latenza: richiamare il modello dopo un comando costa secondi.
function restaAltro(esiti, { messaggio = '', cose = null, testo = '' } = {}) {
  // Il passo dopo di un'azione che aspetta l'OK lo fa il giro che riparte con la conferma (#1373).
  const azioni = inAttesaDellOk(esiti) ? Infinity : esiti.filter((e) => !(e && e.res && e.res.ripetuta)).length || 1;
  // A una domanda risponde l'azione che mostra la cosa cercata o che aspetta l'OK, o la risposta scritta con l'azione.
  const L = globalThis.SN_ACTION_LEVELS;
  const risponde = inAttesaDellOk(esiti) || esiti.some((e) => L.mostraLaCosa(e && e.action && e.action.type))
    || (!notaDiLavoro(testo, esiti) && !!rispostaFraLeNote([testo], ''));
  const D = globalThis.SN_DOMANDE_TURNO;
  const detto = D && Number.isFinite(azioni) ? D.restaAltro(cose, azioni, { risponde }) : null;
  if (detto != null) return detto;
  const AF = globalThis.SN_AUTO_FEEDBACK;
  return !!AF && AF.domandaOltreAlComando(messaggio, { azioni, risponde });
}

function parlanoDaSe(esiti, { daLeggere = () => false, testo = '' } = {}) {
  const L = globalThis.SN_ACTION_LEVELS;
  if (!L || !Array.isArray(esiti) || !esiti.length) return false;
  if (String(testo || '').trim() && inAttesaDellOk(esiti)) return false;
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
//   diLavoro → vero per l'indice di una nota scritta aspettando un esito (notaDiLavoro): lunga o no, resta una nota
function rispostaFraLeNote(note, finale, { diLavoro = () => false } = {}) {
  const lunga = (Array.isArray(note) ? note : []).map((n, i) => (diLavoro(i) ? '' : String(n || '').trim()))
    .reduce((a, n) => (n.length > a.length ? n : a), '');
  if (lunga.length < NOTA_DA_RISPOSTA) return '';
  if (String(finale || '').trim().length < lunga.length * FINALE_CHE_NON_LA_RIPORTA) return lunga;
  return globalThis.SN_RISPOSTA_A_PEZZI?.riprendeDallaCoda(lunga, finale) ? lunga : '';
}

// Chi scrive «mancano i tempi di spedizione, leggo anche le condizioni…» sta lavorando, non rispondendo (#1921.4). Lo
// dice il testo, che annuncia il passo dopo, o il giro, fatto solo di azioni con un esito ancora da leggere. I documenti
// di Filo fanno eccezione: il modello li apre anche mentre risponde, per conferma.
const VERBI_DEL_LAVORO = '(?:leggo|rileggo|cerco|guardo|controllo|verifico|apro|riapro|provo|riprovo|confronto|procedo|proseguo|scarico|clicco|premo|compilo|recupero|approfondisco|trascrivo|passo a|do un[’\']occhiata)';
const ANNUNCIA_UN_PASSO = new RegExp(
  `(?<!\\p{L})(?:(?:ora|adesso|intanto|poi|subito) (?:(?:mi|ti|ne|ci|li|le|lo|la) )?${VERBI_DEL_LAVORO}`
  + `|(?<!(?:un|il|di|sotto) )${VERBI_DEL_LAVORO} (?:anche|ancora|subito|ora|adesso|meglio)`
  + '|(?<!non (?:\\p{L}+ )?)sto (?:leggendo|cercando|controllando|guardando|verificando|aprendo|scaricando)'
  + '|(?:devo|mi manca da|resta da) (?:ancora )?\\p{L}+(?:re|rl[oaie])|fammi \\p{L}+re'
  + '|let me|now i|i still need to)(?!\\p{L})', 'iu');
const DOCUMENTI_DI_FILO = new Set(['LEGGI_TRASPARENZA', 'CAPACITA_DETTAGLIO']);
function notaDiLavoro(testo, esiti, { daLeggere = () => false } = {}) {
  const ultima = (String(testo || '').trim().split(/(?<=[.!?…])\s+|\n+/).filter((x) => x.trim()).pop() || '').trim();
  if (/:[*_]*$/.test(ultima)) return true;
  // Una domanda o un'offerta all'utente («se vuoi controllo anche…») non annuncia un passo di questo turno.
  const allUtente = /\?[*_»"”)]*$/.test(ultima) || /(?<!\p{L})(?:se vuoi|se ti serve|se preferisci|quando vuoi|if you)(?!\p{L})/iu.test(ultima);
  if (!allUtente && ANNUNCIA_UN_PASSO.test(ultima)) return true;
  const vere = (Array.isArray(esiti) ? esiti : []).filter(Boolean);
  return vere.length > 0 && vere.every((e) => !DOCUMENTI_DI_FILO.has(String((e.action && e.action.type) || '').toUpperCase())
    && (!!(e.res && e.res.rejected) || daLeggere(e)));
}

module.exports = { eseguiGiro, chiudeIlTurno, parlanoDaSe, rispostaFraLeNote, notaDiLavoro, RIPETUTA, proposteInAttesa, idDelleChiamate, perIlModello };
