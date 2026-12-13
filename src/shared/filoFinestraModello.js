// Le misure della finestra del modello per la chat: i rifiuti per finestra piena o per immagini, quanto stringere dopo,
// le riletture e gli esiti a pagine, il budget dei giri (#868.7, #1596). Logica pura: la carica e la espone
// src/shared/filoContesto.js (SN_FILO_CONTESTO); sentinella tests/unit/filoContesto.test.mjs.

(function (global) {
  'use strict';

  const K = () => global.SN_FILO_CONTESTO;

  // Il rifiuto di un fornitore perché la richiesta supera la finestra del modello, letto dal solo testo: null se è un
  // altro errore. Lo usano anche i fornitori (openrouter.js) per decidere se la colpa è del tetto della risposta: due
  // riconoscitori diversi lasciavano un cammino col vecchio errore (#1596.3). Le misure servono a stringere quanto basta.
  const NUMERO = '(\\d[\\d,.\']*)';
  const numeroDa = (s, re) => {
    const m = s.match(re);
    const n = m ? Number(String(m[1]).replace(/[,.']/g, '')) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  // Forme in cui la finestra conta anche il tetto della risposta; Together: «`inputs` tokens + `max_new_tokens` must be
  // <= 32769. Given: 30000 `inputs` tokens and 4096 `max_new_tokens`», Moonshot: «exceeded model token limit: 131072».
  const FINESTRA = /maximum context|context[ _-]?(?:length|window)|context limit:|tokens? limit exceeded|model token limit|`?inputs`? tokens \+ `?max_new_tokens/i;
  // Forme in cui sfora il solo testo: Gemini «The input token count (1196265) exceeds the maximum number of tokens allowed
  // (1048575)», xAI «maximum prompt length is 131072 but the request contains 145000 tokens». `soloTesto`: il tetto non c'entra.
  const SOLO_TESTO = /too many tokens|prompt is too long|input is too long|reduce the length of the (?:messages|prompt)|input token count|maximum prompt length/i;
  function finestraPiena(testo) {
    const s = String(testo == null ? '' : testo);
    const conTetto = FINESTRA.test(s);
    if (!conTetto && !SOLO_TESTO.test(s)) return null;
    const soloTesto = conTetto ? {} : { soloTesto: true };
    // Anthropic ha due forme: «prompt is too long: 214263 tokens > 200000 maximum» (il solo ingresso) e, quando a far
    // sforare è il tetto della risposta, «exceed context limit: 188240 + 21333 > 200000» (ingresso + tetto > finestra).
    const somma = s.match(new RegExp(`context limit:?\\s*${NUMERO}\\s*\\+\\s*${NUMERO}\\s*>\\s*${NUMERO}`, 'i'));
    if (somma) {
      const [a, b, f] = somma.slice(1, 4).map((x) => Number(String(x).replace(/[,.']/g, '')));
      if (a > 0 && b > 0 && f > 0) return { ingresso: a, max: f, chiesti: a + b };
    }
    const together = s.match(new RegExp(`max_new_tokens\`? must be <=\\s*${NUMERO}[^]*?Given:?\\s*${NUMERO}\\s*\`?inputs\`? tokens and ${NUMERO}`, 'i'));
    if (together) {
      const [f, a, b] = together.slice(1, 4).map((x) => Number(String(x).replace(/[,.']/g, '')));
      if (a > 0 && b > 0 && f > 0) return { ingresso: a, max: f, chiesti: a + b };
    }
    // OpenRouter mette nel chiesto anche il tetto della risposta e dice a parte l'ingresso («69000 of text input»):
    // solo quando c'è, `ingresso`.
    const ingresso = numeroDa(s, new RegExp(`${NUMERO} of (?:text )?input`, 'i'));
    return {
      ...(ingresso ? { ingresso } : {}),
      max: numeroDa(s, new RegExp(`maximum context (?:length|window) (?:is|of) ${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`context (?:length|window|limit)[^0-9]{0,24}${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`tokens? > ${NUMERO} maximum`, 'i'))
        || numeroDa(s, new RegExp(`limit exceeded:?\\s*${NUMERO.replace('(', '(?:')}\\s*>\\s*${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`model token limit:?\\s*${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`maximum number of tokens allowed\\s*\\(?${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`maximum prompt length (?:is|of)\\s*${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`max_new_tokens\`? must be <=\\s*${NUMERO}`, 'i')),
      chiesti: numeroDa(s, new RegExp(`requested:?\\s*(?:about )?${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`(?:prompt|input) (?:is|has|contains) ${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`too long: ${NUMERO} tokens? >`, 'i'))
        || numeroDa(s, new RegExp(`limit exceeded:?\\s*${NUMERO}\\s*>`, 'i'))
        || numeroDa(s, new RegExp(`input token count\\s*\\(?${NUMERO}`, 'i'))
        || numeroDa(s, new RegExp(`request contains ${NUMERO}`, 'i')),
      ...soloTesto,
    };
  }
  function troppoLungo(err) {
    const st = Number(err && err.status);
    if (Number.isFinite(st) && st > 0 && ![400, 413, 422].includes(st)) return null;
    const m = finestraPiena((err && (err.message || err.error)) || err || '');
    if (!m) return null;
    const { soloTesto: _s, ...misure } = m;
    return misure;
  }
  // Il rifiuto che la chat cura accorciando la conversazione: non quello del tetto della risposta, salvo `stringibile`
  // (sotto il testo non resta posto per una risposta), dove accorciare basta e non chiede niente all'utente (#1302).
  function rifiutoDaStringere(err) {
    if (!err) return null;
    return err.code !== 'TETTO_RISPOSTA' || err.stringibile ? troppoLungo(err) : null;
  }

  // Il rifiuto di una richiesta per le immagini che porta: modello di solo testo, troppe immagini, richiesta troppo grossa.
  function rifiutaImmagini(err) {
    const st = Number(err && err.status);
    if (st === 413) return true;
    if (Number.isFinite(st) && st > 0 && ![400, 404, 415, 422].includes(st)) return false;
    const s = String((err && (err.message || err.error)) || err || '');
    return /imag|vision|multi-?modal|content must be a string|payload too large|entity too large/i.test(s);
  }

  // Il tetto in token con cui riprovare dopo quel rifiuto. `caratteri`: tutta la richiesta; `caratteriTratto`: la
  // parte che si può stringere. Con le misure si va un po' sotto la finestra; senza, il tratto si dimezza.
  const MARGINE_FINESTRA = 0.85;
  function tettoDopoRifiuto({ max = null, chiesti = null, caratteri = 0, caratteriTratto = 0 } = {}) {
    const ct = Math.max(0, Number(caratteriTratto) || 0);
    if (!ct) return null;
    let restano = ct / 2;
    if (max && chiesti && chiesti > max && caratteri > 0) {
      restano = Math.min(ct * 0.9, (caratteri * (max / chiesti) * MARGINE_FINESTRA) - (caratteri - ct));
    }
    return Math.max(0, Math.floor(Math.max(0, restano) / K().CARATTERI_PER_TOKEN));
  }

  // Una rilettura (CERCA_CHAT con l'id) sta nella finestra fin dal primo tentativo (#868.7), con la richiesta già fatta
  // (`occupati`) e il tetto della risposta, che il fornitore conta dentro. Mai sotto il minimo: il resto si legge a pezzi.
  const RILETTURA_MIN = 8000;
  // Lo spazio della finestra che si lascia alla risposta prima di mandare: al più un quarto, perché un tetto largo non
  // tolga contesto alla chat; se testo più tetto sforano, il fornitore rifà la richiesta col tetto che ci sta (#1302).
  const riservaRisposta = (risposta, finestra) => Math.min(Math.max(0, Number(risposta) || 0), finestra / 4);
  // Sta anche nel tetto di un esito (`esito`, in token), meno lo spazio delle righe intorno: il seguito lo dà la rilettura
  // stessa col suo `da`, invece delle pagine generiche (pagineDellEsito).
  const CORNICE_RILETTURA = 1000;
  function capRilettura({ tetto = K().TETTI_DI_SERIE.token, finestra = null, occupati = 0, risposta = 0, esito = K().TETTI_DI_SERIE.esito } = {}) {
    const { TETTI_DI_SERIE, CARATTERI_PER_TOKEN, numeroDelTetto } = K();
    let token = Number(tetto) > 0 ? Number(tetto) : TETTI_DI_SERIE.token;
    const f = Number(finestra);
    if (Number.isFinite(f) && f > 0) {
      const riserva = riservaRisposta(risposta, f);
      token = Math.min(token, f * MARGINE_FINESTRA - Math.max(0, Number(occupati) || 0) - riserva);
    }
    const perEsito = (numeroDelTetto('esito', esito) ?? TETTI_DI_SERIE.esito) * CARATTERI_PER_TOKEN - CORNICE_RILETTURA;
    return Math.max(RILETTURA_MIN, Math.floor(Math.min(token * CARATTERI_PER_TOKEN, perEsito)));
  }

  // Un esito oltre il tetto arriva a pagine (SPEC-CONTESTO § Gli esiti degli strumenti). Il taglio cade a un a capo vicino
  // alla fine e mai dentro una marcatura; una busta aperta si chiude a fine pagina e si riapre in testa alla dopo, perché
  // il testo di fuori resti dentro la sua cornice anche a pezzi (src/shared/contenutoEsterno.js).
  const MARCATURA = /<<<(FINE_)?([A-Z][A-Z0-9_]*)>>>/g;
  function pagineDellEsito(testo, tetto = K().TETTI_DI_SERIE.esito) {
    const { TETTI_DI_SERIE, CARATTERI_PER_TOKEN, numeroDelTetto } = K();
    const s = String(testo == null ? '' : testo);
    const intero = Math.floor((numeroDelTetto('esito', tetto) ?? TETTI_DI_SERIE.esito) * CARATTERI_PER_TOKEN);
    if (s.length <= intero) return [s];
    // Il posto per le marcature riaperte e la riga del seguito: una pagina, con loro, sta nel tetto.
    const max = intero - 400;
    const pezzi = [];
    for (let i = 0; i < s.length;) {
      let fine = Math.min(s.length, i + max);
      if (fine < s.length) {
        const a = s.lastIndexOf('\n', fine - 1);
        if (a >= i + max * 0.8) fine = a + 1;
        const m = s.lastIndexOf('<<<', fine - 1);
        if (m > i && m > fine - 80 && s.indexOf('>>>', m) + 3 > fine) fine = m;
        const c = s.charCodeAt(fine - 1);
        if (c >= 0xd800 && c <= 0xdbff) fine -= 1;
      }
      pezzi.push(s.slice(i, fine));
      i = fine;
    }
    const aperte = [];
    return pezzi.map((p) => {
      const prima = aperte.map((t) => `<<<${t}>>>\n`).join('');
      for (const [, fine, tipo] of p.matchAll(MARCATURA)) {
        if (!fine) aperte.push(tipo);
        else if (aperte.lastIndexOf(tipo) >= 0) aperte.splice(aperte.lastIndexOf(tipo), 1);
      }
      const dopo = [...aperte].reverse().map((t) => `\n<<<FINE_${t}>>>`).join('');
      return `${prima}${p}${dopo}`;
    });
  }
  // La pagina `k` (da 1) con la riga che dice quanto è lungo l'esito e come chiedere il seguito. `id`: dove il main la tiene.
  function paginaDellEsito(pagine, k, id) {
    const n = pagine.length;
    if (n <= 1) return String(pagine[0] == null ? '' : pagine[0]);
    const token = Math.ceil(pagine.reduce((t, p) => t + p.length, 0) / K().CARATTERI_PER_TOKEN);
    const seguito = k < n ? ` Il seguito con filo(esito) id "${id}" e da ${k + 1}, se ti serve.` : ' È l\'ultima.';
    return `${pagine[k - 1]}\n\n[Esito lungo circa ${token.toLocaleString('it-IT', { useGrouping: true })} token: pagina ${k} di ${n}.${seguito}]`;
  }
  // Il giro dopo parte se le richieste del turno, lui compreso, stanno nel budget; il primo parte sempre. Una stima
  // mancata vale il minimo, così un turno non gira senza fine perché non si sa misurare.
  const GIRO_MIN = 1000;
  function giroNelBudget({ spesi = 0, prossima = 0, budget = K().TETTI_DI_SERIE.budget, primo = false } = {}) {
    if (primo) return true;
    const b = K().numeroDelTetto('budget', budget) ?? K().TETTI_DI_SERIE.budget;
    return (Number(spesi) || 0) + Math.max(GIRO_MIN, Number(prossima) || 0) <= b;
  }

  // Dopo un rifiuto per finestra, i caratteri che restano alle riletture del turno (null se già al minimo). Con la finestra
  // detta dal rifiuto vale la misura del primo tentativo: il turno dopo, che se le ritrova davanti, ci sta ancora.
  function rilettureDopoRifiuto({ max = null, chiesti = null, caratteri = 0, caratteriRiletture = 0, n = 1, risposta = 0, fuori = 0 } = {}) {
    const { CARATTERI_PER_TOKEN } = K();
    const minimo = RILETTURA_MIN * Math.max(1, n);
    const cr = Math.max(0, Number(caratteriRiletture) || 0);
    if (cr <= minimo) return null;
    let resta = Math.floor((tettoDopoRifiuto({ max, chiesti, caratteri, caratteriTratto: cr }) || 0) * CARATTERI_PER_TOKEN);
    if (max) {
      const occupati = Math.ceil((Math.max(0, caratteri - cr) + Math.max(0, Number(fuori) || 0)) / CARATTERI_PER_TOKEN);
      resta = Math.min(resta, capRilettura({ tetto: Infinity, finestra: max, occupati, risposta }));
    }
    return Math.max(minimo, resta);
  }

  // I caratteri da togliere perché la richiesta (strumenti compresi) stia nella finestra insieme al tetto della risposta,
  // che il fornitore conta dentro: 0 se ci sta o se la finestra non si sa.
  function eccessoNellaFinestra({ finestra = null, caratteri = 0, risposta = 0, margine = MARGINE_FINESTRA } = {}) {
    const f = Number(finestra);
    if (!Number.isFinite(f) || f <= 0) return 0;
    const riserva = riservaRisposta(risposta, f);
    return Math.max(0, Math.ceil((Number(caratteri) || 0) - (f * margine - riserva) * K().CARATTERI_PER_TOKEN));
  }
  // Le pagine si accorciano prima di mandare con un margine stretto: sbagliare la stima costa un rifiuto, che non si
  // paga e porta le misure; un margine largo toglierebbe al modello pagine che ci stavano.
  const MARGINE_PAGINE = 0.95;

  // Dopo un rifiuto per finestra, i caratteri da togliere: in proporzione con le misure, dalla stima con la sola
  // finestra; null se il rifiuto non dice abbastanza (chi taglia dimezza). Il tetto della risposta occupa la finestra
  // ma non si accorcia togliendo caratteri: va fuori dalla proporzione, o le pagine si tagliano molto oltre (#1596).
  // Margine stretto come prima di mandare: un taglio corto costa un altro rifiuto, con misure nuove.
  function eccessoDopoRifiuto({ max = null, chiesti = null, ingresso = null, caratteri = 0, risposta = 0 } = {}) {
    const c = Math.max(0, Number(caratteri) || 0);
    if (max && chiesti && chiesti > max && c > 0) {
      const dentro = ingresso && ingresso < chiesti ? ingresso : chiesti;
      const fuori = dentro < chiesti ? chiesti - dentro : Math.min(Math.max(0, Number(risposta) || 0), max / 2);
      const posto = max - fuori;
      const e = posto > 0 ? Math.ceil(c - c * (posto / dentro) * MARGINE_PAGINE) : 0;
      return e > 0 ? e : null;
    }
    const stimato = max ? eccessoNellaFinestra({ finestra: max, caratteri: c, risposta }) : 0;
    return stimato > 0 ? stimato : null;
  }

  // #1596 — quanto resta, in caratteri, di ogni pagina letta nel turno perché insieme stiano nella finestra. `pagine`:
  // le lunghezze nell'ordine in cui tenerle. Le prime restano intere, la prima che non ci sta resta a metà se ne avanza
  // il minimo, le altre scendono a 0 (titolo e indirizzo, che costano PESO_RIMANDO ciascuna, la prima esclusa: resta
  // quasi sempre, e il margine della finestra copre il caso in cui no).
  const PAGINA_MIN = 4000;
  const PESO_RIMANDO = 800;
  function pagineDaTenere(pagine, eccesso) {
    const lunghe = (Array.isArray(pagine) ? pagine : []).map((n) => Math.max(0, Math.floor(Number(n) || 0)));
    const e = Math.max(0, Math.ceil(Number(eccesso) || 0));
    if (!e) return lunghe;
    let resta = lunghe.reduce((s, n) => s + n, 0) - e - PESO_RIMANDO * Math.max(0, lunghe.length - 1);
    return lunghe.map((n) => {
      if (n <= resta) { resta -= n; return n; }
      if (resta < PAGINA_MIN) return 0;
      const tenuti = resta;
      resta = 0;
      return tenuti;
    });
  }

  global.SN_FILO_FINESTRA_MODELLO = {
    finestraPiena, troppoLungo, rifiutoDaStringere, rifiutaImmagini, tettoDopoRifiuto, RILETTURA_MIN, capRilettura, pagineDellEsito, paginaDellEsito,
    GIRO_MIN, giroNelBudget, rilettureDopoRifiuto, eccessoNellaFinestra, MARGINE_PAGINE, eccessoDopoRifiuto, PAGINA_MIN, PESO_RIMANDO,
    pagineDaTenere,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
