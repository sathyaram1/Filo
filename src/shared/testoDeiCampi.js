// Il testo scritto nei campi dei siti che non si perde (#2378): chiave della pagina, firma dei campi, abbinamento al
// ritorno, scadenza e tetti. Logica pura: il disco lo tiene src/main/services/testoDeiCampi.js, la pagina
// src/content/testoDeiCampi.js; prove in tests/unit/testoDeiCampi.test.mjs e tests/testo-dei-campi.spec.mjs.

(function (global) {
  'use strict';

  const GIORNI = [1, 7, 30];
  const GIORNI_DI_SERIE = 7;
  // Tetti larghi: un messaggio lunghissimo sta in decine di migliaia di caratteri. Oltre un tetto il campo non si
  // conserva affatto e la pagina lo dice a chi scrive (`troppo`): mai un pezzo tagliato, mai il vecchio buttato via.
  const VALORE_MAX = 1000000;
  const CAMPI_PER_PAGINA = 200;
  const TOTALE_MAX = 20000000;
  const TESTO_FIRMA = 200;
  const DAY_MS = 24 * 60 * 60 * 1000;

  // Solo i campi dove si scrive testo libero: una data, un colore o una casella hanno il loro modo di tornare.
  const TIPI = /^(text|email|url|tel|number)$/;

  // Gli editor dei siti (#2378.2), un messaggio o un commento a testo formattato, tornano come testo semplice: la firma
  // ha un tag suo, così non si abbinano mai a una casella.
  const EDITOR = 'editor';
  // Qui un editor non si tocca: i documenti hanno il loro salvataggio e una forma che il testo semplice perderebbe; le
  // chat che non dicono nell'indirizzo quale conversazione è aperta lo rimetterebbero in un'altra. Un sito che si
  // scopre fare male si aggiunge qui.
  const SITI_SENZA_EDITOR = [
    'docs.google.com', 'notion.so', 'notion.site', 'officeapps.live.com', 'sharepoint.com', 'onedrive.live.com',
    'office.com', 'cloud.microsoft', 'atlassian.net', 'paper.dropbox.com', 'quip.com', 'coda.io', 'craft.do',
    'evernote.com', 'onenote.com', 'overleaf.com', 'slite.com', 'icloud.com', 'figma.com', 'miro.com', 'canva.com',
    'web.whatsapp.com', 'web.telegram.org', 'teams.microsoft.com', 'teams.live.com',
  ];

  // Molte app aprono i loro posti nell'ancora (#@nome, #/chat/3): la chiave, che l'ancora la toglie, non saprebbe in
  // quale si scriveva. Il nome di un punto della pagina (#commenti) non cambia pagina.
  const PUNTO_DELLA_PAGINA = /^#[\p{L}_][\p{L}\p{M}\p{N}_-]*$/u;
  function ancoraDaApp(hash) {
    if (hash.length <= 1) return false;
    try { return !PUNTO_DELLA_PAGINA.test(decodeURIComponent(hash)); } catch (_) { return true; }
  }
  function editorAmmesso(url) {
    let u = null;
    try { u = new URL(String(url == null ? '' : url)); } catch (_) { return false; }
    if (!chiavePagina(u.href) || ancoraDaApp(u.hash)) return false;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (SITI_SENZA_EDITOR.some((d) => host === d || host.endsWith(`.${d}`))) return false;
    return !/\/wp-admin\//i.test(u.pathname);
  }

  // Filo ha rimesso `nostro` in un editor e la pagina, senza l'utente, ne ha cambiato il testo in `adesso`: la bozza
  // del sito vince. 'resta' niente di nuovo; 'ritenta' il sito l'ha svuotato; 'togli' { da, a } il sito ha messo la sua
  // accanto alla nostra, che se ne va con l'a capo che le separava; 'lascia' l'ha già sostituita. La nostra si riconosce
  // solo su righe intere: dentro una riga più lunga è la bozza del sito che la continua, e un pezzo tolto la guasta.
  function dopoIlSito(nostro, adesso) {
    const n = String(nostro == null ? '' : nostro);
    const a = String(adesso == null ? '' : adesso);
    if (a === n) return { esito: 'resta' };
    if (!/\S/.test(a)) return { esito: 'ritenta' };
    const intera = (k) => (k === 0 || a[k - 1] === '\n') && (k + n.length === a.length || a[k + n.length] === '\n');
    let i = n ? a.indexOf(n) : -1;
    while (i >= 0 && !intera(i)) i = a.indexOf(n, i + 1);
    if (i < 0) return { esito: 'lascia' };
    let da = i;
    let fino = i + n.length;
    if (a[fino] === '\n') fino++;
    else if (da > 0 && a[da - 1] === '\n') da--;
    if (!/\S/.test(a.slice(0, da) + a.slice(fino))) return { esito: 'resta' };
    return { esito: 'togli', da, a: fino };
  }

  // Le leggono il main e le Preferenze; sui siti nessuno: lì decide il main per ogni frame.
  function opzioni(impostazioni) {
    const t = (impostazioni && impostazioni.testoDeiCampi) || {};
    const g = Number(t.giorni);
    return { attivo: t.attivo !== false, giorni: GIORNI.includes(g) ? g : GIORNI_DI_SERIE };
  }

  // La pagina come la si ritrova dopo una ricarica, una riapertura o un riavvio: l'ancora non conta.
  function chiavePagina(url) {
    let u = null;
    try { u = new URL(String(url == null ? '' : url)); } catch (_) { return ''; }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    return u.href;
  }

  const corto = (s) => String(s == null ? '' : s).slice(0, TESTO_FIRMA);
  const intero = (n) => (Number.isSafeInteger(n) && n >= 0 && n < 100000 ? n : 0);

  // Il testo che precede la casella (il messaggio a cui risponde): la pagina ne raccoglie almeno CONTESTO_LETTERE
  // lettere. Senza cifre, perché «3 minuti fa» dopo una ricarica è «5 minuti fa»; resta la parte più vicina.
  const CONTESTO_LETTERE = 40;
  function contestoPulito(s, max = TESTO_FIRMA) {
    return String(s == null ? '' : s).toLowerCase().replace(/\d+/g, ' ').replace(/\s+/g, ' ').trim().slice(-max);
  }
  const parole = (s) => new Set(String(s || '').split(/[^\p{L}]+/u).filter((w) => w.length > 1));
  // Due contesti sono della stessa casella se condividono almeno metà delle parole.
  function somiglia(a, b) {
    if (a === b) return true;
    const x = parole(a);
    const y = parole(b);
    if (!x.size || !y.size) return false;
    let comuni = 0;
    for (const w of x) if (y.has(w)) comuni++;
    return comuni / (x.size + y.size - comuni) >= 0.5;
  }
  const inFila = (s) => String(s || '').toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  // Il testo che stava sopra un editor c'è ancora, magari più su (in una chat sono arrivati altri messaggi): metà delle
  // sue terne di parole di fila, perché due conversazioni hanno in comune le parole, non le frasi.
  function ritrova(contesto, sopra) {
    const c = inFila(contesto);
    const s = inFila(sopra);
    if (!c.length || !s.length) return false;
    const passo = Math.min(3, c.length);
    const terne = (l) => l.slice(0, l.length - passo + 1).map((_, i) => l.slice(i, i + passo).join(' '));
    const ci = new Set(terne(s));
    const mie = terne(c);
    return mie.filter((t) => ci.has(t)).length >= mie.length / 2;
  }
  // --- Un campo sta ancora dove stava? (#2378.4, #3727) ---------------------------------------------------------------
  // `livelli` è il testo sopra il campo, un pezzo per riquadro dal più interno, con uno STACCO fra una scritta e l'altra.
  // Contano le scritte sparite, e dove: sotto un titolo rimasto («Nessun commento», «sta scrivendo») il posto è lo stesso;
  // in cima, sopra le scritte uguali per tutti, era il nome di chi ascolta.
  const STACCO = '¶';
  // Davanti a una scritta della testata del sito: se cambia conta, se resta non dice dove si è.
  const TESTATA = '^';
  const RESTA_SOPRA = 8;
  // Un nome in cima che cambia pesa meno di tanta pagina rimasta uguale: due conversazioni non hanno in comune un paragrafo.
  const RESTA_TANTO = 80;
  // Quanto se ne tiene. Di una casella semplice di più: sotto un articolo quello che cambia (i consigliati) è lì vicino, e
  // quello che resta sta più su.
  const POSTO_CASELLA = 1000;
  const postoMax = (tag) => (tag === EDITOR ? TESTO_FIRMA : POSTO_CASELLA);
  // L'ora di un messaggio cambia da sé.
  const TEMPO = /^(un|una|uno|a|an|il|y|vor|hace|h[áa]|circa|about|fa|ago|just|now|adesso|ora|ore|ieri|oggi|domani|today|yesterday|heute|gestern|hoy|ayer|hier|ontem|hoje|s|m|h|d|g|gg|w|am|pm|sec\p{L}*|min\p{L}*|hours?|hrs?|horas?|heures?|stunden?|std|giorn[oi]|days?|d[íi]as?|jours?|tag(en?)?|sett\p{L}*|weeks?|semanas?|semaines?|wochen?|mes[ei]|months?|mois|monate?n?|ann[oi]|years?|(lun|mar|mercole|giove|vener)d[iì]|sabato|domenica|(mon|tues|wednes|thurs|fri|satur|sun)day)$/u;
  function scritteDi(livello) {
    const pezzi = String(livello || '').split(STACCO);
    // Un livello tenuto è tagliato in cima, spesso in mezzo a una parola.
    if (pezzi.length > 1 && [TESTO_FIRMA, POSTO_CASELLA].includes(String(livello).length)) pezzi.shift();
    return pezzi.map((p) => ({ t: inFila(p), testata: p.trim().startsWith(TESTATA) })).filter((p) => p.t.length && !p.t.every((w) => TEMPO.test(w)))
      .map((p) => ({ ...p, n: p.t.join('').length, t: p.t.join(' ') }));
  }
  const inScritte = (x) => (x && Array.isArray(x.livelli) ? x.livelli : []).map(scritteDi).filter((l) => l.length);
  // La lista delle conversazioni a fianco: nomi corti, da soli o ognuno con la sua anteprima, e fra queste scritte una che
  // sta anche nella conversazione aperta. È uguale per tutte, e non dice quale.
  function senzaElenchi(livelli) {
    const interni = new Set();
    return livelli.filter((l, i) => {
      const elenco = i > 0 && l.length > 1 && l.filter((p) => p.n < 25).length * 2 >= l.length && l.some((p) => p.n > 2 && interni.has(p.t));
      for (const p of l) interni.add(p.t);
      return !elenco;
    });
  }
  // I `livelli` da tenere, presi da quelli di tutta la pagina: gli elenchi si tolgono prima di tagliare, perché di un elenco
  // lungo resterebbe un pezzo che alla ricarica non si riconosce più (#3874).
  function postoDaTenere(livelli, tag) {
    const puliti = livelli.map((l) => ({ l, s: scritteDi(l) })).filter((x) => x.s.length);
    const buoni = new Set(senzaElenchi(puliti.map((x) => x.s)));
    const out = [];
    let spazio = postoMax(tag);
    for (const { l } of puliti.filter((x) => buoni.has(x.s))) {
      const pezzi = l.split(STACCO);
      let da = pezzi.length;
      while (da > 0 && spazio > 0) spazio -= inFila(pezzi[--da]).join('').length;
      if (da < pezzi.length) out.push(pezzi.slice(da).join(STACCO));
    }
    return out;
  }
  const terneDi = (parole) => parole.slice(0, -2).map((_, i) => parole.slice(i, i + 3).join(' '));
  // `a` è la firma tenuta. Una casella semplice sta anche in moduli qualunque, dove cambia un saluto o un avviso: è un altro
  // posto solo se di quello che aveva sopra è rimasto poco, o niente di quello che aveva vicino.
  function stessoPosto(a, b) {
    const tutteA = inScritte(a);
    const tutteB = inScritte(b);
    // Anche una firma tenuta prima che i riquadri si contassero.
    if (!tutteA.length) return true;
    if (!tutteB.length) return false;
    // Dalla più in alto alla più vicina.
    const prima = senzaElenchi(tutteA).reverse().flat();
    const ora = senzaElenchi(tutteB).reverse().flat();
    const quante = new Map();
    for (const p of ora) quante.set(p.t, (quante.get(p.t) || 0) + 1);
    const terne = new Set(terneDi(ora.flatMap((p) => p.t.split(' '))));
    const resta = (p) => {
      if (quante.get(p.t) > 0) { quante.set(p.t, quante.get(p.t) - 1); return true; }
      const mie = terneDi(p.t.split(' '));
      return mie.length > 0 && mie.filter((x) => terne.has(x)).length >= mie.length / 2;
    };
    let sopra = 0;
    let rimaste = 0;
    let perse = 0;
    let quantePerse = 0;
    let vicine = CONTESTO_LETTERE;
    for (const p of prima) vicine -= p.n;
    let vicina = false;
    for (const p of prima) {
      vicine += p.n;
      if (!resta(p)) { perse += p.n; quantePerse++; continue; }
      if (vicine > 0) vicina = true;
      if (p.testata) continue;
      rimaste += p.n;
      if (!perse) sopra += p.n;
    }
    const persa = perse > 0;
    if (persa && a.tag && a.tag !== EDITOR) {
      // Una scritta sparita senza che ne sia arrivata un'altra non è una conversazione diversa. Un saluto o un avviso è una
      // riga sola; di una conversazione cambiano il nome e i messaggi.
      const nate = ora.slice(ora.findIndex((p) => prima.some((x) => x.t === p.t))).some((p) => quante.get(p.t) > 0);
      return vicina && rimaste * (nate ? 1 : 3) >= perse * (quantePerse > 1 ? 2 : 1);
    }
    const tutte = prima.reduce((n, p) => n + p.n, 0);
    // Il nome del sito in cima, uguale per tutti, non basta se della conversazione non è rimasto quasi niente.
    return !persa || (sopra >= RESTA_SOPRA && rimaste * 2 >= tutte) || (rimaste >= RESTA_TANTO && rimaste * 3 >= tutte * 2);
  }

  // --- La stessa risposta? (#3377) ------------------------------------------------------------------------------------
  // { righe, unico, blocco, testa, fra }: `righe` le scritte che c'erano già sopra la casella, dalla più lontana; `unico`
  // quante delle più vicine servono perché di seguito compaiano una volta sola nella pagina (la barra «Mi piace,
  // Rispondi» è uguale sotto ogni messaggio, il messaggio può esserlo); `blocco` le scritte nate con la casella, i
  // messaggi di una conversazione appena aperta o l'intestazione del modulo, e `testa` la prima; `elenco` se quella c'era
  // già sopra, come il nome cliccato nell'elenco delle conversazioni; `tratto` vedi trattoDi; `fra` quante caselle uguali
  // ci sono dopo l'ultima scritta.
  const RIGHE = 24;
  // Un pulsante fra le scritte di `tratto`.
  const TASTO = '>';
  const RIGA_LETTERE = 80;
  // Una scritta senza l'ora né i numeri, che cambiano da sé; vuota se non resta niente.
  function riga(s) {
    const t = inFila(s).filter((w) => !TEMPO.test(w)).join(' ');
    return t.length <= RIGA_LETTERE ? t : t.slice(-RIGA_LETTERE).replace(/^\S*\s/, '');
  }
  function quanteUniche(righe, tutte) {
    let posti = tutte.map((_, i) => i);
    for (let n = 1; n <= Math.min(RIGHE, righe.length); n++) {
      posti = posti.filter((i) => tutte[i - n + 1] === righe.at(-n));
      if (posti.length <= 1) return n;
    }
    return Math.min(RIGHE, righe.length);
  }
  // Il messaggio a cui si risponde, con quello che ha intorno: dalla fine di quello prima alla casella. Finisce coi comandi
  // che si ripetono sotto ogni messaggio (la barra, o un TASTO), e lo stesso pezzo di pagina più su è la fine di quello
  // prima. Vuoto se non si riconosce. `prima` scritte e tasti sopra la casella, `tutte` quelli della pagina.
  function trattoDi(prima, tutte) {
    const uniche = quanteUniche(prima, tutte);
    let tratto = [];
    // Il pezzo più corto che basta: la barra può avere due volte la stessa parola.
    for (let coda = 1; tratto.length < uniche; coda++) {
      if (coda >= uniche && prima.at(-1) !== TASTO) return [];
      let da = prima.length - coda;
      while (da > 0 && !stessaCoda(prima.slice(0, da), prima, coda)) da--;
      tratto = prima.slice(da);
    }
    const scritte = tratto.filter((x) => x !== TASTO);
    // Un nome solo può stare sopra due messaggi della stessa persona.
    return tratto.length <= RIGHE && (scritte.length > 1 || scritte.join('').length >= 20) ? tratto : [];
  }
  function rispostaPulita(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.righe) || !Array.isArray(r.blocco)) return null;
    const righe = (l) => l.slice(-RIGHE).map(riga);
    const tratto = (Array.isArray(r.tratto) ? r.tratto : []).slice(0, RIGHE).map((x) => (x === TASTO ? x : riga(x)));
    return {
      righe: righe(r.righe), unico: Math.min(RIGHE, intero(r.unico)), blocco: righe(r.blocco), testa: riga(r.testa), fra: intero(r.fra),
      ...(r.elenco === true ? { elenco: true } : {}), ...(tratto.length ? { tratto } : {}),
    };
  }
  // Allo stesso messaggio si è aggiunta o tolta qualche riga (un «Piace a Gianni»): nell'uno c'è tutto l'altro, in ordine.
  function stessoTratto(a, b) {
    if (!a.tratto?.length || !b.tratto?.length) return false;
    const [corto, lungo] = [a.tratto, b.tratto].sort((x, y) => x.length - y.length);
    const fini = (l) => l.filter((x) => x === lungo.at(-1)).length;
    if (fini(corto) !== fini(lungo)) return false;
    let i = 0;
    for (const x of lungo) if (x === corto[i]) i++;
    return i === corto.length;
  }
  function stessaCoda(a, b, n) {
    for (let i = 1; i <= n; i++) if (a.at(-i) !== b.at(-i)) return false;
    return true;
  }
  // Della conversazione è rimasto quasi tutto, dal nome in cima; i messaggi nuovi non contano.
  function restaIlBlocco(r, ora) {
    if (r.testa !== ora[0]) return false;
    const quante = new Map();
    for (const x of ora) quante.set(x, (quante.get(x) || 0) + 1);
    let perse = 0;
    for (const x of r.blocco) {
      if (quante.get(x) > 0) quante.set(x, quante.get(x) - 1);
      else perse += x.length;
    }
    return perse * 4 <= r.blocco.join('').length;
  }
  // `sola`: `b` è una casella nata con la pagina e senza gemelle. Può essere la conversazione che allora si era aperta con
  // un clic.
  function stessaRisposta(a, b, sola = false) {
    if (a.fra !== b.fra) return false;
    const quanto = (x) => Math.min(RIGHE, x.unico + x.blocco.length);
    if (stessaCoda([...a.righe, ...a.blocco], [...b.righe, ...b.blocco], Math.max(quanto(a), quanto(b)))) return true;
    if (!a.blocco.length) return !b.blocco.length && stessoTratto(a, b);
    // Scelta da un elenco, la conversazione la dicono il nome in cima e i messaggi: l'elenco si riordina da sé.
    const daElenco = !!a.elenco && a.blocco.length > 1;
    if (b.blocco.length) {
      return (daElenco || stessaCoda(a.righe, b.righe, Math.max(a.unico, b.unico)) || stessoTratto(a, b))
        && restaIlBlocco(a, [b.testa, ...b.blocco.slice(b.blocco.length < RIGHE ? 1 : 0)]);
    }
    return sola && b.righe.some((x, i) => x === a.testa
      && (daElenco ? b.righe.indexOf(x) < i : stessaCoda(b.righe.slice(0, i), a.righe, a.unico)) && restaIlBlocco(a, b.righe.slice(i)));
  }
  // Lo stesso contesto senza guardare numeri e segni: i blocchi di un documento hanno sopra tutti la stessa cosa.
  const stesseParole = (a, b) => inFila(a).join(' ') === inFila(b).join(' ');

  // Quale nome del campo basta da solo a riconoscerlo, detto da chi vede la pagina: 'i' l'id, 'n' il nome, 'e'
  // l'etichetta, 'a' un campo senza nessuna delle tre. Una casella nata a un clic, o con una gemella che cambia solo di
  // numero, non ne ha: domani quel nome può essere della risposta a un altro (#3377).
  const SOLA = ['i', 'n', 'e', 'a'];
  const solaDi = (f) => (f && typeof f.sola === 'string' ? f.sola : '');
  // Un numero lungo è di quel messaggio, uno corto è il posto nella pagina.
  const scheletro = (s) => String(s == null ? '' : s).replace(/(?<!\d)\d{1,3}(?!\d)/g, '#');
  const numeroLungo = (s) => /\d{4,}/.test(String(s == null ? '' : s));

  // { tag: 'input'|'textarea'|'editor', tipo, id, nome, etichetta, ordine, contesto, sola, livelli }; null se non descrive
  // un campo di testo. Senza `sola` e senza contesto è un testo tenuto prima che esistessero. `livelli` è il contesto
  // diviso per riquadro, dal più interno; `risposta` vedi stessaRisposta.
  function firmaPulita(f) {
    if (!f || typeof f !== 'object') return null;
    const tag = String(f.tag || '').toLowerCase();
    if (tag !== 'input' && tag !== 'textarea' && tag !== EDITOR) return null;
    const tipo = tag !== 'input' ? '' : String(f.tipo || 'text').toLowerCase();
    if (tag === 'input' && !TIPI.test(tipo)) return null;
    const risposta = rispostaPulita(f.risposta);
    return {
      tag, tipo, id: corto(f.id), nome: corto(f.nome), etichetta: corto(f.etichetta), ordine: intero(f.ordine),
      contesto: contestoPulito(f.contesto),
      ...(typeof f.sola === 'string' ? { sola: SOLA.filter((l) => f.sola.includes(l)).join('') } : {}),
      ...(Array.isArray(f.livelli) ? { livelli: f.livelli.slice(0, 16).map((l) => contestoPulito(l, postoMax(tag))).filter(Boolean) } : {}),
      ...(risposta ? { risposta } : {}),
    };
  }

  // Un campo che si riconosce da solo resta lo stesso quando intorno la pagina cambia: il testo nuovo prende il posto
  // del vecchio. Così la risposta allo stesso messaggio, anche se nella pagina è cambiato il suo posto.
  function stessaFirma(a, b) {
    if (!a || !b || a.tag !== b.tag || a.tipo !== b.tipo || a.id !== b.id || a.nome !== b.nome || a.etichetta !== b.etichetta) return false;
    // Lo stesso campo, che il sito riusa per più conversazioni: il testo dell'una non prende il posto di quello dell'altra.
    if (a.livelli && b.livelli && !stessoPosto(a, b)) return false;
    if (SOLA.some((l) => solaDi(a).includes(l) && solaDi(b).includes(l))) return true;
    if (a.risposta && b.risposta) return stessaRisposta(a.risposta, b.risposta);
    return a.ordine === b.ordine && (a.contesto || '') === (b.contesto || '');
  }

  // Due editor che non si distinguono né dal nome né da quello che hanno sopra: lì Filo non rimette niente, non saprebbe
  // in quale. Quello che hanno sopra si legge per ultimo, perché la pagina lo calcola a richiesta.
  function gemelli(a, b) {
    if (!a || !b || a.tag !== EDITOR || b.tag !== EDITOR || a.id !== b.id || a.nome !== b.nome || a.etichetta !== b.etichetta) return false;
    if (a.risposta && b.risposta) return stessaRisposta({ ...a.risposta, fra: 0, tratto: [] }, { ...b.risposta, fra: 0 });
    return (a.contesto || '') === (b.contesto || '');
  }

  const tipoDi = (f) => `${f.tag}|${f.tipo}`;
  // Le chiavi con cui un campo si riconosce, dalla più sicura: l'id, il nome, l'etichetta. Senza nessuna delle tre resta
  // l'ordine, solo se di quel tipo c'è un campo anonimo soltanto, prima e adesso: altrimenti il testo finirebbe altrove.
  const PASSI = [
    ['i', (f) => (f.id ? `id|${tipoDi(f)}|${f.id}` : '')],
    ['n', (f) => (f.nome ? `nome|${tipoDi(f)}|${f.nome}` : '')],
    ['e', (f) => (f.etichetta ? `etichetta|${tipoDi(f)}|${f.etichetta}` : '')],
  ];
  const anonimo = (f) => !f.id && !f.nome && !f.etichetta;

  // `altri` sono le firme degli altri campi della pagina, `aperta` se la casella è nata (o si è spostata) dopo un gesto
  // dell'utente. Torna il valore di `sola`.
  function solaFra(firma, altri, aperta) {
    let via = anonimo(firma) ? 'ine' : 'a';
    if (!firma.id) via += 'i';
    if (!firma.nome) via += 'n';
    if (!firma.etichetta) via += 'e';
    if (aperta) via += `a${numeroLungo(firma.id) ? '' : 'i'}${numeroLungo(firma.nome) ? '' : 'n'}e`;
    for (const x of altri) {
      if (!x || tipoDi(x) !== tipoDi(firma)) continue;
      if (firma.id && scheletro(x.id) === scheletro(firma.id)) via += 'i';
      if (firma.nome && scheletro(x.nome) === scheletro(firma.nome)) via += 'n';
      if (firma.etichetta && scheletro(x.etichetta) === scheletro(firma.etichetta)) via += 'e';
      if (anonimo(x)) via += 'a';
    }
    return SOLA.filter((l) => !via.includes(l)).join('');
  }

  function gruppi(lista, chiave) {
    const out = new Map();
    for (const x of lista) {
      const k = chiave(x.firma);
      if (!k) continue;
      if (!out.has(k)) out.set(k, []);
      out.get(k).push(x);
    }
    for (const g of out.values()) g.sort((a, b) => a.firma.ordine - b.firma.ordine);
    return out;
  }

  // Quanto un testo sta bene in una casella dello stesso nome: -1 mai. Quello che c'era sopra si deve ritrovare: in una
  // chat che non dice nell'indirizzo con chi si parla il nome è lo stesso per tutti (#3727). Se il nome non basta da solo,
  // prima e adesso, dev'essere anche la risposta allo stesso messaggio (#2378.1), pure se di caselle ce n'è una sola in
  // quel momento (#3377). Il contesto e `sopra` (tutto il testo che precede il campo) decidono per i testi tenuti prima
  // che ci fossero `livelli` e `risposta`. La pagina calcola a richiesta tutto quello che sta sopra.
  function punti(s, p, lettera) {
    const f = s.firma;
    const posto = f.ordine === p.firma.ordine ? 1 : 0;
    const cs = f.contesto || '';
    if (f.livelli && !stessoPosto(f, p.firma)) return -1;
    if (!cs && typeof f.sola !== 'string') return posto;
    if (solaDi(f).includes(lettera) && solaDi(p.firma).includes(lettera)) {
      if (f.tag !== EDITOR || !cs || (f.livelli && f.livelli.length)) return 2 + posto;
      const ora = p.firma.contesto || '';
      return cs === ora || somiglia(cs, ora) || ritrova(cs, p.firma.sopra) ? 2 + posto : -1;
    }
    if (f.risposta && p.firma.risposta) return stessaRisposta(f.risposta, p.firma.risposta, !!solaDi(p.firma)) ? 2 + posto : -1;
    const cp = p.firma.contesto || '';
    return cs === cp ? 2 + posto : somiglia(cs, cp) ? posto : -1;
  }

  // `salvati` [{ firma, valore, t }], `presenti` [{ firma, indice }] → [{ indice, valore, da }], `da` la posizione in
  // `salvati`.
  function abbina(salvati, presenti) {
    let restoS = (Array.isArray(salvati) ? salvati : []).map((x, da) => (x ? { ...x, da } : null))
      .filter((x) => x && x.firma && typeof x.valore === 'string');
    let restoP = (Array.isArray(presenti) ? presenti : []).filter((x) => x && x.firma);
    const out = [];
    // Prima la coppia che sta meglio; a pari merito l'ordine della pagina, e fra due testi per lo stesso posto l'ultimo
    // scritto.
    const appaia = (gs, qui, usatiS, usatiP, lettera) => {
      const coppie = [];
      for (const s of gs) for (const p of qui) {
        const v = punti(s, p, lettera);
        if (v >= 0) coppie.push({ s, p, v });
      }
      const recente = (a, b) => (Number(b.s.t) || 0) - (Number(a.s.t) || 0);
      const posto = (a, b) => a.s.firma.ordine - b.s.firma.ordine;
      coppie.sort((a, b) => b.v - a.v || (qui.length === 1 ? recente(a, b) : posto(a, b) || recente(a, b))
        || a.p.firma.ordine - b.p.firma.ordine);
      for (const { s, p } of coppie) {
        if (usatiS.has(s) || usatiP.has(p)) continue;
        out.push({ indice: p.indice, valore: s.valore, da: s.da });
        usatiS.add(s);
        usatiP.add(p);
      }
    };
    for (const [lettera, passo] of PASSI) {
      const gp = gruppi(restoP, passo);
      const usatiS = new Set();
      const usatiP = new Set();
      for (const [k, gs] of gruppi(restoS, passo)) appaia(gs, gp.get(k) || [], usatiS, usatiP, lettera);
      restoS = restoS.filter((x) => !usatiS.has(x));
      restoP = restoP.filter((x) => !usatiP.has(x));
    }
    const soli = (lista) => {
      const g = new Map();
      for (const x of lista) {
        if (!anonimo(x.firma)) continue;
        const k = tipoDi(x.firma);
        g.set(k, g.has(k) ? null : x);
      }
      return g;
    };
    const sp = soli(restoP);
    for (const [k, s] of soli(restoS)) {
      const p = sp.get(k);
      if (s && p) appaia([s], [p], new Set(), new Set(), 'a');
    }
    return out;
  }

  // `dati` { [pagina]: { t, campi: [{ firma, valore, t }] } } → una copia senza lo scaduto e senza quello che non è un
  // campo valido. Il tetto totale non toglie niente di vecchio: rifiuta il nuovo (`pesoTotale` a chi scrive).
  function pota(dati, ora, giorni) {
    const limite = ora - (GIORNI.includes(giorni) ? giorni : GIORNI_DI_SERIE) * DAY_MS;
    const pagine = [];
    for (const [k, p] of Object.entries(dati && typeof dati === 'object' ? dati : {})) {
      if (!chiavePagina(k) || !p || !Array.isArray(p.campi)) continue;
      const campi = p.campi.filter((c) => c && firmaPulita(c.firma) && typeof c.valore === 'string' && c.valore
        && c.valore.length <= VALORE_MAX && Number(c.t) > limite && Number(c.t) <= ora + DAY_MS).slice(-CAMPI_PER_PAGINA);
      if (!campi.length) continue;
      pagine.push([k, { t: Math.max(...campi.map((c) => Number(c.t))), campi }]);
    }
    return Object.fromEntries(pagine);
  }

  function pesoTotale(dati) {
    let n = 0;
    for (const p of Object.values(dati && typeof dati === 'object' ? dati : {})) {
      for (const c of (p && Array.isArray(p.campi) ? p.campi : [])) n += String((c && c.valore) || '').length;
    }
    return n;
  }

  // Scrive nella pagina `p` (o la crea) un campo: valore vuoto = via. Torna la pagina, null se resta vuota.
  function aggiorna(p, firma, valore, ora) {
    const campi = (p && Array.isArray(p.campi) ? p.campi : []).filter((c) => !stessaFirma(c.firma, firma));
    if (valore) campi.push({ firma, valore, t: ora });
    return campi.length ? { t: ora, campi } : null;
  }

  global.SN_TESTO_CAMPI = {
    GIORNI, GIORNI_DI_SERIE, VALORE_MAX, CAMPI_PER_PAGINA, TOTALE_MAX, TIPI, CONTESTO_LETTERE, EDITOR, SITI_SENZA_EDITOR,
    opzioni, chiavePagina, firmaPulita, stessaFirma, contestoPulito, solaFra, abbina, pota, aggiorna, pesoTotale,
    editorAmmesso, dopoIlSito, gemelli, ritrova, stesseParole, stessoPosto, postoDaTenere, riga, quanteUniche, trattoDi, STACCO, TESTATA, TASTO,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.SN_TESTO_CAMPI;
})(typeof globalThis !== 'undefined' ? globalThis : self);
