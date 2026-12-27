// L'ordine di «Più veloce» (#1371): il tempo atteso di una risposta per ogni coppia modello e host, dalle misure della
// cronologia AI, e la riga che lo mostra accanto al modello. Logica pura e pagina; chi manda l'ordine al router è
// src/main/services/velocitaHost.js. Prove: tests/unit/ordineHost.test.mjs, tests/ordine-host-misurato.spec.mjs.

(function (global) {
  'use strict';

  // Sotto cinque risposte una sola lenta decide da sola la media; un host solo non è un ordine.
  const SOGLIA = 5;
  const HOST_MINIMI = 2;
  const GIORNI = 30;
  const ALFA = 0.2;
  // Su una risposta di poche parole la velocità è rumore: la fine arriva insieme all'inizio.
  const TOKEN_MINIMI = 16;
  // Cambiare host butta la cache del prompt, che costa e rallenta: fra due quasi pari resta quello che ha servito.
  const TENUTA = 0.1;
  const MOSTRATI = 3;

  const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const chiaveHost = (nome) => global.SN_CONST.normalizeProviderName(nome);

  // Una voce della cronologia → { latenza, msToken, token }, o null se non misura un host: non in diretta, troppo
  // corta, o ricominciata da un altro tentativo dopo aver già scritto.
  function campione(voce) {
    const t = voce && voce.timing;
    const u = voce && voce.usage;
    if (!t || !u || !voce.servedBy) return null;
    const segni = [t.firstReasoningMs, t.firstTextMs, t.firstToolMs].map(num).filter((v) => v != null);
    const totale = num(t.totalMs);
    if (!segni.length || totale == null) return null;
    const persi = num(t.ritentativiMs) || 0;
    const prima = Math.min(...segni);
    if (prima < persi || totale < prima) return null;
    const scritti = num(u.completionTokens) || 0;
    const ragionati = num(u.reasoningTokens) || 0;
    // Di norma il ragionamento sta già nel conto; un fornitore che lo dà a parte si riconosce perché lo supera.
    const token = ragionati > scritti ? scritti + ragionati : scritti;
    if (token < TOKEN_MINIMI) return null;
    const latenza = prima - persi;
    if (!ragionati || num(t.firstReasoningMs) != null) return { latenza, msToken: (totale - prima) / token, token };
    // Ragionamento che nessuno ha visto arrivare: sta tutto prima della prima parola. Lo si toglie dall'attesa alla
    // velocità della parte scritta; se non ci sta, o la parte scritta è troppo corta, il turno intero è scrittura.
    const visti = token - ragionati;
    const ms = visti >= TOKEN_MINIMI ? (totale - prima) / visti : Infinity;
    if (ragionati * ms <= latenza) return { latenza: latenza - ragionati * ms, msToken: ms, token };
    return { latenza: 0, msToken: (totale - persi) / token, token };
  }

  function mediana(valori) {
    const v = valori.slice().sort((a, b) => a - b);
    const m = Math.floor(v.length / 2);
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
  }

  // `voci`: la cronologia, dalla più recente. `solo`: un modello, per non rifare tutti a ogni chiamata.
  // → Map(modello → { tipici, host: [{ nome, ms, campioni }], ultimo }), host dal più veloce.
  function misure(voci, { solo = null, adesso = Date.now() } = {}) {
    const dal = new Date(adesso - GIORNI * 86400000).toISOString();
    const per = new Map();
    const lista = Array.isArray(voci) ? voci : [];
    for (let i = lista.length - 1; i >= 0; i--) {
      const it = lista[i];
      if (!it || !it.model || (solo && it.model !== solo) || !(it.timestamp >= dal)) continue;
      const c = campione(it);
      if (!c) continue;
      if (!per.has(it.model)) per.set(it.model, { token: [], host: new Map(), ultimo: '' });
      const m = per.get(it.model);
      const k = chiaveHost(it.servedBy);
      const h = m.host.get(k) || { nome: it.servedBy, campioni: 0, latenza: 0, msToken: 0 };
      h.campioni++;
      // Media semplice finché i campioni sono pochi, poi mobile esponenziale: la prima risposta non pesa più delle altre.
      const peso = Math.max(ALFA, 1 / h.campioni);
      h.latenza += peso * (c.latenza - h.latenza);
      h.msToken += peso * (c.msToken - h.msToken);
      m.host.set(k, h);
      m.token.push(c.token);
      m.ultimo = k;
    }
    const out = new Map();
    for (const [modello, m] of per) {
      const tipici = mediana(m.token);
      const host = [...m.host.values()]
        .map((h) => ({ nome: h.nome, ms: h.latenza + tipici * h.msToken, campioni: h.campioni }))
        .sort((a, b) => a.ms - b.ms);
      out.set(modello, { tipici: Math.round(tipici), host, ultimo: m.ultimo });
    }
    return out;
  }

  // Gli host nell'ordine da chiedere, o [] se le misure non bastano. `ammesso(nome)` toglie gli esclusi prima di
  // contare: un host che non può servire non fa numero.
  function ordine(misura, ammesso = () => true) {
    const buoni = affidabili(misura, ammesso);
    if (buoni.length < HOST_MINIMI) return [];
    const i = buoni.findIndex((h) => chiaveHost(h.nome) === misura.ultimo);
    if (i > 0 && buoni[i].ms <= buoni[0].ms * (1 + TENUTA)) buoni.unshift(...buoni.splice(i, 1));
    return buoni;
  }

  function affidabili(misura, ammesso = () => true) {
    return ((misura && misura.host) || []).filter((h) => h.campioni >= SOGLIA && ammesso(h.nome));
  }

  // Un host mai chiesto non si misura mai: ogni tanto la richiesta parte coi criteri del router, che ne propone altri.
  // `volta`: quante richieste di quel modello sono già partite. '' = nessun assaggio, vale l'ordine.
  const OGNI_CON_UNO = 5;
  const OGNI_CON_ORDINE = 20;
  function assaggio(quantiAffidabili, volta) {
    if (quantiAffidabili < 1 || volta < 1) return '';
    if (quantiAffidabili < HOST_MINIMI) return volta % OGNI_CON_UNO === 0 ? 'latency' : '';
    if (volta % OGNI_CON_ORDINE !== 0) return '';
    return (volta / OGNI_CON_ORDINE) % 2 ? 'latency' : 'throughput';
  }

  // «Più veloce» ordina davvero solo chi scrive testo e si può comprare da più host.
  function riguarda(conf) {
    const C = global.SN_CONST;
    const model = String((conf && conf.model) || '').trim();
    if (!model || conf.sort !== 'throughput' || C.producerOnlyRule(model)) return false;
    const Caps = global.SN_MODEL_CAPS;
    return !Caps || Caps.capabilitiesFor('openrouter', model).outputs.includes('text');
  }

  // `dato`: la voce di quel modello nella risposta di HOST_VELOCITA, o niente se non ha misure.
  function frase(dato) {
    const N = global.SN_NUMERI;
    const uno = (h) => `${h.nome} ${N.secondi(h.ms)}`;
    const host = (dato && dato.ordine) || [];
    if (host.length) {
      const altri = host.length - MOSTRATI;
      const coda = altri > 0 ? (altri === 1 ? ' e un altro' : ` e altri ${altri}`) : '';
      return {
        testo: `Host: ${host.slice(0, MOSTRATI).map(uno).join(', ')}${coda}, dalle tue misure`,
        parola: 'dalle tue misure',
        spiega: `Il tempo atteso per una risposta tipica di questo modello (${N.cifra(dato.tipici)} token, ragionamento compreso), dalle risposte `
          + `arrivate su questo computer negli ultimi ${GIORNI} giorni. Filo chiede gli host in quest'ordine: ${host.map(uno).join(', ')}. `
          + 'Ogni tanto ne prova un altro, per accorgersi se è diventato più veloce.',
      };
    }
    const contati = (dato && dato.contati) || [];
    const finora = contati.length ? contati.map((h) => `${h.nome} ${N.cifra(h.campioni)}`).join(', ') : 'nessuna';
    return {
      testo: 'Host: li ordina OpenRouter per velocità',
      parola: 'li ordina OpenRouter',
      spiega: `Filo li ordina da sé, dal tempo che ci mettono davvero a risponderti, quando almeno ${HOST_MINIMI} host di questo modello hanno `
        + `${SOGLIA} risposte misurate negli ultimi ${GIORNI} giorni. Misurate finora: ${finora}.`,
    };
  }

  // La riga sotto ogni modello, per Opzioni e Modelli predefiniti. `righe()` dà le righe, `conf(riga)` modello e
  // ordinamento in uso adesso, `chiedi()` la risposta di HOST_VELOCITA.
  function collega({ righe, conf, chiedi }) {
    let dati = null;
    function riga(row) {
      const c = conf(row);
      let el = row.querySelector('.sn-model-row-host');
      const si = !!dati && riguarda(c);
      if (!si) { if (el) el.hidden = true; return; }
      if (!el) {
        el = row.ownerDocument.createElement('div');
        el.className = 'sn-model-row-host';
        row.appendChild(el);
      }
      el.hidden = false;
      const f = frase(dati[String(c.model).trim()]);
      // Ridisegnarla uguale chiuderebbe la spiegazione aperta sotto il puntatore.
      const firma = `${f.testo}\n${f.spiega}`;
      if (el._firma === firma) return;
      el._firma = firma;
      el.replaceChildren(global.SN_SPIEGAZIONI.testoCon(el.ownerDocument, f.testo, { parola: f.parola, testo: f.spiega }));
    }
    async function rileggi() {
      try {
        const r = await chiedi();
        if (r && r.ok && r.modelli) dati = r.modelli;
      } catch (_) {}
      for (const row of righe()) riga(row);
    }
    global.document.addEventListener('visibilitychange', () => { if (!global.document.hidden) rileggi(); });
    return { riga, rileggi };
  }

  global.SN_ORDINE_HOST = {
    SOGLIA, HOST_MINIMI, GIORNI, OGNI_CON_UNO, OGNI_CON_ORDINE,
    campione, misure, ordine, affidabili, assaggio, riguarda, frase, collega,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
