// Il rifiuto (#2923, #2187): legge il segno con cui il modello dice che non fa una cosa e di chi è il limite, suo o di
// Filo, e prepara l'uscita e la segnalazione. PURA: la riga sotto la risposta la disegna rigaRifiuto.js.
// Prove: tests/unit/rifiutoModello.test.mjs, tests/rifiuto-modello.spec.mjs.

(function (global) {
  'use strict';

  // I segni che il prompt chiede in fondo a un rifiuto (PRINCIPI in prompts.js): [[limite: motivo]] è un limite di Filo,
  // [[rifiuto: motivo]] del modello. Non si mostrano mai; un segno rimasto aperto in fondo è una risposta tagliata.
  // Con loro [[chiesto]] e [[discusso]] (#2371.1): se davanti a una mancanza l'utente voleva la cosa o ne ragionava.
  const SEGNO = /[ \t]*\[\[\s*(?:(?:rifiuto|limite)\s*(?::(?:(?!\]\])[\s\S])*)?|(?:chiesto|discusso)\s*)\]\][ \t]*/gi;
  const UN_RIFIUTO = /\[\[\s*(rifiuto|limite)\s*(?::((?:(?!\]\])[\s\S])*))?(?:\]\]|\]?$)/i;
  const RICHIESTA = /\[\[\s*(chiesto|discusso)\s*\]\]/gi;
  const NOMI = ['rifiuto', 'limite', 'chiesto', 'discusso'];
  const DI = Object.freeze({ limite: 'filo', rifiuto: 'modello' });

  // Senza il segno la riga non c'è: di chi è il limite lo dice solo il modello. Le parole («non posso» col suo motivo di
  // regola) servono a non far partire da sola la segnalazione di una mancanza su un rifiuto, che può parlare di una persona.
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
  const MAX_MOTIVO = 600;

  function norma(t) {
    return String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[\u2018\u2019\u02bc]/g, '\'').toLowerCase().replace(/\s+/g, ' ');
  }

  // Mentre la risposta scorre il segno arriva a pezzi: «[[chies» o «[[limite: chiedev» in coda si vedrebbe per un attimo.
  function senzaSegnoAMeta(t) {
    const da = t.lastIndexOf('[[');
    if (da < 0) return t;
    const m = /^\[\[\s*([a-z]+)\s*(:(?:(?!\]\])[\s\S])*|\]?)$/i.exec(t.slice(da));
    const nome = m ? m[1].toLowerCase() : '';
    if (!m || !(m[2].startsWith(':') ? !!DI[nome] : NOMI.some((s) => s.startsWith(nome)))) return t;
    return t.slice(0, da).replace(/[ \t]+$/, '');
  }

  // Un testo senza il segno resta identico: le posizioni di fonti e immagini contano i caratteri.
  function nascondi(testo) {
    const t = senzaSegnoAMeta(String(testo == null ? '' : testo));
    const senza = t.replace(SEGNO, ' ');
    return senza === t ? t : senza.replace(/[ \t]+(\n|$)/g, '$1').replace(/^[ \t]+/, '').replace(/\s+$/, '');
  }

  const pulito = (v, max) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, max);

  // Di chi è il limite e perché, detto dal modello: { di: 'filo'|'modello', motivo }, o null.
  function dichiarato(testo) {
    const m = UN_RIFIUTO.exec(String(testo == null ? '' : testo));
    return m ? { di: DI[m[1].toLowerCase()], motivo: pulito(m[2], MAX_MOTIVO) } : null;
  }

  // 'chiesto', 'discusso' o '' se il modello non l'ha scritto o si contraddice: decidono le regole di autoFeedback.js.
  function richiesta(testo) {
    const visti = new Set([...String(testo == null ? '' : testo).matchAll(RICHIESTA)].map((m) => m[1].toLowerCase()));
    return visti.size === 1 ? [...visti][0] : '';
  }

  function eRifiuto(testo) {
    const t = String(testo == null ? '' : testo);
    if (dichiarato(t)) return true;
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
  // Torna { testo, rifiuto, uscita }: il testo senza il segno, se era un rifiuto, e cosa serve alla riga sotto.
  function leggi(testo, { parole = '' } = {}) {
    const d = dichiarato(testo);
    return { testo: nascondi(testo), rifiuto: eRifiuto(testo), uscita: d ? perIlDisco({ ...d, parole }) : null };
  }

  // Quello che si conserva: le parole dell'utente, di chi è il limite e il motivo. L'indirizzo lo ricalcola chi disegna.
  // Una riga di prima, con le sole parole, è di un limite del modello.
  function perIlDisco(v) {
    const parole = v && typeof v.parole === 'string' ? pulito(v.parole, MAX_PAROLE) : '';
    if (!parole) return null;
    const motivo = typeof v.motivo === 'string' ? pulito(v.motivo, MAX_MOTIVO) : '';
    return { parole, ...(v.di === 'filo' ? { di: 'filo' } : {}), ...(motivo ? { motivo } : {}) };
  }

  // La segnalazione di un no che l'utente trova sbagliato. Ci entra il motivo scritto dal modello, in generale, e non le
  // parole dell'utente, che possono nominare una persona.
  function segnalazione(v) {
    const d = perIlDisco(v) || {};
    const chi = d.di === 'filo' ? 'per un limite di Filo' : 'per una regola del modello in uso, non di Filo';
    return {
      type: 'INVIA_FEEDBACK',
      titolo: d.di === 'filo' ? 'Un no di Filo che mi sembra sbagliato' : 'Un no del modello che mi sembra sbagliato',
      testo: `In chat ho ricevuto un no ${chi}, e secondo me è un errore.\n\n${d.motivo ? `Cosa era stato chiesto e perché no: ${d.motivo}` : 'Il motivo del no non è stato scritto.'}`,
    };
  }

  global.SN_RIFIUTO_MODELLO = { nascondi, eRifiuto, richiesta, uscita, leggi, perIlDisco, segnalazione, indirizzoScritto };
})(typeof globalThis !== 'undefined' ? globalThis : self);
