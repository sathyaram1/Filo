// Le regole fisse con cui Filo giudica un clic o una scrittura dentro una pagina (#575, #1656): acquisti, invii, accessi
// e campi di credenziali li riconosce il codice, mai il modello. Gira nel main e, ricopiato, nel mondo isolato della
// pagina (src/main/services/motorePagina.js), quindi niente dipendenze. Sentinella: tests/unit/agirePagina.test.mjs.
(function (global) {
  'use strict';

  // Leggere e navigare partono liberi a ogni livello; il carrello costa 1. Inviare un modulo, accedere e pagare costano 3,
  // come «un modulo inviato» nella scala dei costi (src/shared/autonomia.js): a Normale, dopo una lettura, vogliono «conferma».
  const COSTI = Object.freeze({ naviga: 0, carrello: 1, invio: 3, accesso: 3, acquisto: 3 });

  const norma = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();

  // Basta un segnale: le scritte si provano in quest'ordine, la prima che risponde decide.
  const SCRITTE = Object.freeze({
    acquisto: /\b(acquista(re)?( ora| adesso| subito)?|compra(re)?( ora| adesso| subito)?|paga(re)?( ora| adesso)?|ordina(re)?( ora| adesso)?|conferma (l'|il |e |ed )?(ordine|acquisto|pagamento|paga)|completa (l'|il )?(ordine|acquisto|pagamento)|(invia|effettua) (l'|il )?(ordine|pagamento)|abbonati|noleggia|buy( now| it now)?|purchase|pay( now)?|place (your |my )?order|complete (your |my )?(order|purchase|payment)|confirm (your |my |and pay|order|purchase|payment)|submit (your |my )?order|subscribe now|rent( now)?|checkout now)\b/,
    carrello: /\b(aggiungi (al|alla|nel|nella) (carrello|borsa|cestino|shopper)|metti nel carrello|vai (al carrello|alla cassa)|procedi (all'|al |alla )?(acquisto|ordine|pagamento|cassa|checkout)|alla cassa|checkout|add to (cart|bag|basket|trolley)|go to (cart|checkout)|proceed to (checkout|payment))\b/,
    accesso: /\b(accedi|accesso|login|log ?in|sign ?in|autenticati|continua con (google|apple|facebook|microsoft|github)|continue with (google|apple|facebook|microsoft|github))\b/,
    invio: /\b(invia(re)?|crea(re)?|pubblica(re)?|registrati|registrazione|iscriviti|conferma(re)?|prenota(re)?|salva(re)?|elimina(re)?|cancella(re)?|rimuovi|disiscriviti|send|submit|create|post|publish|sign ?up|register|book|reserve|save|delete|remove|confirm|unsubscribe)\b/,
  });

  // Le pagine di pagamento dei negozi grandi, dall'indirizzo: lì ogni pulsante può pagare.
  const PAGAMENTO = Object.freeze([
    /^(www\.|smile\.)?amazon\.[a-z.]+\/(gp\/buy|checkout|gp\/checkoutportal)\b/,
    /^(www\.)?paypal\.com\/(checkoutnow|webapps\/hermes|pay|myaccount\/transfer)\b/,
    /^(checkout|buy|pay)\.stripe\.com\//,
    /^(pay|payments)\.google\.com\//,
    /^pay\.ebay\.[a-z.]+\//,
    /^(www\.)?ebay\.[a-z.]+\/(rxo|chkout)\b/,
    /^(secure\d*\.store\.|www\.)?apple\.com\/([a-z-]+\/)?shop\/(checkout|buy)/,
    /^([a-z]+\.)?aliexpress\.[a-z.]+\/(p\/)?trade\/confirm/,
    /^(www\.)?zalando\.[a-z.]+\/checkout/,
    /^secure\.booking\.com\/book/,
    /^(www\.)?ticketmaster\.[a-z.]+\/checkout/,
    /^[^/]+\/(checkout|checkouts|cassa|pagamento|payment)(\/|$|\?)/,
  ]);
  // Le finestre di pagamento incorporate (Stripe, PayPal, Adyen…): il loro riquadro dentro la pagina vale un campo carta.
  const RIQUADRI_PAGAMENTO = /^https:\/\/([a-z0-9-]+\.)*(js\.stripe\.com|checkout\.stripe\.com|paypal\.com|paypalobjects\.com|adyen\.com|braintreegateway\.com|checkout\.com|klarna\.com|nexi\.it|satispay\.com|pay\.google\.com|squareup\.com|mollie\.com)\//;

  // L'autocompletamento è un elenco di parole («username webauthn», «section-x cc-number»): si guarda parola per parola.
  const CARTA_AUTO = /(^| )(cc-|card-)/;
  const CARTA_NOME = /(card.?num|cc.?num|carta.?(di.?credito|num)|numero.?carta|cvv|cvc|csc|security.?code|codice.?sicurezza|expir|scadenza.?carta|iban)/;
  const SEGRETO_AUTO = /(^| )(current-password|new-password|one-time-code|username|webauthn)( |$)/;
  const SEGRETO_NOME = /(pass(word|wd)?\b|pwd|passcode|otp\b|\bpin\b|codice.?(otp|di.?verifica)|one.?time)/;
  const RICERCA_NOME = /^(q|query|s|k|kw|keyword|keywords|search|search_query|cerca|ricerca|term|text)$/;

  function uri(u) {
    try { return new URL(String(u || '')); } catch (_) { return null; }
  }
  function sitoDi(u) {
    const x = uri(u);
    return x && /^https?:$/.test(x.protocol) ? x.hostname.replace(/^www\./, '').toLowerCase() : '';
  }
  function paginaDiPagamento(u) {
    const x = uri(u);
    if (!x || !/^https?:$/.test(x.protocol)) return false;
    const k = `${x.hostname.toLowerCase()}${x.pathname.toLowerCase()}`;
    return PAGAMENTO.some((r) => r.test(k));
  }

  const campoCarta = (c) => !!c && (CARTA_AUTO.test(norma(c.auto)) || CARTA_NOME.test(norma(c.nome)));
  const campoPassword = (c) => !!c && (norma(c.tipo) === 'password' || /(^| )(current-password|new-password)( |$)/.test(norma(c.auto)));
  const testuale = (c) => !!c && /^(text|email|tel|search|url|number|input|textarea|)$/.test(norma(c.tipo));

  // Un campo che Filo non scrive mai: password, codici, utenti di un accesso, dati della carta. Nella pagina il motore
  // aggiunge `segreto`, il giudizio della regola comune dei campi segreti (src/shared/campiSegreti.js, tutte le lingue).
  function credenziale(t) {
    const c = t && t.campo;
    if (!c) return false;
    if (c.segreto === true) return true;
    if (campoPassword(c) || campoCarta(c)) return true;
    if (SEGRETO_AUTO.test(norma(c.auto)) || SEGRETO_NOME.test(norma(c.nome))) return true;
    // L'utente di un accesso: un campo di testo nello stesso modulo di una password.
    const m = t.modulo;
    return !!(m && Array.isArray(m.campi) && m.campi.some(campoPassword) && testuale(c) && /^(text|email|tel|)$/.test(norma(c.tipo)));
  }

  function moduloDiRicerca(m) {
    if (!m) return false;
    if (norma(m.ruolo) === 'search') return true;
    const az = uri(m.azione);
    if (az && /\/(search|cerca|ricerca|s)(\/|$)/i.test(az.pathname)) return true;
    const scritti = (Array.isArray(m.campi) ? m.campi : []).filter((c) => c && c.visibile !== false && testuale(c));
    return scritti.length > 0 && scritti.every((c) => norma(c.tipo) === 'search' || RICERCA_NOME.test(norma(c.nome).split(' ')[0]));
  }

  const conPagamento = (t) => {
    const campi = [].concat(t.modulo && t.modulo.campi ? t.modulo.campi : [], Array.isArray(t.campiPagina) ? t.campiPagina : []);
    if (campi.some(campoCarta)) return true;
    return (Array.isArray(t.riquadri) ? t.riquadri : []).some((s) => RIQUADRI_PAGAMENTO.test(String(s || '')));
  };
  const accessoConGoogle = (href) => /^https:\/\/accounts\.google\.com\/(o\/oauth2|signin|v3\/signin|servicelogin)/i.test(String(href || ''));

  // → { genere, costo, perche }. `t` sono i tratti che il motore legge dell'elemento (motorePagina.js, `tratti`).
  function classifica(t) {
    const x = t && typeof t === 'object' ? t : {};
    const scritta = norma([x.testo, x.valore].filter(Boolean).join(' '));
    const linkSemplice = norma(x.tag) === 'a' && /^https?:/i.test(String(x.href || ''));
    const pulsante = !linkSemplice && norma(x.tag) !== 'video' && norma(x.tag) !== 'audio';
    const esito = (genere, perche) => ({ genere, costo: COSTI[genere], perche });
    if (SCRITTE.acquisto.test(scritta)) return esito('acquisto', 'scritta');
    if (paginaDiPagamento(x.url) && pulsante) return esito('acquisto', 'pagina di pagamento');
    if (x.inviaModulo && conPagamento(x)) return esito('acquisto', 'campi della carta');
    if (pulsante && conPagamento(x) && (SCRITTE.invio.test(scritta) || x.inviaModulo)) return esito('acquisto', 'campi della carta');
    if (SCRITTE.carrello.test(scritta)) return esito('carrello', 'scritta');
    if (SCRITTE.accesso.test(scritta) || accessoConGoogle(x.href)) return esito('accesso', 'scritta');
    if (x.inviaModulo && x.modulo && Array.isArray(x.modulo.campi) && x.modulo.campi.some(campoPassword)) return esito('accesso', 'modulo con password');
    if (x.inviaModulo && !moduloDiRicerca(x.modulo)) return esito('invio', 'modulo');
    if (pulsante && SCRITTE.invio.test(scritta)) return esito('invio', 'scritta');
    // Quello che Filo ha scritto può partire da un pulsante qualunque («Avanti», un tasto che il sito manda da sé): finché
    // c'è, ogni pulsante dello stesso modulo (o della pagina, fuori da un modulo) invia. Le sole ricerche no.
    if (pulsante && !x.campo && !SCELTE.test(norma(x.ruolo)) && !/^(checkbox|radio)$/.test(norma(x.tipo))
      && Array.isArray(x.scritti) && x.scritti.length && !moduloDiRicerca({ ...(x.modulo || {}), campi: x.scritti })) {
      return esito('invio', 'dati scritti da Filo');
    }
    return esito('naviga', '');
  }
  const SCELTE = /^(tab|option|menuitemcheckbox|menuitemradio|checkbox|radio|switch|combobox|slider|textbox|searchbox)$/;

  // Una scelta (tendina, casella, opzione) che può mandare il modulo appena cambia: il sito l'ha legata al cambio, o il
  // modulo non ha un pulsante d'invio e parte quindi da sé. → genere 'invio' o null.
  function sceltaCheInvia(t) {
    const x = t && typeof t === 'object' ? t : {};
    const c = x.campo;
    const scelta = c && (norma(c.tipo) === 'select' || /^(checkbox|radio)$/.test(norma(c.tipo)));
    if (!scelta || !x.modulo || moduloDiRicerca(x.modulo)) return null;
    if (x.alCambio || x.modulo.senzaInvio) return { genere: 'invio', costo: COSTI.invio, perche: 'scelta che invia' };
    return null;
  }

  // «12,99 €», «€ 1.234,56», «$12.99», «1,234.56 USD» → { importo, valuta } o null.
  // Le valute riconosciute, una volta sola: le usa chi legge l'importo qui e chi raccoglie i prezzi nella pagina (PREZZO_TESTO).
  const SEGNI_VALUTA = [['€|\\beur\\b|\\beuro\\b', 'EUR'], ['\\$|\\busd\\b', 'USD'], ['£|\\bgbp\\b', 'GBP'], ['\\bchf\\b', 'CHF'], ['¥|\\bjpy\\b|\\byen\\b', 'JPY']];
  const VALUTE = SEGNI_VALUTA.map(([s, v]) => [new RegExp(s), v]);
  const UN_SEGNO = `(?:${SEGNI_VALUTA.map(([s]) => s).join('|')})`;
  const PREZZO_TESTO = new RegExp(`${UN_SEGNO}\\s?\\d[\\d.,\\s  ]*|\\d[\\d.,\\s  ]*\\s?${UN_SEGNO}`, 'i');
  function prezzo(s) {
    const t = String(s == null ? '' : s).toLowerCase();
    const m = /(\d{1,3}(?:[.,\s  ]\d{3})+|\d+)(?:[.,](\d{1,2}))?(?!\d)/.exec(t.replace(/(\d)[\s  ](\d{3})(?!\d)/g, '$1$2'));
    if (!m) return null;
    const intero = Number(m[1].replace(/[.,\s  ]/g, ''));
    const dec = m[2] ? Number(m[2].padEnd(2, '0')) / 100 : 0;
    const importo = Math.round((intero + dec) * 100) / 100;
    if (!Number.isFinite(importo) || importo < 0 || importo > 10000000) return null;
    const v = VALUTE.find(([r]) => r.test(t));
    return { importo, valuta: v ? v[1] : '' };
  }
  const haValuta = (s) => VALUTE.some(([r]) => r.test(String(s || '').toLowerCase()));

  // Lo scontrino: cinque campi fissi, e nient'altro passa. Il primo prezzo con la valuta fra i candidati vince.
  const PAROLE_ARTICOLO = 6;
  function scontrino(t, { venditori = [] } = {}) {
    const x = t && typeof t === 'object' ? t : {};
    const candidati = (Array.isArray(x.prezzi) ? x.prezzi : []).map(String).slice(0, 10);
    let p = null;
    for (const c of candidati) { if (haValuta(c)) { p = prezzo(c); if (p) break; } }
    if (!p && x.valutaPagina) { for (const c of candidati) { p = prezzo(c); if (p) break; } }
    const valuta = (p && p.valuta) || (/^[A-Z]{3}$/.test(String(x.valutaPagina || '')) ? String(x.valutaPagina) : '');
    const sito = sitoDi(x.url);
    const articolo = String(x.articolo || '').normalize('NFC').replace(/[^\p{L}\p{N}\s.,'&+-]/gu, ' ').replace(/\s+/g, ' ').trim()
      .split(' ').filter(Boolean).slice(0, PAROLE_ARTICOLO).join(' ').slice(0, 60);
    const usati = (Array.isArray(venditori) ? venditori : []).map((v) => String(v || '').toLowerCase().replace(/^www\./, ''));
    return {
      importo: p ? p.importo : null,
      valuta: valuta || null,
      sito,
      venditoreUsato: !!sito && usati.includes(sito),
      articolo,
    };
  }

  // Il tetto di spesa per acquisto è in euro: oltre, il motore non clicca. Con un tetto scelto, un importo che non si sa
  // dire in euro (ignoto, o in un'altra valuta) si ferma anch'esso: il tetto è una promessa. → null, 'oltre', 'valuta', 'importo'.
  function fermoDalTetto(s, tetto) {
    const n = Number(tetto);
    if (!(n > 0)) return null;
    if (!s || typeof s.importo !== 'number' || !Number.isFinite(s.importo)) return 'importo';
    if (s.valuta && s.valuta !== 'EUR') return 'valuta';
    return s.importo > n ? 'oltre' : null;
  }
  const oltreIlTetto = (s, tetto) => fermoDalTetto(s, tetto) != null;

  global.SN_AGIRE_PAGINA = {
    COSTI, SCRITTE, PAGAMENTO, PAROLE_ARTICOLO, PREZZO_TESTO, classifica, sceltaCheInvia, credenziale, scontrino, prezzo,
    paginaDiPagamento, sitoDi, moduloDiRicerca, oltreIlTetto, fermoDalTetto, norma,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
