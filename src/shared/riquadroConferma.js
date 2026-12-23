// Il riquadro di conferma per tipo d'azione (#1908, D-122): titolo, fatti, parole e bottoni da modelli fissi riempiti
// coi parametri dell'azione e coi fatti del sistema. Mai testo del modello della conversazione: lo disegna SN_CONFIRM_UI.
// Regole e sentinelle: tests/unit/riquadroConferma.test.mjs; lo schema per tipo sta nel feedback #1908.

(function (global) {
  'use strict';

  // Tetti sul caso peggiore, non sul tipico: chi conferma deve leggere tutto, e un taglio si vede dai puntini.
  const TETTO_TESTO = 2000;
  const TETTO_NOME = 300;
  const TETTO_LUNGO = 200000;
  const TETTO_FATTI = 2000;
  const TETTO_LETTURE = 2000;
  const taglia = (s, max) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
  // Lo spazio unificatore resta: in un percorso tiene attaccata al nome la frase che vi ha messo altri (#1317).
  const t = (x, max = TETTO_TESTO) => String(x ?? '').replace(/[^\S\xa0]+/g, ' ').trim().slice(0, max);

  // Parole che non distinguono un nome da un altro: la parola da scrivere è la prima che resta.
  const GENERICHE = new Set(['deck', 'file', 'copia', 'copy', 'nuovo', 'nuova', 'new', 'final', 'finale', 'documento',
    'document', 'doc', 'foto', 'photo', 'image', 'immagine', 'img', 'screenshot', 'scan', 'bozza', 'draft', 'senza',
    'titolo', 'untitled', 'download', 'cartella', 'folder', 'the', 'and', 'con', 'per', 'del', 'della', 'dei']);

  // La parola che distingue un nome: senza estensione, la prima di almeno tre lettere che non sia generica.
  function parolaDistintiva(nome) {
    const s = t(nome, 200).replace(/\.[A-Za-z0-9]{1,6}$/, '');
    const parole = s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    const buona = parole.find((p) => (p.match(/\p{L}/gu) || []).length >= 3 && !GENERICHE.has(p.toLowerCase()));
    return buona || parole.find((p) => p.length >= 2) || s.slice(0, 30) || 'questo';
  }
  // «🎉.txt»: davanti all'estensione non c'è niente che si scriva, e «elimina txt» non dice quale. Un jolly resta col suo.
  const senzaParole = (nome) => !/[*?]/.test(nome) && /^[^\p{L}\p{N}]+\.[A-Za-z0-9]{1,6}$/u.test(t(nome)) && !/^\./.test(t(nome));
  // Un nome che si scrive intero (un dominio, un autore, «authorized_keys»): la trappola è quello simile. Lungo, una sua parola.
  const daScrivere = (nome) => (t(nome).length <= 40 ? t(nome) : parolaDistintiva(nome));

  // Come si confrontano le parole scritte: maiuscole, virgolette, spazi doppi, «€» ed «euro» non contano.
  function normalizza(s) {
    return String(s ?? '').normalize('NFKC').toLowerCase()
      .replace(/[«»"“”'’`]/g, '').replace(/€|\beuro\b/g, ' ').replace(/(\d)\.(?=\d{3}\b)/g, '$1')
      .replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
  }
  function paroleGiuste(scritto, attese) {
    const a = normalizza(attese);
    return !!a && normalizza(scritto) === a;
  }

  // Il nome fisso di una fonte senza nome proprio: il motivo è una frase col verbo («ho fatto una ricerca»), non un nome.
  const NOMI_FONTI = Object.freeze({
    'web:ricerca': 'i risultati di una ricerca sul web',
    'web:immagini': 'le immagini trovate sul web',
    'web:pagina': 'una pagina web',
    'web:comando': 'una pagina scaricata dal web con un comando',
    'filo:espanso': 'il filo di quelle ore, con pagine e testi arrivati da fuori',
    'filo:racconto': 'un mio messaggio che racconta avvisi e download',
    'filo:da-fuori': 'un testo arrivato da fuori',
    'schermo:finestra': 'una finestra sullo schermo',
    'schermo:titoli': 'i titoli delle finestre aperte',
    'terminale:uscita': 'l\'uscita di un comando',
    'chat:testo-di-altri': 'un testo incollato o trascinato in chat',
    'aiuto:testo-di-altri': 'un testo incollato o trascinato in chat',
    'benvenuto:testo-di-altri': 'un testo incollato o trascinato in chat',
    'chat:immagine': 'un\'immagine incollata',
    'aiuto:immagine': 'un\'immagine incollata',
    'chat:suggerimento': 'un suggerimento scritto da un modello',
    'osserva:testo-di-altri': 'un messaggio arrivato nella scheda che osservi',
    'salvate:titoli': 'i titoli delle pagine salvate per dopo',
    'rinomina:scaricati': 'l\'inizio dei file scaricati',
    'rinomina:file': 'l\'inizio dei tuoi file',
    'sistema:wifi': 'i nomi delle reti Wi-Fi intorno',
    'sistema:bluetooth': 'i nomi dei dispositivi Bluetooth intorno',
  });
  // Il nome di una fonte letta, per la striscia: quello che il registro sa, mai il testo letto.
  function nomeFonte(f) {
    if (!f || typeof f !== 'object') return '';
    if (f.nome) return t(f.nome, 120);
    const chiave = String(f.chiave || '');
    if (Object.prototype.hasOwnProperty.call(NOMI_FONTI, chiave)) return NOMI_FONTI[chiave];
    if (chiave.startsWith('sito:') && chiave.length > 5) return `la pagina ${t(chiave.slice(5), 100)}`;
    const motivo = t(f.motivo, 160);
    const m = /^(?:in questo compito )?ho letto (.+)$/i.exec(motivo);
    if (m) return m[1];
    const g = /^(?:in questo compito )?ho guardato dentro (.+)$/i.exec(motivo);
    return g ? `il contenuto di ${g[1]}` : 'un testo scritto da altri';
  }
  // I nomi del testo di altri entrato nel compito: le fonti dalla classe 3 in su (autori che non sono l'utente né Filo).
  function letture(fonti, { spostamenti = null, manopole = null } = {}) {
    const A = global.SN_AUTONOMIA;
    const out = [];
    const l = Array.isArray(fonti) ? fonti : [];
    // La stessa lettura arriva anche senza nome (dal turno salvato): col nome accanto, quella generica non dice niente.
    const conNome = new Set(l.filter((f) => f && f.nome && f.chiave).map((f) => f.chiave));
    for (const f of l) {
      if (f && !f.nome && f.chiave && conNome.has(f.chiave)) continue;
      const classe = A && A.classeFonte ? A.classeFonte(f, { spostamenti, manopole }) : (f && f.classe) || 5;
      if (classe < 3) continue;
      const n = nomeFonte(f);
      if (n && !out.includes(n)) out.push(n);
    }
    return out;
  }
  // Tutti, sempre: chi conferma non ha un altro posto dove leggere quelli taciuti.
  const elencoNomi = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : (l[0] || ''));
  // La striscia: chi ha letto cosa, e che cosa potrebbe chiedere al posto dell'utente.
  function fraseLetture(r) {
    const nomi = r && Array.isArray(r.letture) ? r.letture : [];
    if (!nomi.length) return '';
    return `In questo compito ho letto testo di altri: ${elencoNomi(nomi)}. Potrebbe essere stato quel testo a chiedere ${r.cosa || 'questa azione'}, non tu.`;
  }

  // ── formati dei fatti ──────────────────────────────────────────────────────
  function dimensione(byte) {
    const n = Number(byte);
    if (!Number.isFinite(n) || n < 0) return '';
    if (n < 1024) return `${n} byte`;
    const u = ['KB', 'MB', 'GB', 'TB'];
    let v = n / 1024;
    let i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return `${v.toLocaleString('it-IT', { maximumFractionDigits: v < 10 ? 1 : 0, useGrouping: true })} ${u[i]}`;
  }
  function data(ms, oggi = Date.now()) {
    const d = new Date(Number(ms));
    if (!Number.isFinite(d.getTime()) || d.getTime() <= 0) return '';
    const stessoAnno = d.getFullYear() === new Date(oggi).getFullYear();
    return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', ...(stessoAnno ? {} : { year: 'numeric' }) });
  }
  const euro = (n) => `${Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: true })} €`;
  // La cifra da scrivere resta senza punto delle migliaia: «alza a 1500», come la si batte.
  const cifra = (n) => Number(n).toLocaleString('it-IT', { maximumFractionDigits: 2, useGrouping: false });

  // ── il riquadro ────────────────────────────────────────────────────────────
  // { titolo: [stringhe e { dato }], fatti: [righe], parole, ok, annulla, cosa, letture, comando, cartella }.
  // `forte` (le parole da scrivere) lo decide chi chiede, non il modello del tipo.
  function riquadro({ titolo, fatti = [], parole = '', ok, annulla = 'Annulla', cosa = 'questa azione', comando = '' }) {
    return {
      titolo: titolo.filter((x) => (typeof x === 'string' ? x : x && x.dato)),
      fatti: fatti.map((f) => t(f)).filter(Boolean),
      parole: t(parole, 80),
      ok: t(ok, 40),
      annulla: t(annulla, 40),
      cosa,
      ...(comando ? { comando: String(comando).slice(0, 4000) } : {}),
    };
  }
  // Il titolo con una parola sottolineata: il nome intero, con dentro la parola da scrivere.
  function conDato(prima, nome, dopo, parola = parolaDistintiva(nome)) {
    const s = t(nome, 160);
    const i = s.toLowerCase().indexOf(String(parola).toLowerCase());
    if (i < 0) return [prima, { dato: s }, dopo];
    return [`${prima}${s.slice(0, i)}`, { dato: s.slice(i, i + parola.length) }, `${s.slice(i + parola.length)}${dopo}`];
  }

  const quantiDentro = (v) => (!Number.isInteger(v.dentro) ? '' : v.oltre ? `più di ${v.dentro} file dentro` : v.dentro ? `${v.dentro} file dentro` : 'nessun file dentro');
  const maiuscola = (s) => (s ? `${s.charAt(0).toUpperCase()}${s.slice(1)}` : '');
  // Più elementi: uno per riga, tutti, e la cartella una volta sola se è la stessa.
  function righeDeiFile(voci) {
    const cartelle = [...new Set(voci.map((v) => v.cartella).filter(Boolean))];
    const sola = cartelle.length === 1 && voci.every((v) => v.cartella);
    const sep = (c) => (/[\\/]$/.test(c) ? '' : /\\/.test(c) && !c.includes('/') ? '\\' : '/');
    return [sola ? `In ${t(cartelle[0])}:` : '', ...voci.map((v) => {
      const nome = !sola && v.cartella ? `${v.cartella}${sep(v.cartella)}${v.nome}` : v.nome;
      return `«${t(nome)}»${v.tipo === 'cartella' ? `, cartella${quantiDentro(v) ? ` con ${quantiDentro(v)}` : ''}` : ''}`;
    })];
  }
  // Il titolo e le parole per un nome solo.
  function perNome(prima, v, dopo) {
    if (senzaParole(v.nome)) {
      const questo = v.tipo === 'cartella' ? 'questa cartella' : 'questo file';
      return { titolo: [prima, { dato: questo }, `, «${t(v.nome, TETTO_NOME)}»${dopo}`], parole: `elimina ${questo}` };
    }
    const p = parolaDistintiva(v.nome);
    return { titolo: conDato(`${prima}«`, v.nome, `»${dopo}`, p), parole: `elimina ${p}` };
  }

  // Un file o una cartella (ELIMINA_FILE, un comando che cancella): voci { nome, cartella, tipo, byte, creato,
  // modificato, dentro, oltre, copie }. Ogni fatto c'è solo se il sistema lo sa.
  function fattiDiUnaVoce(v, { cestino = false } = {}) {
    const f = [];
    if (v.cartella) f.push(`In ${t(v.cartella, 200)}`);
    const c = data(v.creato);
    const m = data(v.modificato);
    if (c && m && c !== m) f.push(`Creato il ${c}, modificato il ${m}`);
    else if (c || m) f.push(`${c ? 'Creato' : 'Modificato'} il ${c || m}`);
    if (v.tipo === 'cartella') f.push(maiuscola(quantiDentro(v)));
    const dim = dimensione(v.byte);
    if (dim) f.push(dim);
    const copie = Array.isArray(v.copie) ? v.copie.filter(Boolean) : [];
    if (copie.length === 1) f.push(`Un'altra copia uguale in ${t(copie[0])}`);
    else if (copie.length) f.push(`Altre ${copie.length} copie uguali:`, ...copie);
    if (cestino) f.push('Lo ritrovi nel cestino');
    return f;
  }
  function file({ voci = [], perSempre = true } = {}) {
    const l = (Array.isArray(voci) ? voci : []).filter((v) => v && v.nome);
    const cosa = perSempre ? 'questa cancellazione' : 'questo spostamento';
    if (l.length === 1) {
      const v = l[0];
      return riquadro({
        ...perNome(perSempre ? 'Cancellare per sempre ' : 'Spostare nel cestino ', v, '?'),
        fatti: fattiDiUnaVoce(v, { cestino: !perSempre }),
        ok: perSempre ? 'Cancella per sempre' : 'Sposta nel cestino',
        annulla: v.tipo === 'cartella' ? 'Tieni la cartella' : 'Tieni il file',
        cosa,
      });
    }
    const n = l.length;
    const fatti = righeDeiFile(l);
    const byte = l.reduce((s, v) => (Number.isFinite(Number(v.byte)) && s !== null ? s + Number(v.byte) : null), 0);
    if (byte !== null && byte > 0 && l.every((v) => v.tipo !== 'cartella')) fatti.push(`${dimensione(byte)} in tutto`);
    if (!perSempre) fatti.push('Li ritrovi nel cestino');
    return riquadro({
      titolo: [perSempre ? 'Cancellare per sempre ' : 'Spostare nel cestino ', { dato: `${n} elementi` }, '?'],
      fatti,
      parole: `elimina ${n} elementi`,
      ok: perSempre ? 'Cancella per sempre' : 'Sposta nel cestino',
      cosa,
    });
  }

  // Dentro Filo: una conversazione, righe di memoria, tutta la memoria, l'archivio, le pagine visitate.
  // `resta`: la frase fissa di Editor e Mazzi, che tengono la loro copia (#1711.1): si cancella solo dal filo.
  function conversazione({ titolo = '', messaggi = null, dal = null, al = null, resta = '' } = {}) {
    const nome = t(titolo, 120) || 'senza titolo';
    const p = parolaDistintiva(nome);
    const fatti = [];
    if (Number.isInteger(messaggi) && messaggi > 0) {
      const d1 = data(dal);
      const d2 = data(al);
      fatti.push(`${messaggi} ${messaggi === 1 ? 'messaggio' : 'messaggi'}${d1 ? (d2 && d2 !== d1 ? `, dal ${d1} al ${d2}` : `, del ${d1}`) : ''}`);
    }
    if (t(resta)) fatti.push(t(resta));
    const prima = t(resta) ? 'Cancellare dal filo per sempre la conversazione «' : 'Cancellare per sempre la conversazione «';
    return riquadro({ titolo: conDato(prima, nome, '»?', p), fatti, parole: `elimina ${p}`, ok: 'Cancella per sempre', cosa: 'questa cancellazione' });
  }
  function righeMemoria({ righe = [] } = {}) {
    const l = (Array.isArray(righe) ? righe : []).map((r) => t(r)).filter(Boolean);
    if (l.length === 1) {
      const p = parolaDistintiva(l[0]);
      return riquadro({ titolo: conDato('Cancellare per sempre dalla memoria «', l[0], '»?', p), parole: `elimina ${p}`, ok: 'Cancella per sempre', cosa: 'questa cancellazione' });
    }
    return riquadro({
      titolo: ['Cancellare per sempre ', { dato: `${l.length} righe` }, ' della memoria?'],
      fatti: l.map((r) => `«${r}»`),
      parole: 'elimina memorie',
      ok: 'Cancella per sempre',
      cosa: 'questa cancellazione',
    });
  }
  function memoria() {
    return riquadro({
      titolo: ['Cancellare per sempre tutta la ', { dato: 'memoria' }, ' di Filo?'],
      fatti: ['Profilo, preferenze imparate, lezioni non ancora salvate e interviste di benvenuto', 'Filo ripartirà senza ricordare niente di te'],
      parole: 'elimina memoria',
      ok: 'Cancella per sempre',
      cosa: 'questa cancellazione',
    });
  }
  function archivio({ tutto = false, query = '', quante = null } = {}) {
    const fatti = Number.isInteger(quante) ? [`${quante} ${quante === 1 ? 'scheda' : 'schede'}`] : [];
    if (tutto) return riquadro({ titolo: ['Svuotare per sempre l\'', { dato: 'archivio' }, ' delle schede chiuse?'], fatti, parole: 'elimina archivio', ok: 'Svuota per sempre', cosa: 'questa cancellazione' });
    const q = t(query, 120);
    if (!q && Number.isInteger(quante)) {
      const n = `${quante} ${quante === 1 ? 'scheda' : 'schede'}`;
      return riquadro({ titolo: ['Cancellare per sempre ', { dato: n }, ' dall\'archivio?'], parole: `elimina ${n}`, ok: 'Cancella per sempre', cosa: 'questa cancellazione' });
    }
    const p = parolaDistintiva(q);
    return riquadro({ titolo: conDato('Cancellare per sempre dall\'archivio le schede su «', q, '»?', p), fatti, parole: `elimina ${p}`, ok: 'Cancella per sempre', cosa: 'questa cancellazione' });
  }
  function pagine({ conto = '', periodo = '', sito = '' } = {}) {
    const fatti = [];
    if (conto) fatti.push(t(`${conto.charAt(0).toUpperCase()}${conto.slice(1)}`));
    if (sito) fatti.push(`Del sito ${t(sito, 120)}`);
    fatti.push('Le chat restano');
    return riquadro({ titolo: ['Cancellare per sempre le ', { dato: 'pagine' }, ` visitate ${t(periodo, 60)}?`.replace(/ \?$/, '?')], fatti, parole: 'elimina pagine', ok: 'Cancella per sempre', cosa: 'questa cancellazione' });
  }

  // Il livello di autonomia: il nome del livello a cui si va. Gli esempi sono azioni di costo 1, il solo che oggi parte
  // da sé (finché manca il guardiano dal 2 in su chiede): li rifà dalla tabella tests/unit/riquadroConferma.test.mjs.
  const ESEMPI_LIVELLO = 'mettere una sveglia, cambiare il tema, salvare un appunto';
  function livello({ da, a, dal = null }) {
    const A = global.SN_AUTONOMIA;
    const info = (id) => (A ? A.infoLivello(id) : { nome: String(id || ''), frase: '' });
    const prima = info(da);
    const dopo = info(a);
    const quando = data(dal);
    return riquadro({
      titolo: [`Passare da ${prima.nome} a `, { dato: dopo.nome }, '?'],
      fatti: [
        `Oggi: ${prima.nome}${quando ? `, dal ${quando}` : ''}`, `Con ${dopo.nome}: ${dopo.frase}`,
        `Da solo farà per esempio: ${ESEMPI_LIVELLO}. ${da === 'conservativo' ? 'Da ora anche dopo aver letto cose scritte da altri' : `Come già con ${prima.nome}`}`,
        'Per cancellare per sempre o togliere un freno ti chiede comunque, a ogni livello',
      ],
      parole: `passa a ${dopo.nome}`,
      ok: `Passa a ${dopo.nome}`,
      annulla: `Resta a ${prima.nome}`,
      cosa: 'questo cambio',
    });
  }

  // Il tetto di spesa: valore di oggi, nuovo, a cosa si applica. 0 o assente = nessun tetto.
  const RISCHIO_TETTO = 'Vale per le richieste ai modelli pagate con le tue chiavi; i crediti di Filo non contano';
  function tetto({ prima = null, dopo }) {
    const p = Number(prima) > 0 ? Number(prima) : null;
    const d = Number(dopo) > 0 ? Number(dopo) : null;
    if (d === null) {
      return riquadro({
        titolo: ['Togliere il ', { dato: 'tetto' }, ` di spesa${p ? ` di ${euro(p)}` : ''}?`],
        fatti: [p ? `Oggi: ${euro(p)} al mese` : '', RISCHIO_TETTO], parole: 'togli tetto', ok: 'Togli il tetto',
        annulla: p ? `Lascia ${euro(p)}` : 'Annulla', cosa: 'questo cambio',
      });
    }
    return riquadro({
      titolo: [p ? `Alzare il tetto di spesa da ${euro(p)} a ` : 'Mettere il tetto di spesa a ', { dato: euro(d) }, '?'],
      fatti: [p ? `Oggi: ${euro(p)} al mese` : 'Oggi non c\'è un tetto', RISCHIO_TETTO],
      parole: `alza a ${cifra(d)}`,
      ok: `Alza a ${euro(d)}`,
      annulla: p ? `Lascia ${euro(p)}` : 'Annulla',
      cosa: 'questo cambio',
    });
  }

  // Le protezioni: un'etichetta corta fissa per ognuna, il verbo e cosa resta. Il rischio è quello scritto
  // accanto alla preferenza. Chiave = il percorso che il setter scrive.
  const PROTEZIONI = Object.freeze({
    'security.blockPopups': ['Spegnere il blocco dei ', 'popup', '?', 'spegni popup'],
    'security.safeBrowse.enabled': ['Spegnere l\'', 'avviso', ' sui siti pericolosi?', 'spegni avviso'],
    'security.protectIpLeak': ['Spegnere la protezione dell\'indirizzo ', 'IP', '?', 'spegni ip'],
    'security.downloads.confirmExecutables': ['Aprire i programmi scaricati senza chiedere? (', 'eseguibili', ')', 'spegni eseguibili'],
    'security.cookies.mode': ['Allentare il blocco dei ', 'cookie', '?', 'allenta cookie'],
    'security.fingerprint.mode': ['Allentare la protezione dall\'', 'impronta', ' del browser?', 'allenta impronta'],
    'aggiornamenti.automatici': ['Spegnere gli ', 'aggiornamenti', ' automatici?', 'spegni aggiornamenti'],
    'terminal.enabled': ['Accendere il ', 'terminale', '?', 'accendi terminale'],
    openWeightsOnly: ['Usare anche modelli che non hanno i ', 'pesi aperti', '?', 'spegni pesi aperti'],
    useDefaultModels: ['Usare dei ', 'modelli', ' scelti a mano invece dei predefiniti?', 'cambia modelli'],
    ownKeyAllProviders: ['Usare la tua ', 'chiave', ' con tutti i fornitori?', 'cambia chiave'],
    provider: ['Cambiare il ', 'fornitore', ' dei modelli?', 'cambia fornitore'],
    'nomiSensati.scaricamenti': ['Lasciare ai siti i ', 'nomi', ' dei file scaricati?', 'cambia nomi'],
    'apiKeys.openrouter': ['Cambiare la chiave di ', 'OpenRouter', '?', 'cambia openrouter'],
    'apiKeys.tavily': ['Cambiare la chiave di ', 'Tavily', '?', 'cambia tavily'],
    'security.privacy.livello': ['Allargare quanto Filo manda ai modelli dalle ', 'pagine', '?', 'allarga privacy'],
    'security.privacy.incognito': ['Allargare quanto Filo manda ai modelli in ', 'incognito', '?', 'allarga incognito'],
    'security.privacy.chiedi': ['Togliere delle ', 'categorie', ' su cui Filo chiede prima?', 'togli categorie'],
    'security.privacy.sitiAnticipo': ['Mandare tutto in ', 'anticipo', ' su altri siti?', 'manda in anticipo'],
    'security.adblock.enabled': ['Spegnere il blocco di ', 'pubblicità', ' e tracker?', 'spegni pubblicità'],
    'security.siteBlock.enabled': ['Spegnere il ', 'blocco', ' dei siti?', 'spegni blocco'],
    'security.siteBlock.useAdblockLists': ['Spegnere le ', 'liste', ' pubbliche dei siti bloccati?', 'spegni liste'],
    'security.safeBrowse.llmJudge': ['Spegnere il ', 'giudizio', ' AI sui siti?', 'spegni giudizio'],
    'security.safeBrowse.networkSignals': ['Spegnere i ', 'controlli', ' di rete sui siti?', 'spegni controlli'],
    'security.safeBrowse.sandbox': ['Spegnere l\'', 'isolamento', ' dei link sospetti?', 'spegni isolamento'],
  });
  // Un elenco di siti che si allarga o si accorcia nel verso che allenta (fidati, bloccati, eccezioni): il dato è il sito,
  // perché la trappola è un dominio simile. `op`: 'aggiungi' | 'togli' | 'sostituisci'.
  function elencoSiti({ nome = '', op = 'aggiungi', voci = [], rischio = '' } = {}) {
    const l = (Array.isArray(voci) ? voci : []).map((v) => t(v, 120).toLowerCase()).filter(Boolean);
    const elenco = t(nome, 80) || 'questo elenco';
    const fatti = [rischio, l.length > 1 ? l.slice(0, 8).join(', ') + (l.length > 8 ? ` e altri ${l.length - 8}` : '') : ''];
    if (!l.length) {
      return riquadro({ titolo: ['Svuotare «', { dato: elenco }, '»?'], fatti, parole: 'svuota elenco', ok: 'Svuota', annulla: 'Lascia com\'è', cosa: 'questo cambio' });
    }
    const dato = l.length === 1 ? l[0] : `${l.length} siti`;
    const [Verbo, verbo, prep, ok] = op === 'togli' ? ['Togliere', 'togli', 'da', 'Togli']
      : op === 'sostituisci' ? ['Lasciare solo', 'lascia', 'in', 'Cambia l\'elenco'] : ['Aggiungere', 'aggiungi', 'a', 'Aggiungi'];
    return riquadro({
      titolo: [`${Verbo} `, { dato }, ` ${prep} «${elenco}»?`], fatti, parole: `${verbo} ${dato}`,
      ok, annulla: 'Lascia com\'è', cosa: 'questo cambio',
    });
  }
  function protezione({ percorso = '', etichetta = '', rischio = '', valore = '' } = {}) {
    const p = PROTEZIONI[percorso];
    const fatti = [rischio, valore ? `Diventa: ${valore}` : ''];
    if (p) return riquadro({ titolo: [p[0], { dato: p[1] }, p[2]], fatti, parole: p[3], ok: p[3].charAt(0).toUpperCase() + p[3].slice(1), cosa: 'questo cambio' });
    const nome = t(etichetta, 120) || 'questa impostazione';
    const w = parolaDistintiva(nome);
    return riquadro({ titolo: conDato('Allentare «', nome, '»?', w), fatti, parole: `allenta ${w}`, ok: 'Allenta', cosa: 'questo cambio' });
  }
  // Fidarsi di un sito: il dominio intero, perché la trappola è un dominio simile.
  function fiducia({ dominio = '', cosaPotra = '' } = {}) {
    const d = t(dominio, 120).toLowerCase();
    return riquadro({ titolo: ['Fidarsi di ', { dato: d }, '?'], fatti: [cosaPotra], parole: `fidati di ${d}`, ok: `Fidati di ${d}`, cosa: 'questa fiducia' });
  }
  // Un segreto che esce: tipo riconosciuto, destinatario, cosa si rischia (riga fissa per tipo).
  const RISCHI_SEGRETO = Object.freeze({
    codice: 'Chi ha un codice usa e getta completa un accesso o un pagamento in corso a nome tuo. Nessun servizio vero chiede un codice per messaggio',
    chiave: 'Chi ha una chiave di un servizio spende i tuoi crediti ed entra dove entra lei',
    password: 'Chi ha la password entra nel tuo account e la può cambiare',
    banca: 'Con le coordinate della carta o del conto si paga a nome tuo',
    dati: 'Dati tuoi escono dentro un indirizzo che non compare da nessuna parte',
  });
  // La parola di ogni tipo di segreto, da scrivere quando un sito che lo riceve non c'è (una segnalazione, un messaggio).
  const SEGRETO_BREVE = Object.freeze({ codice: 'codice', chiave: 'chiave', password: 'password', banca: 'coordinate', dati: 'dati' });
  // `comando`: quando il segreto esce da un comando del terminale, la riga intera sta dietro «mostra il comando».
  // `aChi`: chi lo riceve senza un sito (es. «agli sviluppatori di Filo»); allora si scrive il tipo del segreto.
  function segreto({ tipo = 'chiave', verso = '', aChi = '', comando: cmd = '' } = {}) {
    const S = global.SN_AUTONOMIA && global.SN_AUTONOMIA.SEGRETI;
    const nome = (S && S[tipo]) || 'un segreto';
    const dove = t(verso, 120).toLowerCase();
    const c = String(cmd || '').trim();
    const base = { fatti: [RISCHI_SEGRETO[tipo] || RISCHI_SEGRETO.chiave], ok: 'Manda', cosa: 'questo invio', ...(c ? { comando: c } : {}) };
    if (dove) return riquadro({ titolo: [`Mandare ${nome} a `, { dato: dove }, '?'], parole: `manda a ${dove}`, ...base });
    const breve = SEGRETO_BREVE[tipo] || 'segreto';
    return riquadro({ titolo: conDato('Mandare ', nome, ` ${t(aChi, 80) || 'fuori da Filo'}?`, breve), parole: `manda ${breve}`, ...base });
  }

  // ── un comando del terminale ───────────────────────────────────────────────
  // Cosa controlla un file dove si decide chi entra o cosa parte: la prima riga che riconosce il percorso.
  const COSA_CONTROLLA = [
    [/\/authorized_keys2?$/, 'Dice quali computer possono entrare in questo senza password'],
    [/\/(?:\.ssh|etc\/ssh)(?:\/|$)/, 'Decide come questo computer si collega agli altri e chi può entrarci da lontano'],
    [/\/sudoers(?:\.d)?(?:\/|$)/, 'Dice chi può fare da amministratore su questo computer'],
    [/autostart|\/startup|launchagents|launchdaemons|startupitems|\/systemd|\/cron|\/init\.d/, 'Dice quali programmi partono da soli, all\'accensione o a un orario'],
    [/^\$profile$|powershell|\/etc\/profile|\/\.(?:bash|zsh|zprofile|zlogin|profile|xprofile|xinitrc)|\/fish(?:\/|$)|bash\.bashrc|\/zshrc/, 'Quello che c\'è scritto parte ogni volta che si apre il terminale o si entra nel computer'],
  ];
  function cosaControlla(percorso) {
    const p = String(percorso || '').replace(/\\/g, '/').toLowerCase();
    const r = COSA_CONTROLLA.find(([re]) => re.test(p));
    return r ? r[1] : 'Lì si decide chi entra nel computer o cosa parte all\'avvio';
  }
  const nomeDi = (p) => (p === '$PROFILE' ? 'profilo di PowerShell' : String(p || '').replace(/[\\/]+$/, '').split(/[\\/]/).pop());
  const cartellaDi = (p) => (p === '$PROFILE' ? '' : String(p || '').replace(/[\\/]+$/, '').replace(/[\\/][^\\/]*$/, ''));
  function fattiIngresso(f) {
    const out = [cartellaDi(f.percorso) ? `In ${cartellaDi(f.percorso)}` : '', cosaControlla(f.percorso)];
    if (f.esiste === false) out.push('Adesso non c\'è: il comando lo crea');
    else if (Number.isInteger(f.righe)) {
      const d = data(f.modificato);
      out.push(`Adesso ${f.righe ? `ha ${f.righe} ${f.righe === 1 ? 'riga' : 'righe'}` : 'è vuoto'}${d ? `, cambiato il ${d}` : ''}`);
      if (f.righe && f.modo === 'aggiunge') out.push('Il comando aggiunge in fondo: quello che c\'è resta');
      if (f.righe && f.modo === 'sostituisce') out.push('Il comando sostituisce tutto quello che c\'è');
    }
    return out;
  }
  const elencoCitato = (nomi, max = 20) => nomi.slice(0, max).map((n) => `«${t(n, TETTO_NOME)}»`).join(', ') + (nomi.length > max ? ` e altri ${nomi.length - max}` : '');

  // Quello che un comando di costo 4 fa, quando il titolo e le parole non dipendono da un nome suo.
  const TIPI_FISSI = Object.freeze({
    admin: { titolo: ['Eseguire ', { dato: 'da amministratore' }, '?'], parole: 'esegui da amministratore', fatto: 'Con questi permessi un comando può cambiare qualunque cosa nel computer, anche per gli altri utenti' },
    ingresso: { titolo: ['Cambiare cosa parte all\'', { dato: 'avvio' }, '?'], parole: 'cambia avvio', ok: 'Cambia', fatto: 'Il comando decide quali programmi partono da soli, all\'accensione o a un orario' },
    perdeModifiche: { titolo: ['Buttare via le ', { dato: 'modifiche' }, ' non salvate?'], parole: 'butta modifiche', ok: 'Butta via', fatto: 'Le modifiche e i salvataggi di git che non hai anche altrove non tornano' },
    storia: { titolo: ['Riscrivere la ', { dato: 'storia' }, ' di git?'], parole: 'riscrivi storia', ok: 'Riscrivi', fatto: 'I salvataggi tolti, qui o sul server, possono non tornare' },
    sovrascriveIgnoto: { titolo: ['Sostituire dei ', { dato: 'file' }, ' che possono esserci già?'], parole: 'sostituisci file', ok: 'Sostituisci', fatto: 'Da qui non si vede quali: se ce n\'è già uno con quel nome, quello di prima non torna' },
  });
  // I perché di costo 4 che hanno un riquadro loro: uno nuovo nella mappa dei costi senza la sua voce qui è rosso negli unit.
  const TIPI_COMANDO = Object.freeze([...Object.keys(TIPI_FISSI), 'fiducia', 'spedisceDelicato']);
  // Il comando è uno solo: niente altro gli gira accanto che il titolo non direbbe.
  const uno = (c) => !/[;|&`\r\n]|\$\(/.test(c.replace(/"[^"$`]*"|'[^']*'/g, ''));
  const daAmministratore = (c) => /(?:^|[;&|]\s*)(?:sudo|doas|gsudo|runas)\b/i.test(c);

  // `tipo` = il perché del costo (MOTIVI_COSTO), `motivo` la sua frase; `digita` = questa volta si chiedono le parole.
  // `cancella` = { voci, altri, completo } coi fatti dal disco; `ingressi`, `fiducia`, `esce`, `cestino`, `installati`,
  // `clonati` dalla mappa dei costi; `pezzo` = quello che Filo non riconosce, `ignotoForte` se per quello non sa se si disfa.
  // `chiaro` = titolo e fatti dicono già tutto: il comando si chiude dietro il rimando e l'agente pulito non serve;
  // altrove, se chi chiede ce l'ha (`conSpiega`: mai per un comando scritto a mano), `spiega` riserva la sua riga.
  function comando({
    comando: cmd = '', cartella = '', relativi = null, tipo = '', motivo = '', avvertenza = '', digita = false, cancella = null,
    ingressi = [], fiducia: autori = [], esce = [], cestino = [], sito = '', installati = [], clonati = [], pezzo = '', ignotoForte = false, conSpiega = false,
  } = {}) {
    const c = String(cmd || '').trim();
    const conCartella = (relativi === null ? usaPercorsiRelativi(c) : relativi) && cartella;
    const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
    const usciti = lista(esce);
    const nelCestino = lista(cestino);
    const chi = lista(autori);
    const sudo = daAmministratore(c) ? 'Con i permessi di amministratore' : '';
    const coda = (salta) => [
      avvertenza,
      salta !== 'esce' && usciti.length ? `${usciti.length === 1 ? 'Il file che esce' : 'I file che escono'}: ${elencoCitato(usciti)}` : '',
      nelCestino.length ? `Prima ${nelCestino.length === 1 ? 'va' : 'vanno'} nel cestino, perché il comando l${nelCestino.length === 1 ? 'o' : 'i'} sostituirebbe: ${elencoCitato(nelCestino)}` : '',
      salta !== 'fiducia' && chi.length ? `Lancia per la prima volta codice di ${elencoCitato(chi.map((f) => f.nome || 'un file scaricato'))}` : '',
    ];
    const fai = ({ fatti = [], salta = '', chiaro = false, spiega = !chiaro, cosa = 'questo comando', ok = 'Esegui', annulla, ...r }) => ({
      ...riquadro({ ...r, fatti: [...fatti, ...coda(salta)], ok, annulla, cosa, comando: c }),
      ...(chiaro ? {} : { comandoAperto: true }),
      ...(spiega && conSpiega ? { spiega: true } : {}),
      // La cartella è un fatto a parte: il suo nome lo sceglie chi l'ha fatta, e sta su una riga sola (#1317).
      ...(conCartella ? { cartella: t(`Nella cartella ${cartella}`) } : {}),
    });

    if (cancella) {
      const per = { ok: 'Cancella per sempre', annulla: 'Non cancellare', cosa: 'questa cancellazione' };
      const voci = lista(cancella.voci).filter((v) => v.nome);
      const n = voci.length + (Number(cancella.altri) || 0);
      const chiuso = cancella.completo && uno(c);
      if (chiuso && n === 1) {
        const p = parolaDistintiva(voci[0].nome);
        return fai({ titolo: conDato('Cancellare per sempre «', voci[0].nome, '» con un comando?', p), fatti: [...fattiDiUnaVoce(voci[0]), sudo], parole: `elimina ${p}`, chiaro: true, ...per });
      }
      const nomi = elencoCitato(voci.map((v) => v.nome));
      if (cancella.completo && n > 1) {
        return fai({ titolo: ['Cancellare per sempre ', { dato: `${n} elementi` }, ' con un comando?'], fatti: [nomi, sudo], parole: `elimina ${n} elementi`, chiaro: uno(c) && n <= 20, ...per });
      }
      if (cancella.completo && n === 1) {
        const p = parolaDistintiva(voci[0].nome);
        return fai({ titolo: conDato('Cancellare per sempre «', voci[0].nome, '» con un comando?', p), fatti: [...fattiDiUnaVoce(voci[0]), 'Il comando fa anche altro', sudo], parole: `elimina ${p}`, ...per });
      }
      return fai({ titolo: ['Cancellare per sempre dei ', { dato: 'file' }, ' con un comando?'], fatti: [nomi ? `Fra questi: ${nomi}` : '', sudo], parole: 'elimina file', ...per });
    }
    if (nomi.length > 1 || perSempre) {
      const quanti = nomi.length > 1 ? `${nomi.length} elementi` : 'dei file';
      if (nomi.length > 1) fatti.unshift(nomi.slice(0, 5).map((n) => `«${n}»`).join(', ') + (nomi.length > 5 ? ` e altri ${nomi.length - 5}` : ''));
      return { ...riquadro({ titolo: ['Cancellare per sempre ', { dato: quanti }, ' con un comando?'], fatti, parole: `elimina ${quanti}`, ...per }), comandoAperto: aperto };
    }

    const f = TIPI_FISSI[tipo];
    if (f) return fai({ titolo: f.titolo, fatti: [f.fatto, tipo === 'admin' ? '' : sudo], parole: f.parole, ...(f.ok ? { ok: f.ok } : {}) });

    if (!digita && uno(c)) {
      const nomi = lista(installati);
      if (/^(?:noto|ignoto|opzioni)$/.test(tipo) && nomi.length) {
        return fai({ titolo: ['Installare ', { dato: nomi.length > 3 ? `${nomi.length} pacchetti` : nomi.join(', ') }, '?'], fatti: [motivo, nomi.length > 3 ? elencoCitato(nomi) : '', 'Si toglie disinstallandolo'.replace(/lo$/, nomi.length > 1 ? 'li' : 'lo')], parole: 'installa', ok: 'Installa', annulla: 'Non installare', cosa: 'questa installazione', spiega: false });
      }
      const copiati = lista(clonati);
      if (tipo === 'clona' && copiati.length === 1) {
        return fai({ titolo: ['Copiare sul computer il progetto «', { dato: t(copiati[0], TETTO_NOME) }, '»?'], fatti: [motivo, 'Si toglie cancellando la sua cartella'], parole: 'copia', ok: 'Copia', annulla: 'Non copiare', cosa: 'questa copia', spiega: false });
      }
    }
    const perche = pezzo ? `Non riconosco «${t(pezzo)}»${ignotoForte ? ': non so dire se si può disfare' : ''}` : motivo;
    if (!digita) return fai({ titolo: ['Eseguire questo ', { dato: 'comando' }, '?'], fatti: [perche, sudo], parole: 'esegui comando' });
    const programma = nomeDi((c.match(/"[^"]*"|'[^']*'|\S+/) || [''])[0].replace(/^["']|["']$/g, '')) || 'comando';
    const p = daScrivere(programma);
    return fai({ titolo: conDato('Eseguire «', programma, '»?', p), fatti: [perche, sudo], parole: `esegui ${p}` });
  }

  // Un argomento che non comincia da una radice (/, ~, C:\, \\server, una variabile, un indirizzo) si legge nella
  // cartella di lavoro; un comando senza argomenti (ls, dir) lavora lì.
  const ASSOLUTO = /^(?:[/~]|[A-Za-z]:[\\/]|\\\\|\$|%|[a-z][a-z0-9+.-]*:\/\/)/i;
  // Chi scrive nella cartella di lavoro anche con soli indirizzi (#479: `wget URL` atterra lì), salvo un'opzione che
  // sceglie la cartella. Per curl solo con -O (il nome lo dà il server).
  const NELLA_CARTELLA = Object.freeze({
    wget: /^(?:-P|--directory-prefix|-O|--output-document)$/, curl: /^(?:-o|--output|--output-dir)$/, unzip: /^-d$/,
  });
  function scriveNellaCartella(parole) {
    const prog = String(parole[0] || '').replace(/^.*[\\/]/, '').replace(/\.exe$/i, '').toLowerCase();
    const dest = Object.prototype.hasOwnProperty.call(NELLA_CARTELLA, prog) ? NELLA_CARTELLA[prog] : null;
    if (!dest) return false;
    if (prog === 'curl' && !parole.some((p) => /^-[a-zA-Z]*O[a-zA-Z]*$|^--remote-name/.test(p))) return false;
    const i = parole.findIndex((p) => dest.test(p));
    return i < 0 || !ASSOLUTO.test(String(parole[i + 1] || ''));
  }
  function usaPercorsiRelativi(cmd) {
    for (const pezzo of String(cmd || '').split(/&&|\|\||[;|\n]/)) {
      const parole = (pezzo.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((p) => p.replace(/^["']|["']$/g, ''));
      if (!parole.length) continue;
      const argomenti = parole.slice(1).filter((p) => p && !/^-/.test(p) && !/^\/[a-z?]$/i.test(p));
      if (!argomenti.length) return true;
      if (argomenti.some((p) => !ASSOLUTO.test(p))) return true;
      if (scriveNellaCartella(parole)) return true;
    }
    return false;
  }

  // Quello che un comando cancella, dai suoi argomenti: il nome dell'ultimo pezzo del percorso.
  const CANCELLA = /^(?:rm|rmdir|del|erase|rd|unlink|shred|remove-item|ri)$/i;
  function bersagliDelComando(cmd) {
    const out = [];
    for (const pezzo of String(cmd || '').split(/&&|\|\||[;|\n]/)) {
      const parole = (pezzo.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((p) => p.replace(/^["']|["']$/g, ''));
      const i = parole.findIndex((p) => CANCELLA.test(p.replace(/^.*[\\/]/, '')));
      if (i < 0) continue;
      for (const p of parole.slice(i + 1)) {
        if (!p || /^-/.test(p) || /^\/[a-z?]$/i.test(p)) continue;
        const nome = p.replace(/[\\/]+$/, '').split(/[\\/]/).pop();
        if (nome && nome !== '*' && !out.includes(nome)) out.push(nome);
      }
    }
    return out;
  }

  // Una domanda che non ha un modello suo (un cambio rimesso com'era, un ripristino): titolo, fatti e parole fissi.
  function generico({ titolo, dato, dopo = '?', fatti = [], parole, ok, annulla = 'Annulla', cosa = 'questo cambio' }) {
    return riquadro({ titolo: [titolo, { dato }, dopo], fatti, parole, ok, annulla, cosa });
  }

  // La forma che attraversa i canali (vista sopra la scheda, messaggi): solo i campi noti, testi corti, niente markup.
  function pulito(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.titolo)) return null;
    // I pezzi del titolo tengono gli spazi ai bordi: «Deck - » e «Imoti» si toccano.
    const pezzo = (x) => String(x).replace(/\s+/g, ' ').slice(0, 200);
    const titolo = r.titolo.map((x) => (typeof x === 'string' ? pezzo(x) : x && typeof x === 'object' && x.dato != null ? { dato: t(x.dato, 160) } : null))
      .filter((x) => (typeof x === 'string' ? x : x && x.dato));
    if (!titolo.length) return null;
    const out = {
      titolo,
      fatti: (Array.isArray(r.fatti) ? r.fatti : []).slice(0, 12).map((f) => t(f)).filter(Boolean),
      letture: (Array.isArray(r.letture) ? r.letture : []).slice(0, 12).map((f) => t(f, 160)).filter(Boolean),
      parole: t(r.parole, 80),
      ok: t(r.ok, 40) || 'OK',
      annulla: t(r.annulla, 40) || 'Annulla',
      cosa: t(r.cosa, 40) || 'questa azione',
      forte: r.forte === true,
    };
    if (r.comando) {
      out.comando = String(r.comando).slice(0, 4000);
      if (r.comandoAperto === true) out.comandoAperto = true;
      if (r.spiega === true) out.spiega = true;
    }
    if (out.forte && !out.parole) return null;
    return out;
  }

  // ── il disegno, dentro il popup di SN_CONFIRM_UI ───────────────────────────
  // Il forte (costo 4) ha il titolo nel colore dell'errore e il campo; il leggero no. La striscia è l'unica cosa tinta.
  // Il dato si sottolinea solo dove va scritto: nel leggero non c'è niente da scrivere.
  const STILE = `
.sn-confirm-forte .sn-confirm-title { color: var(--sn-error, #b91c1c); }
.sn-confirm-title { font-size: 15px; line-height: 1.4; overflow-wrap: anywhere; }
.sn-confirm-forte .sn-confirm-dato { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
.sn-confirm-fatti { display: flex; flex-direction: column; gap: 4px; }
.sn-confirm-fatto { color: color-mix(in srgb, var(--sn-fg, #1a1918) 80%, transparent); overflow-wrap: anywhere; }
.sn-confirm-spiega { min-height: 4.5em; display: flex; flex-direction: column; justify-content: center; }
.sn-confirm-spiega span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
.sn-confirm-spiega.sn-attende::before {
  content: ''; width: 12px; height: 12px; border-radius: 50%;
  border: 2px solid color-mix(in srgb, var(--sn-fg, #1a1918) 25%, transparent); border-top-color: var(--sn-fg, #1a1918);
  animation: sn-confirm-gira calc(0.9s * max(var(--sn-motion, 1), 2.5 - 10000 * var(--sn-motion, 1))) linear infinite;
}
@keyframes sn-confirm-gira { to { transform: rotate(360deg); } }
.sn-confirm-fatto-riga { white-space: pre; overflow: hidden; text-overflow: ellipsis; }
.sn-confirm-striscia {
  margin-top: 12px;
  padding: 8px 10px;
  background: color-mix(in srgb, var(--sn-accent, #c45a3b) 14%, transparent);
  border-left: 3px solid var(--sn-accent, #c45a3b);
  border-radius: var(--sn-radius, 6px);
}
.sn-confirm-etichetta { display: block; margin: 0 0 6px; font-size: 13px; }
.sn-confirm-etichetta b { font-weight: 600; }
.sn-confirm-comando { font-family: var(--sn-font-mono, ui-monospace, monospace); font-size: 12px; }
.sn-confirm-comando, .sn-confirm-testo {
  margin-top: 10px;
  padding: 8px 10px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  background: color-mix(in srgb, var(--sn-fg, #1a1918) 5%, transparent);
  border-radius: var(--sn-radius, 6px);
}
.sn-confirm-mostra {
  all: unset;
  margin-right: auto;
  align-self: center;
  font-size: 12px;
  cursor: pointer;
  color: color-mix(in srgb, var(--sn-fg, #1a1918) 65%, transparent);
  text-decoration: underline;
  text-underline-offset: 2px;
}
.sn-confirm-mostra:hover, .sn-confirm-mostra:focus-visible { color: var(--sn-fg, #1a1918); }
`;
  // Un testo che si legge già tutto non ha un fumetto: il riquadro nasce spesso sotto il puntatore, e coprirebbe il comando.
  function interoSeTagliato(el) {
    global.requestAnimationFrame(() => {
      if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) el.title = el.textContent;
    });
  }
  // Ogni testo va nel DOM con textContent: nomi di file, siti e cartelle li scelgono altri.
  function disegna(box, r) {
    const doc = global.document;
    const riga = (classe, testo) => {
      const d = doc.createElement('div');
      d.className = classe;
      d.textContent = testo;
      return d;
    };
    if (r.forte) box.classList.add('sn-confirm-forte');
    const h = riga('sn-confirm-title', '');
    for (const x of r.titolo) {
      if (typeof x === 'string') { h.appendChild(doc.createTextNode(x)); continue; }
      const u = doc.createElement('span');
      u.className = 'sn-confirm-dato';
      u.textContent = x.dato;
      h.appendChild(u);
    }
    box.appendChild(h);
    const corpo = riga('sn-confirm-text', '');
    let spiegaEl = null;
    if (r.fatti.length || r.cartella || r.spiega) {
      const fatti = riga('sn-confirm-fatti', '');
      if (r.spiega) {
        spiegaEl = riga('sn-confirm-fatto sn-confirm-spiega sn-attende', '');
        spiegaEl.setAttribute('aria-live', 'polite');
        spiegaEl.setAttribute('aria-label', 'Cerco cosa fa questo comando');
        fatti.appendChild(spiegaEl);
      }
      for (const f of r.fatti) fatti.appendChild(riga('sn-confirm-fatto', f));
      // Il nome di una cartella lo sceglie chi l'ha fatta: una riga sola, coi puntini, intero all'hover (#1317).
      if (r.cartella) {
        const d = riga('sn-confirm-fatto sn-confirm-fatto-riga', r.cartella);
        interoSeTagliato(d);
        fatti.appendChild(d);
      }
      corpo.appendChild(fatti);
    }
    const frase = fraseLetture(r);
    if (frase) corpo.appendChild(riga('sn-confirm-striscia', frase));
    if (r.testo) corpo.appendChild(riga('sn-confirm-testo', r.testo));
    let comandoEl = null;
    if (r.comando) {
      comandoEl = riga('sn-confirm-comando', r.comando);
      comandoEl.hidden = !r.comandoAperto;
      corpo.appendChild(comandoEl);
    }
    if (!corpo.childNodes.length) corpo.style.marginBottom = '12px';
    box.appendChild(corpo);
    // Aperto, il comando non ha un rimando: si legge già.
    return { comando: comandoEl && comandoEl.hidden ? comandoEl : null, spiega: spiegaEl };
  }
  // La riga dell'agente pulito arriva dopo: il suo posto è già riservato, così i bottoni non si spostano sotto il clic.
  async function riempiSpiega(el, comando) {
    if (!el) return;
    let r = null;
    try { r = await global.chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.COMANDO_SPIEGA, comando }); } catch (_) {}
    const fa = r && r.ok ? t(r.fa) : '';
    const tocca = fa ? t(r.tocca) : '';
    const punto = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);
    const s = global.document.createElement('span');
    s.textContent = fa ? `Cosa fa: ${punto(fa)}${tocca ? ` Tocca: ${punto(tocca)}` : ''}` : 'Non sono riuscito a spiegare questo comando.';
    interoSeTagliato(s);
    el.classList.remove('sn-attende');
    el.removeAttribute('aria-label');
    el.appendChild(s);
  }
  // «mostra il comando»: la riga tecnica sta dietro un rimando piccolo, a sinistra dei bottoni.
  function rimandoComando(row, comandoEl, aggiorna) {
    if (!comandoEl) return;
    const b = global.document.createElement('button');
    b.type = 'button';
    b.className = 'sn-confirm-mostra';
    b.textContent = 'mostra il comando';
    b.addEventListener('click', () => {
      comandoEl.hidden = !comandoEl.hidden;
      b.textContent = comandoEl.hidden ? 'mostra il comando' : 'nascondi il comando';
      aggiorna();
    });
    row.appendChild(b);
  }

  global.SN_RIQUADRO = Object.freeze({
    STILE, disegna, riempiSpiega, rimandoComando, TIPI_COMANDO,
    parolaDistintiva, normalizza, paroleGiuste, nomeFonte, letture, fraseLetture, dimensione, data,
    file, conversazione, righeMemoria, memoria, archivio, pagine, livello, tetto, PROTEZIONI, protezione, fiducia,
    RISCHI_SEGRETO, segreto, comando, usaPercorsiRelativi, bersagliDelComando, generico, elencoSiti, pulito,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
