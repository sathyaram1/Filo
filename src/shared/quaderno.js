// Il quaderno delle memorie (#872): da quali tratti del filo nasce ogni riga della memoria, come il compattatore le
// cita e quando una riga tolta dall'utente non deve tornare. Logica pura: il disco lo tocca src/shared/filoMemory.js.
// Sentinella tests/unit/quaderno.test.mjs.

(function (global) {
  'use strict';

  const FONTI_MAX = 200;

  function norma(s) {
    return String(s == null ? '' : s).replace(/^\s*(?:\[[RL]\d+\]\s*)?[-•*]?\s*/, '').replace(/\s+/g, ' ').trim().toLowerCase();
  }

  // «L'utente» è il soggetto di quasi ogni lezione e quasi mai delle righe che il compattatore ne ricava.
  const VUOTE = new Set(['utente', 'filo']);
  function parole(s) {
    return new Set(norma(s).normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 3 && !VUOTE.has(w)));
  }

  // Due righe dicono la stessa cosa se le parole piene della più corta stanno quasi tutte nell'altra: il compattatore
  // riscrive le lezioni con parole sue e più brevi. Vale solo insieme alle fonti (tornaDaTolta), mai da sola.
  function simile(a, b) {
    if (norma(a) === norma(b)) return true;
    const pa = parole(a);
    const pb = parole(b);
    if (!pa.size || !pb.size) return false;
    let comuni = 0;
    for (const w of pa) if (pb.has(w)) comuni++;
    return comuni / Math.min(pa.size, pb.size) >= 0.75;
  }

  // Più stretta di `simile`: la riga riordinata dice la stessa cosa e non altro. Una riga che ne ha assorbite altre non
  // passa, così una correzione non cancella quello che il compattatore ci ha unito.
  function stessoSenso(a, b) {
    if (norma(a) === norma(b)) return true;
    const pa = parole(a);
    const pb = parole(b);
    if (!pa.size || !pb.size) return false;
    let comuni = 0;
    for (const w of pa) if (pb.has(w)) comuni++;
    return comuni / Math.max(pa.size, pb.size) >= 0.75;
  }

  // Le fonti sono id di eventi del filo: stringhe, senza doppioni. Il tetto è largo e non taglia in silenzio quelle
  // vecchie: tiene le prime (dove la nota è nata) e le ultime.
  function unisci(...liste) {
    const out = [];
    const viste = new Set();
    for (const l of liste) for (const id of Array.isArray(l) ? l : []) {
      if (typeof id !== 'string' || !id || viste.has(id)) continue;
      viste.add(id);
      out.push(id);
    }
    return out.length > FONTI_MAX ? [...out.slice(0, FONTI_MAX / 2), ...out.slice(-FONTI_MAX / 2)] : out;
  }

  const contenute = (fonti, dentro) => fonti.length > 0 && fonti.every((id) => dentro.includes(id));

  // Il segno di una lezione (data e testo, come la riconosce la memoria) e quello di una riga senza origine registrata:
  // le righe del compattatore li portano in `lezioni`, così la × di «Ho imparato» ritrova la riga nata da lei (#592.5).
  function impronta(s) {
    let h = 0x811c9dc5;
    for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, '0');
  }
  const chiaveLezione = (l) => `L${impronta(`${l && l.ts}|${l && l.text}`)}`;
  const chiaveRiga = (testo) => `R${impronta(norma(testo))}`;

  // Il testo di ogni origine (`pezzi`, chiave → { testo, nata }): tolta una lezione unita ad altro, la riga torna a dire
  // il resto con le parole di prima (#1835.1). Un pezzo per chiave di `lezioni`, e mai più di quelle.
  const PEZZO_MAX = 2000;
  function pezziDi(pezzi, chiavi) {
    const out = {};
    if (!pezzi || typeof pezzi !== 'object') return out;
    for (const k of Array.isArray(chiavi) ? chiavi : []) {
      const p = pezzi[k];
      if (!p || typeof p.testo !== 'string' || !p.testo.trim() || p.testo.length > PEZZO_MAX) continue;
      out[k] = { testo: p.testo.trim(), nata: typeof p.nata === 'string' ? p.nata : null };
    }
    return out;
  }

  // Le righe che restano togliendo da `m` la lezione `chiave`: una per origine, senza quelle che dicono la lezione
  // stessa. null se la riga non viene da lei, o se un'origine non ha il suo testo (una riga di prima dei pezzi).
  function restoSenza(m, chiave, testoLezione) {
    const lezioni = m && Array.isArray(m.lezioni) ? m.lezioni : [];
    if (!lezioni.includes(chiave)) return null;
    const altre = lezioni.filter((k) => k !== chiave);
    const pezzi = pezziDi(m.pezzi, altre);
    if (altre.some((k) => !pezzi[k])) return null;
    const viste = new Set();
    return altre.map((k) => ({ chiave: k, ...pezzi[k] })).filter((p) => {
      const n = norma(p.testo);
      if (viste.has(n) || stessoSenso(p.testo, testoLezione)) return false;
      viste.add(n);
      return true;
    });
  }

  // Una riga tolta dall'utente non torna dallo stesso tratto: torna solo se qualcosa di nuovo nel filo la ridice.
  // Senza fonti (una riga riscritta a memoria dal compattatore) la tiene fuori il testo uguale.
  function tornaDaTolta(riga, fonti, tolte) {
    for (const t of Array.isArray(tolte) ? tolte : []) {
      const tf = Array.isArray(t.fonti) ? t.fonti : [];
      if (t.testo) {
        if (!simile(riga, t.testo)) continue;
        if (!fonti.length || contenute(fonti, tf)) return t;
      } else if (contenute(fonti, tf)) {
        return t;
      }
    }
    return null;
  }

  // `versione` sale a ogni cambio dell'utente: il compattatore applica la sua uscita solo sulla versione che ha letto.
  function metaVuota() {
    return { righe: {}, nascoste: [], versione: 0 };
  }

  function normaMeta(m) {
    const out = metaVuota();
    if (!m || typeof m !== 'object') return out;
    if (m.righe && typeof m.righe === 'object') {
      for (const [nome, l] of Object.entries(m.righe)) {
        if (!Array.isArray(l)) continue;
        out.righe[nome] = l.filter((r) => r && typeof r.testo === 'string').map((r) => {
          const lezioni = Array.isArray(r.lezioni) && r.lezioni.length ? unisci(r.lezioni) : [];
          const pezzi = pezziDi(r.pezzi, lezioni);
          return {
            testo: r.testo, fonti: unisci(r.fonti), nata: typeof r.nata === 'string' ? r.nata : null,
            ...(typeof r.corretta === 'string' ? { corretta: r.corretta } : {}),
            ...(lezioni.length ? { lezioni } : {}), ...(Object.keys(pezzi).length ? { pezzi } : {}),
          };
        });
      }
    }
    if (Array.isArray(m.nascoste)) {
      out.nascoste = m.nascoste.filter((n) => n && typeof n.id === 'string').map((n) => ({ ...n, fonti: unisci(n.fonti) }));
    }
    if (Number.isFinite(m.versione)) out.versione = m.versione;
    return out;
  }

  function metaDi(meta, nome, testo) {
    const l = meta && meta.righe && meta.righe[nome];
    if (!Array.isArray(l)) return null;
    const n = norma(testo);
    return l.find((r) => norma(r.testo) === n) || null;
  }

  function righeDi(testo) {
    return String(testo || '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);
  }

  global.SN_QUADERNO = {
    FONTI_MAX, norma, simile, stessoSenso, contenute, unisci, tornaDaTolta, metaVuota, normaMeta, metaDi, righeDi,
    chiaveLezione, restoSenza,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
