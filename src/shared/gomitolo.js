// Il gomitolo di fine risposta portato altrove (#1394): la conversazione intera, copiata al trascinamento (D-410), come
// riferimento per un'altra chat e come resoconto scritto per l'Editor. PURO: niente DOM, niente main.
// Oltre il tetto dei riferimenti restano fuori i messaggi più vecchi, e titolo e testo lo dicono col numero.
(function (global) {
  'use strict';

  const ESITI = Object.freeze({ fatta: 'fatta', fallita: 'non riuscita', proposta: 'proposta, non ancora fatta' });
  const TITOLO_MAX = 80;
  // Nel gettone il titolo ha due righe: col nome più corto i conti in coda si vedono; il nome intero è nel testo.
  const NOME_NEL_TITOLO = 30;
  const tettoDeiRiferimenti = () => (global.SN_RIFERIMENTI_CHAT && global.SN_RIFERIMENTI_CHAT.MAX) || 90000;
  const testo = (x) => (typeof x === 'string' ? x : '');

  // `grezzi`: [{ ruolo: 'utente' | 'filo', testo, azioni: [{ testo, esito: 'fatta' | 'fallita' | 'proposta' }] }].
  // Un messaggio di Filo senza testo e senza azioni non è niente da portare.
  function normalizza(grezzi) {
    return (Array.isArray(grezzi) ? grezzi : []).map((m) => ({
      ruolo: m && m.ruolo === 'utente' ? 'utente' : 'filo',
      testo: testo(m && m.testo).trim(),
      azioni: (Array.isArray(m && m.azioni) ? m.azioni : [])
        .map((a) => ({ testo: testo(a && a.testo).replace(/\s+/g, ' ').trim(), esito: ESITI[a && a.esito] ? a.esito : 'fatta' }))
        .filter((a) => a.testo),
    })).filter((m) => m.testo || m.azioni.length);
  }

  // Il nome della conversazione: la prima richiesta, la prima riga; tagliata si vede (i puntini), intera sta nel testo.
  function titoloDi(ms) {
    const primo = ms.find((m) => m.ruolo === 'utente' && m.testo);
    const riga = primo ? primo.testo.split('\n')[0].replace(/\s+/g, ' ').trim() : '';
    return riga ? accorcia(riga, TITOLO_MAX) : 'Conversazione';
  }
  const accorcia = (s, max) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);

  const plurale = (n, uno, tanti) => `${n} ${n === 1 ? uno : tanti}`;
  const rigaAzione = (a) => `  - ${a.testo} (${ESITI[a.esito]})`;
  function blocco(m) {
    const chi = m.ruolo === 'utente' ? 'Utente' : 'Filo';
    const testa = m.testo ? `${chi}: ${m.testo}` : `${chi}:`;
    return [testa, ...m.azioni.map(rigaAzione)].join('\n');
  }

  function carico(grezzi, { tetto = tettoDeiRiferimenti(), titolo = '' } = {}) {
    const ms = normalizza(grezzi);
    const nome = String(titolo || '').trim() || titoloDi(ms);
    const azioni = ms.reduce((n, m) => n + m.azioni.length, 0);
    const conti = `${plurale(ms.length, 'messaggio', 'messaggi')} · ${plurale(azioni, 'azione', 'azioni')}`;
    const testa = `Conversazione «${nome}», copiata da un'altra chat (${conti.replace(' · ', ', ')}). Le azioni elencate`
      + ' sono già state fatte o tentate, con l\'esito accanto: non rifarle.';
    const blocchi = ms.map(blocco);
    // Dal fondo: i messaggi più recenti sono quelli da cui si riparte.
    let dentro = 0;
    let peso = testa.length;
    for (let i = blocchi.length - 1; i >= 0; i--) {
      const p = blocchi[i].length + 2;
      if (peso + p + 200 > tetto && dentro > 0) break;
      peso += p;
      dentro += 1;
    }
    const tolti = blocchi.length - dentro;
    let corpo = blocchi.slice(tolti);
    if (corpo.length === 1 && testa.length + corpo[0].length + 200 > tetto) {
      // Un messaggio solo più grande del tetto: resta la sua parte finale, e il taglio si scrive.
      const resta = Math.max(0, tetto - testa.length - 200);
      const via = corpo[0].length - resta;
      corpo = [`[… tagliati qui i primi ${via} caratteri di questo messaggio]\n${corpo[0].slice(via)}`];
    }
    const nota = tolti ? [`[I primi ${plurale(tolti, 'messaggio', 'messaggi')} della conversazione non entrano: qui c'è il seguito.]`] : [];
    return {
      titolo: `${accorcia(nome, NOME_NEL_TITOLO)} · ${conti}${tolti ? ` · senza i primi ${tolti}` : ''}`,
      testo: [testa, ...nota, ...corpo].join('\n\n'),
      messaggi: ms.length,
      azioni,
      tolti,
    };
  }

  // Per l'Editor: cosa ha fatto Filo, una riga per azione con l'esito quando non è «fatta».
  function resoconto(grezzi, { titolo = '' } = {}) {
    const ms = normalizza(grezzi);
    const nome = String(titolo || '').trim() || titoloDi(ms);
    const azioni = ms.flatMap((m) => m.azioni);
    if (!azioni.length) return `In «${nome}» Filo non ha fatto azioni.`;
    return [`Cosa ha fatto Filo in «${nome}»:`, ...azioni.map((a) => `- ${a.testo}${a.esito === 'fatta' ? '' : ` (${ESITI[a.esito]})`}`)].join('\n');
  }

  global.SN_GOMITOLO = Object.freeze({ ESITI, normalizza, titoloDi, carico, resoconto });
})(typeof globalThis !== 'undefined' ? globalThis : self);
