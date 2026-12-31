// Quale dato salvato chiede un campo di un sito (#1762): nome utente, password, un pezzo di indirizzo o di carta. PURO:
// il content script classifica il campo, il main compone il valore. Il codice di sicurezza della carta non è mai un tipo.
// Regole: patterns/i-segreti-salvati-escono-solo-nel-campo-scelto.md

(function (global) {
  'use strict';
  const modulo = (nome, carica) => {
    if (!global[nome] && typeof require === 'function') { try { carica(); } catch (_) {} }
    return global[nome] || null;
  };
  const C = modulo('SN_CAMPO_ACCESSO', () => require('./campoAccesso.js'));

  const INDIRIZZO = ['nome', 'cognome', 'azienda', 'via', 'via2', 'citta', 'provincia', 'cap', 'paese', 'telefono', 'email'];
  // `identificativo`: il nome utente che il sito chiama in un altro modo (codice fiscale, numero cliente, niente). Non è
  // un campo che chiede un'email. `indirizzo.civico` è il numero scritto a parte: si conserva dentro la via.
  const TIPI = new Set(['utente', 'email', 'identificativo', 'password', 'nuova-password',
    'indirizzo.completo', 'indirizzo.civico', ...INDIRIZZO.map((k) => `indirizzo.${k}`),
    'carta.numero', 'carta.nome', 'carta.scadenza', 'carta.mese', 'carta.anno']);
  // I tipi che dicono di chi è una password.
  const CHI_E = new Set(['utente', 'email', 'identificativo']);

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
  const NO = /\b(captcha|coupon|promo|sconto|search|cerca|query|iban)\b/;
  // Nessun dato salvato gli serve, ma accanto a una password è il nome utente.
  const SOLO_CHI = /\b(fiscale|iva|vat)\b/;
  const CHI = new RegExp(`\\b(${[
    'codice (di |d )?(fiscale|utente|cliente|titolare|abbonato|accesso|dipendente|paziente|socio|studente|personale|identificativo)', 'cod fisc\\w*', 'cf',
    'numero (di |del |della )?(cliente|tessera|utente|telefono|cellulare|contratto|matricola|socio)', '(customer|client|member|account|employee|student|user|login) ?(id|number|no|num|code)',
    'id (utente|cliente)', 'matricola|tessera|account|kundennummer|identifiant|dni|nif|nie', 'n[uú]mero de cliente', 'num[eé]ro (de )?client',
    'telefono|cellulare|phone|mobile|telefon|telephone'].join('|')})\\b`);
  // Un campo di testo che parla di password senza chiederla, o di un lasciapassare.
  const NON_PASSWORD = /\b(hint|suggerimento|domanda|question|reset|recupera\w*|dimenticat\w*|forgot|(boarding|ski|bus|day|season|event|green|super) pass|pass (number|numero|id|type)|numero (del )?pass)\b/;
  const NUOVA = /\b(new|confirm|repeat|again|nuova|conferma|ripeti|neues|nouveau|confirmar)\b/;
  const CARTA = [
    ['carta.numero', /\b(card ?(number|num|no)|cc ?(number|num|no)|numero (della |di )?carta|credit ?card( number)?|kartennummer|num[eé]ro de carte|n[uú]mero de (la )?tarjeta|pan)\b/],
    ['carta.nome', /\b(card ?holder( name)?|name on card|card ?name|cc ?name|intestatario( della carta)?|titolare( della carta)?|nome (sulla|della) carta|karteninhaber|titulaire|titular)\b/],
    // «Scadenza (MM/AA)» è il campo intero, non quello del mese.
    ['carta.scadenza', /\bmm ?(aa|yy|jj|aaaa|yyyy|jjjj)\b/],
    ['carta.mese', /\b((exp|expiry|expiration|scadenza|cc ?exp)[a-z ]* ?(month|mese|mm)|mese (di )?scadenza)\b/],
    ['carta.anno', /\b((exp|expiry|expiration|scadenza|cc ?exp)[a-z ]* ?(year|anno|yy|yyyy|aa|aaaa)|anno (di )?scadenza)\b/],
    ['carta.scadenza', /\b(exp ?date|expiry( date)?|expiration( date)?|expires|cc ?exp|exp|scadenza|scade( il)?|valid[ao]? (fino|thru|until)|ablauf(datum)?|gultig bis|caducidad|vencimiento|validade|mm ?(aa|yy|jj))\b/],
  ];
  const INTERO = /\b(full ?name|your name|first (and |& )?last ?name|nome e cognome|cognome e nome|nome cognome|cognome nome|nome completo|nombre completo|nombre y apellidos?|vor und nachname|nom et prenom|prenom et nom)\b/;
  // «Indirizzo» e «nome» da soli non bastano: raggruppano un modulo intero (order[address][first_name]) o parlano
  // d'altro («Indirizzo IP», «Nome del file»). Contano se tutte le altre parole sono di chi abita o riceve lì.
  const GENERICA_VIA = /^(address|addr|indirizzo|adresse|direccion|endereco)$/;
  const GENERICA_NOME = /^(name|nome|nom|nombre)$/;
  const CONTORNO = new RegExp(`^(${['[a-z]?\\d*|the|of|for|and|or|to|my|is|in|your|this|please|enter|input|txt|text|field|form|fields?|items?|value|data|details|info|required|optional|full|complete',
    'di|del|dello|della|dell|dei|delle|da|al|il|lo|la|un|una|per|con|tuo|tua|suo|sua|questo|qual|quale|campo|inserisci|scrivi|dati|obbligatorio|facoltativo|opzionale|completo|intero|proprio|battesimo|anagrafico|anagrafica',
    'de|du|des|le|les|el|los|der|die|das|und|et|votre|ton|vos|ihr|ihre|su|tu|seu',
    'shipping|billing|delivery|ship|bill|home|residential|residence|mailing|postal|permanent|current|primary|main|legal|recipient|customer|contact|person|personal|user|guest|buyer|receiver|patient|member|owner|participant|attendee|passenger',
    'spedizione|consegna|fatturazione|residenza|domicilio|recapito|abitazione|casa|sede|postale|principale|attuale|destinatario|intestatario|titolare|cliente|utente|referente|contatto|contatti|persona|paziente|ospite|iscritto|partecipante|acquirente|ordinante|passeggero',
    'checkout|order|orders|ordine|cart|carrello|payment|pagamento|registration|registrazione|signup|iscrizione|profile|profilo|account|livraison|facturation|envio|entrega|facturacion|lieferung|rechnung'].join('|')})$`);
  const REFERENTE = /\b(contact|contatto|referente|person|persona)\b/;
  // Il posto di un'altra cosa: chi è nato lì, chi l'ha rilasciato, da dove si parte. Il campo non è di un indirizzo.
  const ALTROVE = /\b(nascita|nat[oa]|natale|birth|birthplace|born|geburt\w*|naissance|nacimiento|nascimento|cittadinanza|citizenship|nazionalita|nationality|rilascio|rilasciat\w|emissione|issu(e|ed|ing)|partenza|arrivo|departure|arrival|madre|padre|coniuge|mother|father|spouse)\b/;
  // Accanto al telefono: il prefisso, il suo paese, l'interno.
  const NON_TELEFONO = /^(prefisso|prefix)\b|\b(phone|tel|telefono|mobile|cellulare) ?(prefix|prefisso|country|area|ext|extension|type)\b|\bcountry ?phone\b|\bdial\w* ?(prefix|code)\b/;
  const VIA = /\b(address( ?line)?( ?1)?|addr1?|street( address)?|indirizzo( ?1)?|via|adresse|stra(ss|ß)e|rue|direcci[oó]n|endere[cç]o)\b/;
  const VIA2 = /\b(address ?(line ?)?2|addr2|indirizzo ?2|street ?2)\b/;
  // Le parole precise. Quelle che un sito usa anche per raggruppare (l'indirizzo numerato, l'azienda) stanno in fondo.
  const POSTO = [
    ['indirizzo.paese', /\b(country|paese) ?(or |and |o |e )?(region|regione)\b/],
    ['indirizzo.cap', /\b(zip( ?code)?|post(al)? ?code|postcode|cap|plz|postleitzahl|code postal|c[oó]digo postal|cep)\b/],
    ['indirizzo.citta', /\b(city|town|citt[aà]|comune|localit[aà]|ort|stadt|ville|ciudad|cidade)\b/],
    ['indirizzo.provincia', /\b(state|province|provincia|region|regione|county|bundesland|estado)\b/],
    ['indirizzo.paese', /\b(country|paese|nazione|land|pays|pa[ií]s)\b/],
    ['indirizzo.telefono', /\b(phone|tel|telephone|telefono|cellulare|mobile|handy|t[eé]l[eé]phone|telefon)\b/],
    ['indirizzo.completo', INTERO], ['indirizzo.cognome', /\b(last ?name|surname|family ?name|cognome|nachname|nom de famille|apellidos?|sobrenome)\b/],
    ['indirizzo.nome', /\b(first ?name|given ?name|vorname|pr[eé]nom)\b/],
    ['indirizzo.via2', VIA2],
    ['indirizzo.via', /\b((address|addr|indirizzo) ?(line ?)?1|address ?line|street( address)?|via|stra(ss|ß)e|rue)\b/],
    ['indirizzo.via2', /\b(apartment|apt|suite|interno|scala|adresszusatz|complemento)\b/],
    ['indirizzo.azienda', /\b(company|organization|organisation|azienda|ragione sociale|firma|soci[eé]t[eéa]|ditta|impresa|empresa)\b/],
  ];
  const CIVICO = /\b((numero |n )?civico|(house|street|building) ?(number|num|no|nr)|haus ?(nummer|nr)|huisnummer|numero (de (la )?(rue|voie|calle|casa)|exterior))\b/;
  // Detto così poco, è il civico solo subito dopo la via.
  const NUMERO = /^(numero|n|nr|no|num|number|nummer)$/;

  const testo = (v) => (typeof v === 'string' ? v : '').slice(0, 200);
  const spezzato = (v) => testo(v).replace(/([a-z])([A-Z])/g, '$1 $2');
  // Senza accenti: \b non vede una «à» come lettera, e «città» non chiuderebbe mai la parola.
  const parole = (v) => spezzato(v).normalize('NFD').replace(/\p{M}+/gu, '')
    .toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
  const trova = (regole, t) => { const r = regole.find(([, re]) => re.test(t)); return r ? r[0] : ''; };

  /**
   * Cosa dice di un indirizzo un testo solo, l'etichetta o il nome che il sito dà al campo (`interno`): null se niente,
   * se no { tipo, forza }. 3: una parola precisa; 2: più d'una, un'etichetta per due campi; 1: solo una generica che le
   * altre non smentiscono; 0 senza tipo: una generica che parla d'altro.
   */
  function dice(v, interno) {
    const tutto = parole(v);
    if (!tutto) return null;
    // Fra parentesi o dopo la virgola c'è una spiegazione: «Telefono (con prefisso)», «Indirizzo, CAP e città».
    const t = (!interno && parole(testo(v).split(/[([,;*]/)[0])) || tutto;
    if (ALTROVE.test(t) || NON_TELEFONO.test(t)) return { tipo: '', forza: 4 };
    if (INTERO.test(tutto)) return { tipo: 'indirizzo.completo', forza: 3 };
    if (!interno && VIA2.test(tutto)) return { tipo: 'indirizzo.via2', forza: 3 };
    const l = t.split(' ');
    const nome = l.findLastIndex((p) => GENERICA_NOME.test(p));
    const via = l.findLastIndex((p) => GENERICA_VIA.test(p));
    const precisi = [...new Set(POSTO.filter(([, re]) => re.test(t)).map(([k]) => k))];
    if (precisi[0] === 'indirizzo.azienda') {
      if (nome >= 0 && REFERENTE.test(t)) return { tipo: 'indirizzo.completo', forza: 1 };
      // «Indirizzo dell'azienda» si legge dalla prima parola; address[company] e company_address dall'ultima.
      if (via >= 0) return { tipo: interno && !GENERICA_VIA.test(l[l.length - 1]) ? 'indirizzo.azienda' : 'indirizzo.via', forza: 1 };
    }
    if (precisi.length) return { tipo: precisi[0], forza: precisi.length > 1 && !interno ? 2 : 3 };
    if (nome < 0 && via < 0) return null;
    const altro = l.some((p) => !GENERICA_NOME.test(p) && !GENERICA_VIA.test(p) && !CONTORNO.test(p));
    if (altro || (nome >= 0 && via >= 0 && !interno)) return { tipo: '', forza: 0 };
    return { tipo: nome > via ? 'indirizzo.completo' : 'indirizzo.via', forza: 1 };
  }

  // L'etichetta che l'utente legge conta più del nome interno, che la precisa solo dove lei è generica.
  function postoDi(etichette, segnaposti, interni) {
    const primo = (l, interno) => l.map((v) => dice(v, interno)).filter(Boolean).sort((a, b) => b.forza - a.forza)[0] || null;
    const e = primo(etichette, false) || primo(segnaposti, false);
    const n = primo(interni, true);
    if ((e && e.forza === 4) || (n && n.forza === 4)) return { tipo: '', altrove: true };
    if (e && e.forza === 3) return e;
    if (e && e.forza === 1 && e.tipo === 'indirizzo.via' && !(n && n.tipo === 'indirizzo.via2')) return e;
    if (n && n.forza === 3) return n;
    return e || n || { tipo: '' };
  }

  // Come i siti chiamano un campo password: gli elenchi di chi lo tiene lontano dai modelli, non uno suo.
  let nomiPassword = null;
  function ePassword(v) {
    if (!nomiPassword) {
      const S = modulo('SN_CAMPI_SEGRETI', () => require('./campiSegreti.js'));
      const E = modulo('SN_URL_EXFIL', () => require('./urlExfil.js'));
      nomiPassword = new RegExp([S && S.crea({}, () => false).NOMI_PASSWORD, E && E.PRESENTA && E.PRESENTA.altreLingue].filter(Boolean).join('|') || '(?!)', 'i');
    }
    return parole(v).length <= 40 && [spezzato(v), parole(v)].some((t) => nomiPassword.test(t));
  }

  // Il codice di sicurezza della carta e quelli usa e getta, dagli elenchi condivisi con chi protegge i testi e i moduli.
  let codici = null;
  function eCodice(l) {
    if (!codici) {
      const S = modulo('SN_CAMPI_SEGRETI', () => require('./campiSegreti.js'));
      const N = modulo('SN_ETICHETTE_SEGRETE', () => require('./etichetteSegrete.js')) || {};
      codici = new RegExp([N.NOMI_CVV, N.CVV_ALTRE_LINGUE, S && S.crea({}, () => false).CODICI_ACCESSO,
        '(?:^|[^a-z])(?:cvv2?|cvc2?|csc|cid|otp)(?:[^a-z]|$)', 'codice (?:di )?(?:sicurezza|verifica)'].filter(Boolean).join('|'), 'i');
    }
    // Un PIN è la password di una banca anche quando dice di quante cifre è; un «codice di accesso» è chi entra.
    return l.some((v) => [spezzato(v), parole(v)].some((t) => codici.test(t.replace(/\b(?:codice\s+)?pin\b/gi, ' ').replace(/\bcodice\s+(?:di\s+|d.)?accesso\b/gi, ' '))));
  }

  /**
   * Il tipo di un campo dai suoi tratti (SN_CAMPO_ACCESSO.trattiDi), '' se nessun dato salvato gli serve. Per delModulo:
   * `certo` false, un nome o una via detti solo dall'etichetta contano se il modulo ne ha altri; `libero`, può essere il
   * nome utente di una password che gli sta sotto; `chiSei`, il suo nome dice un'identità; `intero`, nome e cognome insieme.
   * `c.eraPassword`: il campo è stato una password, prima che il sito la mostrasse.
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
    const scritte = [c.placeholder, c.ariaLabel, c.labelledBy, c.label, c.title];
    const leggibili = scritte.map(parole).filter(Boolean);
    const suoi = [parole(c.name), parole(c.id)];
    const nomi = suoi.join(' · ');
    const tutto = `${nomi} · ${leggibili.join(' · ')}`;
    const daPassword = () => {
      // Un codice di sicurezza e un numero di carta coperti dai puntini non sono la password del sito.
      if (NO.test(tutto) || SOLO_CHI.test(tutto) || eCodice([c.name, c.id, ...scritte]) || trova(CARTA, tutto) || detto.startsWith('carta.')) return detto === 'carta.numero' ? { tipo: detto, certo: true } : no;
      return { tipo: detto === 'nuova-password' || NUOVA.test(tutto) ? 'nuova-password' : 'password', certo: true };
    };
    if (type === 'password' || (tag === 'input' && c.eraPassword)) return daPassword();
    if (tag === 'input' && !/^(text|email|tel|number|month|)$/.test(type)) return no;
    if (tag === 'input' && /password/.test(detto)) return daPassword();
    const dicePassword = (l) => tag === 'input' && type === 'text' && !NON_PASSWORD.test(tutto) && l.some(ePassword);
    // «password_email» è un'email, «user_pass» una password.
    if (dicePassword([c.name, c.id]) && !suoi.some((t) => /\b(email|mail|user|username|utente)$/.test(t))) return daPassword();

    const chi = { libero: tag === 'input' && type !== 'month' && !NO.test(tutto) && !eCodice([c.name, c.id, ...scritte]), chiSei: CHI.test(tutto), intero: INTERO.test(tutto) };
    if (detto && detto !== 'utente') return { tipo: detto, certo: true, ...chi };
    if (NO.test(tutto) || !chi.libero && tag === 'input' && type !== 'month') return no;
    if (tag === 'input') {
      const a = C ? C.tipoDiAccesso(c, host) : '';
      if (a) return { tipo: a, certo: true, ...chi };
      if (dicePassword(scritte)) return daPassword();
    }
    if (SOLO_CHI.test(tutto)) return { ...no, ...chi };
    const carta = trova(CARTA, nomi) || trova(CARTA, tutto);
    if (carta) return { tipo: carta, certo: false, ...chi };
    const conLaVia = leggibili.some((t) => CIVICO.test(t) && VIA.test(t.replace(CIVICO, ' ')));
    if (!conLaVia && (CIVICO.test(nomi) || leggibili.some((t) => CIVICO.test(t)))) return { tipo: 'indirizzo.civico', certo: false, ...chi };
    const posto = postoDi([c.labelledBy, c.label, c.ariaLabel], [c.placeholder, c.title], [c.name, c.id]);
    if (posto.tipo) return { tipo: posto.tipo, certo: false, ...chi };
    return { ...no, ...chi, altrove: !!posto.altrove, numero: [...suoi, ...leggibili].filter(Boolean).every((t) => NUMERO.test(t)) && !!(nomi.replace(/[ ·]/g, '') || leggibili.length) };
  }

  // Questi, anche subito prima di una password, sono il resto di una registrazione.
  const MAI_CHI = /^(indirizzo\.(via2?|civico|citta|cap|provincia|paese|cognome|azienda)|carta\.numero|carta\.(scadenza|mese|anno)|.*password)$/;

  // Il campo che dice di chi è la password quando nessuno si presenta come nome utente: quello di testo appena prima di
  // lei. Senza password, nella prima di due pagine, solo se è l'unico e il suo nome dice un'identità.
  function identificativo(voci, { indirizzo, carte }) {
    const pw = voci.findIndex((v) => /password$/.test(v.tipo));
    const chi = (v) => CHI_E.has(v.tipo);
    const puo = (v) => v.libero && !v.altrove && !MAI_CHI.test(v.tipo) && !(carte >= 2 && v.tipo.startsWith('carta.'));
    if (indirizzo) return -1;
    if (pw < 0) {
      const l = voci.filter((v) => v.libero);
      return l.length === 1 && l[0].chiSei && puo(l[0]) && !voci.some(chi) ? voci.indexOf(l[0]) : -1;
    }
    const prima = voci.slice(0, pw);
    if (prima.some(chi)) return -1;
    const i = prima.findLastIndex((v) => puo(v) && v.chiSei);
    return i >= 0 || voci.some(chi) ? i : prima.findLastIndex(puo);
  }

  /**
   * I tipi di un modulo intero, corretti dal contesto: `voci` è quello che dà tipoDi nell'ordine della pagina. Un campo
   * incerto resta solo se il modulo è davvero di quel genere, se no «name» in un commento proporrebbe l'indirizzo di casa.
   */
  function delModulo(date) {
    const voci = date.map((v, i) => (v.numero && i && date[i - 1].tipo === 'indirizzo.via' ? { ...v, tipo: 'indirizzo.civico' } : v));
    const n = (p) => new Set(voci.filter((v) => v.tipo.startsWith(p)).map((v) => v.tipo)).size;
    const certo = (p) => voci.some((v) => v.certo && v.tipo.startsWith(p));
    const ha = (t) => voci.some((v) => v.tipo === t);
    const carta = ha('carta.numero');
    const luoghi = voci.filter((v) => /^indirizzo\.(via|citta|cap)$/.test(v.tipo)).length;
    const indirizzo = luoghi >= 1 && n('indirizzo.') >= 3;
    const password = voci.some((v) => /password/.test(v.tipo));
    // Con un campo «Cognome» accanto, «Nome» è solo il nome.
    const soloNome = ha('indirizzo.cognome') && !ha('indirizzo.nome');
    const chi = identificativo(voci, { indirizzo, carte: n('carta.') });
    return voci.map((v, i) => {
      if (i === chi) return 'identificativo';
      if (v.tipo.startsWith('carta.')) return v.certo || carta || certo('carta.') ? v.tipo : '';
      if (v.tipo === 'indirizzo.completo' && soloNome && !v.intero) return v.certo || indirizzo ? 'indirizzo.nome' : '';
      if (v.tipo === 'indirizzo.completo' && carta && !luoghi) return 'carta.nome';
      if (v.tipo === 'indirizzo.civico') return indirizzo && ha('indirizzo.via') ? v.tipo : '';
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

  // Le province italiane: sigla, nome, e come altro la scrivono i siti. Anche quelle sarde abolite, che i siti tengono.
  const PROVINCE = ('AG Agrigento|AL Alessandria|AN Ancona|AO Aosta/Valle d’Aosta|AP Ascoli Piceno|AQ L’Aquila/Aquila|AR Arezzo|AT Asti|AV Avellino'
    + '|BA Bari|BG Bergamo|BI Biella|BL Belluno|BN Benevento|BO Bologna|BR Brindisi|BS Brescia|BT Barletta-Andria-Trani|BZ Bolzano/Bolzano-Bozen/Alto Adige'
    + '|CA Cagliari|CB Campobasso|CE Caserta|CH Chieti|CI Carbonia-Iglesias|CL Caltanissetta|CN Cuneo|CO Como|CR Cremona|CS Cosenza|CT Catania|CZ Catanzaro'
    + '|EN Enna|FC Forlì-Cesena/Forlì e Cesena/Forlì|FE Ferrara|FG Foggia|FI Firenze|FM Fermo|FR Frosinone|GE Genova|GO Gorizia|GR Grosseto|IM Imperia|IS Isernia'
    + '|KR Crotone|LC Lecco|LE Lecce|LI Livorno|LO Lodi|LT Latina|LU Lucca|MB Monza e Brianza/Monza e della Brianza/Monza Brianza/Monza|MC Macerata|ME Messina'
    + '|MI Milano|MN Mantova|MO Modena|MS Massa-Carrara/Massa e Carrara/Massa|MT Matera|NA Napoli|NO Novara|NU Nuoro|OG Ogliastra|OR Oristano|OT Olbia-Tempio'
    + '|PA Palermo|PC Piacenza|PD Padova|PE Pescara|PG Perugia|PI Pisa|PN Pordenone|PO Prato|PR Parma|PT Pistoia|PU Pesaro e Urbino/Pesaro-Urbino/Pesaro|PV Pavia|PZ Potenza'
    + '|RA Ravenna|RC Reggio Calabria/Reggio di Calabria|RE Reggio Emilia/Reggio nell’Emilia|RG Ragusa|RI Rieti|RM Roma|RN Rimini|RO Rovigo|SA Salerno|SI Siena|SO Sondrio'
    + '|SP La Spezia/Spezia|SR Siracusa|SS Sassari|SU Sud Sardegna|SV Savona|TA Taranto|TE Teramo|TN Trento|TO Torino|TP Trapani|TR Terni|TS Trieste|TV Treviso'
    + '|UD Udine|VA Varese|VB Verbano-Cusio-Ossola/Verbania|VC Vercelli|VE Venezia|VI Vicenza|VR Verona|VS Medio Campidano|VT Viterbo|VV Vibo Valentia')
    .split('|').map((r) => [r.slice(0, 2), ...r.slice(3).split('/')]);
  // Due testi uguali senza badare ad accenti, maiuscole e segni: lo chiede anche chi sceglie la voce di una tendina.
  const nudo = (v) => String(v || '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^\p{L}\d]+/gu, '');

  // Lo stesso posto come lo scrivono le tendine: sigla, nome, e i due insieme («Forlì-Cesena (FC)»).
  function altriNomiDellaProvincia(v, paese) {
    const t = nudo(v);
    if (!t || (paese && altriNomiDelPaese(paese)[0] !== 'IT')) return [];
    const p = PROVINCE.find((l) => l.some((x) => nudo(x) === t));
    return p ? [...p, ...p.slice(1).flatMap((x) => [`${x} ${p[0]}`, `${p[0]} ${x}`])] : [];
  }

  // La via e il suo numero: «Via 4 Novembre 12/A» → 12/A, «10 rue de la Paix» → 10. Senza numero resta intera.
  function spezzaVia(v) {
    const s = String(v || '').trim();
    const N = '\\d+\\s?\\p{L}?(?!\\p{L})(?:\\s*[/-]\\s*[\\p{L}\\d]+)?(?:\\s*(?:bis|ter))?';
    const dopo = new RegExp(`^(.*?\\p{L}.*?)[\\s,]+(?:n(?:[.°º]|um\\.?|r\\.?)?\\s*)?(${N}(?:[\\s,]+(?:int|interno|scala|sc|piano)\\b.*)?)$`, 'iu').exec(s);
    if (dopo) return { via: dopo[1].trim(), civico: dopo[2].trim() };
    const testa = new RegExp(`^(${N})[\\s,]+(\\p{L}.*)$`, 'iu').exec(s);
    return testa ? { via: testa[2].trim(), civico: testa[1].trim() } : { via: s, civico: '' };
  }

  // Un numero civico scritto a parte entra nella via, dove si conserva; già lì, non si ripete.
  function conCivico(via, civico) {
    const v = String(via || '').trim(); const c = String(civico || '').trim();
    return !v || !c || nudo(spezzaVia(v).civico) === nudo(c) ? v : `${v} ${c}`;
  }

  /**
   * I modi di scrivere quel dato, il primo per un campo di testo, gli altri per trovare la voce di una tendina.
   * `voce`: un indirizzo o una carta salvati. Vuoto se la voce non ha quel dato. `forma`: come lo vuole il campo (la
   * scadenza; `via` senza il numero, che ha il suo campo; `sigla` dove ci stanno due lettere).
   */
  function valoriPer(tipo, voce, forma = '') {
    if (!voce) return [];
    const [genere, k] = String(tipo).split('.');
    const pieni = (l) => [...new Set(l.map((x) => String(x || '').trim()).filter(Boolean))];
    if (genere === 'indirizzo') {
      if (k === 'completo') return pieni([[voce.nome, voce.cognome].filter(Boolean).join(' ')]);
      if (k === 'civico') return pieni([spezzaVia(voce.via).civico]);
      if (k === 'via' && forma === 'via') return pieni([spezzaVia(voce.via).via]);
      if ((k === 'paese' || k === 'provincia') && voce[k]) {
        const altri = k === 'paese' ? altriNomiDelPaese(voce.paese) : altriNomiDellaProvincia(voce.provincia, voce.paese);
        return pieni([forma === 'sigla' ? altri[0] : '', voce[k], ...altri]);
      }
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

  // Quale numero è una carta vera e di quale circuito lo dice la regola che le copre verso i modelli.
  const guardiano = () => modulo('SN_GUARDIANO_STATICO', () => require('./guardianoStatico.js'));
  const cartaVera = (v) => guardiano().cartaValida(cifre(v));
  const circuito = (v) => guardiano().circuitoDi(cifre(v)) || 'Carta';

  // Il genere di dato salvato che un tipo chiede: decide interruttore, icona e azioni del tasto destro.
  function genereDi(tipo) {
    if (/^carta\./.test(tipo)) return 'carte';
    if (/^indirizzo\./.test(tipo)) return 'indirizzi';
    return TIPI.has(tipo) ? 'password' : '';
  }

  global.SN_CAMPO_CREDENZIALI = {
    TIPI, CHI_E, INDIRIZZO, tipoDi, delModulo, formaScadenza, valoriPer, conCivico, leggiScadenza, cartaVera, circuito, genereDi, cifre, nudo, parole,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_CAMPO_CREDENZIALI;
})(typeof globalThis !== 'undefined' ? globalThis : self);
