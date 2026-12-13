// Il catalogo delle intenzioni che la corsia veloce della chat serve da sola (#1376), e le domande chiuse che lo
// interrogano: non dipende dal classificatore (oggi uno via router, domani uno locale). Puro, niente rete.
// Regole e prove: tests/unit/corsiaVeloce.test.mjs; chi lo usa: src/main/services/corsiaVeloce.js.

(function (global) {
  'use strict';

  // Filo agisce solo sopra SOGLIA, e solo se nessun'altra risposta passa AMBIGUA: in dubbio il turno è quello di sempre.
  const SOGLIA = 0.9;
  const AMBIGUA = 0.5;
  // Un comando semplice sta in una riga: un messaggio più lungo va al modello e basta, e al classificatore non parte.
  const MAX_MESSAGGIO = 500;
  // Le domande sui pezzi partono solo con più candidati; oltre questo numero il messaggio non è un comando secco.
  const MAX_CANDIDATI = 6;

  const CONTESTO = 'Una persona ha scritto a Filo, l\'assistente del suo computer, il messaggio in «messaggio». '
    + 'Filo è un browser con una chat: ha schede, un tema chiaro o scuro, un timer, le sveglie, e regola il volume del computer.';
  const CRITERI = Object.freeze({
    true: 'Il messaggio chiede proprio questo, e nient\'altro insieme.',
    false: 'Chiede altro, più cose insieme, o è solo un argomento di cui parla.',
  });
  const CRITERI_PEZZO = Object.freeze({
    true: 'Nel messaggio questo valore è proprio quello che la richiesta usa.',
    false: 'Il valore sta nel messaggio per altro, o la richiesta ne usa un altro.',
  });

  // ── Candidati meccanici: frammenti del messaggio, ognuno col valore che ne esce ──
  // { testo, valore }: il classificatore legge il frammento com'è scritto, l'azione riceve il valore.
  const unici = (lista) => {
    const visti = new Set();
    return lista.filter((c) => (visti.has(String(c.valore)) ? false : (visti.add(String(c.valore)), true)));
  };

  const numeri = (m) => [...String(m).matchAll(/(?<![\d.:,])(\d{1,3})(?:\s*(?:%|percento|per\s*cento))?(?![\d:.,]?\d)/gi)]
    .map((x) => ({ testo: x[0].trim(), valore: Number(x[1]) }));

  const UNITA = [
    [/^(?:s|sec|secondo|secondi)$/i, 1],
    [/^(?:m|min|minuto|minuti)$/i, 60],
    [/^(?:h|ora|ore)$/i, 3600],
  ];
  const QUANTI = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, dieci: 10, quindici: 15, venti: 20, trenta: 30 };
  const QUANTITA = '(?:\\d{1,4}|un|uno|una|due|tre|quattro|cinque|dieci|quindici|venti|trenta|mezz[oa]?)';
  const PARTE = `${QUANTITA}\\s*['’]?\\s*(?:secondi|secondo|sec|s|minuti|minuto|min|m|ore|ora|h)\\b`;
  // «1 ora e 30 minuti» è una durata sola: le parti vicine si sommano in un frammento.
  const DURATA = new RegExp(`(?<![\\p{L}\\d])${PARTE}(?:\\s*(?:e\\s+)?${PARTE})*`, 'giu');
  const PARTE_SOLA = new RegExp(`(${QUANTITA})\\s*['’]?\\s*(secondi|secondo|sec|s|minuti|minuto|min|m|ore|ora|h)\\b`, 'giu');
  function durate(m) {
    const out = [];
    for (const x of String(m).matchAll(DURATA)) {
      let secondi = 0;
      for (const p of x[0].matchAll(PARTE_SOLA)) {
        const q = p[1].toLowerCase();
        const unita = UNITA.find(([r]) => r.test(p[2]));
        const n = /^mezz/.test(q) ? 0.5 : (QUANTI[q] != null ? QUANTI[q] : Number(q));
        if (unita) secondi += n * unita[1];
      }
      secondi = Math.round(secondi);
      if (secondi > 0 && secondi <= 24 * 3600) out.push({ testo: x[0].trim(), valore: secondi });
    }
    const quarto = String(m).match(/un\s+quarto\s+d['’\s]*ora/i);
    if (quarto) out.push({ testo: quarto[0], valore: 900 });
    return unici(out);
  }

  function orari(m) {
    const out = [];
    for (const x of String(m).matchAll(/(?<![\d.:])([01]?\d|2[0-3])[:.]([0-5]\d)(?![\d.:])/g)) out.push({ testo: x[0], valore: `${x[1].padStart(2, '0')}:${x[2]}` });
    for (const x of String(m).matchAll(/\balle\s+([01]?\d|2[0-3])\b(?![:.]\d)/gi)) out.push({ testo: x[0], valore: `${x[1].padStart(2, '0')}:00` });
    return unici(out);
  }

  // Solo un indirizzo scritto per intero («apri wikipedia.org»): un nome da cercare lo trova il modello.
  function domini(m) {
    const out = [];
    for (const x of String(m).matchAll(/(?<![@\w.-])((?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?:\/[^\s"'<>]*)?)/gi)) {
      const u = x[1].replace(/[.,;:!?)]+$/, '');
      if (/^\d+(\.\d+)+$/.test(u.replace(/^https?:\/\//i, '').split('/')[0])) continue;
      out.push({ testo: u, valore: /^https?:\/\//i.test(u) ? u : `https://${u}` });
    }
    return unici(out);
  }

  const fra = (min, max) => (lista) => unici(lista.filter((c) => Number.isInteger(c.valore) && c.valore >= min && c.valore <= max));

  // ── Il catalogo ──────────────────────────────────────────────────────────────
  // `tipo` è l'azione della chat che la intenzione esegue (la stessa che chiamerebbe il modello, e un comando secco che
  // parla da sé); `pezzo` il valore che serve, coi candidati presi dal messaggio; `soloTesto` niente azione: il modello
  // risponde senza ragionamento. Una voce nuova: domanda chiara, un'azione sola, e la sentinella la controlla.
  const INTENZIONI = Object.freeze([
    { id: 'tema_scuro', domanda: 'Chiede di passare Filo al tema scuro?', tipo: 'IMPOSTA_PREFERENZA', argomenti: () => ({ chiave: 'tema', valore: 'scuro' }) },
    { id: 'tema_chiaro', domanda: 'Chiede di passare Filo al tema chiaro?', tipo: 'IMPOSTA_PREFERENZA', argomenti: () => ({ chiave: 'tema', valore: 'chiaro' }) },
    { id: 'zoom_piu', domanda: 'Chiede di ingrandire la pagina che ha davanti (zoom avanti), senza dire di quanto?', tipo: 'ZOOM_PAGINA', argomenti: () => ({ verso: 'in' }) },
    { id: 'zoom_meno', domanda: 'Chiede di rimpicciolire la pagina che ha davanti (zoom indietro), senza dire di quanto?', tipo: 'ZOOM_PAGINA', argomenti: () => ({ verso: 'out' }) },
    { id: 'zoom_normale', domanda: 'Chiede di riportare la pagina che ha davanti alla grandezza normale (zoom al 100%)?', tipo: 'ZOOM_PAGINA', argomenti: () => ({ verso: 'reset' }) },
    {
      id: 'zoom_percentuale', domanda: 'Chiede di mettere lo zoom della pagina che ha davanti a una percentuale precisa?', tipo: 'ZOOM_PAGINA',
      pezzo: { ruolo: 'la percentuale di zoom chiesta', candidati: (m) => fra(25, 500)(numeri(m)) }, argomenti: (v) => ({ percentuale: v }),
    },
    { id: 'volume_su', domanda: 'Chiede di alzare il volume del computer, senza dire a quanto?', tipo: 'VOLUME', argomenti: () => ({ verso: 'su' }) },
    { id: 'volume_giu', domanda: 'Chiede di abbassare il volume del computer, senza dire a quanto?', tipo: 'VOLUME', argomenti: () => ({ verso: 'giu' }) },
    { id: 'volume_muto', domanda: 'Chiede di togliere l\'audio del computer (muto)?', tipo: 'VOLUME', argomenti: () => ({ muto: true }) },
    {
      id: 'volume_livello', domanda: 'Chiede di mettere il volume del computer a un livello preciso?', tipo: 'VOLUME',
      pezzo: { ruolo: 'il livello di volume chiesto', candidati: (m) => fra(0, 100)(numeri(m)) }, argomenti: (v) => ({ livello: v }),
    },
    {
      id: 'timer', domanda: 'Chiede di far partire un timer (un conto alla rovescia) di una durata precisa?', tipo: 'TIMER',
      pezzo: { ruolo: 'la durata del timer', candidati: durate }, argomenti: (v) => ({ secondi: v }),
    },
    {
      id: 'sveglia', domanda: 'Chiede di mettere una sveglia per oggi o domani a un orario preciso, senza ripeterla?', tipo: 'SVEGLIA',
      pezzo: { ruolo: 'l\'orario della sveglia', candidati: orari }, argomenti: (v) => ({ orario: v }),
    },
    {
      id: 'apri_sito', domanda: 'Chiede di aprire un sito di cui scrive l\'indirizzo, e solo di aprirlo?', tipo: 'NAVIGA',
      pezzo: { ruolo: 'l\'indirizzo del sito da aprire', candidati: domini }, argomenti: (v) => ({ url: v }),
    },
    { id: 'risposta_breve', domanda: 'È un saluto, un ringraziamento, o una domanda a cui si risponde a memoria in una o due frasi, senza cercare niente e senza fare niente?', soloTesto: true },
  ]);
  const NESSUNA = Object.freeze({ id: 'nessuna', domanda: 'Chiede qualcosa di diverso da tutte queste cose, o più cose insieme: aprire un sito cercandolo per nome, cercare sul web, leggere una pagina, il meteo, un lavoro in più passi?' });

  // Le domande che contano per questo messaggio: un'intenzione col pezzo e nessun candidato nel messaggio non si chiede.
  function richiesta(messaggio) {
    const m = String(messaggio == null ? '' : messaggio).trim();
    if (!m || m.length > MAX_MESSAGGIO) return null;
    const questions = {};
    const voci = [];
    const domandaDi = (testo, criteria) => ({ type: 'noul', instructions: testo, criteria: { ...criteria } });
    for (const it of INTENZIONI) {
      const candidati = it.pezzo ? it.pezzo.candidati(m) : null;
      if (candidati && (!candidati.length || candidati.length > MAX_CANDIDATI)) continue;
      questions[`i_${it.id}`] = domandaDi(it.domanda, CRITERI);
      const voce = { id: it.id, candidati: candidati || null };
      if (candidati && candidati.length > 1) {
        candidati.forEach((c, k) => {
          questions[`p_${it.id}_${k + 1}`] = domandaDi(`Se il messaggio chiede questo («${it.domanda}»), il pezzo «${c.testo}» è ${it.pezzo.ruolo}?`, CRITERI_PEZZO);
        });
      }
      voci.push(voce);
    }
    questions.i_nessuna = domandaDi(NESSUNA.domanda, { true: 'Sì, chiede altro o più cose.', false: 'No, chiede una sola delle cose elencate.' });
    return { state: { contesto: CONTESTO, messaggio: m }, questions, voci };
  }

  // La probabilità di «sì» fra 0 e 1, null se la risposta non ne porta una: la stessa lettura della ricerca fra i feedback.
  function probabilita(risposta) {
    const M = global.SN_MANAGE_SEARCH;
    if (M && typeof M.probabilityOf === 'function') return M.probabilityOf(risposta);
    return typeof risposta === 'number' && Number.isFinite(risposta) ? Math.min(1, Math.max(0, risposta)) : null;
  }

  // Il più probabile fra `voci` ({ chiave, valore }), se sta sopra SOGLIA e nessun altro passa AMBIGUA.
  function unoSolo(voci, answers) {
    const lette = voci.map((v) => ({ ...v, p: probabilita(answers[v.chiave]) }));
    if (lette.some((v) => v.p == null)) return null;
    lette.sort((a, b) => b.p - a.p);
    const [primo, secondo] = lette;
    if (!primo || primo.p < SOGLIA || (secondo && secondo.p >= AMBIGUA)) return { incerta: true, p: primo ? primo.p : 0 };
    return primo;
  }

  // Le risposte del classificatore → { intenzione, confidenza, chiamata | soloTesto }; `intenzione: 'nessuna'` vuol dire
  // il turno di sempre. `chiamata` ha la forma di una chiamata di strumento del modello, per il giro della chat.
  function leggi(req, answers) {
    const nessuna = { intenzione: 'nessuna', confidenza: 0, chiamata: null, soloTesto: false };
    if (!req || !answers || typeof answers !== 'object') return nessuna;
    const pNessuna = probabilita(answers.i_nessuna);
    if (pNessuna == null || pNessuna >= AMBIGUA) return { ...nessuna, confidenza: pNessuna || 0 };
    const scelta = unoSolo(req.voci.map((v) => ({ chiave: `i_${v.id}`, valore: v })), answers);
    if (!scelta || scelta.incerta) return { ...nessuna, confidenza: scelta ? scelta.p : 0 };
    const voce = scelta.valore;
    const it = INTENZIONI.find((x) => x.id === voce.id);
    if (it.soloTesto) return { intenzione: it.id, confidenza: scelta.p, chiamata: null, soloTesto: true };
    let valore;
    if (voce.candidati) {
      if (voce.candidati.length === 1) valore = voce.candidati[0].valore;
      else {
        const pezzo = unoSolo(voce.candidati.map((c, k) => ({ chiave: `p_${it.id}_${k + 1}`, valore: c.valore })), answers);
        if (!pezzo || pezzo.incerta) return { ...nessuna, confidenza: scelta.p };
        valore = pezzo.valore;
      }
    }
    const T = global.SN_ACTION_TOOLS;
    const def = T && T.TOOLS[it.tipo];
    if (!def) return nessuna;
    const [strumento, azione] = def.via;
    return {
      intenzione: it.id, confidenza: scelta.p, soloTesto: false,
      chiamata: { id: `corsia_${it.id}`, name: strumento, arguments: JSON.stringify({ azione, ...it.argomenti(valore) }) },
    };
  }

  global.SN_CORSIA_VELOCE = {
    SOGLIA, AMBIGUA, MAX_MESSAGGIO, INTENZIONI, NESSUNA, richiesta, leggi,
    candidati: { numeri, durate, orari, domini },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
