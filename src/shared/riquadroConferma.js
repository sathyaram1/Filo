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
  // I segni invisibili e di verso si tolgono: girerebbero un nome sullo schermo, e il titolo mentirebbe.
  const t = (x, max = TETTO_TESTO) => taglia(String(x ?? '').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u206f]/g, '').replace(/[^\S\xa0]+/g, ' ').trim(), max);
  const lungo = (x) => taglia(String(x ?? ''), TETTO_LUNGO);

  // Parole che non distinguono un nome da un altro: la parola da scrivere è la prima che resta.
  const GENERICHE = new Set(['deck', 'file', 'copia', 'copy', 'nuovo', 'nuova', 'new', 'final', 'finale', 'documento',
    'document', 'doc', 'foto', 'photo', 'image', 'immagine', 'img', 'screenshot', 'scan', 'bozza', 'draft', 'senza',
    'titolo', 'untitled', 'download', 'cartella', 'folder', 'the', 'and', 'con', 'per', 'del', 'della', 'dei']);

  // La parola che distingue un nome: senza estensione, la prima di almeno tre lettere che non sia generica.
  function parolaDistintiva(nome) {
    const intero = t(nome, TETTO_NOME).replace(/…$/, '');
    const pezzi = (x) => x.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    // «.env» e «.git» sono tutti nome: l'estensione si toglie solo se davanti resta qualcosa.
    const s = intero.replace(/^(.+)\.[A-Za-z0-9]{1,6}$/, '$1');
    const parole = pezzi(s);
    const buona = parole.find((p) => (p.match(/\p{L}/gu) || []).length >= 3 && !GENERICHE.has(p.toLowerCase()));
    return buona || parole.find((p) => p.length >= 2) || parole[0] || pezzi(intero)[0] || intero.slice(0, 30) || 'questo';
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
    const m = /^(?:in questo compito )?ho (?:ri)?letto (.+)$/i.exec(motivo);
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

  // ── il riquadro ────────────────────────────────────────────────────────────
  // { titolo: [stringhe e { dato }], fatti: [righe], testo, parole, ok, annulla, cosa, letture, comando, cartella }.
  // `testo` = quello che l'azione scrive altrove, intero e coi suoi a capo; `testi` = più d'uno, ognuno con l'etichetta di
  // Filo fuori dal suo blocco. `forte` (le parole da scrivere) lo decide chi chiede, non il modello del tipo.
  const testiPuliti = (l) => (Array.isArray(l) ? l : []).filter((x) => x && String(x.testo || '').trim())
    .map((x) => ({ ...(t(x.etichetta) ? { etichetta: t(x.etichetta) } : {}), testo: lungo(x.testo) }));
  function riquadro({ titolo, fatti = [], testo = '', testi = [], parole = '', ok, annulla = 'Annulla', cosa = 'questa azione', comando = '' }) {
    const blocchi = testiPuliti(testi);
    return {
      titolo: titolo.filter((x) => (typeof x === 'string' ? x : x && x.dato)),
      fatti: fatti.map((f) => t(f)).filter(Boolean),
      ...(String(testo || '').trim() ? { testo: lungo(testo) } : {}),
      ...(blocchi.length ? { testi: blocchi } : {}),
      parole: t(parole),
      ok: t(ok, 80),
      annulla: t(annulla, 80),
      cosa,
      ...(comando ? { comando: lungo(comando) } : {}),
    };
  }
  // Il titolo con una parola sottolineata: il nome intero, con dentro la parola da scrivere.
  function conDato(prima, nome, dopo, parola = parolaDistintiva(nome)) {
    const s = t(nome, TETTO_NOME);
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
    if (v.cartella) f.push(`In ${t(v.cartella)}`);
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
  // `altro`: con la riga se ne va più di quello che l'utente ha nominato (un giorno del diario, #1563.2).
  function righeMemoria({ righe = [], altro = false } = {}) {
    const l = (Array.isArray(righe) ? righe : []).map((r) => t(r)).filter(Boolean);
    if (l.length === 1) {
      const p = parolaDistintiva(l[0]);
      return riquadro({ titolo: conDato('Cancellare per sempre dalla memoria «', l[0], '»?', p), fatti: altro ? ['Dice anche altro, che se ne va insieme'] : [], parole: `elimina ${p}`, ok: 'Cancella per sempre', cosa: 'questa cancellazione' });
    }
    return riquadro({
      titolo: ['Cancellare per sempre ', { dato: `${l.length} righe` }, ' della memoria?'],
      fatti: [...(altro ? ['Dicono anche altro, che se ne va insieme'] : []), ...l.map((r) => `«${r}»`)],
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
  // Il riordino: lo stesso riquadro dalla chat, da /pulisci e dall'Aiuto.
  function riordino() {
    return riquadro({
      titolo: ['Riordinare le ', { dato: 'schede' }, ' aperte?'],
      fatti: ['Filo le guarda tutte e archivia quelle che non servono più', 'Restano nel filo della home, dove le ritrovi cercandole'],
      parole: 'riordina schede', ok: 'Riordina', cosa: 'questo riordino',
    });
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
  // `fatti` e `testo` = quello che parte insieme al segreto: chi dice sì a una chiave deve vedere cosa la porta fuori.
  function segreto({ tipo = 'chiave', verso = '', aChi = '', comando: cmd = '', fatti = [], testo = '' } = {}) {
    const S = global.SN_AUTONOMIA && global.SN_AUTONOMIA.SEGRETI;
    const nome = (S && S[tipo]) || 'un segreto';
    const dove = t(verso, TETTO_NOME).toLowerCase();
    const c = String(cmd || '').trim();
    const base = { fatti: [RISCHI_SEGRETO[tipo] || RISCHI_SEGRETO.chiave, ...fatti], testo, ok: 'Manda', cosa: 'questo invio', ...(c ? { comando: c } : {}) };
    if (dove) return riquadro({ titolo: [`Mandare ${nome} a `, { dato: dove }, '?'], parole: `manda a ${dove}`, ...base });
    const breve = SEGRETO_BREVE[tipo] || 'segreto';
    // Chi riceve non si sa: il solo posto dove cercarlo è il comando, e sta in vista.
    return { ...riquadro({ titolo: conDato('Mandare ', nome, ` ${t(aChi, 80) || 'fuori da Filo'}?`, breve), parole: `manda ${breve}`, ...base }), ...(c ? { comandoAperto: true } : {}) };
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
  // Pochi stanno nella frase, molti uno per riga: tutti in ogni caso.
  const righeCitate = (prima, nomi) => {
    const l = nomi.map((n) => `«${t(n)}»`);
    return l.length > 3 ? [prima ? `${prima}:` : '', ...l] : [`${prima ? `${prima}: ` : ''}${l.join(', ')}`];
  };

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
  const lista = (x) => (Array.isArray(x) ? x.filter(Boolean) : []);
  // Il titolo senza pezzi di testo spezzati: chi lo legge a pezzi trova solo testo, dato, testo.
  const cuci = (pezzi) => pezzi.reduce((out, x) => {
    if (typeof x === 'string' && typeof out[out.length - 1] === 'string') out[out.length - 1] += x; else out.push(x);
    return out;
  }, []);

  // Gli effetti di costo 4 che un comando può avere insieme (`rm -rf vecchi; bash scaricato.sh`): ognuno porta la sua frase
  // e le sue parole, e il riquadro li dice tutti. Taciuto uno, si scrive «elimina vecchi» e parte anche l'altro.
  function effettoCancella(x, solo) {
    const voci = lista(x.voci).filter((v) => v.nome);
    const altri = Number(x.altri) || 0;
    const n = voci.length + altri;
    const base = { tipo: 'cancella', ok: 'Cancella per sempre', annulla: 'Non cancellare', cosa: 'questa cancellazione', chiaro: !!x.completo && solo };
    const anche = solo ? '' : 'Il comando fa anche altro';
    if (x.completo && n === 1 && voci[0].jolly && voci[0].cartella) {
      const v = voci[0];
      const p = parolaDistintiva(nomeDi(v.cartella));
      return { ...base, frase: conDato(`Cancellare per sempre «${t(v.nome, TETTO_NOME)}» nella cartella «`, nomeDi(v.cartella) || v.cartella, '»', p), parole: `elimina in ${p}`, fatti: [`In ${v.cartella}`, anche] };
    }
    if (x.completo && n === 1 && voci.length) {
      const r = perNome('Cancellare per sempre ', voci[0], '');
      return { ...base, frase: r.titolo, parole: r.parole, fatti: [...fattiDiUnaVoce(voci[0]), anche] };
    }
    const righe = voci.length ? [...righeDeiFile(voci), altri ? `E altri ${altri}` : ''] : [];
    if (x.completo && n > 1 && !voci.some((v) => v.jolly)) {
      return { ...base, frase: ['Cancellare per sempre ', { dato: `${n} elementi` }], parole: `elimina ${n} elementi`, fatti: [...righe, anche] };
    }
    return { ...base, chiaro: false, frase: ['Cancellare per sempre dei ', { dato: 'file' }], parole: 'elimina file', fatti: righe.length ? ['Fra questi:', ...righe] : [] };
  }
  function effettoIngresso(porte) {
    const base = { tipo: 'ingresso', ok: 'Scrivi', cosa: 'questa scrittura' };
    if (porte.length > 1) {
      return { ...base, frase: ['Scrivere in ', { dato: `${porte.length} file` }, ' che decidono chi entra o cosa parte'], fatti: porte.map((f) => f.percorso), parole: `scrivi ${porte.length} file` };
    }
    const nome = nomeDi(porte[0].percorso);
    const p = daScrivere(nome);
    return { ...base, frase: conDato('Scrivere in «', nome, '»', p), fatti: fattiIngresso(porte[0]), parole: `scrivi ${p}` };
  }
  function effettoFiducia(chi) {
    const base = { tipo: 'fiducia' };
    const dopo = `Col tuo sì, da lì in poi ${chi.length === 1 ? 'il suo codice ti chiede' : 'il loro codice ti chiede'} come il tuo`;
    if (chi.length > 1) {
      return { ...base, frase: ['Far partire codice di ', { dato: `${chi.length} autori` }, ' per la prima volta'], fatti: [...righeCitate('', chi.map((f) => f.nome || nomeDi(f.file) || 'un file scaricato')), dopo], parole: `esegui ${chi.length} autori` };
    }
    if (!chi[0].nome) {
      const nome = nomeDi(chi[0].file) || 'file';
      const p = parolaDistintiva(nome);
      return { ...base, frase: conDato('Far partire per la prima volta un file scaricato, «', nome, '»', p), fatti: ['Da lì in poi questo file ti chiede come il tuo codice'], parole: `esegui ${p}` };
    }
    const p = daScrivere(chi[0].nome);
    return { ...base, frase: conDato('Far partire codice di ', chi[0].nome, ' per la prima volta', p), fatti: [dopo], parole: `esegui ${p}` };
  }
  function effettoManda(delicati, sito) {
    const nome = delicati.length === 1 ? nomeDi(delicati[0]) : '';
    const dove = t(sito, TETTO_NOME).toLowerCase();
    const rischio = 'È un file di chiavi o password, o ne contiene: chi lo riceve può usarle al posto tuo';
    const base = { tipo: 'spedisceDelicato', ok: 'Manda', cosa: 'questo invio', fatti: [nome && cartellaDi(delicati[0]) ? `In ${cartellaDi(delicati[0])}` : '', rischio] };
    if (dove) return { ...base, frase: [`Mandare ${nome ? `«${t(nome, TETTO_NOME)}»` : 'dei file delicati'} a `, { dato: dove }], parole: `manda a ${dove}` };
    const p = nome ? daScrivere(nome) : 'file delicati';
    // Chi riceve non si sa: il solo posto dove cercarlo è il comando, e sta in vista.
    return { ...base, aperto: true, frase: nome ? conDato('Mandare «', nome, '» a un altro computer', p) : ['Mandare dei ', { dato: p }, ' a un altro computer'], parole: `manda ${p}` };
  }
  // «Cancellare per sempre «vecchi» e far partire codice di …»: il primo tiene la maiuscola, gli altri si attaccano.
  const attacca = (s) => (/^e/i.test(s) ? ' ed ' : ' e ');
  function insieme(effetti) {
    const frase = effetti.flatMap((e, i) => {
      if (!i) return e.frase;
      const prima = String(e.frase[0]);
      return [`${attacca(prima)}${prima.charAt(0).toLowerCase()}${prima.slice(1)}`, ...e.frase.slice(1)];
    });
    return { frase, parole: effetti.map((e, i) => `${i ? attacca(e.parole).slice(1) : ''}${e.parole}`).join(' ') };
  }

  // `tipo` = il perché del costo (MOTIVI_COSTO), `motivo` la sua frase; `digita` = questa volta si chiedono le parole.
  // `cancella` = { voci, altri, completo } coi fatti dal disco; `ingressi`, `fiducia`, `esce`, `delicati`, `cestino`,
  // `installati`, `lanciati`, `clonati`, `admin` dalla mappa dei costi; `pezzo` = quello che Filo non riconosce,
  // `ignotoForte` se per quello non sa se si disfa. `chiaro` = titolo e fatti dicono già tutto: niente agente pulito.
  // Il comando sta in vista solo dove nessuno lo dice a parole: né il titolo, né la riga che lo spiega (`conSpiega`).
  function comando({
    comando: cmd = '', cartella = '', relativi = null, tipo = '', motivo = '', avvertenza = '', digita = false, cancella = null,
    ingressi = [], fiducia: autori = [], esce = [], delicati = [], cestino = [], sito = '', installati = [], lanciati = [], clonati = [],
    admin = false, pezzo = '', ignotoForte = false, conSpiega = false, perimetro = null,
  } = {}) {
    const c = String(cmd || '').trim();
    // Un commento non è un comando: «rm "Tesi" # copia vecchia» non cancella «copia» né «vecchia».
    const pulita = misura('senzaCommenti', c, (f) => f(c, perimetro).trim());
    const solo = uno(pulita);
    const conCartella = (relativi === null ? usaPercorsiRelativi(pulita) : relativi) && cartella;
    const usciti = lista(esce);
    const nelCestino = lista(cestino);
    const chi = lista(autori);
    const sudo = admin ? 'Con i permessi di amministratore' : '';
    const fai = ({ fatti = [], esceDetto = false, chiaro = false, aperto = false, cosa = 'questo comando', ok = 'Esegui', annulla, titolo, ...r }) => {
      const coda = [
        avvertenza,
        ...(!esceDetto && usciti.length ? righeCitate(usciti.length === 1 ? 'Il file che esce' : 'I file che escono', usciti) : []),
        ...(nelCestino.length ? righeCitate(`Prima ${nelCestino.length === 1 ? 'va' : 'vanno'} nel cestino, perché il comando l${nelCestino.length === 1 ? 'o' : 'i'} sostituirebbe`, nelCestino) : []),
      ];
      const spiega = !chiaro && conSpiega;
      return {
        ...riquadro({ ...r, titolo: cuci(titolo), fatti: [...fatti, ...coda], ok, annulla, cosa, comando: c }),
        ...(aperto || (!chiaro && !spiega) ? { comandoAperto: true } : {}),
        ...(spiega ? { spiega: true } : {}),
        // La cartella è un fatto a parte: il suo nome lo sceglie chi l'ha fatta, e sta su una riga sola (#1317).
        ...(conCartella ? { cartella: t(`Nella cartella ${cartella}`) } : {}),
      };
    };

    const cancellati = cancella ? lista(cancella.voci).map((v) => v.nome) : [];
    const porte = lista(ingressi).filter((f) => f.percorso && !cancellati.includes(nomeDi(f.percorso)));
    const segreti = lista(delicati).length ? lista(delicati) : tipo === 'spedisceDelicato' ? usciti : [];
    const effetti = [
      ...(cancella ? [effettoCancella(cancella, solo)] : []),
      ...(porte.length ? [effettoIngresso(porte)] : []),
      ...(chi.length ? [effettoFiducia(chi)] : []),
      ...(segreti.length || tipo === 'spedisceDelicato' ? [effettoManda(segreti, sito)] : []),
    ];
    const f = TIPI_FISSI[tipo];
    // I permessi e «cosa parte all'avvio» si dicono da soli solo se non c'è un effetto col suo nome.
    if (f && !(effetti.length && /^(?:admin|ingresso)$/.test(tipo))) {
      effetti.push({ tipo, frase: [f.titolo[0], f.titolo[1], f.titolo[2].replace(/\?$/, '')], parole: f.parole, fatti: [f.fatto], ok: f.ok });
    }
    if (effetti.length) {
      const primo = cancella ? effetti[0] : effetti.find((e) => e.tipo === tipo) || effetti[0];
      const inFila = [primo, ...effetti.filter((e) => e !== primo)];
      const { frase, parole } = insieme(inFila);
      const unico = inFila.length === 1;
      const pacchetti = [['Scarica e lancia', lista(lanciati)], ['Installa', lista(installati)]].flatMap(([v, l]) => (l.length ? righeCitate(v, l) : []));
      return fai({
        titolo: [...frase, unico && primo.tipo === 'cancella' ? ' con un comando?' : '?'],
        fatti: [...inFila.flatMap((e) => e.fatti), ...pacchetti,tipo === 'admin' && unico && primo.tipo === 'admin' ? '' : sudo],
        parole, ok: unico ? primo.ok : 'Esegui', annulla: primo.annulla, cosa: unico ? primo.cosa : undefined,
        chiaro: unico && primo.chiaro === true, aperto: inFila.some((e) => e.aperto), esceDetto: segreti.length === 1 && usciti.length < 2,
      });
    }

    if (!digita && solo) {
      const nomi = lista(installati);
      const partono = lista(lanciati);
      const pacchetto = /^(?:noto|ignoto|notoLanciato|ignotoLanciato|opzioni)$/.test(tipo);
      if (pacchetto && nomi.length && !partono.length) {
        return fai({
          titolo: ['Installare ', { dato: nomi.length > 3 ? `${nomi.length} pacchetti` : nomi.join(', ') }, '?'],
          fatti: [motivo, ...(nomi.length > 3 ? righeCitate('', nomi) : []), `Si ${nomi.length > 1 ? 'tolgono disinstallandoli' : 'toglie disinstallandolo'}`],
          parole: 'installa', ok: 'Installa', annulla: 'Non installare', cosa: 'questa installazione', chiaro: tipo !== 'opzioni',
        });
      }
      // `npx cowsay` non installa niente da togliere: scarica e fa partire.
      if (pacchetto && partono.length === 1 && !nomi.length) {
        const p = daScrivere(partono[0]);
        return fai({ titolo: conDato('Eseguire il pacchetto «', partono[0], '»?', p), fatti: [motivo], parole: `esegui ${p}`, annulla: 'Non eseguire' });
      }
      const copiati = lista(clonati);
      if (tipo === 'clona' && copiati.length === 1) {
        return fai({ titolo: ['Copiare sul computer il progetto «', { dato: t(copiati[0], TETTO_NOME) }, '»?'], fatti: [motivo, 'Si toglie cancellando la sua cartella'], parole: 'copia', ok: 'Copia', annulla: 'Non copiare', cosa: 'questa copia', chiaro: true });
      }
    }
    const perche = pezzo ? `Non riconosco «${t(pezzo)}»${ignotoForte ? ': non so dire se si può disfare' : ''}` : motivo;
    if (!digita) return fai({ titolo: ['Eseguire questo ', { dato: 'comando' }, '?'], fatti: [perche, sudo], parole: 'esegui comando' });
    const programma = nomeDi((pulita.match(/"[^"]*"|'[^']*'|\S+/) || [''])[0].replace(/^["']|["']$/g, '')) || 'comando';
    const p = daScrivere(programma);
    return fai({ titolo: conDato('Eseguire «', programma, '»?', p), fatti: [perche, sudo], parole: `esegui ${p}` });
  }
  // Una domanda alla misura dei comandi, che nelle pagine non c'è: allora vale il comando com'è.
  function misura(nome, ripiego, chiedi) {
    const f = global.SN_CMD_CLASSIFY && global.SN_CMD_CLASSIFY[nome];
    return typeof f === 'function' ? chiedi(f) : ripiego;
  }

  // Un argomento che non comincia da una radice (/, ~, C:\, \\server, una variabile, un indirizzo) si legge nella
  // cartella di lavoro; un comando senza argomenti (ls, dir) lavora lì.
  const ASSOLUTO = /^(?:[/~]|[A-Za-z]:[\\/]|\\\\|\$|%|[a-z][a-z0-9+.-]*:\/\/|[\w.-]+@[\w.-]+:|[\w-]+=@?[/~])/i;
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
  // Le parole di questi programmi non sono file: la cartella di lavoro non cambia niente.
  const SENZA_FILE = new Set(['echo', 'printf', 'true', 'false', 'date', 'whoami', 'hostname', 'uname', 'uptime', 'id', 'sleep', 'clear', 'exit', 'export', 'set',
    'kill', 'killall', 'pkill', 'taskkill', 'ping', 'systemctl', 'launchctl', 'schtasks', 'reg', 'shutdown', 'write-output', 'write-host', 'get-date', 'ver']);
  const SPOSTA = new Set(['cd', 'chdir', 'pushd', 'set-location', 'sl']);
  const REDIREZIONE = /(?:\d|&)?(?:>>?|<)\s*("[^"]*"|'[^']*'|&\d|[^\s;&|<>()]+)/g;
  const NESSUN_FILE = /^(?:&\d|\/dev\/null|nul|\$null)$/i;
  const nudo = (p) => p.replace(/^["']|["']$/g, '');
  function usaPercorsiRelativi(cmd) {
    for (const pezzo of String(cmd || '').split(/&&|\|\||[;|\n]/)) {
      const versi = [...pezzo.matchAll(REDIREZIONE)].map((m) => nudo(m[1])).filter((p) => !NESSUN_FILE.test(p));
      if (versi.some((p) => !ASSOLUTO.test(p))) return true;
      let parole = (pezzo.replace(REDIREZIONE, ' ').match(/"[^"]*"|'[^']*'|\S+/g) || []).map(nudo);
      if (misura('daAmministratore', false, (f) => f(nomeDi(parole[0]).replace(/\.exe$/i, '')))) { parole = parole.slice(1); while (/^-/.test(parole[0] || '')) parole = parole.slice(1); }
      if (!parole.length) continue;
      const prog = nomeDi(parole[0]).replace(/\.exe$/i, '').toLowerCase();
      if (SENZA_FILE.has(prog)) continue;
      const argomenti = parole.slice(1).filter((p) => p && !/^-/.test(p) && !/^\/[a-z?]$/i.test(p));
      // Spostato altrove, quello che segue si legge nella cartella nuova.
      if (SPOSTA.has(prog) && argomenti.length && argomenti.every((p) => ASSOLUTO.test(p))) return false;
      if (!argomenti.length) { if (prog === 'crontab') continue; return true; }
      if (argomenti.some((p) => !ASSOLUTO.test(p))) return true;
      if (scriveNellaCartella(parole)) return true;
    }
    return false;
  }

  // Una domanda che non ha un modello suo (un cambio rimesso com'era, un gesto altrove): titolo, fatti e parole fissi.
  function generico({ titolo, dato, dopo = '?', fatti = [], testo = '', parole, ok, annulla = 'Annulla', cosa = 'questo cambio' }) {
    return riquadro({ titolo: [titolo, { dato }, dopo], fatti, testo, parole, ok, annulla, cosa });
  }

  // Un'azione senza un modello suo: il riquadro nasce dalla sua descrizione a pezzi (parole di Filo, e fra «» quello che
  // non lo è), così nessuna conferma torna a dire «Filo chiede conferma» e «OK». La prima frase fa il titolo e il bottone.
  const TETTO_CITATO = 80;
  // Senza «» solo un indirizzo o un sito: qualunque altra parola altrui, nuda, si leggerebbe come di Filo.
  const INDIRIZZO = /^(?:https?:\/\/)?(?:[\p{L}\d-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#]\S*)?$/iu;
  const citato = (s, nuda) => (nuda && INDIRIZZO.test(s) ? s :`«${s.replace(/«/g, '‹').replace(/»/g, '›')}»`);
  // `pezzi`: la voce che mescola parole di Filo e nomi altrui («a» → «b»); citata intera, le parole di Filo parrebbero del nome.
  const vociCitate = (p) => p.elenco.map((x, i) => (p.pezzi && Array.isArray(p.pezzi[i]) ? inRiga(p.pezzi[i]) : citato(String(x), false)));
  // Una frase a pezzi in una riga sola, con la stessa regola: il testo altrui resta fra «».
  const inRiga = (parti) => (Array.isArray(parti) ? parti : [parti])
    .map((p) => (p && typeof p === 'object' ? (Array.isArray(p.elenco) ? vociCitate(p).join(', ') : citato(String(p.citazione ?? ''), p.nuda === true)) : String(p ?? ''))).join('');
  function righeDaParti(parti) {
    const righe = [''];
    const testi = [];
    const attacca_ = (s) => { righe[righe.length - 1] += s; };
    for (const p of Array.isArray(parti) ? parti : []) {
      if (typeof p === 'string') {
        const [prima, ...altre] = p.split('\n');
        attacca_(prima);
        righe.push(...altre);
      } else if (p && Array.isArray(p.elenco)) {
        righe.push(...vociCitate(p), '');
      } else if (p && p.citazione != null) {
        const s = String(p.citazione).trim();
        if (s.length <= TETTO_CITATO && !/[\r\n]/.test(s)) { attacca_(citato(s, p.nuda === true)); continue; }
        // Un testo lungo si legge intero, coi suoi a capo; la sua etichetta («Testo:») va con lui, se non è il titolo.
        const ultima = righe[righe.length - 1].trim() || String(righe[righe.length - 2] || '').trim();
        if (righe.length > 1 && /:$/.test(ultima) && righe.findIndex((r) => r.trim()) !== righe.lastIndexOf(ultima)) {
          while (righe.length && !righe[righe.length - 1].trim()) righe.pop();
          righe.pop();
          testi.push({ etichetta: ultima, testo: s });
          righe.push('');
        } else testi.push({ testo: s });
      }
    }
    const out = [];
    for (const r of righe.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean)) {
      // «Titolo:» a capo «x» è una riga sola.
      if (out.length > 1 && /^[^«]{1,40}:$/.test(out[out.length - 1]) && r.startsWith('«')) out[out.length - 1] += ` ${r}`;
      else out.push(r);
    }
    return { righe: out, testi };
  }
  // Dove finisce la prima frase, senza guardare dentro le citazioni.
  function fineFrase(s) {
    let dentro = 0;
    for (let i = 0; i < s.length; i++) {
      if (s[i] === '«') dentro += 1;
      else if (s[i] === '»') dentro -= 1;
      else if (!dentro && /[.:?]/.test(s[i]) && (i === s.length - 1 || /\s/.test(s[i + 1]))) return i;
    }
    return s.length;
  }
  const VERBI = Object.freeze({
    fare: 'fai', far: 'fai', tenere: 'tieni', andare: 'vai', dare: 'dai', dire: 'di\'', stare: 'stai', aprire: 'apri', riaprire: 'riapri', coprire: 'copri',
    sentire: 'senti', seguire: 'segui', partire: 'parti', uscire: 'esci', tradurre: 'traduci', permettere: 'permetti',
  });
  // Dall'infinito che apre la descrizione al bottone che dice cosa succede: «Spostare …» → «sposta»; '' se non è un infinito.
  function imperativo(parola) {
    const w = String(parola || '').toLowerCase();
    if (Object.prototype.hasOwnProperty.call(VERBI, w)) return VERBI[w];
    if (/arti$/.test(w)) return w.replace(/arti$/, 'ami');
    if (/are$/.test(w)) return w.replace(/re$/, '');
    if (/ere$/.test(w)) return w.replace(/ere$/, 'i').replace(/ii$/, 'i');
    if (/ire$/.test(w)) return w.replace(/re$/, 'sci');
    return '';
  }
  // `perche` = la frase di Filo su cosa fa chiedere stavolta (il perimetro, un indirizzo che nessuno ha scritto).
  function daParti(parti, { perche = '', cosa = 'questa azione' } = {}) {
    const { righe, testi } = righeDaParti(parti);
    // «impostare: Tema → Scuro» si dice «Impostare tema su Scuro?»: coi due punti il titolo resterebbe «Impostare?».
    const prima = String(righe[0] || '').replace(/^Filo (?:vuole|sta per)\s+/i, '')
      .replace(/^impostare: (.)(\S*)/i, (_, a, b) => `Impostare ${/^\p{Lu}/u.test(b) ? a : a.toLowerCase()}${b}`)
      .replace(/^(Impostare .*?)\s*→\s*/, (_, a) => `${a} su `).replace(/ su $/, '');
    const fine = fineFrase(prima);
    const frase = maiuscola(prima.slice(0, fine).trim());
    const verbo = imperativo((frase.match(/^\p{L}+/u) || [''])[0]);
    const domanda = prima[fine] === '?';
    const resto = verbo || domanda ? prima.slice(fine + 1).trim() : prima;
    const fatti = [resto.startsWith('«') ? resto : maiuscola(resto), ...righe.slice(1), t(perche) ? maiuscola(t(perche)) : ''];
    if (!frase || !(verbo || domanda)) return riquadro({ titolo: ['Procedere?'], fatti, testi, parole: 'procedi', ok: 'Procedi', cosa });
    const p = parolaDistintiva(frase.replace(/^\p{L}+\s*/u, ''));
    return riquadro({ titolo: cuci(conDato('', frase, '?', p)), fatti, testi, parole: `${verbo || 'procedi:'} ${p}`, ok: maiuscola(verbo) || 'Procedi', cosa });
  }

  // La forma che attraversa i canali (vista sopra la scheda, messaggi): solo i campi noti, niente markup, tagli dichiarati.
  function pulito(r) {
    if (!r || typeof r !== 'object' || !Array.isArray(r.titolo)) return null;
    // I pezzi del titolo tengono gli spazi ai bordi: «Deck - » e «Imoti» si toccano.
    const pezzo = (x) => taglia(String(x).replace(/\s+/g, ' '), 2 * TETTO_NOME);
    const titolo = r.titolo.map((x) => (typeof x === 'string' ? pezzo(x) : x && typeof x === 'object' && x.dato != null ? { dato: t(x.dato, TETTO_NOME) } : null))
      .filter((x) => (typeof x === 'string' ? x : x && x.dato));
    if (!titolo.length) return null;
    const fatti = (Array.isArray(r.fatti) ? r.fatti : []).map((f) => t(f)).filter(Boolean);
    const out = {
      titolo,
      fatti: fatti.length > TETTO_FATTI ? [...fatti.slice(0, TETTO_FATTI - 1), `E altre ${fatti.length - TETTO_FATTI + 1} righe`] : fatti,
      letture: (Array.isArray(r.letture) ? r.letture : []).slice(0, TETTO_LETTURE).map((f) => t(f, TETTO_NOME)).filter(Boolean),
      parole: t(r.parole),
      ok: t(r.ok, 80) || 'OK',
      annulla: t(r.annulla, 80) || 'Annulla',
      cosa: t(r.cosa, 80) || 'questa azione',
      forte: r.forte === true,
    };
    if (String(r.testo || '').trim()) out.testo = lungo(r.testo);
    const blocchi = testiPuliti(r.testi);
    if (blocchi.length) out.testi = blocchi;
    if (r.comando) {
      out.comando = lungo(r.comando);
      if (r.comandoAperto === true) out.comandoAperto = true;
      if (r.spiega === true) out.spiega = true;
    }
    if (t(r.cartella)) out.cartella = t(r.cartella);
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
.sn-confirm-riprova { all: unset; align-self: flex-start; font-size: 12px; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.sn-confirm-riprova:hover, .sn-confirm-riprova:focus-visible { color: var(--sn-accent, #c45a3b); }
.sn-confirm-spiega { min-height: 5.6em; display: flex; flex-direction: column; justify-content: center; }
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
/* Il filo segna dove finiscono le parole di Filo (#592.7): neutro, perché tinta è solo la striscia delle letture. */
.sn-confirm-testo { border-left: 3px solid color-mix(in srgb, var(--sn-fg, #1a1918) 45%, transparent); }
.sn-confirm-testo-etichetta { margin-top: 10px; }
.sn-confirm-testo-etichetta + .sn-confirm-testo { margin-top: 4px; }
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
    for (const x of [...(r.testo ? [{ testo: r.testo }] : []), ...(r.testi || [])]) {
      if (x.etichetta) corpo.appendChild(riga('sn-confirm-testo-etichetta', x.etichetta));
      corpo.appendChild(riga('sn-confirm-testo', x.testo));
    }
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
    el.textContent = '';
    el.classList.add('sn-attende');
    el.setAttribute('aria-label', 'Cerco cosa fa questo comando');
    let r = null;
    try { r = await global.chrome.runtime.sendMessage({ type: global.SN_MSG.MSG.COMANDO_SPIEGA, comando }); } catch (_) {}
    const fa = r && r.ok ? t(r.fa) : '';
    const tocca = fa ? t(r.tocca) : '';
    const punto = (s) => (/[.!?…]$/.test(s) ? s : `${s}.`);
    const s = global.document.createElement('span');
    // Senza la spiegazione resta il comando: lo stesso posto, già riservato, così il clic non cambia bersaglio.
    s.textContent = fa ? `Cosa fa: ${punto(fa)}${tocca ? ` Tocca: ${punto(tocca)}` : ''}` : `Non sono riuscito a spiegarlo. Il comando: ${String(comando || '').replace(/\s+/g, ' ').trim()}`;
    interoSeTagliato(s);
    el.classList.remove('sn-attende');
    el.removeAttribute('aria-label');
    el.appendChild(s);
    if (fa) return;
    const b = global.document.createElement('button');
    b.type = 'button';
    b.className = 'sn-confirm-riprova';
    b.textContent = 'Riprova';
    b.addEventListener('click', () => { riempiSpiega(el, comando); });
    el.appendChild(b);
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
    riquadro, file, conversazione, righeMemoria, memoria, archivio, pagine, riordino, livello, ESEMPI_LIVELLO,
    RISCHI_SEGRETO, segreto, comando, usaPercorsiRelativi, daScrivere, conDato, generico, inRiga, daParti, pulito,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
