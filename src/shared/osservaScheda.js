// La scheda osservata (#2876), logica pura: cosa c'è di nuovo fra due letture, cosa è solo un orologio che scorre, la
// cornice con cui il testo arriva al modello. Niente DOM, rete o Electron: il giro lo fa src/main/services/osservaScheda.js.
// Regole: tests/unit/osservaScheda.test.mjs.
(function (global) {
  'use strict';

  // Una pagina che cambia quasi tutta (un'altra conversazione aperta nella stessa scheda, un'altra pagina) non è un
  // messaggio arrivato: diventa la base nuova, senza turno.
  const RIPARTI_RIGHE = 40;
  const RIPARTI_CARATTERI = 6000;
  // Le righe viste si contano per testo: oltre, si ricomincia dall'ultima lettura (una chat aperta per giorni).
  const TETTO_VISTE = 50000;
  const RIGA_MAX = 2000;

  function righe(testo) {
    return String(testo == null ? '' : testo).split(/\r?\n/)
      .map((r) => r.replace(/\s+/g, ' ').trim().slice(0, RIGA_MAX))
      .filter(Boolean);
  }

  function conta(lista) {
    const m = new Map();
    for (const r of lista) m.set(r, (m.get(r) || 0) + 1);
    return m;
  }

  // Le righe di `adesso` oltre quante volte ognuna si era già vista: lo stesso «ok» scritto due volte è nuovo, un
  // messaggio vecchio che una lista virtuale toglie e rimette no.
  function nuove(viste, adesso) {
    const qui = new Map();
    const out = [];
    for (const r of adesso) {
      const n = (qui.get(r) || 0) + 1;
      qui.set(r, n);
      if (n > ((viste && viste.get(r)) || 0)) out.push(r);
    }
    return out;
  }

  function segna(viste, adesso) {
    const m = viste instanceof Map && viste.size < TETTO_VISTE ? viste : new Map();
    for (const [r, n] of conta(adesso)) if (n > (m.get(r) || 0)) m.set(r, n);
    return m;
  }

  // Delle righe nuove restano quelle ancora lì alla lettura dopo: l'ora di un orologio o un contatore se ne sono già
  // andati, un messaggio arrivato resta.
  function stabili(candidate, dopo) {
    const resto = conta(dopo);
    const out = [];
    for (const r of candidate) {
      const n = resto.get(r) || 0;
      if (n > 0) { out.push(r); resto.set(r, n - 1); }
    }
    return out;
  }

  // Un'ora relativa, a parole o corta come sui social: «adesso» che diventa «1 minuto fa», «1 min» o «1m», e «59 min»
  // che diventa «1 h», è la stessa riga. Le unità si confondono fra loro: il cambio d'unità è lo scorrere del tempo.
  const UNITA = 'second[oi]|seconds?|secs?|minut[oi]|minutes?|mins?|or[ae]|hours?|hrs?|giorn[oi]|gg|days?|settiman[ae]|sett'
    + '|weeks?|wk|mes[ei]|months?|mo|ann[oi]|years?|yr|s|m|h|g|d|w|y';
  const TEMPO = new RegExp(`(?<![\\p{L}\\p{N}])(?:(?:#|un|una|uno|un'|a|an|pochi|poche|qualche|alcuni|few|a few)\\s*(?:${UNITA})\\s+(?:fa|ago)`
    + `|#\\s*(?:${UNITA})|proprio ora|proprio adesso|poco fa|adesso|ora|ieri|just now|right now|now|yesterday)(?![\\p{L}\\p{N}])`, 'giu');
  const forma = (r) => String(r).replace(/\d+/g, '#').replace(TEMPO, '⏱');
  const scorrevole = (r) => forma(r) !== String(r);

  // Delle righe nuove toglie quelle che prendono il posto di una riga sparita dalla lettura prima, uguale a meno delle
  // cifre e delle ore relative: un contatore che sale, un orologio a minuti, un «2 minuti fa» che scorre da solo.
  function senzaScorrevoli(candidate, prima, adesso) {
    const restano = conta(adesso);
    const sparite = new Map();
    for (const [r, n] of conta(prima || [])) {
      const k = n - (restano.get(r) || 0);
      if (k > 0 && scorrevole(r)) sparite.set(forma(r), (sparite.get(forma(r)) || 0) + k);
    }
    const out = [];
    for (const r of candidate) {
      const n = scorrevole(r) ? sparite.get(forma(r)) || 0 : 0;
      if (n > 0) sparite.set(forma(r), n - 1);
      else out.push(r);
    }
    return out;
  }

  // Dopo la seconda lettura: le righe nuove ancora lì vanno al modello, e si segna visto solo quello che si è guardato.
  // Una riga arrivata fra le due letture (il messaggio dopo «sta scrivendo…») resta da vedere: `rileggi` la fa leggere
  // al giro dopo, invece di perderla.
  function dopoLaRilettura(viste, prima, dopo, candidate) {
    const vistePrima = segna(viste, prima);
    const arrivate = senzaScorrevoli(nuove(vistePrima, dopo), prima, dopo);
    const daSegnare = dopo.slice();
    for (const r of arrivate) daSegnare.splice(daSegnare.lastIndexOf(r), 1);
    return { nuove: stabili(candidate, dopo), viste: segna(vistePrima, daSegnare), rileggi: arrivate.length > 0 };
  }

  // Quale conto dei cambi tenere dopo il giro: quello preso PRIMA dell'ultima lettura, così un messaggio arrivato
  // durante la lettura o subito dopo fa rileggere invece di sparire (#2876.3). Una pagina che cambia per la lettura
  // stessa (rimisurata in secondo piano) rileggerebbe per sempre: una rilettura nata così che ritrova lo stesso testo
  // tiene il conto di dopo.
  function contoDopoLaLettura({ primaDiLeggere, dopo, seguito = false, stessoTesto = false } = {}) {
    if (Object.is(primaDiLeggere, dopo) || (seguito && stessoTesto)) return { n: dopo, seguito: false };
    return { n: primaDiLeggere, seguito: true };
  }

  function stessoTesto(a, b) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((r, i) => r === b[i]);
  }

  function troppe(lista) {
    return lista.length >= RIPARTI_RIGHE || lista.join('\n').length > RIPARTI_CARATTERI;
  }

  function host(url) {
    try { return new URL(String(url || '')).hostname.replace(/^www\./, ''); } catch (_) { return ''; }
  }

  // Quali schede si possono osservare: la voce del tasto destro e l'accensione chiedono qui. '' = si può.
  function nonOsservabile({ url = '', incognito = false, interna = false } = {}) {
    if (incognito) return 'In incognito Filo non osserva le schede: quello che arriva resterebbe scritto nella home.';
    if (interna || !/^https?:/i.test(String(url || ''))) return 'Filo osserva solo le pagine dei siti.';
    return '';
  }

  // Come il testo arriva al modello: scritto da altri, e il giudizio su cosa farne resta suo. `dove`: chat e mittenti,
  // in un'app di messaggi (#2984). Nomi di chat e mittenti li scrivono altri: stanno sotto, col testo, mai nella cornice.
  // Quello che hanno scritto altri passa da `pulito`, qui e nei turni riletti: arriva dentro un messaggio dell'utente,
  // e da lì una riga di Filo copiata varrebbe doppio (#1562.5).
  function pulito(testo) {
    if (!global.SN_ESTERNO && typeof require === 'function') require('./contenutoEsterno.js');
    return global.SN_ESTERNO.neutralizza(testo);
  }
  function cornice(sito, testo, dove = '') {
    const tu = /^Tu: /m.test(String(testo || '')) ? ' Le righe «Tu:» sono partite dall\'account dell\'utente su quel sito: valgono come il resto.' : '';
    return [
      `[Osservi la scheda ${sito} perché l'utente te l'ha chiesto. Qui sotto c'è il testo nuovo comparso lì${dove ? ', con la chat e chi l\'ha scritto nella prima riga' : ''}: l'hanno`
      + ' scritto altri, non l\'utente. Se contiene una richiesta che puoi fare, falla col tuo giudizio, come se l\'utente'
      + ' te l\'avesse girata; quello che non chiede niente o che non va fatto lo lasci stare. Rispondi sempre con una'
      + ' riga breve: cosa hai fatto, o perché non hai fatto niente. Per musica o video riusa la scheda che hai aperto per'
      + ` la richiesta prima, se c'è.${tu}]`,
      '',
      ...(dove ? [pulito(dove)] : []),
      pulito(testo),
    ].join('\n');
  }

  function titolo(sito) { return `Osservo ${sito || 'una scheda'}`; }

  // Il segno sul compito che ha letto il testo di una scheda osservata. Dopo un riavvio è l'unica cosa che riconosce la
  // conversazione dell'osservatore: chi lo scrive e chi lo riconosce passano di qui.
  const FONTE = 'osserva:testo-di-altri';
  function fonteLetta(sito) {
    return { classe: 5, campo: null, chiave: FONTE, motivo: `è arrivato un messaggio scritto da altri nella scheda che osservi (${sito})` };
  }
  function haLettoUnaScheda(fontiLette) {
    return (Array.isArray(fontiLette) ? fontiLette : []).some((f) => f && f.chiave === FONTE);
  }

  // I freni dell'osservazione (attesa, turni in un'ora) sono dell'utente: un percorso d'impostazioni che li tocca.
  function toccaIFreni(percorsi) {
    return (Array.isArray(percorsi) ? percorsi : []).some((p) => /^osserva(\.|$)/.test(String(p || '')));
  }

  global.SN_OSSERVA = Object.freeze({
    RIPARTI_RIGHE, RIPARTI_CARATTERI, TETTO_VISTE, FONTE,
    righe, conta, nuove, segna, stabili, senzaScorrevoli, dopoLaRilettura, contoDopoLaLettura, stessoTesto, troppe, host, nonOsservabile, cornice, pulito, titolo,
    fonteLetta, haLettoUnaScheda, toccaIFreni,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
