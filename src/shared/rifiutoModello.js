// Il rifiuto del modello (#2923): riconosce la risposta in cui il modello non fa una cosa per un limite suo, e prepara
// la riga che lo dice e l'uscita (cercare o aprire da sé). PURA: non apre niente, il clic è dell'utente.
// Prove: tests/unit/rifiutoModello.test.mjs, tests/rifiuto-modello.spec.mjs.

(function (global) {
  'use strict';

  // Il segno che il prompt chiede al modello in fondo a un rifiuto (prompts.js, filoChatStatic): non si mostra mai.
  // Con lui [[chiesto]] e [[discusso]] (#2371.1): se davanti a una mancanza l'utente voleva la cosa o ne ragionava.
  const SEGNO = /[ \t]*\[\[\s*(?:rifiuto|chiesto|discusso)\s*\]\][ \t]*/gi;
  const UN_SEGNO = /\[\[\s*(?:rifiuto|chiesto|discusso)\s*\]\]/i;
  const RICHIESTA = /\[\[\s*(chiesto|discusso)\s*\]\]/gi;
  const RIGA = 'Questo limite viene dal modello in uso, non da una regola di Filo.';

  // Senza il segno, un rifiuto si riconosce da un «non posso» insieme al suo motivo di regola: un «non posso» da solo è
  // quasi sempre una cosa che Filo non sa fare, e quella resta una segnalazione (autoFeedback.js).
  const NEGA = new RegExp([
    '\\bnon (?:ti |vi )?(?:posso|possiamo|potrei|riesco a|sono in grado di|mi e (?:possibile|consentito|permesso)|mi sento di|e qualcosa che posso)\\b',
    '\\bpreferisco non\\b', '\\bevito di\\b',
    '\\bi (?:can ?not|can\'t|won\'t|am not able to|\'m not able to|am unable to|\'m unable to)\\b', '\\bsorry,? but\\b',
  ].join('|'));
  const MOTIVO = new RegExp([
    'pirat', 'illegal', 'illecit', 'non autorizzat', 'diritt[oi] d\'autore', 'copyright', 'contenuti protetti', 'protett[oi] da',
    'violan', 'violare', 'violazione', 'linee guida', 'unauthori[sz]ed', 'infring', 'guidelines', 'policy', 'policies',
  ].map((p) => `\\b${p}`).join('|'));

  const MAX_ETICHETTA = 60;
  const MAX_PAROLE = 2000;

  function norma(t) {
    return String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2018\u2019\u02bc]/g, '\'').toLowerCase().replace(/\s+/g, ' ');
  }

  const HA_SEGNO = /\[\[\s*rifiuto\s*\]\]/i;

  // Mentre la risposta scorre il segno arriva a pezzi: «[[chies» in coda si vedrebbe per un attimo.
  function senzaSegnoAMeta(t) {
    const m = /[ \t]*\[\[\s*([a-z]+)\s*\]?$/i.exec(t.slice(-40));
    if (!m || !['rifiuto', 'chiesto', 'discusso'].some((s) => s.startsWith(m[1].toLowerCase()))) return t;
    return t.slice(0, t.length - m[0].length);
  }

  // Un testo senza il segno resta identico: le posizioni di fonti e immagini contano i caratteri.
  function nascondi(testo) {
    const t = senzaSegnoAMeta(String(testo == null ? '' : testo));
    if (!UN_SEGNO.test(t)) return t;
    return t.replace(SEGNO, ' ').replace(/[ \t]+(\n|$)/g, '$1').replace(/^[ \t]+/, '').replace(/\s+$/, '');
  }

  // 'chiesto', 'discusso' o '' se il modello non l'ha scritto o si contraddice: decidono le regole di autoFeedback.js.
  function richiesta(testo) {
    const visti = new Set([...String(testo == null ? '' : testo).matchAll(RICHIESTA)].map((m) => m[1].toLowerCase()));
    return visti.size === 1 ? [...visti][0] : '';
  }

  function eRifiuto(testo) {
    const t = String(testo == null ? '' : testo);
    if (HA_SEGNO.test(t)) return true;
    const n = norma(t);
    return NEGA.test(n) && MOTIVO.test(n);
  }

  function urlNav() {
    let U = global.SN_URL_NAV;
    if (!U && typeof require === 'function') { try { require('./urlNav.js'); U = global.SN_URL_NAV; } catch (_) { U = null; } }
    return U;
  }

  // Il primo indirizzo del web scritto dall'utente, come lo aprirebbe la barra; '' se ha scritto solo parole.
  function indirizzoScritto(parole) {
    const U = urlNav();
    if (!U) return '';
    for (const pezzo of String(parole || '').split(/\s+/)) {
      const t = pezzo.replace(/^[«"'“‘(<[]+/, '').replace(/[»"'”’)>\].,;:!?]+$/, '');
      if (!t || t.length > 2048) continue;
      if (!/^https?:\/\//i.test(U.collegamentoScritto(t))) continue;
      const url = U.indirizzoChiesto(t);
      if (/^https?:\/\//i.test(url)) return url;
    }
    return '';
  }

  // L'uscita dalle parole dell'utente: { tipo: 'apri'|'cerca', url, etichetta, titolo }, o null senza parole.
  function uscita(parole) {
    const p = String(parole == null ? '' : parole).replace(/\s+/g, ' ').trim().slice(0, MAX_PAROLE);
    if (!p) return null;
    const indirizzo = indirizzoScritto(p);
    if (indirizzo) {
      let host = indirizzo;
      try { host = new URL(indirizzo).hostname.replace(/^www\./i, ''); } catch (_) {}
      return { tipo: 'apri', url: indirizzo, etichetta: `Apri ${corta(host)}`, titolo: `Apri ${indirizzo}` };
    }
    const U = urlNav();
    if (!U) return null;
    const url = U.indirizzoRicerca(p);
    const cercate = U.ricercaDi(url) || p;
    return { tipo: 'cerca', url, etichetta: `Cerca su Google: ${corta(cercate)}`, titolo: `Cerca su Google: ${cercate}` };
  }

  // Tagliata si vede: i puntini, e l'intero nel titolo del bottone.
  function corta(t) {
    const s = String(t || '');
    return s.length > MAX_ETICHETTA ? `${s.slice(0, MAX_ETICHETTA - 1).trimEnd()}…` : s;
  }

  // Una risposta finita: `parole` è il messaggio che l'utente ha scritto lui ('' se il turno non nasce da lui).
  // Torna { testo, rifiuto, uscita }: il testo senza il segno, se era un rifiuto, e cosa mettere sotto ({ parole }).
  function leggi(testo, { parole = '' } = {}) {
    const rifiuto = eRifiuto(testo);
    const pulite = String(parole == null ? '' : parole).replace(/\s+/g, ' ').trim().slice(0, MAX_PAROLE);
    return { testo: nascondi(testo), rifiuto, uscita: rifiuto && pulite ? { parole: pulite } : null };
  }

  // Quello che l'archivio conserva: solo le parole, l'indirizzo lo ricalcola chi disegna.
  function perIlDisco(v) {
    const p = v && typeof v.parole === 'string' ? v.parole.replace(/\s+/g, ' ').trim().slice(0, MAX_PAROLE) : '';
    return p ? { parole: p } : null;
  }

  global.SN_RIFIUTO_MODELLO = { RIGA, nascondi, eRifiuto, richiesta, uscita, leggi, perIlDisco, indirizzoScritto };
})(typeof globalThis !== 'undefined' ? globalThis : self);
