// Il registro dei modelli come lo legge la chat (#1602): una riga per modello che si può usare adesso, con chi lo serve,
// ragionamento, prezzo e misura del «Prova». PURA e in sola lettura: dati e listino li porta il main (azioni/impostazioni.js).
// Non decide la politica sui modelli: la chiede a SN_POLITICA_MODELLI. Prove: tests/unit/registroPerChat.test.mjs.

(function (global) {
  'use strict';

  // Chi serve un modello, in parole: il produttore quando la politica lo compra da lui, se no gli host indipendenti.
  function fornitore(entry) {
    const P = global.SN_POLITICA_MODELLI;
    const model = String((entry && entry.model) || '');
    const rule = P && P.producerOnlyRule ? P.producerOnlyRule(model) : null;
    if (rule) return `${rule.nome}, il produttore`;
    const stretto = P && Array.isArray(P.NARROW_MODEL_PRODUCERS)
      ? P.NARROW_MODEL_PRODUCERS.find((r) => model.toLowerCase().startsWith(r.prefix)) : null;
    if (stretto) return `${stretto.nome}, il produttore`;
    return 'host indipendenti scelti da OpenRouter fra quelli che Filo ammette';
  }

  // Perché un modello adesso non si può usare, o '' se si può: l'interruttore dei pesi aperti e, coi crediti, la regola
  // dei crediti. Un modello che non si può usare non si propone, e la riga non c'è.
  function nonUsabile(entry, { openWeightsOnly = false, crediti = false } = {}) {
    const P = global.SN_POLITICA_MODELLI;
    const e = entry || {};
    if (!e.model) return 'senza modello';
    if (openWeightsOnly && P && !P.isOpenWeightsEntry(e)) return 'non è a pesi aperti';
    if (crediti && P && !P.creditsAllowModel(e.model, e.weights)) return 'coi crediti di Filo non si usa';
    return '';
  }

  const dollari = (usdPerToken) => {
    const n = Number(usdPerToken) * 1e6;
    return `${n < 1 ? n.toFixed(3).replace(/0$/, '') : n.toFixed(2)} $`;
  };
  function prezzo(model, listino) {
    const S = global.SN_STIMA_COSTO;
    const p = S && listino ? S.prezzoDi(listino, model) : null;
    if (!p) return listino ? 'prezzo non elencato da OpenRouter' : 'listino di OpenRouter non arrivato';
    const cache = p.cacheRead != null ? `, ${dollari(p.cacheRead)} letti dalla cache` : '';
    return `${dollari(p.prompt)} in ingresso, ${dollari(p.completion)} in uscita per milione di token${cache}`;
  }

  function misura(m) {
    if (!m) return '';
    const parti = [];
    if (m.ttftMs != null) parti.push(`prima parola in ${Math.round(Number(m.ttftMs)).toLocaleString('it-IT')} ms`);
    if (m.tokensPerSec != null) parti.push(`${Math.round(Number(m.tokensPerSec))} token al secondo`);
    return parti.length ? `misurato col «Prova»: ${parti.join(', ')}` : '';
  }

  const RAGIONAMENTO = { off: 'spento', low: 'basso', medium: 'medio', high: 'alto' };

  // Le righe per il modello della chat. `funzione`: { action, nome } per dire il suo modello attuale, se ogni modello
  // va bene per lei e quanto costa un suo uso (`stime[nick]`, la frase di SN_STIMA_COSTO); `misure[nick]` le misure.
  function righe({
    registro = {}, modelli = {}, scelti = {}, predefiniti = false, funzione = null, openWeightsOnly = false, crediti = false,
    listino = null, stime = {}, misure = {},
  } = {}) {
    const C = global.SN_CONST;
    const Caps = global.SN_MODEL_CAPS;
    const V = global.SN_VOCI_IMPOSTAZIONI;
    const out = [];
    if (funzione && funzione.action) {
      const attuale = V && V.modelloLeggibile ? V.modelloLeggibile(funzione.action, { modelli, scelti, predefiniti, registro })
        : String(modelli[funzione.action] || 'nessuno');
      out.push(`Modello attuale di «${funzione.nome}»: ${attuale}`);
    }
    let fuori = 0;
    let inadatti = 0;
    for (const [nick, e] of Object.entries(registro || {})) {
      if (!e || typeof e !== 'object') continue;
      if (nonUsabile(e, { openWeightsOnly, crediti })) { fuori++; continue; }
      if (funzione && funzione.action && Caps) {
        const meta = C && C.entryModalities ? C.entryModalities(e, nick) : null;
        const ok = Caps.modelMatchesAction(e.provider || 'openrouter', e.model, funzione.action, meta || undefined);
        if (ok && ok.ok === false) { inadatti++; continue; }
      }
      const ragiona = RAGIONAMENTO[C && C.normalizeReasoning ? C.normalizeReasoning(e.reasoning) : ''] || 'come lo regola il modello';
      const parti = [
        `${e.label && e.label !== nick ? `${e.label} ` : ''}(${e.model})`,
        `servito da: ${fornitore(e)}`,
        `ragionamento: ${ragiona}`,
        prezzo(e.model, listino),
      ];
      if (stime[nick]) parti.push(`per «${funzione ? funzione.nome : ''}»: ${stime[nick]}`);
      const m = misura(misure[nick]);
      if (m) parti.push(m);
      out.push(`- ${nick}: ${parti.join('; ')}`);
    }
    if (!out.some((r) => r.startsWith('- '))) out.push('- nessun modello del registro si può usare adesso');
    const note = [];
    if (inadatti) note.push(`${inadatti} non ${inadatti === 1 ? 'sa' : 'sanno'} fare quello che serve a questa funzione`);
    if (fuori) note.push(`${fuori} non ${fuori === 1 ? 'si può' : 'si possono'} usare adesso (politica sui modelli${openWeightsOnly ? ', solo pesi aperti' : ''})`);
    if (note.length) out.push(`(lasciati fuori: ${note.join('; ')})`);
    return out;
  }

  global.SN_REGISTRO_PER_CHAT = { fornitore, nonUsabile, prezzo, righe };
})(typeof globalThis !== 'undefined' ? globalThis : self);
