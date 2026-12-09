// Le memorie dell'utente (SPEC-CONTESTO § Le memorie, fase 6): in quale modulo va una memoria, l'indice delle memorie per
// argomento, i conti dei due tetti e il riordino a segni, che sposta righe senza riscriverle. Logica pura: il disco lo
// tocca src/shared/filoMemory.js, il modello src/main/services/chiamateModello.js. Sentinella tests/unit/memorie.test.mjs.

(function (global) {
  'use strict';

  // Chi è l'utente e le preferenze (le lezioni comprese): sempre interi nella parte dell'utente.
  const PROFILO = 'PROFILO';
  const PREFERENZE = 'PREFERENZE';
  const BASE = Object.freeze([PROFILO, PREFERENZE]);
  const TITOLO_MAX = 60;
  // La frase dell'indice: la prima riga della memoria, fino al primo punto. Oltre, si vede che è tagliata.
  const FRASE_MAX = 160;

  const Q = () => global.SN_QUADERNO;
  const token = (s) => (global.SN_FILO_CONTESTO ? global.SN_FILO_CONTESTO.stimaToken(s) : Math.ceil(String(s || '').length / 2));
  const unaRiga = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const grafemi = (s) => Array.from(String(s));
  const chiaveTitolo = (s) => unaRiga(String(s || '').replace(/_/g, ' ')).toLowerCase();
  const righeDi = (t) => String(t || '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  const eBase = (nome) => BASE.includes(nome);

  // I nomi dei moduli di prima sono in maiuscolo col trattino basso (VIAGGI_IN_TRENO): si leggono «Viaggi in treno».
  function titolo(nome) {
    const n = String(nome || '');
    if (!/^[A-Z0-9_]+$/.test(n)) return n;
    const t = n.replace(/_/g, ' ').toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function argomenti(memory) {
    return Object.entries(memory && typeof memory === 'object' ? memory : {})
      .filter(([nome, v]) => !eBase(nome) && typeof v === 'string')
      .map(([nome, v]) => ({ modulo: nome, titolo: titolo(nome), righe: righeDi(v) }))
      .filter((a) => a.righe.length);
  }

  // Dove va una memoria: senza argomento (o «preferenze») fra le preferenze, «chi» in chi è l'utente, altrimenti nella
  // memoria per argomento con quel titolo, ritrovata anche con maiuscole o trattini diversi; se non c'è, una nuova.
  const CHI = new Set(['chi', 'chi è', 'chi è l\'utente', 'chi e l\'utente', 'profilo', 'utente', 'chi sei']);
  function moduloDi(argomento, memory) {
    const a = unaRiga(argomento);
    const k = chiaveTitolo(a);
    if (!k || k === 'preferenze' || k === 'preferenza') return { modulo: PREFERENZE, nuovo: false };
    if (CHI.has(k)) return { modulo: PROFILO, nuovo: false };
    for (const nome of Object.keys(memory && typeof memory === 'object' ? memory : {})) {
      if (!eBase(nome) && chiaveTitolo(nome) === k) return { modulo: nome, nuovo: false };
    }
    const t = grafemi(a);
    return { modulo: t.length > TITOLO_MAX ? t.slice(0, TITOLO_MAX).join('').trim() : a, nuovo: true };
  }

  function frase(righe) {
    const prima = (Array.isArray(righe) ? righe : righeDi(righe))[0] || '';
    const fine = prima.search(/[.!?](\s|$)/);
    const corta = fine >= 0 ? prima.slice(0, fine + 1) : prima;
    const g = grafemi(corta);
    const taglio = g.length > FRASE_MAX ? `${g.slice(0, FRASE_MAX).join('').trimEnd()}…` : corta;
    return taglio === prima || (fine >= 0 && taglio === corta && grafemi(corta).length <= FRASE_MAX && righeDi(prima).length)
      ? taglio
      : taglio;
  }

  const INTESTAZIONE_INDICE = 'MEMORIE PER ARGOMENTO (qui il titolo e la prima frase; il testo intero con memoria(leggi) e argomento):';
  const SENZA_FRASI = '(solo i titoli: con le frasi l\'indice passava il suo tetto)';

  // L'indice per la parte dell'utente. Mai un argomento tolto in silenzio: oltre il tetto restano i titoli e lo si dice;
  // a rimetterlo nel tetto ci pensa il riordino.
  function indice(memory, { tetto = Infinity } = {}) {
    const lista = argomenti(memory);
    if (!lista.length) return { testo: '', token: 0, senzaFrasi: false, argomenti: 0 };
    const conFrasi = [INTESTAZIONE_INDICE, ...lista.map((a) => `- ${a.titolo}: ${frase(a.righe)}`)].join('\n');
    if (token(conFrasi) <= tetto) return { testo: conFrasi, token: token(conFrasi), senzaFrasi: false, argomenti: lista.length };
    const soloTitoli = [INTESTAZIONE_INDICE, SENZA_FRASI, ...lista.map((a) => `- ${a.titolo}`)].join('\n');
    return { testo: soloTitoli, token: token(soloTitoli), senzaFrasi: true, argomenti: lista.length };
  }

  // I due conti dei tetti: chi è l'utente più le preferenze, e l'indice con le frasi.
  function conti(memory) {
    const m = memory && typeof memory === 'object' ? memory : {};
    const base = token(`${m[PROFILO] || ''}\n${m[PREFERENZE] || ''}`.trim());
    return { base, indice: indice(m).token };
  }
  function oltre(memory, tetti) {
    const c = conti(memory);
    const t = tetti || {};
    return c.base > Number(t.memoria) || c.indice > Number(t.indice);
  }

  // ── Riordino ──────────────────────────────────────────────────────────────
  // Il modello vede le righe di chi è e delle preferenze coi loro segni ([R3]) e gli argomenti coi titoli, e risponde
  // solo con spostamenti: nessuna riga si riscrive né si perde, e ognuna porta con sé fonti e correzioni del quaderno.
  function perRiordino(memory) {
    const rif = new Map();
    const blocchi = [];
    let r = 0;
    for (const nome of BASE) {
      const righe = righeDi(memory && memory[nome]);
      const testo = righe.map((riga) => { r += 1; rif.set(`R${r}`, { modulo: nome, riga }); return `[R${r}] ${riga}`; });
      blocchi.push(`${nome === PROFILO ? 'CHI È L\'UTENTE' : 'PREFERENZE'}:\n${testo.join('\n') || '(vuoto)'}`);
    }
    const lista = argomenti(memory);
    blocchi.push(`MEMORIE PER ARGOMENTO:\n${lista.map((a) => `- ${a.titolo} (${a.righe.length} righe): ${frase(a.righe)}`).join('\n') || '(nessuna)'}`);
    return { testo: blocchi.join('\n\n'), rif, righe: r, argomenti: lista.length };
  }

  const ISTRUZIONI_RIORDINO = [
    'Tieni in ordine la memoria che Filo, il browser in cui lavori, ha del suo utente. Chi è l\'utente e le preferenze vanno ogni volta al modello per intero; le memorie per argomento solo col titolo e la prima frase, e il resto lo legge quando gli serve.',
    'Ricevi le righe di chi è l\'utente e delle preferenze, ognuna col suo segno ([R3]), e i titoli delle memorie per argomento. Quando passano i loro tetti, sposta i dettagli in memorie per argomento: lascia in chi è e nelle preferenze quello che serve quasi a ogni risposta (nome, lavoro, come vuole le risposte), e sposta il resto (persone, animali, progetti, viaggi, gusti precisi) sotto un argomento esistente o nuovo. Unisci gli argomenti che parlano della stessa cosa quando sono troppi.',
    'Non riscrivi niente: sposti righe intere. Il titolo di un argomento nuovo è breve (una o tre parole), in italiano. La prima riga spostata in un argomento nuovo diventa la sua frase nell\'indice.',
    'Rispondi solo con un oggetto JSON: {"sposta":[{"riga":"R3","argomento":"Animali"}],"unisci":[{"argomento":"Gatti","in":"Animali"}]}. Liste vuote se non serve niente.',
  ].join('\n\n');

  function richiestaRiordino({ testo = '', conti: c = null, tetti = null } = {}) {
    const misure = c && tetti
      ? `TETTI: chi è l'utente più le preferenze ${c.base} token su ${tetti.memoria}; indice ${c.indice} token su ${tetti.indice}.\n\n`
      : '';
    return [
      { role: 'system', content: ISTRUZIONI_RIORDINO },
      { role: 'user', content: `${misure}${testo}` },
    ];
  }

  function jsonDi(testo) {
    const s = String(testo == null ? '' : testo).trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    try { return JSON.parse(s); } catch (_) {}
    const i = s.indexOf('{');
    const j = s.lastIndexOf('}');
    if (i >= 0 && j > i) { try { return JSON.parse(s.slice(i, j + 1)); } catch (_) {} }
    return null;
  }

  // La risposta del riordino → le mosse che si possono fare. Un segno che non c'è o un argomento vuoto si ignora; null se
  // non si legge.
  function leggiRiordino(testo, rif) {
    const j = jsonDi(testo);
    if (!j || typeof j !== 'object') return null;
    const sposta = [];
    const viste = new Set();
    for (const s of Array.isArray(j.sposta) ? j.sposta : []) {
      const segno = String((s && s.riga) || '').trim().replace(/^\[|\]$/g, '').toUpperCase();
      const dove = rif instanceof Map ? rif.get(segno) : null;
      const arg = unaRiga(s && s.argomento);
      if (!dove || !arg || viste.has(segno)) continue;
      viste.add(segno);
      sposta.push({ ...dove, argomento: arg });
    }
    const unisci = [];
    for (const u of Array.isArray(j.unisci) ? j.unisci : []) {
      const da = unaRiga(u && u.argomento);
      const a = unaRiga(u && u.in);
      if (da && a && chiaveTitolo(da) !== chiaveTitolo(a)) unisci.push({ da, in: a });
    }
    return { sposta, unisci };
  }

  // Le mosse su memoria e quaderno, senza toccare il disco: → { memory, righe } coi moduli nuovi e le righe del quaderno
  // (`righe[nome]`: la lista intera del modulo). Una riga si sposta solo verso una memoria per argomento.
  function applicaRiordino(memory, meta, mosse) {
    const mem = { ...(memory && typeof memory === 'object' ? memory : {}) };
    const righeMeta = {};
    const listaMeta = (nome) => {
      if (!righeMeta[nome]) righeMeta[nome] = ((meta && meta.righe && meta.righe[nome]) || []).slice();
      return righeMeta[nome];
    };
    const testi = (nome) => righeDi(mem[nome]);
    const togliRiga = (nome, riga) => {
      const r = testi(nome);
      const i = r.findIndex((x) => x === riga.trim());
      if (i < 0) return null;
      r.splice(i, 1);
      mem[nome] = r.join('\n');
      const l = listaMeta(nome);
      const m = Q() ? l.find((x) => Q().norma(x.testo) === Q().norma(riga)) : null;
      if (m) l.splice(l.indexOf(m), 1);
      return m || { testo: riga.trim(), fonti: [], nata: null };
    };
    const metti = (nome, riga, m) => {
      const r = testi(nome);
      if (!r.some((x) => (Q() ? Q().norma(x) === Q().norma(riga) : x === riga))) r.push(riga.trim());
      mem[nome] = r.join('\n');
      const l = listaMeta(nome);
      if (!Q() || !l.some((x) => Q().norma(x.testo) === Q().norma(riga))) l.push({ ...m, testo: riga.trim() });
    };
    let spostate = 0;
    for (const s of (mosse && mosse.sposta) || []) {
      const dest = moduloDi(s.argomento, mem).modulo;
      if (eBase(dest) || dest === s.modulo) continue;
      const m = togliRiga(s.modulo, s.riga);
      if (!m) continue;
      metti(dest, s.riga, m);
      spostate++;
    }
    let unite = 0;
    for (const u of (mosse && mosse.unisci) || []) {
      const da = moduloDi(u.da, mem);
      const a = moduloDi(u.in, mem).modulo;
      if (da.nuovo || eBase(da.modulo) || eBase(a) || da.modulo === a) continue;
      for (const riga of testi(da.modulo)) {
        const m = togliRiga(da.modulo, riga);
        if (m) metti(a, riga, m);
      }
      delete mem[da.modulo];
      righeMeta[da.modulo] = [];
      unite++;
    }
    return { memory: mem, righe: righeMeta, spostate, unite };
  }

  // ── Le lezioni di prima ───────────────────────────────────────────────────
  // Una lezione era una regola su come comportarsi: passa fra le preferenze come riga, con data, fonti, correzione e il
  // segno che la × di «Ho imparato» in chat usa per ritrovarla (#592.5). Nessuna si perde: due uguali restano una riga.
  function lezioniInRighe(lezioni) {
    const out = [];
    for (const l of Array.isArray(lezioni) ? lezioni : []) {
      const testo = unaRiga(l && l.text);
      if (!testo) continue;
      const chiave = Q() ? Q().chiaveLezione({ ts: l.ts, text: l.text }) : null;
      out.push({
        testo,
        fonti: Q() ? Q().unisci(l.fonti) : [],
        nata: typeof l.ts === 'string' ? l.ts : null,
        ...(typeof l.corretta === 'string' ? { corretta: l.corretta } : {}),
        ...(chiave ? { lezioni: [chiave], pezzi: { [chiave]: { testo, nata: typeof l.ts === 'string' ? l.ts : null } } } : {}),
      });
    }
    return out;
  }

  global.SN_MEMORIE = {
    PROFILO, PREFERENZE, BASE, TITOLO_MAX, FRASE_MAX, INTESTAZIONE_INDICE,
    titolo, argomenti, moduloDi, frase, indice, conti, oltre, eBase,
    perRiordino, richiestaRiordino, leggiRiordino, applicaRiordino, ISTRUZIONI_RIORDINO, lezioniInRighe,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
