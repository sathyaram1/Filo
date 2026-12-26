// La proposta di segnalazione in chat (#360), logica PURA: a differenza dell'invio anonimo di autoFeedback.js, che la
// espone, questo testo CITA la richiesta dell'utente. La legge lui prima di autorizzare: è ciò che la rende utile.

(function (global) {
  'use strict';

  // Prima frase sensata: cita l'ammissione senza trascinarsi dietro tutta la risposta.
  function firstSentence(s, max) {
    const t = String(s || '').replace(/\s+/g, ' ').trim();
    if (!t) return '';
    const m = /^(.{20,}?[.!?])(\s|$)/.exec(t);
    const out = m ? m[1] : t;
    return out.length > max ? `${out.slice(0, max - 1).trimEnd()}…` : out;
  }

  // Titolo breve (2-6 parole) ricavato dalla richiesta dell'utente.
  function shortTitle(userMessage, fallback) {
    const words = String(userMessage || '')
      .replace(/\s+/g, ' ')
      .replace(/["“”`]/g, '')
      // L'apostrofo dentro una parola resta: «l'utente» della rete non diventa «lutente».
      .replace(/(^|[^\p{L}])['’]+|['’]+(?![\p{L}])/gu, '$1')
      .trim()
      .split(' ')
      .filter(Boolean)
      .slice(0, 6);
    if (!words.length) return fallback;
    let t = words.join(' ').replace(/[,;:.!?]+$/, '');
    if (t.length > 60) t = `${t.slice(0, 59).trimEnd()}…`;
    return t.charAt(0).toUpperCase() + t.slice(1);
  }

  function anonima() {
    if (!global.SN_SEGNALAZIONE_ANONIMA && typeof require === 'function') require('./segnalazioneAnonima.js');
    return global.SN_SEGNALAZIONE_ANONIMA;
  }

  function composeProposal(analysis, options) {
    if (!analysis || !analysis.kind) return null;
    const opts = options || {};
    const grezzo = String(opts.userMessage || '').replace(/\s+/g, ' ').trim();
    // Senza la richiesta dell'utente la segnalazione non dice niente di azionabile: meglio
    // nessuna proposta che una vuota.
    if (!grezzo) return null;
    // Chi è l'utente esce prima di tagliare, o un'email tagliata a metà sfuggirebbe alla rete (#1669).
    const pulito = (s) => anonima().ripulisci(s, opts.identita);
    const userMessage = pulito(grezzo);
    const asked = userMessage.length > 400 ? `${userMessage.slice(0, 399).trimEnd()}…` : userMessage;
    const admitted = firstSentence(pulito(opts.textReply || ''), 260);

    if (analysis.kind === 'capability-gap') {
      const parts = [`Ho chiesto a Filo: "${asked}"`];
      parts.push(admitted
        ? `Filo mi ha risposto che non può farlo: "${admitted}"`
        : 'Filo mi ha risposto che non può farlo.');
      parts.push('Mi piacerebbe che Filo sapesse fare questa cosa.');
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: shortTitle(userMessage, 'Funzione mancante'),
      };
    }

    if (analysis.kind === 'capability-uncommandable') {
      // La funzione per nome (#2348): una proposta che non la nomina non si capisce.
      const funzione = analysis.capabilityTitle ? `«${analysis.capabilityTitle}»` : 'questa cosa';
      const parts = [`Ho chiesto a Filo: "${asked}"`];
      parts.push(admitted
        ? `Filo sa fare ${funzione}, ma l'assistente non ha uno strumento per farlo e mi ha spiegato come farlo a mano ("${admitted}")`
        : `Filo sa fare ${funzione}, ma l'assistente non ha uno strumento per farlo e mi ha spiegato come farlo a mano.`);
      parts.push('Mi piacerebbe poterlo chiedere all\'assistente e basta.');
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: shortTitle(userMessage, 'Funzione non azionabile'),
      };
    }

    if (analysis.kind === 'complaint') {
      const parts = analysis.dallUtente
        ? [`Ho scritto a Filo: "${asked}"`, `Filo mi ha risposto solo a parole${admitted ? `: "${admitted}"` : '.'}`,
          analysis.capabilityTitle ? `Mi piacerebbe che «${analysis.capabilityTitle}» funzionasse.` : 'Mi piacerebbe che funzionasse.']
        : [`Stavo facendo questo in Filo: "${asked}"`, admitted ? `Qualcosa non ha funzionato: "${admitted}"` : 'Qualcosa non ha funzionato.'];
      return {
        type: 'INVIA_FEEDBACK',
        testo: parts.join('\n').slice(0, 1500),
        titolo: analysis.dallUtente && analysis.capabilityTitle ? `Non va: ${analysis.capabilityTitle}`.slice(0, 100) : shortTitle(userMessage, 'Qualcosa non funziona'),
      };
    }

    return null;
  }

  global.SN_PROPOSTA_SEGNALAZIONE = Object.freeze({ composeProposal });
})(typeof globalThis !== 'undefined' ? globalThis : self);
