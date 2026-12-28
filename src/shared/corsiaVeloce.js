// Il catalogo delle intenzioni che la corsia veloce della chat serve da sola (#1376), e le domande chiuse che lo
// interrogano: non dipende dal classificatore (oggi uno via router, domani uno locale). Puro, niente rete.
// Regole e prove: tests/unit/corsiaVeloce.test.mjs; chi lo usa: src/main/services/corsiaVeloce.js.

(function (global) {
  'use strict';

  // Filo agisce solo sopra la soglia, e solo se nessun'altra risposta passa AMBIGUA: in dubbio il turno è quello di
  // sempre. La soglia è del modello (#3178): ognuno ha la sua taratura, misurata col banco (scripts/banco-corsia.mjs).
  const SOGLIA = 0.9;
  const AMBIGUA = 0.5;
  const LIMITI_SOGLIA = Object.freeze([0.5, 1]);
  // Il valore di partenza per i modelli provati sul banco; gli altri partono da SOGLIA.
  const SOGLIE_PROVATE = Object.freeze({ 'perplexity/pplx-decider-v1.2': 0.95 });
  // Un comando semplice sta in una riga: un messaggio più lungo va al modello e basta, e al classificatore non parte.
  const MAX_MESSAGGIO = 500;
  // Le domande sui pezzi partono solo con più candidati; oltre questo numero il messaggio non è un comando secco.
  const MAX_CANDIDATI = 6;

  const CONTESTO = 'Una persona ha scritto a Filo, l\'assistente del suo computer, il messaggio in «messaggio». '
    + 'Filo è un browser con una chat: ha schede, un tema chiaro o scuro, un timer, le sveglie, e regola il volume del computer.';
  // Le azioni a torto viste sul banco (#3178): negazione, altra scheda, promemoria, altro giorno, togliere o fermare.
  const CRITERI = Object.freeze({
    true: 'Il messaggio chiede proprio questo, adesso, e nient\'altro insieme.',
    false: 'Chiede altro, più cose insieme, o ne parla soltanto. Non è «proprio questo» se lo nega («non mettere…»), '
      + 'se riguarda un\'altra scheda o un video invece del computer, se è un promemoria con una cosa da fare, '
      + 'se è per un giorno che non è oggi o domani, se chiede di togliere o fermare qualcosa, o di sapere com\'è.',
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

  // Un numero detto a parole o in cifre, fino a novantanove; NaN se non lo è.
  const UNITA_A_PAROLE = { zero: 0, un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8,
    nove: 9, dieci: 10, undici: 11, dodici: 12, tredici: 13, quattordici: 14, quindici: 15, sedici: 16, diciassette: 17,
    diciotto: 18, diciannove: 19 };
  const DECINE_A_PAROLE = [['vent', 20], ['trent', 30], ['quarant', 40], ['cinquant', 50], ['sessant', 60], ['settant', 70],
    ['ottant', 80], ['novant', 90]];
  function numeroDetto(t) {
    const w = String(t || '').toLowerCase();
    if (/^\d+$/.test(w)) return Number(w);
    if (UNITA_A_PAROLE[w] != null) return UNITA_A_PAROLE[w];
    for (const [radice, decina] of DECINE_A_PAROLE) {
      if (!w.startsWith(radice)) continue;
      const resto = w.slice(radice.length);
      if (resto === 'i' || resto === 'a') return decina;
      const u = UNITA_A_PAROLE[resto] != null ? UNITA_A_PAROLE[resto] : UNITA_A_PAROLE[resto.replace(/^[ia]/, '')];
      return u >= 1 && u <= 9 ? decina + u : NaN;
    }
    return NaN;
  }

  // Una durata è un tratto di parole di tempo di fila («un'ora e mezza», «2 minuti e 30», «1,5 ore»), letto intero dalla
  // lettura unica delle durate: mai il primo pezzo da solo (#1376, giro 1). Un tratto che non si legge non è candidato.
  // Anche le unità inglesi (#3178: «set a timer for 15 minutes» non faceva partire la domanda sul timer).
  const UNITA_DI_TEMPO = /^(?:s|sec|secs|secondo|secondi|second|seconds|m|min|mins|minuto|minuti|minute|minutes|h|hr|hrs|ora|ore|hour|hours)$/;
  const FRAZIONI = /^(?:mezz[oa]?|quarto|quarti)$/;
  const LEGANTI = /^(?:e|d|and)$/;
  const parolaDiTempo = (t) => /^\d/.test(t) || UNITA_DI_TEMPO.test(t) || FRAZIONI.test(t) || LEGANTI.test(t) || !Number.isNaN(numeroDetto(t));
  function durate(m) {
    const C = global.SN_CONST;
    if (!C || typeof C.durataDaTesto !== 'function') return [];
    const s = String(m).toLowerCase();
    const tratti = [];
    let tratto = null;
    for (const x of s.matchAll(/\d+(?:[.,]\d+)?|[a-zà-ù]+/g)) {
      const parola = { t: x[0], inizio: x.index, fine: x.index + x[0].length };
      if (!parolaDiTempo(x[0])) { tratto = null; continue; }
      if (tratto && /^[\s'’]*$/.test(s.slice(tratto[tratto.length - 1].fine, x.index))) tratto.push(parola);
      else tratti.push(tratto = [parola]);
    }
    const out = [];
    for (const t of tratti) {
      // In coda «e» e «uno» legano alla frase dopo, non alla durata: «5 minuti e uno di 10».
      while (t.length && (LEGANTI.test(t[t.length - 1].t) || /^un[oa]?$/.test(t[t.length - 1].t))) t.pop();
      while (t.length && LEGANTI.test(t[0].t)) t.shift();
      const conUnita = t.some((p) => UNITA_DI_TEMPO.test(p.t));
      const conQuanto = t.some((p) => /^\d/.test(p.t) || FRAZIONI.test(p.t) || !Number.isNaN(numeroDetto(p.t)));
      if (!conUnita || !conQuanto) continue;
      const testo = String(m).slice(t[0].inizio, t[t.length - 1].fine);
      const secondi = Math.round(C.durataDaTesto(testo, 's'));
      if (Number.isFinite(secondi) && secondi > 0 && secondi <= 24 * 3600) out.push({ testo, valore: secondi });
    }
    return unici(out);
  }

  // L'orario intero com'è detto: «alle 7 e mezza», «alle 8 meno un quarto», «all'una», «alle 7:30», e la parte del giorno
  // («di sera», «stasera», «del pomeriggio»). Sera e mattina insieme non si leggono: niente candidati.
  // In inglese «at 7», e am o pm (#3178): un orario con am o pm lo legge solo ORA_AMPM, che sa la parte del giorno.
  const NUMERO = '(\\d{1,2}|\\p{L}+)';
  const NON_AMPM = '(?!\\s*[ap]\\.?\\s?m\\.?(?!\\p{L}))';
  const ORA_DETTA = new RegExp(`(?<![\\p{L}\\d])(?:all['’]\\s*|alle\\s+|per\\s+le\\s+|verso\\s+le\\s+|ore\\s+|at\\s+)${NUMERO}(?:[:.]([0-5]\\d))?`
    + `(?:\\s+(e|meno)\\s+(mezz[oa]|un\\s+quarto|tre\\s+quarti|\\d{1,2}|\\p{L}+))?(?![:.]?\\d)${NON_AMPM}`, 'giu');
  const ORA_AMPM = /(?<![\p{L}\d.:])(\d{1,2})(?:[:.]([0-5]\d))?\s*([ap])\.?\s?m\.?(?!\p{L})/giu;
  const ORA_CIFRE = new RegExp(`(?<![\\d.:])([01]?\\d|2[0-3])[:.]([0-5]\\d)(?![\\d.:])${NON_AMPM}`, 'gu');
  const SERA = /(?<!\p{L})(?:sera|stasera|pomeriggio|notte|stanotte)(?!\p{L})/iu;
  const MATTINA = /(?<!\p{L})(?:mattin[ao]|mattinata|stamattina|stamani|domattina)(?!\p{L})/iu;
  const NOTTE = /(?<!\p{L})(?:notte|stanotte)(?!\p{L})/iu;
  const minutiDetti = (t) => {
    const w = String(t || '').toLowerCase().replace(/\s+/g, ' ');
    if (/^mezz/.test(w)) return 30;
    if (w === 'un quarto') return 15;
    if (w === 'tre quarti') return 45;
    const n = numeroDetto(w);
    return Number.isInteger(n) && n >= 0 && n <= 59 ? n : NaN;
  };
  const hhmm = (h, min) => `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  function orari(m) {
    const s = String(m);
    const sera = SERA.test(s);
    if (sera && MATTINA.test(s)) return [];
    const notte = NOTTE.test(s);
    const allaParte = (h) => {
      if (notte) return h === 12 ? 0 : (h >= 8 && h <= 11 ? h + 12 : h);
      return sera && h >= 1 && h <= 11 ? h + 12 : h;
    };
    const out = [];
    for (const x of s.matchAll(ORA_DETTA)) {
      let h = numeroDetto(x[1]);
      let min = x[2] ? Number(x[2]) : 0;
      if (!Number.isInteger(h) || h < 0 || h > 23) continue;
      let testo = x[0];
      if (x[3] && !x[2]) {
        const piu = minutiDetti(x[4]);
        if (Number.isNaN(piu)) testo = x[0].replace(/\s+(?:e|meno)\s+\S[\s\S]*$/iu, '');
        else if (x[3].toLowerCase() === 'e') min = piu;
        else if (piu > 0) { h = (h + 23) % 24; min = 60 - piu; }
      }
      out.push({ testo: testo.trim(), valore: hhmm(allaParte(h), min) });
    }
    for (const x of s.matchAll(ORA_CIFRE)) out.push({ testo: x[0], valore: hhmm(allaParte(Number(x[1])), Number(x[2])) });
    for (const x of s.matchAll(ORA_AMPM)) {
      const h = Number(x[1]);
      if (h < 1 || h > 12) continue;
      out.push({ testo: x[0].trim(), valore: hhmm((h % 12) + (x[3].toLowerCase() === 'p' ? 12 : 0), x[2] ? Number(x[2]) : 0) });
    }
    for (const x of s.matchAll(/(?<!\p{L})mezzogiorno(?!\p{L})/giu)) out.push({ testo: x[0], valore: '12:00' });
    for (const x of s.matchAll(/(?<!\p{L})mezzanotte(?!\p{L})/giu)) out.push({ testo: x[0], valore: '00:00' });
    return unici(out);
  }
  // Un testo che dice solo un'ora («22», «dopo le 21», «le dieci di sera»), letto come l'orario di una sveglia (#3450):
  // null se dice altro o più di un'ora.
  const PRIMA_DELL_ORA = /^(?:(?:dopo|dalle|alle|verso|per|le|ore|at|a)\s+|(?:dall|all|l)['’]\s*)+/i;
  const INTORNO_ALL_ORA = /(?<!\p{L})(?:alle|di|del|della|sera|stasera|pomeriggio|notte|stanotte|mattin[ao]|mattinata|stamattina|stamani|domattina)(?!\p{L})/giu;
  function oraSola(testo) {
    const s = `alle ${String(testo == null ? '' : testo).trim().replace(PRIMA_DELL_ORA, '')}`;
    const trovate = orari(s);
    if (trovate.length !== 1) return null;
    return s.replace(trovate[0].testo, '').replace(INTORNO_ALL_ORA, '').trim() ? null : trovate[0].valore;
  }

  // Solo un indirizzo scritto per intero («apri wikipedia.org»), letto come lo legge l'apertura di sempre: un nome di file
  // («conto.pdf») è un file, non un sito. Un nome da cercare lo trova il modello.
  function domini(m) {
    const U = global.SN_URL_NAV;
    if (!U || typeof U.indirizzoChiesto !== 'function') return [];
    const out = [];
    for (const x of String(m).matchAll(/(?<![@\w.-])((?:https?:\/\/)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}(?:\/[^\s"'<>]*)?)/gi)) {
      const u = x[1].replace(/[.,;:!?)]+$/, '');
      if (/^\d+(\.\d+)+$/.test(u.replace(/^https?:\/\//i, '').split('/')[0])) continue;
      let valore = '';
      try { valore = U.indirizzoChiesto(u); } catch (_) { valore = ''; }
      if (/^https?:\/\//i.test(valore)) out.push({ testo: u, valore });
    }
    return unici(out);
  }

  const fra = (min, max) => (lista) => unici(lista.filter((c) => Number.isInteger(c.valore) && c.valore >= min && c.valore <= max));

  // ── Il catalogo ──────────────────────────────────────────────────────────────
  // `tipo` è l'azione della chat che la intenzione esegue (la stessa che chiamerebbe il modello, e un comando secco che
  // parla da sé); `pezzo` il valore che serve, coi candidati presi dal messaggio; `soloTesto` niente azione: il modello
  // risponde senza ragionamento; `famiglia` la parola con cui la nomina la domanda «nessuna». Una voce nuova: domanda
  // chiara che escluda le vicine (due sì sopra AMBIGUA e la corsia non agisce), un'azione sola; la sentinella controlla.
  const INTENZIONI = Object.freeze([
    { id: 'tema_scuro', famiglia: 'tema', domanda: 'Chiede di passare Filo al tema scuro?', tipo: 'IMPOSTA_PREFERENZA', argomenti: () => ({ chiave: 'tema', valore: 'scuro' }) },
    { id: 'tema_chiaro', famiglia: 'tema', domanda: 'Chiede di passare Filo al tema chiaro?', tipo: 'IMPOSTA_PREFERENZA', argomenti: () => ({ chiave: 'tema', valore: 'chiaro' }) },
    { id: 'zoom_piu', famiglia: 'zoom', domanda: 'Chiede di ingrandire di un passo la pagina che ha davanti (zoom avanti), senza dire una percentuale?', tipo: 'ZOOM_PAGINA', argomenti: () => ({ verso: 'in' }) },
    { id: 'zoom_meno', famiglia: 'zoom', domanda: 'Chiede di rimpicciolire di un passo la pagina che ha davanti (zoom indietro), senza dire una percentuale e senza chiedere di tornare alla grandezza normale?', tipo: 'ZOOM_PAGINA', argomenti: () => ({ verso: 'out' }) },
    { id: 'zoom_normale', famiglia: 'zoom', domanda: 'Chiede di riportare la pagina che ha davanti alla grandezza normale, quella di partenza (zoom al 100%)?', tipo: 'ZOOM_PAGINA', argomenti: () => ({ verso: 'reset' }) },
    {
      id: 'zoom_percentuale', famiglia: 'zoom', domanda: 'Chiede di mettere lo zoom (la grandezza) della pagina che ha davanti, non il volume (anche scritto «vol»), a una percentuale precisa?', tipo: 'ZOOM_PAGINA',
      pezzo: { ruolo: 'la percentuale di zoom chiesta', candidati: (m) => fra(25, 500)(numeri(m)) }, argomenti: (v) => ({ percentuale: v }),
    },
    { id: 'volume_su', famiglia: 'volume', domanda: 'Chiede di alzare un po\' il volume di tutto il computer (non di un programma o di un sito che nomina), senza dire a quanto?', tipo: 'VOLUME', argomenti: () => ({ verso: 'su' }) },
    { id: 'volume_giu', famiglia: 'volume', domanda: 'Chiede di abbassare un po\' il volume di tutto il computer (non di un programma o di un sito che nomina), senza toglierlo del tutto e senza dire a quanto?', tipo: 'VOLUME', argomenti: () => ({ verso: 'giu' }) },
    { id: 'volume_muto', famiglia: 'volume', domanda: 'Chiede di togliere del tutto l\'audio di tutto il computer (muto, silenzio), non di un programma o di un sito che nomina?', tipo: 'VOLUME', argomenti: () => ({ muto: true }) },
    {
      id: 'volume_livello', famiglia: 'volume', domanda: 'Chiede di mettere il volume di tutto il computer (l\'audio, non lo zoom; non di un programma o di un sito che nomina) a un livello preciso?', tipo: 'VOLUME',
      pezzo: { ruolo: 'il livello di volume chiesto', candidati: (m) => fra(0, 100)(numeri(m)) }, argomenti: (v) => ({ livello: v }),
    },
    {
      id: 'timer', famiglia: 'timer', domanda: 'Chiede di far partire adesso un timer (un conto alla rovescia) di una durata precisa?', tipo: 'TIMER',
      pezzo: { ruolo: 'la durata del timer', candidati: durate }, argomenti: (v) => ({ secondi: v }),
    },
    {
      id: 'sveglia', famiglia: 'sveglia', domanda: 'Chiede di mettere una sveglia sola, per oggi o domani, a un orario preciso, senza ripeterla e senza una cosa da ricordare?', tipo: 'SVEGLIA',
      pezzo: { ruolo: 'l\'orario della sveglia', candidati: orari }, argomenti: (v) => ({ orario: v }),
    },
    {
      id: 'apri_sito', famiglia: 'sito', domanda: 'Chiede di aprire un sito di cui scrive l\'indirizzo, e solo di aprirlo?', tipo: 'NAVIGA',
      pezzo: { ruolo: 'l\'indirizzo del sito da aprire', candidati: domini }, argomenti: (v) => ({ url: v }),
    },
    { id: 'risposta_breve', famiglia: 'risposta breve', domanda: 'È un saluto, un ringraziamento, o una domanda di cultura generale a cui si risponde a memoria in una o due frasi, senza cercare niente, senza fare niente e senza sapere com\'è adesso il computer, Filo, una sveglia o un timer?', soloTesto: true },
  ]);
  // Sta in piedi da sola (#3178): un classificatore che risponde a ogni domanda per conto suo non sa cosa siano «queste
  // cose», e leggeva la domanda al contrario. Nomina ogni famiglia del catalogo; gli esempi di «altro» stanno nei criteri.
  const NESSUNA = Object.freeze({
    id: 'nessuna',
    domanda: 'Il messaggio chiede più cose insieme, oppure una cosa che non sta in questo elenco: cambiare il tema chiaro o scuro, '
      + 'lo zoom della pagina, il volume del computer, far partire un timer, mettere una sveglia, aprire un sito di cui scrive '
      + 'l\'indirizzo, un saluto o una domanda con risposta breve a memoria?',
    criteri: Object.freeze({
      true: 'Sì: più cose insieme, o una cosa fuori dall\'elenco: cercare sul web, il meteo, le notizie, leggere o riassumere '
        + 'una pagina, aprire un sito per nome senza l\'indirizzo, togliere o fermare una sveglia o un timer, sapere a che ora '
        + 'suona una sveglia, un promemoria, una sveglia che si ripete o per un altro giorno, una cosa da fare su un\'altra scheda, '
        + 'una richiesta detta al negativo, un lavoro in più passi.',
      false: 'No: chiede una cosa sola, e sta nell\'elenco.',
    }),
  });
  // Due intenzioni che portano allo stesso risultato: due sì insieme non sono un dubbio.
  const EQUIVALENTI = Object.freeze([[{ id: 'zoom_normale' }, { id: 'zoom_percentuale', valore: 100 }]]);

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
    questions.i_nessuna = domandaDi(NESSUNA.domanda, NESSUNA.criteri);
    return { state: { contesto: CONTESTO, messaggio: m }, questions, voci };
  }

  // La probabilità di «sì» fra 0 e 1, null se la risposta non ne porta una: la stessa lettura della ricerca fra i feedback.
  function probabilita(risposta) {
    const M = global.SN_MANAGE_SEARCH;
    if (M && typeof M.probabilityOf === 'function') return M.probabilityOf(risposta);
    return typeof risposta === 'number' && Number.isFinite(risposta) ? Math.min(1, Math.max(0, risposta)) : null;
  }

  // Il più probabile fra `voci` ({ chiave, valore }), se sta sopra `soglia` e nessun altro passa AMBIGUA.
  function unoSolo(voci, answers, soglia) {
    const lette = voci.map((v) => ({ ...v, p: probabilita(answers[v.chiave]) }));
    if (lette.some((v) => v.p == null)) return null;
    lette.sort((a, b) => b.p - a.p);
    const [primo, secondo] = lette;
    if (!primo || primo.p < soglia || (secondo && secondo.p >= AMBIGUA)) return { incerta: true, p: primo ? primo.p : 0 };
    return primo;
  }

  // Il valore del pezzo di una voce: il candidato solo, o quello scelto; INCERTO se il classificatore non lo sa.
  const INCERTO = Symbol('incerto');
  function valoreDi(voce, answers, soglia) {
    if (!voce.candidati) return undefined;
    if (voce.candidati.length === 1) return voce.candidati[0].valore;
    const pezzo = unoSolo(voce.candidati.map((c, k) => ({ chiave: `p_${voce.id}_${k + 1}`, valore: c.valore })), answers, soglia);
    return !pezzo || pezzo.incerta ? INCERTO : pezzo.valore;
  }
  const combacia = (e, id, valore) => e.id === id && (!('valore' in e) || e.valore === valore);
  const equivalenti = (a, va, b, vb) => EQUIVALENTI.some(([x, y]) => (combacia(x, a, va) && combacia(y, b, vb)) || (combacia(x, b, vb) && combacia(y, a, va)));

  // La soglia di chi la decide, in quest'ordine: l'utente (Preferenze), l'owner (Modelli predefiniti), il valore di
  // partenza del modello che ha risposto, SOGLIA. Un valore fuori dai limiti non conta.
  function sogliaIn(v, limiti = LIMITI_SOGLIA) {
    if (v == null || v === '' || typeof v === 'boolean') return null;
    let n = typeof v === 'number' ? v : Number(String(v).trim().replace('%', '').replace(',', '.'));
    if (!Number.isFinite(n)) return null;
    if (n > 1 && n <= 100) n /= 100;
    n = Math.round(n * 1000) / 1000;
    return n >= limiti[0] && n <= limiti[1] ? n : null;
  }
  function sogliaDiPartenza(modello) {
    const id = String(modello || '').trim().toLowerCase();
    if (!id) return SOGLIA;
    return SOGLIE_PROVATE[id] != null ? SOGLIE_PROVATE[id] : (SOGLIE_PROVATE[id.split(':')[0]] != null ? SOGLIE_PROVATE[id.split(':')[0]] : SOGLIA);
  }
  // La stessa, a partire da come la funzione nomina il modello (un nome del registro o un id), per le pagine.
  function sogliaDiPartenzaDelRef(ref, registry) {
    const K = global.SN_CONST;
    const S = global.SN_STIMA_COSTO;
    const primo = K && typeof K.parseModelRefs === 'function' ? K.parseModelRefs(ref || '')[0] : String(ref || '').split(',')[0].trim();
    const voce = primo && S && typeof S.voceDi === 'function' ? S.voceDi(primo, registry || {}) : null;
    const nelRegistro = !S && primo && registry && registry[primo] ? registry[primo].model || registry[primo].openrouter : '';
    return sogliaDiPartenza(voce ? voce.model : (nelRegistro || primo));
  }
  function sogliaPer({ utente = null, owner = null, modello = '' } = {}) {
    const u = sogliaIn(utente);
    if (u != null) return u;
    const o = sogliaIn(owner);
    return o != null ? o : sogliaDiPartenza(modello);
  }

  // Il classificatore come lo scrive la pagina sulla privacy, che si genera col pacchetto mentre il modello si cambia
  // dalla configurazione: pagina e chat mettono al suo posto `nomeNelDocumento` dei modelli in uso (#3273). La frase del
  // documento e il modello provato sul banco restano insieme: tests/unit/corsiaVeloce.test.mjs.
  const NEL_DOCUMENTO = 'il modello di decisione di Perplexity';
  const FAMIGLIA_NEL_DOCUMENTO = 'perplexity/pplx-decider';
  function nomeNelDocumento(modelli) {
    const K = global.SN_CONST || {};
    const nomi = (Array.isArray(modelli) ? modelli : [modelli]).map((m) => String(m || '').trim()).filter(Boolean).map((id) => {
      const stretto = K.narrowModelRule ? K.narrowModelRule(id) : null;
      if (stretto && stretto.prefix === FAMIGLIA_NEL_DOCUMENTO) return NEL_DOCUMENTO;
      const chi = stretto || (K.modelProducer ? K.modelProducer(id) : null);
      return `il modello ${id.split('/').pop()}${chi ? ` di ${chi.nome}` : ''}`;
    });
    return [...new Set(nomi)].join(' o ') || NEL_DOCUMENTO;
  }

  // Le risposte del classificatore → { intenzione, confidenza, chiamata | soloTesto }; `intenzione: 'nessuna'` vuol dire
  // il turno di sempre. `chiamata` ha la forma di una chiamata di strumento del modello, per il giro della chat.
  function leggi(req, answers, { soglia = SOGLIA } = {}) {
    const nessuna = { intenzione: 'nessuna', confidenza: 0, chiamata: null, soloTesto: false };
    if (!req || !answers || typeof answers !== 'object') return nessuna;
    soglia = sogliaIn(soglia) != null ? sogliaIn(soglia) : SOGLIA;
    const pNessuna = probabilita(answers.i_nessuna);
    if (pNessuna == null || pNessuna >= AMBIGUA) return { ...nessuna, confidenza: pNessuna || 0 };
    const lette = req.voci.map((voce) => ({ voce, p: probabilita(answers[`i_${voce.id}`]) }));
    if (lette.some((v) => v.p == null)) return nessuna;
    lette.sort((a, b) => b.p - a.p);
    const [primo, ...altri] = lette;
    if (!primo || primo.p < soglia) return { ...nessuna, confidenza: primo ? primo.p : 0 };
    const voce = primo.voce;
    const it = INTENZIONI.find((x) => x.id === voce.id);
    const valore = valoreDi(voce, answers, soglia);
    if (valore === INCERTO) return { ...nessuna, confidenza: primo.p };
    const rivali = altri.filter((v) => v.p >= AMBIGUA);
    if (rivali.some((r) => !equivalenti(voce.id, valore, r.voce.id, valoreDi(r.voce, answers, soglia)))) return { ...nessuna, confidenza: primo.p };
    if (it.soloTesto) return { intenzione: it.id, confidenza: primo.p, chiamata: null, soloTesto: true };
    const T = global.SN_ACTION_TOOLS;
    const def = T && T.TOOLS[it.tipo];
    if (!def) return nessuna;
    const [strumento, azione] = def.via;
    return {
      intenzione: it.id, confidenza: primo.p, soloTesto: false,
      chiamata: { id: `corsia_${it.id}`, name: strumento, arguments: JSON.stringify({ azione, ...it.argomenti(valore) }) },
    };
  }

  global.SN_CORSIA_VELOCE = {
    CONTESTO, SOGLIA, AMBIGUA, LIMITI_SOGLIA, SOGLIE_PROVATE, MAX_MESSAGGIO, INTENZIONI, NESSUNA, EQUIVALENTI, richiesta, leggi,
    numeroDetto, oraSola, sogliaIn, sogliaDiPartenza, sogliaDiPartenzaDelRef, sogliaPer, NEL_DOCUMENTO, nomeNelDocumento,
    candidati: { numeri, durate, orari, domini },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
