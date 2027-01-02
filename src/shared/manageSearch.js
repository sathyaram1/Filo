// Logica PURA della ricerca «a senso» della dashboard di gestione (filo://manage/),
// separata dalla UI per provarla senza aprire Electron. `keywordSearch` è il RIPIEGO
// per quando il modello non c'è.

(function (global) {
  'use strict';

  // Quanto testo di ogni feedback passa al modello: abbastanza per capirne il senso,
  // senza gonfiare contesto e costo con testi lunghissimi.
  const MAX_TEXT = 500;

  // Nome esplicito o ripiego calcolato dal testo, stesso criterio del resto della dashboard.
  function titleOf(fb) {
    const name = fb && fb.name;
    if (name && String(name).trim()) return String(name).trim();
    const FB = global.SN_FEEDBACK;
    if (FB && typeof FB.fallbackName === 'function') {
      const fn = FB.fallbackName(fb && fb.text);
      if (fn) return String(fn);
    }
    return '(senza titolo)';
  }

  const perModello = (text, tetto) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, tetto);

  // Riduce la lista di feedback ai campi utili alla ricerca. Salta quelli senza
  // id (non selezionabili) e normalizza/tronca il testo. `testi`: quelli letti dal main per le righe leggere (nelTesto).
  function buildCandidates(feedbacks, maxText, testi = null) {
    const list = Array.isArray(feedbacks) ? feedbacks : [];
    const tetto = Number(maxText) > 0 ? Number(maxText) : MAX_TEXT;
    const out = [];
    for (const fb of list) {
      const id = fb && (fb._id || fb.id);
      if (!id) continue;
      const dalMain = testi && testi[id];
      out.push({ id: String(id), title: titleOf(fb), text: dalMain ? dalMain.testo.slice(0, tetto) : perModello(fb.text, tetto) });
    }
    return out;
  }

  // La metà della ricerca che ha bisogno del testo intero, per chi ce l'ha (il main): { id: { testo, parole } }, con
  // l'inizio che passa al modello e le parole cercate che ci sono, ovunque stiano.
  function nelTesto(feedbacks, query, maxText) {
    const tokens = tokensOf(query);
    const out = {};
    for (const fb of Array.isArray(feedbacks) ? feedbacks : []) {
      if (!fb || !fb._id) continue;
      const text = String(fb.text || '').toLowerCase();
      out[fb._id] = { testo: perModello(fb.text, maxText || CLASSIFIER.MAX_TEXT), parole: tokens.filter((t) => text.includes(t)) };
    }
    return out;
  }

  // Lo stesso per il main, che non può fermarsi su migliaia di testi lunghi (#3413): `fetta` è quella di righeSuDisco.js.
  const PER_FETTA = 25;
  async function nelTestoAFette(feedbacks, query, { maxText, fetta }) {
    const list = Array.isArray(feedbacks) ? feedbacks : [];
    const out = {};
    for (let i = 0; i < list.length; i += PER_FETTA) {
      Object.assign(out, nelTesto(list.slice(i, i + PER_FETTA), query, maxText));
      // eslint-disable-next-line no-await-in-loop
      if (fetta.scaduta()) await fetta.pausa();
    }
    return out;
  }

  // Chiede una risposta SOLO JSON, così parseRanking la può leggere.
  function buildPrompt(query, candidates) {
    const q = String(query || '').trim();
    const list = Array.isArray(candidates) ? candidates : [];
    const lines = list.map((c, i) =>
      `${i + 1}. id=${c.id}\n   titolo: ${c.title}\n   testo: ${c.text || '(vuoto)'}`
    ).join('\n\n');
    return [
      'Sei il motore di ricerca semantica della dashboard dei feedback di Filo.',
      "L'utente descrive con parole sue un feedback che vuole ritrovare, spesso con un ricordo vago e non con le parole esatte usate all'epoca.",
      "Capisci il SIGNIFICATO e l'intento della ricerca (non solo le parole) e ordina i feedback dal più pertinente al meno pertinente.",
      '',
      `RICERCA: ${q}`,
      '',
      'FEEDBACK:',
      lines || '(nessun feedback)',
      '',
      'Rispondi SOLO con un array JSON, dal più pertinente al meno pertinente, includendo solo i feedback davvero attinenti (ometti quelli chiaramente non pertinenti).',
      'Ogni elemento ha la forma {"id":"<id del feedback>","reason":"<perché è pertinente, breve, in italiano>"}.',
      'Non scrivere nulla fuori dal JSON.',
    ].join('\n');
  }

  function buildMessages(query, candidates) {
    return [{ role: 'user', content: buildPrompt(query, candidates) }];
  }

  function stripFence(t) {
    let s = String(t == null ? '' : t).trim();
    if (s.startsWith('```')) s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
    return s;
  }

  // Tollera testo prima e dopo e i recinti markdown.
  function extractJson(text) {
    const s = stripFence(text);
    try { return JSON.parse(s); } catch (_) { /* proviamo a ritagliare */ }
    const aStart = s.indexOf('[');
    const aEnd = s.lastIndexOf(']');
    if (aStart >= 0 && aEnd > aStart) {
      try { return JSON.parse(s.slice(aStart, aEnd + 1)); } catch (_) {}
    }
    const oStart = s.indexOf('{');
    const oEnd = s.lastIndexOf('}');
    if (oStart >= 0 && oEnd > oStart) {
      try { return JSON.parse(s.slice(oStart, oEnd + 1)); } catch (_) {}
    }
    return null;
  }

  // Filtra agli id realmente esistenti e toglie i duplicati; se la risposta non è
  // interpretabile torna [] e il chiamante ripiega sulle parole.
  function parseRanking(modelText, validIds) {
    const valid = validIds instanceof Set
      ? validIds
      : new Set((Array.isArray(validIds) ? validIds : []).map(String));
    let parsed = extractJson(modelText);
    if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
      parsed = parsed.results || parsed.feedbacks || parsed.ranking || parsed.items || parsed.matches || null;
    }
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const el of parsed) {
      let id = null;
      let reason = '';
      if (typeof el === 'string') {
        id = el;
      } else if (el && typeof el === 'object') {
        id = el.id != null ? el.id : (el.feedbackId != null ? el.feedbackId : el._id);
        reason = el.reason || el.motivo || el.why || '';
      }
      if (id == null) continue;
      id = String(id);
      if (!valid.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push({ id, reason: String(reason || '').trim() });
    }
    return out;
  }

  // Ripiego per PAROLE: titolo peso 3, testo peso 1, e solo i feedback con almeno una
  // parola in comune. Usato quando il modello non c'è o la sua risposta non è valida.
  function keywordSearch(feedbacks, query, testi = null) {
    const tokens = tokensOf(query);
    const list = Array.isArray(feedbacks) ? feedbacks : [];
    if (!tokens.length) return [];
    const scored = [];
    for (const fb of list) {
      const id = fb && (fb._id || fb.id);
      if (!id) continue;
      const title = titleOf(fb).toLowerCase();
      const dalMain = testi && testi[id];
      const text = dalMain ? '' : String(fb.text || '').toLowerCase();
      let score = 0;
      const matched = [];
      for (const tok of tokens) {
        if (title.includes(tok)) { score += 3; if (!matched.includes(tok)) matched.push(tok); }
        else if (dalMain ? dalMain.parole.includes(tok) : text.includes(tok)) { score += 1; if (!matched.includes(tok)) matched.push(tok); }
      }
      if (score > 0) {
        scored.push({
          id: String(id), score,
          reason: matched.length ? `Contiene: ${matched.join(', ')}` : '',
        });
      }
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.map((s) => ({ id: s.id, reason: s.reason }));
  }

  // ── Fra le domande (#2976.1) ───────────────────────────────────────────────
  // Solo confronti di testo: sono poche centinaia, e la risposta deve arrivare mentre si scrive.

  /** Il testo senza maiuscole né accenti. PURA. */
  function piana(s) { return String(s == null ? '' : s).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase(); }

  /** «D-83», «d83», «D 83», «83», «domanda 83» → 83; null se non è il numero di una domanda. PURA. */
  function numeroDomanda(query) {
    const m = /^\s*(?:domanda\s+)?(?:d\s*[-–—]?\s*)?0*([1-9]\d{0,8})\s*$/i.exec(String(query || ''));
    return m ? Number(m[1]) : null;
  }

  // Al più un errore di battitura: una lettera in più, in meno, diversa, o due vicine scambiate.
  function quasi(a, b) {
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    let x = a.length;
    let y = b.length;
    while (x > i && y > i && a[x - 1] === b[y - 1]) { x--; y--; }
    return (x - i <= 1 && y - i <= 1) || (x - i === 2 && y - i === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]);
  }
  const TYPO_MIN = 5;   // sotto, una lettera di differenza è quasi sempre un'altra parola

  const schede = new WeakMap();
  function schedaDi(d) {
    let s = schede.get(d);
    if (s) return s;
    const ops = Array.isArray(d.opzioni) ? d.opzioni : [];
    const titolo = piana(`${d.id || ''} ${d.titolo || ''}`);
    const testo = piana([d.proposta, d.contesto, d.problema, d.principio, d.gruppo, d.consiglio && d.consiglio.perche,
      ...ops.flatMap((o) => (o ? [o.testo, o.pro, o.contro] : [])),
      ...(Array.isArray(d.passi) ? d.passi : []).map((p) => p && p.testo),
      ...(Array.isArray(d.conversazione) ? d.conversazione : []).map((t) => t && t.testo)].filter(Boolean).join('\n'));
    // Le note stanno chiuse nella domanda: valgono meno di ciò che si legge subito.
    const note = piana(d.notePerAgenti);
    s = { titolo, testo, note, parole: null };
    schede.set(d, s);
    return s;
  }
  const paroleDi = (s) => s.parole || (s.parole = [...new Set(`${s.titolo} ${s.testo} ${s.note}`.split(/[^\p{L}\p{N}]+/u))].filter((w) => w.length >= TYPO_MIN - 1));
  const pesoDi = (s, p) => (s.titolo.includes(p) ? 3 : s.testo.includes(p) ? 1 : s.note.includes(p) ? 0.25 : 0);
  // Anche l'inizio di una parola più lunga, perché si cerca mentre la si scrive.
  const quasiInizio = (p, w) => [-1, 0, 1].some((k) => p.length + k <= w.length && quasi(p, w.slice(0, p.length + k)));

  /**
   * Le domande che rispondono a `query`, aperte e chiuse insieme: → { ids, parole, numero } con le parole da evidenziare,
   * o null se non c'è ancora niente da cercare. Un numero porta in cima la sua domanda; le parole valgono in qualunque
   * ordine e senza accenti, e un errore di battitura si perdona solo a quella che altrimenti non c'è da nessuna parte. PURA.
   */
  function cercaDomande(domande, query) {
    const lista = (Array.isArray(domande) ? domande : []).filter((d) => d && d.id);
    const recente = (a, b) => (Number(b.modificataIl || b.creataIl) || 0) - (Number(a.modificataIl || a.creataIl) || 0);
    const numero = numeroDomanda(query);
    if (numero != null) {
      const intero = new RegExp(`(?<!\\d)${numero}(?!\\d)`);
      const posto = (d) => {
        if (d.id === `D-${numero}`) return 0;
        const s = schedaDi(d);
        return String(d.id).startsWith(`D-${numero}`) ? 1 : intero.test(s.titolo) || intero.test(s.testo) ? 2 : 3;
      };
      const ids = lista.map((d) => ({ d, p: posto(d) })).filter((x) => x.p < 3)
        .sort((a, b) => a.p - b.p || recente(a.d, b.d)).map((x) => x.d.id);
      return { ids, parole: [String(numero)], numero };
    }
    const cercate = [...new Set(tokensOf(piana(query)))];
    if (!cercate.length) return null;
    const voti = new Map(lista.map((d) => [d, { n: 0, peso: 0 }]));
    const parole = [];
    for (const p of cercate) {
      let trovate = lista.map((d) => [d, pesoDi(schedaDi(d), p)]).filter((x) => x[1]);
      if (trovate.length) parole.push(p);
      else if (p.length >= TYPO_MIN) {
        trovate = lista.map((d) => {
          const vicine = paroleDi(schedaDi(d)).filter((w) => quasiInizio(p, w));
          for (const w of vicine) if (!parole.includes(w)) parole.push(w);
          return [d, Math.max(0, ...vicine.map((w) => pesoDi(schedaDi(d), w)))];
        }).filter((x) => x[1]);
      }
      for (const [d, peso] of trovate) { const v = voti.get(d); v.n += 1; v.peso += peso; }
    }
    // Chi ha più parole fra quelle cercate: con «canone annuale» non arrivano anche tutte le domande che dicono «annuale».
    const max = Math.max(0, ...[...voti.values()].map((v) => v.n));
    const ids = max ? lista.filter((d) => voti.get(d).n === max)
      .sort((a, b) => voti.get(b).peso - voti.get(a).peso || recente(a, b)).map((d) => d.id) : [];
    return { ids, parole, numero: null };
  }

  // ── Classificatore (#1118) ─────────────────────────────────────────────────
  // Un classificatore (Jev) non ordina un elenco: risponde a domande chiuse con una probabilità. A ogni feedback si
  // fa la stessa domanda, «è quello che cerca?», e le richieste partono in parallelo. Ogni domanda porta il SUO
  // feedback e la ricerca sta nello stato condiviso: così nessuna risposta dipende dal trovare il feedback giusto in
  // un elenco. Un tetto di richieste al minuto c'è, quindi ne vanno più d'uno per richiesta.
  const CLASSIFIER = Object.freeze({ BATCH: 16, PARALLEL: 8, THRESHOLD: 0.5, MAX_TEXT: 1000 });

  const CLASSIFIER_CONTEXT = 'Chi gestisce Filo cerca, fra i feedback che ha ricevuto, quello descritto in «ricerca». '
    + 'Lo descrive con parole sue: spesso è un ricordo vago, non le parole scritte nel feedback.';
  const CLASSIFIER_QUESTION = 'Il feedback qui sotto è quello che la ricerca descrive, o parla della stessa cosa?';
  const CLASSIFIER_CRITERIA = Object.freeze({
    true: 'Parla di quello che la ricerca descrive, anche con parole diverse.',
    false: 'Parla d\'altro, o con la ricerca ha in comune solo qualche parola.',
  });

  function tokensOf(query) {
    return String(query || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 2);
  }

  // Prima i feedback che hanno parole in comune con la ricerca: sono i più probabili, e così i primi risultati
  // arrivano subito. Gli altri restano nell'ordine della lista.
  function classifierOrder(candidates, query) {
    const list = Array.isArray(candidates) ? candidates.slice() : [];
    const tokens = tokensOf(query);
    if (!tokens.length) return list;
    const score = (c) => {
      const t = String((c && c.title) || '').toLowerCase();
      const x = String((c && c.text) || '').toLowerCase();
      let n = 0;
      for (const tok of tokens) n += t.includes(tok) ? 3 : (x.includes(tok) ? 1 : 0);
      return n;
    };
    return list.map((c, i) => ({ c, i, s: score(c) }))
      .sort((a, b) => (b.s - a.s) || (a.i - b.i))
      .map((e) => e.c);
  }

  // Le richieste per il classificatore: [{ state, questions, ids }], dove `ids[k]` è il feedback della domanda
  // `f<k+1>`. I nomi delle domande li sceglie Filo, mai l'id di un feedback.
  function buildDecisionRequests(query, candidates, batch) {
    const q = String(query || '').trim();
    const per = Math.max(1, Math.floor(Number(batch) || CLASSIFIER.BATCH));
    const list = (Array.isArray(candidates) ? candidates : []).filter((c) => c && c.id != null && c.id !== '');
    const out = [];
    for (let i = 0; i < list.length; i += per) {
      const gruppo = list.slice(i, i + per);
      const questions = {};
      gruppo.forEach((c, k) => {
        const testo = String(c.text || '').replace(/\s+/g, ' ').trim().slice(0, CLASSIFIER.MAX_TEXT);
        questions[`f${k + 1}`] = {
          type: 'noul',
          instructions: `${CLASSIFIER_QUESTION}\n\nTitolo: ${String(c.title || '(senza titolo)')}\nTesto: ${testo || '(vuoto)'}`,
          criteria: { ...CLASSIFIER_CRITERIA },
        };
      });
      out.push({ state: { contesto: CLASSIFIER_CONTEXT, ricerca: q }, questions, ids: gruppo.map((c) => String(c.id)) });
    }
    return out;
  }

  // La probabilità che la risposta sia «sì», fra 0 e 1; null se la risposta non ne porta una.
  function probabilityOf(answer) {
    if (answer === true) return 1;
    if (answer === false) return 0;
    if (typeof answer === 'number') return Number.isFinite(answer) ? Math.min(1, Math.max(0, answer)) : null;
    if (!answer || typeof answer !== 'object') return null;
    for (const k of ['noul', 'probability', 'value', 'score']) {
      const v = answer[k];
      if (typeof v === 'number' && Number.isFinite(v)) return Math.min(1, Math.max(0, v));
      if (typeof v === 'boolean') return v ? 1 : 0;
    }
    return null;
  }

  // Le risposte di una richiesta → { hits: [{ id, p }] sopra la soglia, letti, senza: quanti non hanno risposta }.
  function hitsFromAnswers(request, answers, threshold) {
    const soglia = Number.isFinite(Number(threshold)) ? Number(threshold) : CLASSIFIER.THRESHOLD;
    const ids = (request && Array.isArray(request.ids)) ? request.ids : [];
    const a = answers && typeof answers === 'object' ? answers : {};
    const hits = [];
    let senza = 0;
    ids.forEach((id, k) => {
      const nome = `f${k + 1}`;
      const p = Object.prototype.hasOwnProperty.call(a, nome) ? probabilityOf(a[nome]) : null;
      if (p == null) { senza++; return; }
      if (p >= soglia) hits.push({ id, p });
    });
    return { hits, letti: ids.length - senza, senza };
  }

  // Dal più probabile al meno; a parità resta l'ordine in cui sono arrivati.
  function rankHits(hits) {
    return (Array.isArray(hits) ? hits : []).map((h, i) => ({ h, i }))
      .sort((a, b) => (b.h.p - a.h.p) || (a.i - b.i))
      .map((e) => e.h);
  }

  global.SN_MANAGE_SEARCH = {
    MAX_TEXT,
    CLASSIFIER,
    buildCandidates,
    buildPrompt,
    buildMessages,
    parseRanking,
    keywordSearch,
    piana,
    numeroDomanda,
    cercaDomande,
    nelTesto,
    nelTestoAFette,
    classifierOrder,
    buildDecisionRequests,
    probabilityOf,
    hitsFromAnswers,
    rankHits,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
