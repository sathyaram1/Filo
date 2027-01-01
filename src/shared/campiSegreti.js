// Quali campi di un modulo tengono un valore che non esce mai verso un modello (#810.7): password, codici, carta.
// `crea` deve restare autosufficiente: il main la manda così com'è dentro ogni riquadro incorporato della pagina.
// Prove: tests/aiuto-campi-segreti.spec.mjs, tests/unit/campiSegreti.test.mjs.

(function (global) {
  'use strict';

  // `cartaValida(testo)`: il riconoscimento del numero di carta, quello di SN_GUARDIANO_STATICO. `ricorda`: solo chi
  // resta nella pagina (il content script), non la misura usa e getta del main. `etichette`: i nomi della password,
  // della chiave del wifi e del CVV in tutte le lingue, quelli del testo (vedi etichette() qui sotto): `crea` gira anche dove
  // pavimento.js non c'è, e li riceve come testo.
  function crea(win, cartaValida, { ricorda = false, etichette = '' } = {}) {
    const doc = win.document;
    // Da qui prende i nomi anche la ricerca del main nei componenti chiusi: un campo nuovo va aggiunto solo qui.
    const NOMI_DEI_CAMPI = ['input', 'textarea', 'select'];
    const CAMPO_CON_VALORE = new RegExp(`^(${NOMI_DEI_CAMPI.join('|')})$`, 'i');
    const INPUT_BOTTONE = /^(button|submit|reset|image|checkbox|radio|hidden|file|range|color)$/i;
    const AUTOCOMPLETE_SEGRETO = /(^|\s)(current-password|new-password|one-time-code|cc-[a-z-]+)(\s|$)/i;
    // Le etichette della password fuori dall'alfabeto latino, per i campi, per il testo e per la chat (pavimento.js e
    // urlExfil.js le prendono da qui: una lingua nuova si aggiunge solo qui). \b non vede quelle lettere: il confine lo
    // dice LETTERA, senza il punto di domanda greco (U+037E) e la ano teleia (U+0387) che chiudono la parola. Russo,
    // ucraino, bulgaro e serbo declinano troppo: lì vale la radice. In greco «κωδικός» è anche ogni altro codice: il
    // postale, d'errore, d'ordine o del prodotto restano.
    const LETTERA = '[A-Za-z0-9\\u00C0-\\u024F\\u0370-\\u037D\\u037F-\\u0386\\u0388-\\u03FF\\u0400-\\u052F\\u1E00-\\u1FFF]';
    const ETICHETTE_NON_LATINE = `(?<!${LETTERA})(?:(?:парол|лозинк)${LETTERA}*|(?:құпия\\s+сөз|нууц\\s+үг|сырсөз)(?!${LETTERA}))`
      + `|(?<!${LETTERA})(?<!ταχυδρομικ\\S{0,3}\\s+)κωδικ(?:[ωώ]ν|[οό][υύιί]?[ςσ]?)(?!${LETTERA})`
      + '(?!\\s+(?:προ[ϊι][οό]ντ|πελ[αά]τ|παραγγελ|κρ[αά]τησ|αποστολ|παρακολο[υύ]θ|εκπτ|[εέ]κπτ|κουπον|προσφορ|ταχυδρομ|αφμ|ειδ|σφ[αά]λμ))'
      + `|(?<!${LETTERA})συνθηματικ[οόάαύυ]{1,2}(?!${LETTERA})`
      // In arabo «e», «con», «per», «come» e «quindi» si attaccano alla parola: «وكلمة المرور» è «e la password».
      + '|(?<![\\u0600-\\u06FF])[وفبلك]{0,2}(?:(?:كلمة|رمز)\\s+(?:ال)?(?:مرور|سر|عبور)|گذرواژه|پاس\\s?ورڈ)(?![\\u0600-\\u06FF])'
      + '|סיסמ[הא]|पासवर्ड|รหัสผ่าน|密[码碼](?![学學])|口令|パスワード|パスフレーズ|暗証番号|비밀\\s*번호|패스워드|암호(?!화)'
      + '|পাসও(?:\\u09DF|\\u09AF\\u09BC)ার্ড|પાસવર્ડ|கடவுச்சொல்|పాస్\\u200C?వర్డ్|ಪಾಸ್\\u200C?ವರ್ಡ್|പാസ്\\u200C?വേഡ്|මුරපදය'
      + '|პაროლი|գաղտնաբառ|የይለፍ\\s?ቃል|စကားဝှက်|ពាក្យសម្ងាត់|ລະຫັດຜ່ານ';
    // I codici che aprono un accesso (OTP, verifica, SMS, 2FA, TAN), in sei lingue: li leggono questo elenco e l'avviso dei
    // siti (safebrowseHints.js), una lingua nuova si aggiunge solo qui. Le sigle corte solo come parola intera, «2FA» e
    // «MFA» solo accanto a «codice» o da sole; un codice «ricevuto» o «a 6 cifre» conta, uno sconto o una spedizione no
    // (tests/unit/safebrowseCodiciOtp.test.mjs).
    const S = '[\\s_.-]*';
    const PAROLA_CODICE = '(?:code|codice|c[óo]digo|pin)(?![a-z])';
    const NON_ACCESSO = '^(?![\\s\\S]*(?:promo|sconto|discount|coupon|voucher|gift|regalo|postal|fiscal|zip|referral|invit|tracking|spedizion|envío|envio|livraison|sendung|ordine|order|pedido|commande|booking|prenotazion|reserva|r[ée]servation))[\\s\\S]*';
    const CODICI_ACCESSO = [
      '(?:^|[^a-z0-9])t?otp(?:code|pin)?(?:[^a-z0-9]|$)', '^\\W*(?:2fa|mfa)\\W*$',
      `(?:^|[^a-z0-9])(?:2fa|mfa)${S}(?:code|codice|c[óo]digo|pin|token)`, `${PAROLA_CODICE}${S}(?:2fa|mfa)(?:[^a-z0-9]|$)`,
      `one${S}time${S}(?:code|pin|passcode|password)`, `two${S}(?:factor|step)`,
      `(?:verification|authentication|authenticator|confirmation|sms|login)${S}code`,
      `codice${S}(?:di${S}|della${S}|dell.)?(?:verifica|conferma|accesso|sms|otp|monouso|temporaneo|autenticazione|app(?![a-z]))`,
      `c[óo]digo${S}(?:de${S})?(?:verificaci[óo]n|confirmaci[óo]n|verifica[çc][ãa]o|confirma[çc][ãa]o|acceso|acesso|autenticaci[óo]n|autentica[çc][ãa]o|sms|un${S}solo${S}uso|uso${S}[úu]nico)`,
      `code${S}(?:de${S})?(?:v[ée]rification|confirmation|validation|connexion|sms)`, `code${S}(?:à|a)${S}usage${S}unique`,
      `(?:best[äa]tigungs|verifizierungs|anmelde|einmal)${S}code`, `einmal${S}(?:passwort|kennwort)`,
      `(?:^|[^a-z])(?:m|sms|push|chip)${S}tan(?:[^a-z]|$)`,
      // Il codice che il sito ha appena mandato: «il codice che ti abbiamo inviato», «Code reçu par SMS», «6-digit code».
      `${NON_ACCESSO}${PAROLA_CODICE}[^\\n]{0,40}?(?:sent|texted|we\\s+sent|inviat|ricevut|enviad|recibid|recebid|re[çc]u|envoy|erhalten|gesendet|zugeschickt|\\bsms\\b)`,
      `${NON_ACCESSO}(?:\\d|six|sei|seis|sechs)[\\s-]*(?:digit|cifre|d[íi]gitos|chiffres|stellig)[^\\n]{0,20}?${PAROLA_CODICE}`,
      `${NON_ACCESSO}${PAROLA_CODICE}[^\\n]{0,20}?(?:\\d|six|sei|seis|sechs)[\\s-]*(?:digit|cifre|d[íi]gitos|chiffres|stellig)`,
    ].join('|');
    // Dopo l'etichetta, il verbo che annuncia il valore come «è» attaccato alle parole, in cinese, giapponese, coreano e
    // thai (#1403.8). Quelli che sono una parola, in ogni alfabeto, stanno in SN_GUARDIANO_STATICO.ANNUNCI.
    const ANNUNCI_ATTACCATI = '是|为|為|は|는|은|คือ';
    // Cinese, giapponese, coreano e thai, coi loro segni larghi, non fanno mai parte di una password: chiudono il valore,
    // che in quelle lingue nessuno spazio separa dalla frase (#1403.8). Corpo di una classe di caratteri.
    const FINE_VALORE = '\\u0E00-\\u0E7F\\u1100-\\u11FF\\u3000-\\u303F\\u3040-\\u30FF\\u3130-\\u318F\\u3400-\\u4DBF'
      + '\\u4E00-\\u9FFF\\uAC00-\\uD7AF\\uF900-\\uFAFF\\uFF01-\\uFF0F\\uFF1A-\\uFF20\\uFF5B-\\uFF65';
    // Fra quei segni le virgolette ad angolo che aprono il valore («password: 「Mela!Verde77」»): chi taglia il valore le
    // stacca prima, o il valore resta vuoto. Corpo di una classe di caratteri.
    const APRE_VALORE = '「『';
    // Come i siti chiamano un campo password: «pass word», «pass_code», «parola d'ordine» con un apostrofo qualunque. Lo
    // legge anche chi salva e propone le password (campoCredenziali.js): un nome nuovo si aggiunge solo qui.
    const NOMI_PASSWORD = ['pass ?word', 'passwd', 'pwd', 'passcode', 'pass_code', 'passphrase', 'passwort', 'kennwort',
      'contrase[ñn]a', 'mot de passe', '\\bsenha\\b', 'parola d.ordine', '(?:^|[^a-z])pass(?:[^a-z]|$)', ETICHETTE_NON_LATINE].join('|');
    const PAROLE_SEGRETE = new RegExp([...(etichette ? [etichette] : []), NOMI_PASSWORD,
      '(^|[^a-z])(pin|otp|cvv2?|cvc2?|csc)([^a-z]|$)', CODICI_ACCESSO,
      '(^|[^a-z])cc[-_ ]?(num|number|no|csc|cvv|cvc)', 'codice (di )?(sicurezza|verifica)', 'security code',
      'verification code', 'carta di (credito|debito)', 'numero (della |di )?carta', 'credit ?card', 'debit ?card',
      'card ?number', 'card_number', 'cardnumber', 'n[uú]mero de (la )?tarjeta', 'tarjeta de (cr[eé]dito|d[eé]bito)',
      'num[eé]ro de (la )?carte', 'carte (bancaire|de cr[eé]dit)', 'kartennummer', 'kreditkarte',
      '(^|[^a-z])iban([^a-z]|$)', 'expir', 'scadenza (della )?carta'].join('|'), 'i');

    // Il testo di un'etichetta senza i campi che contiene: un <select> dentro la <label> porterebbe tutte le voci, un
    // riquadro in cui si scrive quello che l'utente ci ha scritto.
    function testoSenzaCampi(nodo) {
      let out = '';
      const giu = (n) => {
        if (n.isContentEditable) return;
        for (const c of n.childNodes || []) {
          if (c.nodeType === 3) out += c.nodeValue;
          else if (c.nodeType === 1 && !/^(SELECT|TEXTAREA|SCRIPT|STYLE|TEMPLATE)$/.test(c.tagName)) giu(c);
        }
      };
      giu(nodo);
      return out;
    }

    // L'etichetta che il sito lega al campo (aria-labelledby, <label for>, <label> che lo avvolge).
    function etichettaCollegata(el) {
      const parti = [];
      // Dentro un componente gli id si cercano nel suo albero, non nel documento.
      const radice = el.getRootNode?.();
      const d = radice && typeof radice.getElementById === 'function' ? radice : (el.ownerDocument || doc);
      for (const id of String(el.getAttribute?.('aria-labelledby') || '').split(/\s+/)) {
        const t = id && d.getElementById(id);
        if (t && t !== el) parti.push(testoSenzaCampi(t));
      }
      if (!parti.length) { try { for (const l of el.labels || []) parti.push(testoSenzaCampi(l)); } catch (_) {} }
      return parti.join(' ').replace(/\s+/g, ' ').trim();
    }

    // L'ultimo testo visibile di `n`, a ritroso; null se prima di trovarlo c'è un altro campo.
    function ultimoTesto(n, prof = 0) {
      if (n.nodeType === 3) return String(n.nodeValue || '').replace(/\s+/g, ' ').trim();
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|BUTTON)$/.test(n.tagName)) return '';
      if (CAMPO_CON_VALORE.test(n.tagName)) return String(n.getAttribute?.('type') || '').toLowerCase() === 'hidden' ? '' : null;
      if (prof > 6) return '';
      try { if (typeof n.getClientRects === 'function' && !n.getClientRects().length) return ''; } catch (_) {}
      const figli = n.childNodes || [];
      for (let i = figli.length - 1; i >= 0; i--) {
        const t = ultimoTesto(figli[i], prof + 1);
        if (t === null || t) return t;
      }
      return '';
    }

    // Il testo scritto subito prima del campo quando il sito non gliel'ha legato: per chi guarda è il suo nome.
    // Si ferma al primo altro campo, per non prendere il nome di quello, e al confine del modulo.
    function etichettaVicina(el) {
      let cur = el;
      for (let livello = 0; cur && livello < 3; livello++) {
        for (let s = cur.previousSibling; s; s = s.previousSibling) {
          const t = ultimoTesto(s);
          if (t === null) return '';
          if (t) return t.slice(-80);
        }
        cur = cur.parentElement;
        if (!cur || /^(FORM|FIELDSET|BODY|HTML)$/.test(cur.tagName)) break;
      }
      return '';
    }

    // Il browser o il sito mostrano già i puntini al posto del testo.
    function copertoAschermo(el) {
      if (el.type === 'password' || String(el.getAttribute?.('type') || '').toLowerCase() === 'password') return true;
      try {
        const cs = win.getComputedStyle(el);
        const puntini = cs.webkitTextSecurity || cs.getPropertyValue('-webkit-text-security');
        return !!puntini && puntini !== 'none';
      } catch (_) { return false; }
    }

    // Una password resta tale quando il sito la mostra in chiaro: da lì il campo può non dire più cos'è.
    const eranoCoperti = new WeakSet();
    if (ricorda) {
      try {
        const segna = (e) => {
          const el = (typeof e.composedPath === 'function' && e.composedPath()[0]) || e.target;
          if (el && el.tagName === 'INPUT' && copertoAschermo(el)) eranoCoperti.add(el);
        };
        for (const tipo of ['focusin', 'input']) win.addEventListener(tipo, segna, true);
        new win.MutationObserver((lista) => {
          for (const m of lista) if (String(m.oldValue || '').toLowerCase() === 'password') eranoCoperti.add(m.target);
        }).observe(doc, { subtree: true, attributes: true, attributeFilter: ['type'], attributeOldValue: true });
      } catch (_) {}
    }

    // Un campo che ha riempito Filo resta riservato qualunque nome o tipo prenda dopo (#1762). Lo sa chi ci ha scritto
    // (campiDelModulo.js), e chi legge può stare in un altro mondo isolato: glielo chiede l'evento RIEMPITO.
    function riempitoDaFilo(el) {
      try { return el.dispatchEvent(new win.Event('filo:riempito', { cancelable: true, composed: true })) === false; } catch (_) { return false; }
    }

    // Un numero con la forma di una carta anche se sbagliato: l'utente chiede aiuto proprio quando il sito lo rifiuta.
    // Dalle 14 cifre in su e con la prima di un circuito, per lasciare fuori telefoni e codici a barre.
    // Vale anche con la scadenza subito dopo, ed eventualmente il codice dietro («4111 … 1111 12/27 123»).
    function formaDiCarta(valore) {
      const intero = String(valore || '').trim();
      const numero = intero.replace(/[\s-]*(?:0[1-9]|1[0-2]|\b[1-9])\s?[/. -]?\s?(?:20)?\d{2}(?:\s+\d{3,4})?$/, '');
      return [intero, numero].some((t) => {
        if (!/^\d[\d\s-]*$/.test(t)) return false;
        const cifre = t.replace(/\D/g, '');
        if (cifre.length < 12 || cifre.length > 19) return false;
        if (typeof cartaValida === 'function' && cartaValida(t)) return true;
        return cifre.length >= 14 && /^[2-6]/.test(cifre);
      });
    }

    // Lo dice il tipo, l'autocompletamento, i puntini, il nome che il sito gli dà, o il valore stesso quando ha la
    // forma di una carta: il nome lo sceglie il sito, e non sempre dice «carta».
    function segretoDaSe(el) {
      if (!el || el.nodeType !== 1 || !CAMPO_CON_VALORE.test(el.tagName)) return false;
      const tipo = String(el.getAttribute('type') || '').toLowerCase();
      if (el.tagName === 'INPUT' && INPUT_BOTTONE.test(tipo)) return false;
      return eranoCoperti.has(el) || nomeSegreto(el, [etichettaVicina(el)]) || formaDiCarta(el.value);
    }

    function nomeSegreto(el, altri = []) {
      if (copertoAschermo(el)) return true;
      if (AUTOCOMPLETE_SEGRETO.test(String(el.getAttribute('autocomplete') || ''))) return true;
      const nomi = ['aria-label', 'placeholder', 'name', 'id', 'title'].map((a) => el.getAttribute(a) || '');
      nomi.push(etichettaCollegata(el), ...altri);
      return PAROLE_SEGRETE.test(nomi.join(' ').replace(/([a-z])([A-Z])/g, '$1 $2'));
    }

    // Un editor del sito (contenteditable) che si chiama come un campo segreto, o che ha dentro un numero di carta. Il
    // testo scritto subito prima non è il suo nome: in una chat è il messaggio sopra.
    function editorSegreto(el, testo) {
      return formaDiCarta(testo) || nomeSegreto(el, ['aria-placeholder', 'data-placeholder'].map((a) => el.getAttribute(a) || ''));
    }

    // Le caselle corte vicine sono un campo solo diviso in pezzi (carta in quattro, codice in sei): l'etichetta e
    // l'autocompletamento il sito li mette su una sola, e una casella da sola non ha la forma di niente.
    function casellaCorta(el) {
      if (!el || el.tagName !== 'INPUT') return false;
      const tipo = String(el.getAttribute?.('type') || '').toLowerCase();
      if (INPUT_BOTTONE.test(tipo)) return false;
      const max = Number(el.maxLength);
      return max >= 1 && max <= 6;
    }

    function caselleSorelle(el) {
      if (!casellaCorta(el)) return [];
      let cont = el.parentElement;
      for (let i = 0; cont && i < 3; i++, cont = cont.parentElement) {
        const corte = Array.from(cont.querySelectorAll?.('input') || []).filter(casellaCorta);
        if (corte.length >= 2) return corte;
      }
      return [];
    }

    const campoSegreto = (el) => (!!el && CAMPO_CON_VALORE.test(el.tagName) && riempitoDaFilo(el)) || segretoDiSuo(el);

    // Per quello che il campo è, chiunque l'abbia scritto: è il giudizio di chi decide se Filo può scriverci.
    function segretoDiSuo(el) {
      if (segretoDaSe(el)) return true;
      const sorelle = caselleSorelle(el);
      if (sorelle.length < 2) return false;
      if (sorelle.some((c) => c !== el && segretoDaSe(c))) return true;
      if (sorelle.length >= 4 && sorelle.every((c) => Number(c.maxLength) === 1)) return true;
      return formaDiCarta(sorelle.map((c) => String(c.value || '').trim()).join(''));
    }

    // Anche i campi dentro i componenti della pagina (ombra aperta): a schermo si vedono come gli altri.
    function tuttiICampi(radice, profondita = 0) {
      const out = Array.from(radice.querySelectorAll(NOMI_DEI_CAMPI.join(', ')));
      if (profondita > 8) return out;
      for (const n of radice.querySelectorAll('*')) {
        if (n.shadowRoot) out.push(...tuttiICampi(n.shadowRoot, profondita + 1));
      }
      return out;
    }

    // I campi segreti compilati che a schermo si leggono (un numero di carta, una password resa visibile), con
    // quanto serve a ridisegnarli coperti nell'immagine della pagina. Coordinate della finestra di questo documento.
    // `radice`: un componente chiuso, che solo il main sa raggiungere.
    function campiInVista(radice = doc) {
      const out = [];
      for (const el of tuttiICampi(radice)) {
        if (!el.value || !campoSegreto(el) || copertoAschermo(el)) continue;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height || r.bottom <= 0 || r.right <= 0 || r.top >= win.innerHeight || r.left >= win.innerWidth) continue;
        const cs = win.getComputedStyle(el);
        // Uno sfondo trasparente o velato lascerebbe trasparire le cifre sotto la copertura.
        const velato = /^transparent$|^rgba\(.*,\s*(0?\.\d+|0)\)$/.test(cs.backgroundColor);
        const sfondo = velato ? '#ffffff' : cs.backgroundColor;
        const bordo = (lato) => parseFloat(cs[`border${lato}Width`]) || 0;
        out.push({
          left: r.left + bordo('Left'), top: r.top + bordo('Top'),
          width: Math.max(1, r.width - bordo('Left') - bordo('Right')), height: Math.max(1, r.height - bordo('Top') - bordo('Bottom')),
          sfondo, testo: cs.color || '#000000', corpo: parseFloat(cs.fontSize) || 14,
        });
      }
      return out;
    }

    // I valori dei campi segreti compilati, anche fuori vista: un'anteprima della carta li ripete altrove (#810.16).
    function valoriSegreti(radice = doc) {
      const out = [];
      for (const el of tuttiICampi(radice)) if (el.value && campoSegreto(el)) out.push(String(el.value));
      return out;
    }

    // Una casella di testo compilata, segreta o no: solo allora serve sapere se un tempo era una password.
    function caselleCompilate(radice = doc) {
      return tuttiICampi(radice).some((el) => el.tagName === 'INPUT' && el.value && !INPUT_BOTTONE.test(String(el.getAttribute('type') || '')));
    }

    return { tuttiICampi, campoSegreto, segretoDiSuo, riempitoDaFilo, editorSegreto, copertoAschermo, testoSenzaCampi, etichettaCollegata, etichettaVicina, campiInVista, valoriSegreti, caselleCompilate, NOMI_DEI_CAMPI, ETICHETTE_NON_LATINE,
      NOMI_PASSWORD, CODICI_ACCESSO, PAROLE_SEGRETE, LETTERA, ANNUNCI_ATTACCATI, FINE_VALORE, APRE_VALORE };
  }

  // Ripetuto dentro `crea`, che non vede niente di qui (sentinella in tests/unit/campiSegreti.test.mjs).
  const RIEMPITO = 'filo:riempito';

  // Il testo delle regole delle etichette e dei nomi del CVV, da passare a `crea`: una lista sola per campi e testo. Mai
  // dal pavimento intero: ogni pagina la chiede all'apertura, e il pavimento ferma la pagina mentre si carica (#3183).
  function etichette() {
    if (!global.SN_ETICHETTE_SEGRETE && typeof require === 'function') { try { require('./etichetteSegrete.js'); } catch (_) {} }
    const E = global.SN_ETICHETTE_SEGRETE || {};
    return [E.ETICHETTA_NUDA, E.NOMI_CVV, E.CVV_ALTRE_LINGUE].filter(Boolean).join('|');
  }

  // Il testo a schermo che ripete il valore di un campo segreto (#810.16), come l'anteprima della carta che si compone
  // mentre si scrive: sei cifre consecutive del valore lo identificano, un valore più corto solo se una sequenza di
  // cifre del testo è lui intero («•••• 1234» resta). Autosufficiente come `crea`. Rettangoli nella finestra di `win`.
  function rettangoliRipetuti(win, valori, radice) {
    const doc = win.document;
    const NORMA = /[\s   \-‐-―]/g;
    const aghi = new Set();
    const interi = new Set();
    for (const v of valori || []) {
      const t = String(v || '').replace(NORMA, '');
      for (const seq of t.match(/\d+/g) || []) {
        if (seq.length >= 6) for (let i = 0; i + 6 <= seq.length; i++) aghi.add(seq.slice(i, i + 6));
        else if (seq.length >= 3 && seq === t) interi.add(seq);
      }
    }
    if (!aghi.size && !interi.size) return [];

    const SALTA = /^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT|TEXTAREA|SELECT|OPTION|INPUT)$/;
    const nodi = [];
    let flusso = '';
    const pila = [radice || doc];
    while (pila.length) {
      const n = pila.pop();
      if (n.nodeType === 3) {
        const t = String(n.nodeValue || '').replace(NORMA, '');
        if (t) { nodi.push({ n, da: flusso.length, a: flusso.length + t.length }); flusso += t; }
        continue;
      }
      if (n.nodeType === 1 && SALTA.test(n.tagName)) continue;
      const figli = Array.from(n.childNodes || []);
      if (n.shadowRoot) figli.push(n.shadowRoot);
      for (let i = figli.length - 1; i >= 0; i--) pila.push(figli[i]);
    }

    const corrisponde = (cifre) => {
      for (const seq of cifre.match(/\d+/g) || []) {
        if (interi.has(seq)) return true;
        if (seq.length >= 6) for (const a of aghi) if (seq.includes(a)) return true;
      }
      return false;
    };
    const rettangolo = (n) => {
      try {
        const rg = (n.ownerDocument || doc).createRange();
        rg.selectNodeContents(n);
        const q = rg.getBoundingClientRect();
        return q && q.width && q.height ? q : null;
      } catch (_) { return null; }
    };
    // Pezzi consecutivi sulla stessa riga sono un numero solo anche sparsi sulla carta disegnata (un gruppo per
    // <span>, distribuiti da un capo all'altro): nel documento fra loro ci sono solo spazi. Su righe diverse no.
    const affiancati = (p, q) => {
      const alto = Math.min(p.height, q.height);
      const insieme = Math.min(p.top + p.height, q.top + q.height) - Math.max(p.top, q.top);
      return insieme >= alto / 2 && q.left - (p.left + p.width) >= -alto;
    };
    const area = (r) => r.width * r.height;
    const out = [];
    const re = /\d+/g;
    for (let m = re.exec(flusso); m; m = re.exec(flusso)) {
      if (!corrisponde(m[0])) continue;
      const da = m.index, a = da + m[0].length;
      let pezzo = [];
      const pezzi = [pezzo];
      for (const x of nodi) {
        if (x.a <= da || x.da >= a) continue;
        if (x.r === undefined) x.r = rettangolo(x.n);
        const prec = pezzo[pezzo.length - 1];
        if (!x.r || (prec && !affiancati(prec.r, x.r))) { pezzo = []; pezzi.push(pezzo); }
        if (x.r) pezzo.push(x);
      }
      for (const p of pezzi) {
        if (!p.length || !corrisponde(p.map((x) => flusso.slice(Math.max(x.da, da), Math.min(x.a, a))).join(''))) continue;
        let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
        for (const { r: q } of p) {
          l = Math.min(l, q.left); t = Math.min(t, q.top); r = Math.max(r, q.left + q.width); b = Math.max(b, q.top + q.height);
        }
        let box = { left: l, top: t, width: r - l, height: b - t };
        // L'elemento che tiene il numero, se non è molto più grande del testo: anche il suo sfondo è l'anteprima.
        let su = p[0].n.parentElement;
        while (su && !p.every((x) => su.contains(x.n))) su = su.parentElement;
        const e = su && su.getBoundingClientRect ? su.getBoundingClientRect() : null;
        if (e && e.left <= l && e.top <= t && e.left + e.width >= r && e.top + e.height >= b && area(e) <= 3 * area(box)) {
          box = { left: e.left, top: e.top, width: e.width, height: e.height };
        }
        if (box.left + box.width <= 0 || box.top + box.height <= 0 || box.left >= win.innerWidth || box.top >= win.innerHeight) continue;
        out.push(box);
      }
    }
    return out;
  }

  // Cosa coprire in un riquadro lasciato in vista (#2116.3): i campi e il testo che ripete il loro valore o quello degli
  // `altri` (valori di documenti della stessa origine). `qui`: un `crea` di questo documento. Autosufficiente.
  function misuraConRipetuti(win, qui, ripetutiIn, altri = []) {
    const valori = [...qui.valoriSegreti(), ...altri];
    const ripetuti = valori.length ? ripetutiIn(win, valori) : [];
    return { campi: qui.campiInVista(), ripetuti, compilate: qui.caselleCompilate() };
  }

  global.SN_CAMPI_SEGRETI = { crea, rettangoliRipetuti, misuraConRipetuti, etichette, RIEMPITO };
})(typeof globalThis !== 'undefined' ? globalThis : this);
