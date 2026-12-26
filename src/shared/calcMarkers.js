// Calcolatrice locale e marker [[calc: ...]] che l'LLM emette al posto dei conti.
// Logica pura: niente DOM, niente rete. Le regole di formato stanno in
// tests/unit/calcMarkers.test.mjs.

(function (global) {
  'use strict';

  // ----------------------------------------------------------------
  // Calcolatrice locale: valuta espressioni matematiche client-side senza
  // chiamare l'LLM. Più affidabile e gratis. Parser ricorsivo discendente.
  // Grammatica:
  //   expr   = term  (('+'|'-') term)*
  //   term   = power (('*'|'/'|'%') power)*
  //   power  = unary ('^' power)?              (^ destra-associativo, ** alias)
  //   unary  = ('+'|'-') unary | postfix
  //   postfix= atom ('!' | '%' [di|of unary])*   (percentuale; '%' fra due operandi resta il resto)
  //   atom   = number | '(' expr ')' | ident ['(' expr ')'] | ident
  // ----------------------------------------------------------------
  const DUE_ARGOMENTI_RE = /\b(?:round|floor|ceil|log)\s*\(/gi;
  function proteggiSecondoArgomento(s) {
    const c = s.split('');
    let m;
    DUE_ARGOMENTI_RE.lastIndex = 0;
    while ((m = DUE_ARGOMENTI_RE.exec(s))) {
      let prof = 0;
      for (let k = m.index + m[0].length - 1; k < c.length; k++) {
        if (c[k] === '(') prof++;
        else if (c[k] === ')' && --prof === 0) break;
        else if (c[k] === ',' && prof === 1) { c[k] = ';'; break; }
      }
    }
    return c.join('');
  }

  // La forma che vale uno o mille: la legge leggiNumero e la cerca nella conversazione SCRITTO_RE.
  const DUE_LETTURE = '[1-9]\\d{0,2}[.,]\\d{3}';
  const DUE_LETTURE_RE = new RegExp(`^${DUE_LETTURE}$`);
  // Davanti a un numero che il modello ha letto e l'utente non ha scritto (numeriDellaConversazione).
  const LETTO = '~';

  // Un numero del conto com'è scritto. Il prompt chiede punto decimale e niente migliaia; il resto arriva
  // copiato dal testo dell'utente (#1260): «1.000.000», «1,000,000», «1.234,56» e «1,234.56» sono migliaia.
  // Con UN solo gruppo di tre cifre lo zero finale fa migliaia (un decimale così non lo scrive nessuno); senza,
  // «1.299» e «3,141» valgono uno o mille: un numero sbagliato di mille volte non si dà come sicuro (#1801.1).
  // Per questo i numeri che Filo scrive nei prompt non hanno mai quella forma (tests/unit/calcMarkers.test.mjs).
  // `scritti` (numeriDellaConversazione), quando si conosce la conversazione: la virgola dell'utente dice un decimale;
  // il suo punto no, perché chi scrive in inglese o col tastierino lo usa per i decimali (#1801.4). Il punto decimale
  // lo dice il modello quando nella risposta (`detti`) o in un testo letto scrive con la virgola il numero che nel
  // conto ha col punto. Uno che nessuno ha scritto col punto è quel punto decimale (#1801.3).
  // `null`: non è un numero.
  function leggiNumero(t, scritti, detti) {
    if (/^\d+$/.test(t)) return { valore: Number(t) };
    if (/^\.\d+$/.test(t)) return { valore: Number(`0${t}`) };
    const sep = t.match(/[.,]/g);
    const gruppi = t.split(/[.,]/);
    const testa = /^[1-9]\d{0,2}$/.test(gruppi[0]);
    if (sep.length === 1) {
      const [i, f] = gruppi;
      const decimale = { valore: Number(`${i}.${f}`) };
      if (!DUE_LETTURE_RE.test(t)) return decimale;
      const migliaia = { valore: Number(i + f) };
      const ha = (forma) => !!scritti && scritti.has(forma);
      const detto = (forma) => !!detti && detti.has(forma);
      if (sep[0] === '.' && detto(`${i},${f}`) && !detto(`${i}.${f}`)) return decimale;
      const virgola = ha(`${i},${f}`);
      const punto = ha(`${i}.${f}`);
      if (virgola) return punto ? { ambiguo: true } : decimale;
      const lettaVirgola = ha(`${LETTO}${i},${f}`);
      const lettoPunto = ha(`${LETTO}${i}.${f}`);
      if (lettaVirgola && !lettoPunto && sep[0] === '.') return decimale;
      if (f.endsWith('0')) return migliaia;
      if (punto || lettaVirgola || lettoPunto) return { ambiguo: true };
      return scritti && sep[0] === '.' ? decimale : { ambiguo: true };
    }
    const ultimo = sep[sep.length - 1];
    if (!testa) return null;
    if (sep.every((c) => c === sep[0])) {
      return gruppi.slice(1).every((g) => g.length === 3) ? { valore: Number(gruppi.join('')) } : null;
    }
    const migliaia = sep.slice(0, -1);
    if (migliaia.some((c) => c === ultimo) || !gruppi.slice(1, -1).every((g) => g.length === 3)) return null;
    return { valore: Number(`${gruppi.slice(0, -1).join('')}.${gruppi[gruppi.length - 1]}`) };
  }

  // `ancheNumero`: un numero da solo è un conto finito (il marker [[calc: 42]]), non «non è matematica».
  function tryMathEval(input, opzioni) {
    if (input == null) return { ok: false };
    let s = String(input).trim();
    if (!s) return { ok: false };
    const ancheNumero = !!(opzioni && opzioni.ancheNumero);
    const scritti = (opzioni && opzioni.scritti) || null;
    const detti = (opzioni && opzioni.detti) || null;

    // Normalizza simboli matematici Unicode tipici
    s = s
      .replace(/×/g, '*')     // ×
      .replace(/÷/g, '/')     // ÷
      .replace(/−/g, '-')     // −
      .replace(/[–—]/g, '-') // – —
      .replace(/∕/g, '/')     // ∕
      .replace(/√/g, 'sqrt')  // √
      .replace(/π/g, 'pi')    // π
      .replace(/²/g, '^2')    // ²
      .replace(/³/g, '^3')    // ³
      .replace(/\*\*/g, '^');

    // Dentro round/floor/ceil/log la virgola di primo livello separa gli
    // argomenti (round(x, 2), log(x, 2)): il modello scrive così, e letta come
    // decimale italiana «round(3000/92,2)» diventava un altro conto (#724.1).
    s = proteggiSecondoArgomento(s);
    // Separatori delle migliaia con spazi tra cifre: rimuovili
    s = s.replace(/(\d)\s+(?=\d)/g, '$1');
    // Rimuovi un eventuale segno '=' finale (es. "2+2=")
    s = s.replace(/=\s*$/, '').trim();
    // Ogni numero diventa un segnaposto `#k` col valore letto da leggiNumero: le virgole che restano
    // dopo non sono di un numero, e il conto non passa.
    const numeri = [];
    let ambiguo = false;
    s = s.replace(/\d+(?:[.,]\d+)*|\.\d+/g, (t) => {
      const n = leggiNumero(t, scritti, detti);
      if (!n || n.ambiguo) { if (n) ambiguo = true; return '@'; }
      numeri.push(n.valore);
      return `#${numeri.length - 1}`;
    });
    if (ambiguo) return { ok: false, ambiguo: true };

    // Whitelist caratteri ammessi (';' è solo il separatore messo qui sopra)
    if (!/^[0-9#+\-*/^%();\s a-zA-Z!]+$/.test(s)) return { ok: false };
    // Deve "sembrare" matematica: almeno un operatore, fattoriale, funzione o costante
    const hasMathToken = /[+\-*/^%!]/.test(s)
      || /\b(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|floor|ceil|round|pi|e)\b/i.test(s);
    if (!hasMathToken && !(ancheNumero && /^#\d+$/.test(s))) return { ok: false };

    let i = 0;
    const skip = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    const eat = (ch) => { skip(); if (s[i] === ch) { i++; return true; } return false; };
    // Vero quando l'ultimo termine letto è una percentuale nuda: «150+10%» è 165, non 150,1 (#1260).
    let percento = false;

    function parseExpr() {
      let v = parseTerm();
      while (true) {
        if (eat('+')) { const t = parseTerm(); v = percento ? v * (1 + t) : v + t; }
        else if (eat('-')) { const t = parseTerm(); v = percento ? v * (1 - t) : v - t; }
        else break;
      }
      percento = false;
      return v;
    }
    function parseTerm() {
      let v = parsePower();
      let p = percento;
      while (true) {
        if (eat('*')) v *= parsePower();
        else if (eat('/')) v /= parsePower();
        else if (eat('%')) v %= parsePower();
        else break;
        p = false;
      }
      percento = p;
      return v;
    }
    function parsePower() {
      let v = parseUnary();
      if (eat('^')) { v = Math.pow(v, parsePower()); percento = false; }
      return v;
    }
    function parseUnary() {
      skip();
      if (eat('+')) return parseUnary();
      if (eat('-')) return -parseUnary();
      return parsePostfix();
    }
    // Il «%» seguito da un numero, una parentesi o un nome è il resto della divisione (17 % 5); altrove è
    // una percentuale, e «20% di 150» / «20% of 150» ne prende la parte.
    function eUnaPercentuale() {
      skip();
      if (s[i] !== '%') return false;
      const dopo = s.slice(i + 1).trimStart();
      return !/^[#(a-zA-Z]/.test(dopo) || /^(?:di|of)\b/i.test(dopo);
    }
    function parsePostfix() {
      let v = parseAtom();
      let p = false;
      while (true) {
        if (eat('!')) { v = factorial(v); p = false; }
        else if (eUnaPercentuale()) {
          i++;
          v /= 100;
          p = true;
          skip();
          const di = s.slice(i).match(/^(?:di|of)\b/i);
          if (di) { i += di[0].length; v *= parseUnary(); p = false; }
        } else break;
      }
      percento = p;
      return v;
    }
    function parseAtom() {
      skip();
      const rest = s.slice(i);
      const numM = rest.match(/^#(\d+)/);
      if (numM) { i += numM[0].length; return numeri[Number(numM[1])]; }
      const idM = rest.match(/^[a-zA-Z]+/);
      if (idM) {
        const name = idM[0].toLowerCase();
        i += idM[0].length;
        skip();
        if (s[i] === '(') {
          i++;
          const arg = parseExpr();
          const arg2 = eat(';') ? parseExpr() : undefined;
          if (!eat(')')) throw new Error('paren');
          return arg2 === undefined ? applyFunc(name, arg) : applyFunc2(name, arg, arg2);
        }
        return applyConst(name);
      }
      if (eat('(')) {
        const v = parseExpr();
        if (!eat(')')) throw new Error('paren');
        return v;
      }
      throw new Error('atom');
    }
    function applyFunc(name, x) {
      switch (name) {
        case 'sqrt': return Math.sqrt(x);
        case 'cbrt': return Math.cbrt(x);
        case 'sin': return Math.sin(x);
        case 'cos': return Math.cos(x);
        case 'tan': return Math.tan(x);
        case 'asin': return Math.asin(x);
        case 'acos': return Math.acos(x);
        case 'atan': return Math.atan(x);
        case 'log': return Math.log10(x);
        case 'ln': return Math.log(x);
        case 'exp': return Math.exp(x);
        case 'abs': return Math.abs(x);
        case 'floor': return Math.floor(x);
        case 'ceil': return Math.ceil(x);
        case 'round': return Math.round(x);
      }
      throw new Error('fn');
    }
    function applyFunc2(name, x, n) {
      if (name === 'log') return Math.log(x) / Math.log(n);
      const arrotonda = { round: Math.round, floor: Math.floor, ceil: Math.ceil }[name];
      if (!arrotonda || !Number.isInteger(n) || Math.abs(n) > 15) throw new Error('fn2');
      const f = Math.pow(10, n);
      return arrotonda(x * f) / f;
    }
    function applyConst(name) {
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;
      throw new Error('const');
    }
    function factorial(n) {
      if (!Number.isInteger(n) || n < 0 || n > 170) throw new Error('fact');
      let r = 1; for (let k = 2; k <= n; k++) r *= k; return r;
    }

    try {
      const value = parseExpr();
      skip();
      if (i !== s.length) return { ok: false };
      if (!Number.isFinite(value)) return { ok: false };
      // Chi converte in euro divide per il tasso: il numero subito dopo una «/» (#1801.2).
      const divisori = [...s.matchAll(/\/[\s(+-]*#(\d+)/g)].map((m) => numeri[Number(m[1])]);
      return { ok: true, value, normalized: s, numeri, divisori };
    } catch (_) {
      return { ok: false };
    }
  }

  // Le valute si scrivono come prezzi: due decimali. «27,4473924977 €» non è
  // una cifra che qualcuno legge, e il modello il conto non lo rifà (#724).
  // Sotto il centesimo due decimali darebbero «0,00»: lì si tengono le cifre
  // che lasciano il numero un numero, perché un importo azzerato è una bugia.
  function formatMathResult(n, opts) {
    if (!Number.isFinite(n)) return String(n);
    const valuta = !!(opts && opts.valuta);
    let str;
    if (valuta) {
      str = (n === 0 || Math.abs(n) >= 0.005)
        ? n.toFixed(2)
        : String(parseFloat(n.toPrecision(2)));
    } else if (Number.isInteger(n)) {
      str = String(n);
    } else {
      str = leggibile(n);
    }
    if (str.includes('e') || str.includes('E')) return str.replace('.', ',');
    let [intero, decimali] = str.split('.');
    // Le migliaia si separano da mille in su per un importo, da diecimila in su
    // per un numero nudo: un risultato di quattro cifre senza valuta accanto è
    // spesso un anno, e «2.026» non è un anno.
    if (Math.abs(n) >= (valuta ? 1000 : 10000)) intero = raggruppaMigliaia(intero);
    // Notazione italiana: punto -> virgola decimale
    return decimali ? `${intero},${decimali}` : intero;
  }

  // Fuori dai prezzi poche cifre: «21,1111111111 °C» non lo legge nessuno (#1260). Un valore che ha già al più
  // quattro decimali resta com'è (7,125, un round(x, 4)); gli altri si fermano a tre cifre significative, senza
  // mai arrotondare la parte intera.
  function leggibile(n) {
    const pulito = String(parseFloat(n.toPrecision(12)));
    if (!/e/i.test(pulito) && (pulito.split('.')[1] || '').length <= 4) return pulito;
    const intere = Math.abs(n) >= 1 ? String(Math.trunc(Math.abs(n))).length : 0;
    return String(parseFloat(intere ? n.toFixed(Math.max(0, 3 - intere)) : n.toPrecision(3)));
  }

  function raggruppaMigliaia(intero) {
    return intero.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  // Com'è scritta accanto al risultato la valuta in cui il conto è finito: il
  // prompt chiede di metterla subito dopo il marker, ma «€27,45» esiste. Le
  // sigle si elencano perché un [A-Z]{3} qualunque prenderebbe anche "KM".
  // L'unico elenco delle valute (#3271): da qui i conti, i nomi insegnati ai modelli (prompts.js) e il messaggio che
  // aspetta i cambi del giorno (fxRates.js). `insegna`: il nome nei prompt; `dopoUnNumero`: i nomi che da soli sono
  // un'altra parola («il mio peso», «Real Madrid», «lei»).
  const VALUTE = [
    { sigla: 'INR', simboli: ['₹'], insegna: 'rupie', nomi: 'rupi[ae]|rupees?' },
    { sigla: 'BRL', simboli: ['R$'], insegna: 'real', nomi: 'reais|real\\s+brasilian\\p{L}*', dopoUnNumero: 'real' },
    { sigla: 'PLN', simboli: ['zł'], insegna: 'zloty', nomi: 'z[lł]ot(?:y|ych|e)' },
    { sigla: 'KRW', simboli: ['₩'], insegna: 'won', nomi: 'won' },
    { sigla: 'ZAR', insegna: 'rand', nomi: 'rand' },
    { sigla: 'THB', simboli: ['฿'], insegna: 'baht', nomi: 'baht' },
    { sigla: 'TRY', simboli: ['₺'], insegna: 'lira turca', nomi: 'lir[ae]' },
    { sigla: 'HUF', insegna: 'fiorino', nomi: 'fiorin[oi]|forints?' },
    { sigla: 'CZK', simboli: ['Kč'], insegna: 'corona ceca', nomi: 'coron[ae]|korun[ay]?' },
    { sigla: 'MXN', insegna: 'peso messicano', nomi: 'pesos|pes[oi]\\s+(?:messican|argentin|filippin|cilen|colombian)\\p{L}*', dopoUnNumero: 'pes[oi]' },
    { sigla: 'USD', simboli: ['$'], insegna: 'dollari', nomi: 'dollar\\p{L}*' },
    { sigla: 'GBP', simboli: ['£'], insegna: 'sterline', nomi: 'sterlin[ae]|pounds?' },
    { sigla: 'CHF', insegna: 'franchi svizzeri', nomi: 'franch?[io]|francs?' },
    { sigla: 'JPY', simboli: ['¥'], insegna: 'yen', nomi: 'yen' },
    { sigla: 'CNY', insegna: 'yuan', nomi: 'yuan|renminbi' },
    { sigla: 'EUR', simboli: ['€'], nomi: 'eur[oi]' },
    { sigla: 'RUB', simboli: ['₽'], nomi: 'rubl[oi]|rou?bles?|rubles?' },
    { sigla: 'SEK', simboli: ['kr'] }, { sigla: 'NOK' }, { sigla: 'DKK' }, { sigla: 'ISK' },
    { sigla: 'ILS', simboli: ['₪'], nomi: 'shekels?|sheqel' },
    { sigla: 'IDR', nomi: 'rupia[hs]' }, { sigla: 'MYR', nomi: 'ringgit' }, { sigla: 'PHP', simboli: ['₱'] },
    { sigla: 'VND', simboli: ['₫'], nomi: 'dong' },
    { sigla: 'RON', nomi: 'leu', dopoUnNumero: 'lei' }, { sigla: 'BGN', dopoUnNumero: 'lev[a]?' },
    { sigla: 'CAD' }, { sigla: 'AUD' }, { sigla: 'NZD' }, { sigla: 'SGD' }, { sigla: 'HKD' },
  ];
  const SIGLE = VALUTE.map((v) => v.sigla).join('|');
  const SIMBOLI = VALUTE.flatMap((v) => v.simboli || []).map((s) => s.replace('$', '\\$')).join('|');
  const nomiInsegnati = () => VALUTE.filter((v) => v.insegna).map((v) => `${v.insegna} = ${v.sigla}`).join(', ');
  let valutaNominata = null;
  // Il messaggio parla di soldi in una valuta: un simbolo, una sigla o un nome. Un simbolo di lettere («kr») vuole i confini.
  function nominaValuta(testo) {
    if (!valutaNominata) {
      const segni = VALUTE.flatMap((v) => v.simboli || []);
      const lettere = segni.filter((s) => /^\p{L}+$/u.test(s));
      const altri = segni.filter((s) => !lettere.includes(s)).map((s) => s.replace('$', '\\$'));
      const nomi = VALUTE.map((v) => v.nomi).filter(Boolean);
      const contati = VALUTE.map((v) => v.dopoUnNumero).filter(Boolean);
      valutaNominata = new RegExp(`${altri.join('|')}|(?<!\\p{L})(?:${[SIGLE, ...lettere, ...nomi].join('|')}|valut[ae]|tass[oi]\\s+di\\s+cambio)(?!\\p{L})`
        + `|(?<=\\d\\s{0,3})(?:${contati.join('|')})(?!\\p{L})`, 'iu');
    }
    return valutaNominata.test(String(testo || ''));
  }
  // La formattazione fra numero e valuta sparisce nella resa: guardando solo
  // il carattere attaccato al marker, «**27,45** €» tornava a dodici cifre
  // proprio dove l'utente legge «€» (#724). Dopo un a capo gli orpelli non
  // valgono: lì un asterisco è un elenco, non un grassetto.
  const ORPELLI = '[*_`~()\\[\\]«»"\'“”]*';
  // Cosa vuol dire «in euro», nel testo accanto al marker e nell'unità dopo la barra: un posto solo (#1801.2).
  const EURO = '€|\\bEUR\\b|\\b[Ee]ur[oi]?\\b|\\bEURO\\b';
  const EURO_RE = new RegExp(EURO);
  const UNITA_EURO_RE = new RegExp(`^(?:${EURO})$`, 'i');
  const VALUTA = `(?:${SIMBOLI}|\\b(?:${SIGLE})\\b|${EURO})`;
  const VALUTA_DOPO = new RegExp(`^[ \\t\\u00A0]*${ORPELLI}[\\s\\u00A0]*${VALUTA}`);
  const VALUTA_PRIMA = new RegExp(`${VALUTA}[\\s\\u00A0]*${ORPELLI}[ \\t\\u00A0]*$`);
  // In streaming «non si sa ancora» dura finché dietro al marker c'è solo
  // spazio o formattazione: la valuta arriva nel pezzo dopo.
  const SOLO_ORPELLI = new RegExp(`^[\\s\\u00A0]*${ORPELLI}[\\s\\u00A0]*$`);

  // A dire che quel numero è un prezzo dev'essere chi ORDINA il conto: il
  // marker porta l'unità dopo una barra, [[calc: 3000/109.3 | eur]]. Leggerlo
  // dalle parole intorno chiude un modo di scrivere la frase per volta (#724).
  // Un conto che converte lo dichiara con la valuta di partenza, [[calc: 3000/92.4 | eur da INR]]: a dire che un
  // cambio c'è è chi lo usa, non quanto un numero del conto somiglia a un tasso (#1801.2).
  const UNITA_RE = /^(\S*)(?:\s+da\s+(\S+))?$/i;

  function separaUnita(raw) {
    const i = String(raw).lastIndexOf('|');
    if (i < 0) return { espr: raw, valuta: false };
    const [, unita = '', da] = raw.slice(i + 1).trim().match(UNITA_RE) || [];
    const euro = UNITA_EURO_RE.test(unita);
    return {
      espr: raw.slice(0, i).trim(),
      valuta: euro || /^valuta$/i.test(unita),
      euro,
      da: da ? (UNITA_EURO_RE.test(da) ? 'EUR' : da.toUpperCase()) : null,
    };
  }

  // ----------------------------------------------------------------
  // Sostituisce i marker [[calc: <espressione>]] emessi dall'LLM
  // con il risultato calcolato in locale. I marker incompleti
  // (in streaming, "]]" non ancora arrivato) vengono nascosti con "…"
  // per evitare flicker visivo.
  // ----------------------------------------------------------------
  const CALC_MARKER_RE = /\[\[\s*calc\s*:\s*([^\[\]]+?)\s*\]\]/gi;
  // Un marker che Filo non sa calcolare (o che legge in due modi) non arriva mai com'è scritto, né come un
  // numero che sembri un risultato: è un numero che non si conosce, e si scrive come trattino (#1260).
  const IGNOTO = '—';
  // Quel che resta di un marker dopo i conti (chiuso male, mai chiuso, tagliato in fondo) finisce dove finisce
  // l'espressione: nell'Aiuto la risposta è JSON su una riga, e arrivare alla fine riga mangiava tutto (#1801.1).
  const PAROLE_ESPR = 'a?sin|a?cos|a?tan|sqrt|cbrt|log|ln|exp|abs|floor|ceil|round|pi|e|di|of';
  // Un carattere o una parola intera per passo: un solo modo di leggere la coda, niente ritorni esponenziali.
  const CORPO_ESPR = `(?:[\\d. \\t\\u00A0,+\\-*/^%()!;×÷−–—∕√π²³]|\\b(?:${PAROLE_ESPR})\\b)*`;
  const UNITA_ESPR = '(?:\\|[ \\t\\u00A0]*[a-zA-Z€$£¥₹]*(?:[ \\t\\u00A0]+(?:da?(?:[ \\t\\u00A0]+[a-zA-Z€$£¥₹]*)?)?)?)?';
  const MARKER_ROTTO_RE = new RegExp(`\\[\\[\\s*calc\\s*:${CORPO_ESPR}${UNITA_ESPR}(?:[ \\t\\u00A0]*\\]+)?`, 'gi');
  // In streaming un marker ancora aperto in coda sta arrivando: «…», anche a metà di un nome di funzione.
  const IN_ARRIVO_RE = new RegExp(
    `\\[\\[\\s*(?:c(?:a(?:l(?:c\\s*(?::${CORPO_ESPR}[a-zA-Z]*${UNITA_ESPR}[ \\t\\u00A0]*\\]?)?)?)?)?)?$`, 'i');
  // La conversione fatta coi cambi di riserva lo dice dov'è scritta (#1260): il segnaposto sta dopo il
  // numero, e la nota va dopo la valuta che lo segue. Se il modello l'ha già detto, la nota non si ripete.
  const SEGNO = '';
  const SEGNO_RE = new RegExp(`${SEGNO}((?:[ \\t\\u00A0]*${ORPELLI}[\\s\\u00A0]*${VALUTA})?)`, 'g');
  // La frase la chiedono anche le istruzioni dei cambi di riserva (fxRates.js): da qui, così la nota non si doppia.
  const FRASE_CAMBIO = 'cambio non aggiornato';
  const NOTA_STIMA = ` (stima, ${FRASE_CAMBIO})`;
  // Riconosce la frase anche al plurale o con un verbo in mezzo: «i cambi non sono aggiornati».
  const GIA_DETTO_RE = new RegExp(FRASE_CAMBIO.split(' ')
    .map((p) => (p.length > 3 ? `${p.slice(0, -1)}\\p{L}*` : p)).join('\\s+(?:\\p{L}+\\s+)?'), 'iu');

  // La valuta d'arrivo di una conversione che non finisce in euro: la sigla che il prompt fa scrivere dopo il marker.
  const ARRIVO_RE = new RegExp(`^[ \\t\\u00A0]*${ORPELLI}[\\s\\u00A0]*(${EURO}|\\b[A-Z]{3}\\b)`);

  // Una conversione è una stima se usa un cambio di riserva: un prezzo per tre o diviso fra amici no (#1801.1), né
  // una valuta col tasso trovato sul web (#1801.3). Chi la dichiara dice da quale valuta parte, e il testo dopo il
  // marker dove arriva. Senza, resta il ripiego: il tasso copiato tale e quale, mai uno vicino (12 rate non sono la
  // corona a 11,72). In euro si arriva dividendo per il tasso; altrove il primo numero è l'importo (#1801.2).
  function usaUnCambioStimato(r, { da, inEuro, dopo }, stimati) {
    if (da && /^[A-Z]{3}$/.test(da)) {
      const m = inEuro ? null : dopo.match(ARRIVO_RE);
      const a = inEuro || (m && EURO_RE.test(m[1])) ? 'EUR' : (m ? m[1] : null);
      if (stimati.some((c) => c.sigla === da || c.sigla === a)) return true;
      if (a && (da !== 'EUR' || a !== 'EUR')) return false;
    }
    const candidati = inEuro ? r.divisori : r.numeri.slice(1);
    return candidati.some((n) => stimati.some(({ tasso: t }) => Math.abs(n - t) <= t * 1e-9));
  }

  // Come la conversazione scrive i numeri che la calcolatrice leggerebbe in due modi (leggiNumero), da testi o
  // messaggi: il modello li copia nel conto, e chi li ha scritti dice se «1.879» è un prezzo al litro (#1801.3).
  const SCRITTO_RE = new RegExp(`(?<!\\d)(?<!\\d[.,])${DUE_LETTURE}(?!\\d)(?![.,]\\d)`, 'g');
  function testiDi(cosa) {
    return (Array.isArray(cosa) ? cosa : [cosa]).flatMap((m) => {
      if (typeof m === 'string') return [m];
      const c = m && (m.content !== undefined ? m.content : m.text);
      if (typeof c === 'string') return [c];
      return Array.isArray(c) ? c.filter((p) => p && typeof p.text === 'string').map((p) => p.text) : [];
    });
  }
  function numeriIn(testi, prefisso, senza) {
    const visti = new Set();
    for (let t of testi) {
      for (const s of senza) if (s) t = t.split(s).join(' ');
      for (const [n] of t.matchAll(SCRITTO_RE)) visti.add(prefisso + n);
    }
    return [...visti];
  }
  // L'unico posto che decide quali numeri della conversazione ha scritto l'utente e quali il modello ha solo letto
  // (pagine, web, risposte di Filo); chi chiama sa solo quali messaggi sono suoi. Gli esempi delle istruzioni («non
  // 1.609») non sono di nessuno, e un messaggio con dentro una busta (risultati del web, una scheda) l'ha scritto Filo.
  function numeriDellaConversazione(utente, letti) {
    const C = global.SN_CONST;
    const senza = C && C.NUMERI_NEL_MARKER ? [C.NUMERI_NEL_MARKER] : [];
    const E = global.SN_ESTERNO;
    const suoi = testiDi(utente || []).filter((t) => !(E && E.contieneMarcatura(t)));
    return [...numeriIn(suoi, '', senza), ...numeriIn(testiDi(letti || []), LETTO, senza)];
  }

  // `cambiStimati`: i cambi di riserva che il modello ha letto al posto di quelli del giorno, { sigla, tasso }
  // (SN_FX.tassiStimatiIn). `numeriScritti`: numeriDellaConversazione, da chi la conosce.
  function resolveCalcMarkers(text, opts) {
    if (!text) return text;
    const streaming = !!(opts && opts.streaming);
    const stimati = (Array.isArray(opts && opts.cambiStimati) ? opts.cambiStimati : [])
      .filter((c) => c && Number.isFinite(c.tasso) && c.tasso > 0);
    const scritti = Array.isArray(opts && opts.numeriScritti) ? new Set(opts.numeriScritti) : null;
    // Come la risposta stessa scrive i numeri fuori dai conti: «a 1,879 € al litro» dice come leggere 40*1.879 (#1801.4).
    const detti = new Set(numeriIn([text.replace(CALC_MARKER_RE, ' ').replace(MARKER_ROTTO_RE, ' ')], '', []));
    let out = text.replace(CALC_MARKER_RE, (m, raw, offset, full) => {
      const { espr, valuta: dichiarata, euro, da } = separaUnita(raw);
      const dopo = full.slice(offset + m.length);
      // In streaming la valuta arriva un pezzo DOPO il marker: finché dietro
      // non c'è niente non si sa se il risultato è un prezzo, e un numero a
      // dodici cifre che un istante dopo diventa «27,45 €» è uno sfarfallio.
      // Se l'unità è dichiarata non c'è niente da aspettare.
      if (!dichiarata && streaming && SOLO_ORPELLI.test(dopo)) return '…';
      const r = tryMathEval(espr, { ancheNumero: true, scritti, detti });
      // Un conto che si legge in due modi lo può decidere la risposta più avanti («a 1,879 €», #1801.5): finché
      // scorre è un conto non ancora chiuso, e il trattino arriva solo a risposta finita.
      if (!r.ok) return streaming && r.ambiguo ? '…' : IGNOTO;
      // Il vicinato resta un RIPIEGO, per il modello che l'unità non la
      // dichiara: può solo aggiungere un prezzo, mai toglierne uno.
      const vicina = dichiarata ? null : (dopo.match(VALUTA_DOPO) || full.slice(0, offset).match(VALUTA_PRIMA));
      const valuta = dichiarata || !!vicina;
      const inEuro = dichiarata ? euro : !!vicina && EURO_RE.test(vicina[0]);
      const conversione = valuta && stimati.length > 0 && usaUnCambioStimato(r, { da, inEuro, dopo }, stimati);
      return formatMathResult(r.value, { valuta }) + (conversione ? SEGNO : '');
    });
    if (streaming) out = out.replace(IN_ARRIVO_RE, '…');
    out = out.replace(MARKER_ROTTO_RE, (m) => IGNOTO + (m.match(/[ \t ]+$/) || [''])[0]);
    if (out.includes(SEGNO)) {
      let daDire = !GIA_DETTO_RE.test(out);
      out = out.replace(SEGNO_RE, (m, valuta) => {
        const nota = daDire ? NOTA_STIMA : '';
        daDire = false;
        return valuta + nota;
      });
    }
    return out;
  }

  global.SN_CALC = { tryMathEval, formatMathResult, resolveCalcMarkers, numeriDellaConversazione, testiDi, FRASE_CAMBIO, VALUTE, nomiInsegnati, nominaValuta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
