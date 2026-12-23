// Il consiglio a chi conferma tutto al volo (#811): soglie, finestra, livello consigliato e testo, logica pura.
// Non cambia il livello e non decide se un'azione parte: rifà la regola con SN_AUTONOMIA.decideDettaglio.
// Regole: tests/unit/consiglioAutonomia.test.mjs; il registro e l'avviso li tiene src/main/services/consiglioAutonomia.js.

(function (global) {
  'use strict';

  const GIORNO = 24 * 60 * 60 * 1000;
  // Le soglie di partenza; l'owner le sostituisce in config/models.consiglioAutonomia, campo per campo.
  // `conferme`: quante risposte veloci servono; `secondi`: sotto quanto una risposta è al volo; `giorni`: la finestra;
  // `quota`: la parte delle risposte che dev'essere un sì al volo; `ripetiGiorni`: ogni quanto al massimo l'avviso.
  const SOGLIE_DI_SERIE = Object.freeze({ conferme: 10, secondi: 2, giorni: 7, quota: 0.8, ripetiGiorni: 30 });
  const LIMITI = Object.freeze({
    conferme: [1, 1000], secondi: [0.2, 120], giorni: [1, 90], quota: [0.1, 1], ripetiGiorni: [0, 3650],
  });
  // Le risposte della tabella che chiedono qualcosa all'utente (decisione dell'owner del 30/09).
  const CONTANO = Object.freeze(['chiede', 'conferma']);
  // Ben oltre dieci conferme al giorno per novanta giorni: oltre, cadono le più vecchie, che la finestra non guarda più.
  const MAX_VOCI = 2000;
  const MAX_COSA = 80;
  const CAMPI_INGRESSI = ['costo', 'difesa', 'campo', 'manopole', 'chiesta', 'parola', 'origine', 'dentroPerimetro', 'classe'];

  function A() {
    if (!global.SN_AUTONOMIA && typeof require === 'function') { try { require('./autonomia.js'); } catch (_) { /* resta senza */ } }
    return global.SN_AUTONOMIA;
  }

  function numero(v) {
    const n = typeof v === 'string' ? Number(v.replace(',', '.')) : v;
    return typeof n === 'number' && Number.isFinite(n) ? n : null;
  }
  // Solo i numeri dentro i limiti: un valore assente o fuori vuol dire «quello del codice», che resta fuori dal documento.
  function pulisci(remote) {
    const out = {};
    const r = remote && typeof remote === 'object' ? remote : {};
    for (const k of Object.keys(SOGLIE_DI_SERIE)) {
      const n = numero(r[k]);
      if (n == null || n < LIMITI[k][0] || n > LIMITI[k][1]) continue;
      out[k] = k === 'conferme' || k === 'giorni' ? Math.round(n) : n;
    }
    return out;
  }
  function soglie(remote) {
    return { ...SOGLIE_DI_SERIE, ...pulisci(remote) };
  }

  // Gli ingressi della decisione di adesso, senza il livello e lo stato: la classe peggiore letta basta a rifare lo
  // stato a ogni livello, perché la soglia del pulito cambia col livello.
  function ingressi(x) {
    const o = x && typeof x === 'object' ? x : {};
    const out = {};
    for (const k of CAMPI_INGRESSI) if (o[k] !== undefined) out[k] = o[k];
    return out;
  }

  // Cosa chiedeva il riquadro, in poche parole e senza il testo citato (può venire da fuori): dalla domanda del registro.
  function cosaDa(parti) {
    const l = Array.isArray(parti) ? parti : [parti];
    let s = '';
    let tagliata = false;
    for (const p of l) {
      if (typeof p !== 'string') { tagliata = true; break; }
      s += p;
      if (s.includes('\n')) break;
    }
    // Senza il valore dopo la freccia: dieci cambi di tema sono una cosa sola, non due.
    let t = s.split('\n')[0].split(' → ')[0].replace(/^Filo vuole\s+/i, '').replace(/[\s:.]+$/, '').trim();
    if (!t) return '';
    if (tagliata && !s.includes('\n')) t = `${t} …`;
    t = t.charAt(0).toLowerCase() + t.slice(1);
    return t.length > MAX_COSA ? `${t.slice(0, MAX_COSA - 1)}…` : t;
  }

  // Una risposta a un riquadro, pulita per il registro su disco.
  function voce(v) {
    const o = v && typeof v === 'object' ? v : {};
    const t = numero(o.t);
    const ms = numero(o.ms);
    if (t == null || ms == null || ms < 0) return null;
    if (!['approvata', 'rifiutata'].includes(o.esito)) return null;
    if (!CONTANO.includes(o.risposta)) return null;
    const Aut = A();
    if (!Aut || !Aut.livelloValido(o.livello)) return null;
    return {
      t, ms, esito: o.esito, risposta: o.risposta, livello: o.livello,
      tipo: String(o.tipo || '').slice(0, 40), cosa: String(o.cosa || '').slice(0, MAX_COSA), ingressi: ingressi(o.ingressi),
    };
  }

  // Il registro tenuto: solo le voci valide, dentro la finestra più lunga che le soglie ammettono, al più MAX_VOCI.
  function pota(registro, ora = Date.now()) {
    const da = ora - LIMITI.giorni[1] * GIORNO;
    const l = (Array.isArray(registro) ? registro : []).map(voce).filter((v) => v && v.t >= da && v.t <= ora + GIORNO);
    return l.length > MAX_VOCI ? l.slice(l.length - MAX_VOCI) : l;
  }

  // La risposta che la richiesta avrebbe avuto a un altro livello, con la stessa regola del dispatch.
  function rispostaA(v, livello) {
    const Aut = A();
    const ing = v.ingressi || {};
    const classe = Number.isInteger(ing.classe) ? ing.classe : 5;
    const stato = classe <= Aut.SOGLIA_PULITO[livello] ? 'pulito' : 'contaminato';
    const { classe: _c, ...resto } = ing;
    return Aut.decideDettaglio({ ...resto, livello, stato, guardiano: false }).risposta;
  }

  // Il consiglio, o null. `livello`: quello salvato; `ultimo`: quando l'avviso è comparso l'ultima volta; `attivo`:
  // falso dopo «Non dirmelo più». Il livello consigliato è il primo sopra quello di adesso che alleggerisce almeno una
  // delle richieste confermate (non la chiede più, o vuole un OK invece della parola): un passo alla volta, mai uno
  // che non si sceglie. Senza il guardiano un sì da costo 2 in su chiede a ogni livello: lì nessun livello aiuta.
  function valuta(registro, { livello, ora = Date.now(), soglie: s = SOGLIE_DI_SERIE, ultimo = 0, attivo = true } = {}) {
    const Aut = A();
    if (!Aut || attivo === false) return null;
    const sg = soglie(s);
    if (numero(ultimo) && ora - ultimo < sg.ripetiGiorni * GIORNO) return null;
    const lv = Aut.livelloAttivo(livello);
    const sopra = Aut.livelliSelezionabili().filter((l) => Aut.indice(l.id) > Aut.indice(lv));
    if (!sopra.length) return null;
    const da = ora - sg.giorni * GIORNO;
    const nella = pota(registro, ora).filter((v) => v.t >= da && v.livello === lv);
    const approvate = nella.filter((v) => v.esito === 'approvata');
    const veloci = approvate.filter((v) => v.ms <= sg.secondi * 1000);
    if (veloci.length < sg.conferme || veloci.length / nella.length < sg.quota) return null;
    for (const l of sopra) {
      let tolte = 0;
      let alleggerite = 0;
      const perCosa = new Map();
      for (const v of approvate) {
        const r = rispostaA(v, l.id);
        if (r === 'si') tolte += 1;
        else if (r === 'chiede' && v.risposta === 'conferma') alleggerite += 1;
        else continue;
        const k = v.cosa || 'altro';
        perCosa.set(k, (perCosa.get(k) || 0) + 1);
      }
      if (!tolte && !alleggerite) continue;
      return {
        livello: l.id, nome: l.nome, da: lv, risposte: nella.length, approvate: approvate.length, veloci: veloci.length,
        tolte, alleggerite, cose: [...perCosa].sort((a, b) => b[1] - a[1]).map(([cosa, n]) => ({ cosa, n })), soglie: sg,
      };
    }
    return null;
  }

  function quandoDetto(giorni) {
    if (giorni === 7) return 'Nell\'ultima settimana';
    return giorni === 1 ? 'Nell\'ultimo giorno' : `Negli ultimi ${giorni} giorni`;
  }
  function secondiDetti(s) {
    if (s === 1) return 'un secondo';
    return `${String(s).replace('.', ',')} secondi`;
  }
  const MAX_COSE = 3;
  // La frase dell'avviso: cosa ha notato, il livello che consiglia, quali richieste non vedrebbe più.
  function testo(c) {
    if (!c) return '';
    const quasi = c.veloci === c.approvate ? 'tutte' : `${c.veloci}`;
    const cose = c.cose.slice(0, MAX_COSE).map((x) => (x.n > 1 ? `${x.cosa} (${x.n})` : x.cosa));
    const altre = c.cose.length > MAX_COSE ? `, e altre ${c.cose.slice(MAX_COSE).reduce((n, x) => n + x.n, 0)}` : '';
    const effetti = [];
    if (c.tolte) effetti.push(c.tolte === 1 ? 'una di queste non te la chiederei più' : `${c.tolte} di queste non te le chiederei più`);
    if (c.alleggerite) effetti.push(`per ${c.alleggerite === 1 ? 'una' : c.alleggerite} basterebbe un OK invece di scrivere le parole`);
    return `${quandoDetto(c.soglie.giorni)} hai confermato ${c.approvate} richieste su ${c.risposte}, ${quasi} in meno di `
      + `${secondiDetti(c.soglie.secondi)}. Con il livello ${c.nome} ${effetti.join(' e ')}: ${cose.join('; ')}${altre}. `
      + 'Il livello lo scegli tu, in Preferenze o scrivendomelo con «passa a» e il nome del livello: da solo non lo cambio.';
  }

  global.SN_CONSIGLIO_AUTONOMIA = Object.freeze({
    SOGLIE_DI_SERIE, LIMITI, CONTANO, MAX_VOCI, GIORNO, pulisci, soglie, ingressi, cosaDa, voce, pota, rispostaA, valuta, testo,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
