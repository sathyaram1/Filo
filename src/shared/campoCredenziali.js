// Quale dato salvato chiede un campo di un sito (#1762): nome utente, password, un pezzo di indirizzo o di carta. PURO:
// il content script classifica il campo, il main compone il valore. Il codice di sicurezza della carta non è mai un tipo.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

(function (global) {
  'use strict';
  const C = global.SN_CAMPO_ACCESSO || (typeof require === 'function' ? require('./campoAccesso.js') : null);

  const INDIRIZZO = ['nome', 'cognome', 'azienda', 'via', 'via2', 'citta', 'provincia', 'cap', 'paese', 'telefono', 'email'];
  const TIPI = new Set(['utente', 'email', 'password', 'nuova-password',
    'indirizzo.completo', ...INDIRIZZO.map((k) => `indirizzo.${k}`),
    'carta.numero', 'carta.nome', 'carta.scadenza', 'carta.mese', 'carta.anno']);

  // I nomi dello standard HTML: quando il sito li dichiara vincono su tutto.
  const DA_AUTOCOMPLETE = {
    username: 'utente', 'current-password': 'password', 'new-password': 'nuova-password',
    name: 'indirizzo.completo', 'given-name': 'indirizzo.nome', 'family-name': 'indirizzo.cognome', organization: 'indirizzo.azienda',
    'street-address': 'indirizzo.via', 'address-line1': 'indirizzo.via', 'address-line2': 'indirizzo.via2',
    'address-level2': 'indirizzo.citta', 'address-level1': 'indirizzo.provincia', 'postal-code': 'indirizzo.cap',
    country: 'indirizzo.paese', 'country-name': 'indirizzo.paese', tel: 'indirizzo.telefono', 'tel-national': 'indirizzo.telefono',
    'cc-number': 'carta.numero', 'cc-name': 'carta.nome', 'cc-exp': 'carta.scadenza', 'cc-exp-month': 'carta.mese', 'cc-exp-year': 'carta.anno',
  };
  // Dichiarati per un'altra cosa: qualunque nome portino, qui non si propone niente.
  const AC_ALTRO = new Set(['one-time-code', 'cc-csc', 'cc-type', 'bday', 'sex', 'url', 'transaction-amount']);

  // Le parole del nome, dell'id e dell'etichetta, in ordine: vince la prima regola che trova. In più lingue.
  const NO = /\b(cvv2?|cvc2?|csc|cid|security code|codice (di )?sicurezza|otp|captcha|coupon|promo|sconto|search|cerca|fiscale|iva|vat|iban)\b/;
  const CARTA = [
    ['carta.numero', /\b(card ?(number|num|no)|cc ?(number|num|no)|numero (della |di )?carta|credit ?card( number)?|kartennummer|num[eé]ro de carte|n[uú]mero de (la )?tarjeta|pan)\b/],
    ['carta.nome', /\b(card ?holder( name)?|name on card|card ?name|cc ?name|intestatario( della carta)?|titolare( della carta)?|nome (sulla|della) carta|karteninhaber|titulaire|titular)\b/],
    // «Scadenza (MM/AA)» è il campo intero, non quello del mese.
    ['carta.scadenza', /\bmm ?(aa|yy|jj|aaaa|yyyy|jjjj)\b/],
    ['carta.mese', /\b((exp|expiry|expiration|scadenza|cc ?exp)[a-z ]* ?(month|mese|mm)|mese (di )?scadenza)\b/],
    ['carta.anno', /\b((exp|expiry|expiration|scadenza|cc ?exp)[a-z ]* ?(year|anno|yy|yyyy|aa|aaaa)|anno (di )?scadenza)\b/],
    ['carta.scadenza', /\b(exp ?date|expiry( date)?|expiration( date)?|expires|cc ?exp|scadenza|ablaufdatum|caducidad|validade|mm ?(aa|yy|jj))\b/],
  ];
  const POSTO = [
    ['indirizzo.via2', /\b(address ?(line ?)?2|addr2|indirizzo ?2|street ?2|apartment|apt|suite|interno|scala|adresszusatz|complemento)\b/],
    ['indirizzo.cap', /\b(zip( ?code)?|post(al)? ?code|postcode|cap|plz|postleitzahl|code postal|c[oó]digo postal|cep)\b/],
    ['indirizzo.citta', /\b(city|town|citt[aà]|comune|localit[aà]|ort|stadt|ville|ciudad|cidade)\b/],
    ['indirizzo.provincia', /\b(state|province|provincia|region|regione|county|bundesland|estado)\b/],
    ['indirizzo.paese', /\b(country|paese|nazione|land|pays|pa[ií]s)\b/],
    ['indirizzo.via', /\b(address( ?line)?( ?1)?|addr1?|street( address)?|indirizzo( ?1)?|via|adresse|stra(ss|ß)e|rue|direcci[oó]n|endere[cç]o)\b/],
    ['indirizzo.telefono', /\b(phone|tel|telephone|telefono|cellulare|mobile|handy|t[eé]l[eé]phone|telefon)\b/],
    ['indirizzo.azienda', /\b(company|organization|organisation|azienda|ragione sociale|firma|soci[eé]t[eé]|empresa)\b/],
    ['indirizzo.cognome', /\b(last ?name|surname|family ?name|cognome|nachname|nom de famille|apellidos?|sobrenome)\b/],
    ['indirizzo.nome', /\b(first ?name|given ?name|vorname|pr[eé]nom)\b/],
    ['indirizzo.completo', /\b(full ?name|nome e cognome|nome completo|your name|name|nome|nom|nombre)\b/],
  ];

  const testo = (v) => (typeof v === 'string' ? v : '').slice(0, 200);
  // Senza accenti: \b non vede una «à» come lettera, e «città» non chiuderebbe mai la parola.
  const parole = (v) => testo(v).replace(/([a-z])([A-Z])/g, '$1 $2').normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
  const trova = (regole, t) => { const r = regole.find(([, re]) => re.test(t)); return r ? r[0] : ''; };

  /**
   * Il tipo di un campo dai suoi tratti (SN_CAMPO_ACCESSO.trattiDi), '' se nessun dato salvato gli serve.
   * `certo` false: un nome, una via o una città detti solo dall'etichetta contano se il modulo ne ha altri (vedi delModulo).
   */
  function tipoDi(c, host) {
    const no = { tipo: '', certo: false };
    if (!c || c.disabled || c.readOnly) return no;
    const tag = String(c.tag || '').toLowerCase();
    if (!/^(input|select|textarea)$/.test(tag)) return no;
    const type = tag === 'input' ? String(c.type || 'text').toLowerCase() : 'text';
    const ac = testo(c.autocomplete).toLowerCase().split(/\s+/).filter(Boolean);
    if (ac.some((t) => AC_ALTRO.has(t))) return no;
    const detto = ac.map((t) => DA_AUTOCOMPLETE[t]).find(Boolean) || '';
    const nomi = `${parole(c.name)} · ${parole(c.id)}`;
    const tutto = `${nomi} · ${[c.placeholder, c.ariaLabel, c.labelledBy, c.label, c.title].map(parole).join(' · ')}`;
    if (type === 'password') {
      // Un codice di sicurezza e un numero di carta coperti dai puntini non sono la password del sito.
      if (NO.test(tutto) || trova(CARTA, tutto) || detto.startsWith('carta.')) return detto === 'carta.numero' ? { tipo: detto, certo: true } : no;
      if (detto === 'nuova-password' || /\b(new|confirm|repeat|again|nuova|conferma|ripeti|neues|nouveau|confirmar)\b/.test(tutto)) return { tipo: 'nuova-password', certo: true };
      return { tipo: 'password', certo: true };
    }
    if (tag === 'input' && !/^(text|email|tel|number|month|)$/.test(type)) return no;
    if (detto && detto !== 'utente' && !/password/.test(detto)) return { tipo: detto, certo: true };
    if (NO.test(tutto)) return no;
    if (tag === 'input') {
      const a = C ? C.tipoDiAccesso(c, host) : '';
      if (a) return { tipo: a, certo: true };
    }
    const carta = trova(CARTA, nomi) || trova(CARTA, tutto);
    if (carta) return { tipo: carta, certo: false };
    const posto = trova(POSTO, nomi) || trova(POSTO, tutto);
    return posto ? { tipo: posto, certo: false } : no;
  }

  /**
   * I tipi di un modulo intero, corretti dal contesto: `voci` è [{ tipo, certo }] nell'ordine della pagina. Un campo
   * incerto resta solo se il modulo è davvero di quel genere, se no «name» in un commento proporrebbe l'indirizzo di casa.
   */
  function delModulo(voci) {
    const n = (p) => new Set(voci.filter((v) => v.tipo.startsWith(p)).map((v) => v.tipo)).size;
    const certo = (p) => voci.some((v) => v.certo && v.tipo.startsWith(p));
    const carta = voci.some((v) => v.tipo === 'carta.numero');
    const luoghi = voci.filter((v) => /^indirizzo\.(via|citta|cap)$/.test(v.tipo)).length;
    const indirizzo = luoghi >= 1 && n('indirizzo.') >= 3;
    const password = voci.some((v) => /password/.test(v.tipo));
    return voci.map((v) => {
      if (v.tipo.startsWith('carta.')) return v.certo || carta || certo('carta.') ? v.tipo : '';
      if (v.tipo === 'indirizzo.completo' && carta && !luoghi) return 'carta.nome';
      if (v.tipo.startsWith('indirizzo.')) return v.certo || indirizzo ? v.tipo : '';
      if (v.tipo === 'email' && indirizzo && !password) return 'indirizzo.email';
      return v.tipo;
    });
  }

  const cifre = (v) => String(v || '').replace(/\D+/g, '');
  const due = (n) => String(n).padStart(2, '0');

  // Come un campo di scadenza la vuole: anno intero se lo dice il segnaposto o ci sta la lunghezza.
  function formaScadenza({ placeholder = '', maxLength = -1, type = '' } = {}) {
    if (type === 'month') return 'mese';
    const lungo = /(yyyy|aaaa|jjjj)/i.test(placeholder) || Number(maxLength) >= 7;
    const separatore = Number(maxLength) === 4 || (Number(maxLength) === 6 && lungo) ? '' : '/';
    return `${lungo ? 'lungo' : 'corto'}${separatore}`;
  }

  const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

  // Un paese scritto a parole e la sua sigla sono la stessa scelta di una tendina.
  let paesi = null;
  function altriNomiDelPaese(v) {
    const t = String(v || '').trim().toLowerCase();
    if (!t || typeof Intl === 'undefined' || !Intl.DisplayNames) return [];
    if (!paesi) {
      paesi = [];
      const lingue = ['it', 'en', 'de', 'fr', 'es', 'pt'].map((l) => new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }));
      for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
        const sigla = String.fromCharCode(a, b);
        const nomi = lingue.map((l) => { try { return l.of(sigla); } catch (_) { return ''; } }).filter(Boolean);
        if (nomi.length) paesi.push([sigla, ...nomi]);
      }
    }
    return paesi.find((p) => p.some((x) => x.toLowerCase() === t)) || [];
  }

  /**
   * I modi di scrivere quel dato, il primo per un campo di testo, gli altri per trovare la voce di una tendina.
   * `voce`: un indirizzo o una carta salvati. Vuoto se la voce non ha quel dato.
   */
  function valoriPer(tipo, voce, forma = '') {
    if (!voce) return [];
    const [genere, k] = String(tipo).split('.');
    const pieni = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))];
    if (genere === 'indirizzo') {
      if (k === 'completo') return pieni([[voce.nome, voce.cognome].filter(Boolean).join(' ')]);
      if (k === 'paese' && voce.paese) return pieni([voce.paese, ...altriNomiDelPaese(voce.paese)]);
      return INDIRIZZO.includes(k) ? pieni([voce[k]]) : [];
    }
    if (genere !== 'carta') return [];
    if (k === 'numero') return pieni([cifre(voce.numero)]);
    if (k === 'nome') return pieni([voce.nome]);
    const mese = Number(voce.mese); const anno = Number(voce.anno);
    if (!(mese >= 1 && mese <= 12) || !(anno >= 2000)) return [];
    if (k === 'mese') return [due(mese), String(mese), MESI[mese - 1], MONTHS[mese - 1], MESI[mese - 1].slice(0, 3), MONTHS[mese - 1].slice(0, 3)];
    if (k === 'anno') return forma.startsWith('corto') ? [due(anno % 100), String(anno)] : [String(anno), due(anno % 100)];
    if (forma === 'mese') return [`${anno}-${due(mese)}`];
    return [`${due(mese)}${forma.endsWith('/') || !forma ? '/' : ''}${forma.startsWith('lungo') ? anno : due(anno % 100)}`];
  }

  // La scadenza scritta dall'utente, in qualunque forma: { mese, anno } o null.
  function leggiScadenza(v) {
    const t = String(v || '').trim();
    const m = /^(\d{4})-(\d{1,2})$/.exec(t);
    let mese; let anno;
    if (m) { anno = Number(m[1]); mese = Number(m[2]); } else {
      const d = t.match(/^(\d{1,2})\s*[/\-. ]\s*(\d{2}|\d{4})$/) || cifre(t).match(/^(\d{2})(\d{4}|\d{2})$/);
      if (!d) return null;
      mese = Number(d[1]); anno = Number(d[2]);
    }
    if (anno < 100) anno += 2000;
    return mese >= 1 && mese <= 12 && anno >= 2000 && anno < 2100 ? { mese, anno } : null;
  }

  function luhn(v) {
    const s = cifre(v);
    if (s.length < 12 || s.length > 19 || /^0+$/.test(s)) return false;
    let somma = 0;
    for (let i = 0; i < s.length; i++) {
      let n = Number(s[s.length - 1 - i]);
      if (i % 2) { n *= 2; if (n > 9) n -= 9; }
      somma += n;
    }
    return somma % 10 === 0;
  }

  function circuito(v) {
    const s = cifre(v);
    if (/^4/.test(s)) return 'Visa';
    if (/^(5[1-5]|2(2[2-9]|[3-6]|7[01]|720))/.test(s)) return 'Mastercard';
    if (/^3[47]/.test(s)) return 'American Express';
    if (/^(5018|5020|5038|5893|6304|6759|676[1-3])/.test(s)) return 'Maestro';
    if (/^(6011|65|64[4-9])/.test(s)) return 'Discover';
    if (/^(36|38|30[0-5])/.test(s)) return 'Diners';
    if (/^35/.test(s)) return 'JCB';
    return 'Carta';
  }

  // Il genere di dato salvato che un tipo chiede: decide interruttore, icona e azioni del tasto destro.
  function genereDi(tipo) {
    if (/^carta\./.test(tipo)) return 'carte';
    if (/^indirizzo\./.test(tipo)) return 'indirizzi';
    return TIPI.has(tipo) ? 'password' : '';
  }

  global.SN_CAMPO_CREDENZIALI = {
    TIPI, INDIRIZZO, tipoDi, delModulo, formaScadenza, valoriPer, leggiScadenza, luhn, circuito, genereDi, cifre,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_CAMPO_CREDENZIALI;
})(typeof globalThis !== 'undefined' ? globalThis : self);
