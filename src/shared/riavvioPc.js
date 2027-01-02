// Il riavvio che un aggiornamento di Windows aspetta (#4308): quando Filo lo può fare da solo, quando lo dice, e le frasi.
// Logica pura: cosa c'è sul computer lo legge src/main/services/riavvioPc/. Decide il codice e non un modello perché un
// errore qui fa perdere il lavoro dell'utente. Prove: tests/unit/riavvioPcGiro.test.mjs.
(function (global) {
  'use strict';

  const diPartenza = () => global.SN_CONST.DEFAULT_SETTINGS.riavvioPc;
  // Sotto i 5 minuti chi legge una pagina lunga sembra già andato via.
  const LIMITI = Object.freeze({ minuti: [5, 720] });
  const MINUTO = 60 * 1000;
  const ORA = 60 * MINUTO;
  const GIORNO = 24 * ORA;
  // I programmi senza finestra devono stare quieti per un po', non solo nell'istante in cui si guarda.
  const QUIETE_MS = 3 * MINUTO;
  const SVEGLIA_MS = 2 * ORA;
  // Con la password Filo resta chiuso finché l'utente non entra: la sveglia di domattina non suonerebbe.
  const SVEGLIA_CON_PASSWORD_MS = 12 * ORA;
  // Una condizione che di solito passa (la batteria, una sveglia) tenuta per un giorno intero non sta passando.
  const TROPPA_ATTESA_MS = GIORNO;
  const PRESENTE_S = 60;
  const AVVISO_ORA_MS = ORA;
  // Oltre, l'utente non si aspetta più un riavvio: si richiede.
  const ATTESA_RISPOSTA_MS = 10 * MINUTO;
  const CONTO_S = 60;

  function normalizza(v) {
    const s = v && typeof v === 'object' ? v : {};
    const [min, max] = LIMITI.minuti;
    const m = Math.round(Number(s.minuti));
    const d = diPartenza();
    const siNo = (k) => (typeof s[k] === 'boolean' ? s[k] : d[k]);
    return { acceso: siNo('acceso'), soloAvviso: siNo('soloAvviso'), minuti: Number.isFinite(m) && m >= min && m <= max ? m : d.minuti };
  }

  // Ogni cosa che ferma il riavvio automatico. `passa`: di solito finisce da sé, e non vale una carta.
  const MOTIVI = {
    illeggibile: { passa: true, perche: 'non riesco a leggere bene cosa sta facendo il computer' },
    installa: { passa: true, perche: 'Windows sta ancora installando' },
    finestre: { passa: false, perche: 'ci sono programmi aperti' },
    copia: { passa: true, perche: 'c’è una copia di file in corso' },
    utenti: { passa: false, perche: 'un’altra persona ha lasciato aperto il suo account di Windows' },
    stampa: { passa: true, perche: 'c’è una stampa in corso' },
    suona: { passa: true, perche: 'qualcosa sta suonando' },
    ascolta: { passa: true, perche: 'un programma sta usando il microfono o la videocamera' },
    filo: { passa: true, perche: 'Filo sta facendo un lavoro' },
    incognito: { passa: false, perche: 'c’è una finestra in incognito, che non tornerebbe' },
    testi: { passa: false, perche: 'in Filo c’è qualcosa che non tornerebbe' },
    lavora: { passa: true, perche: 'un programma vicino all’orologio sta lavorando' },
    sveglia: { passa: true, perche: 'c’è una sveglia o un timer che dopo il riavvio potrebbe non suonare' },
    batteria: { passa: true, perche: 'il computer non è alla corrente' },
    bios: { passa: false, perche: 'il riavvio aggiorna il BIOS, e quello lo decidi tu' },
    ripetuto: { passa: false, perche: 'l’ho già riavviato per questo aggiornamento' },
    rimandato: { passa: true, perche: 'mi hai detto di aspettare' },
    solo_avviso: { passa: false, perche: 'nelle Preferenze hai scelto che te lo dica soltanto' },
    usato: { passa: true, perche: 'stai usando il computer' },
    // Solo raccontando un'ora passata.
    dormiva: { passa: true, perche: 'il PC era addormentato o Filo era chiuso' },
    windows: { passa: true, perche: 'Windows non ha fatto partire il riavvio' },
    salvataggio: { passa: true, perche: 'non riesco a salvare le tue schede' },
  };

  const noto = (v) => v !== null && v !== undefined;
  /**
   * I motivi per cui adesso Filo non riavvia da solo; vuoto = può. Un dato che manca vale «no»: nel dubbio non si riavvia.
   * `f`: i fatti letti da services/riavvioPc; `ora` in millisecondi.
   */
  function motivi(f, cfg, ora = Date.now()) {
    const c = normalizza(cfg);
    const out = [];
    const se = (k, v) => { if (v) out.push(k); };
    const DATI = ['finestre', 'copia', 'utenti', 'stampa', 'suona', 'ascolta', 'corrente', 'installa', 'fermoS'];
    se('illeggibile', DATI.some((k) => !noto(f[k])));
    se('installa', f.installa);
    se('finestre', f.finestre && f.finestre.length);
    for (const k of ['copia', 'utenti', 'stampa', 'suona', 'ascolta', 'filo', 'incognito', 'testi', 'bios']) se(k, f[k]);
    se('lavora', !noto(f.quietoDa) || ora - f.quietoDa < QUIETE_MS);
    se('sveglia', noto(f.sveglia) && f.sveglia - ora < (f.password === false ? SVEGLIA_MS : SVEGLIA_CON_PASSWORD_MS));
    se('batteria', f.corrente === false);
    se('ripetuto', f.ripetuto);
    se('rimandato', f.nonPrimaDi > ora);
    se('solo_avviso', c.soloAvviso);
    se('usato', noto(f.fermoS) && f.fermoS < c.minuti * 60);
    return out;
  }

  // Manca solo il tempo: il computer resta sveglio fino ai minuti scelti, o la sospensione arriverebbe prima. Oltre no: un
  // programma che lavora sempre lo terrebbe acceso ogni notte. `aOra`: l'utente ha detto un'ora, e si aspetta anche quella.
  const mancaSoloTempo = (m, aOra = false) => {
    const tempo = aOra ? ['usato', 'rimandato'] : ['usato'];
    return m.some((k) => tempo.includes(k)) && m.every((k) => tempo.includes(k) || k === 'lavora');
  };

  // Cosa succede dopo «Più tardi». Con questi motivi non riavvia mai da solo: prometterlo sarebbe falso.
  const MAI = ['bios', 'ripetuto', 'solo_avviso'];
  const dopoPiuTardi = (m, cfg) => (!normalizza(cfg).acceso ? 'Per ora lo tolgo da qui' : m.some((k) => MAI.includes(k)) ? 'Te lo ridico domani' : 'Lo faccio io quando i programmi sono chiusi e non usi il PC');

  const giornoDi = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
  function domani(ms) { const d = new Date(ms); d.setDate(d.getDate() + 1); d.setHours(0, 0, 0, 0); return d.getTime(); }
  // Fin quando vale un riavvio annullato: le 8 del mattino dopo. Prima delle 5 la notte è ancora quella di ieri.
  function finoADomani(ms) { const d = new Date(ms); if (d.getHours() >= 5) d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.getTime(); }
  // Un promemoria dopo l'ora di Windows non servirebbe: torna un'ora prima, o a metà del tempo che resta.
  function oraDelPromemoria(quando, scade, ora = Date.now()) {
    return noto(scade) && scade > ora && quando >= scade ? Math.max(scade - AVVISO_ORA_MS, ora + (scade - ora) / 2) : quando;
  }

  /**
   * Va detto adesso con la carta? '' no, 'carta' la volta al giorno, 'ora' l'ora fissata da Windows (che non aspetta il
   * giorno dopo: lì si perde lavoro). `detti`: { giorno, scade, vicino, rimandaA } di ciò che è già stato detto. `f.saltato`:
   * un riavvio chiesto a un'ora non è partito, e si dice anche se nessun aggiornamento aspetta. Un promemoria l'ha chiesto
   * l'utente: vale anche a funzione spenta.
   */
  function daDire(f, m, cfg, detti = {}, ora = Date.now()) {
    const c = normalizza(cfg);
    if (!f.aspetta) return f.saltato && f.fermoS < PRESENTE_S && detti.giorno !== giornoDi(ora) ? 'carta' : '';
    if (noto(f.scade) && f.scade > ora) {
      if (detti.scade !== f.scade) return 'ora';
      if (f.scade - ora <= AVVISO_ORA_MS && detti.vicino !== f.scade) return 'ora';
    }
    if (!(f.fermoS < PRESENTE_S)) return '';
    if (detti.rimandaA) return ora >= detti.rimandaA ? 'carta' : '';
    if (!(c.acceso || f.saltato) || detti.giorno === giornoDi(ora)) return '';
    return f.saltato || m.some((k) => !MOTIVI[k].passa) || ora - (f.aspettaDa || ora) > TROPPA_ATTESA_MS ? 'carta' : '';
  }

  // ── Chi lavora ─────────────────────────────────────────────────────────────
  // Soglie fra due letture: un programma che ascolta la rete e basta sta sotto, uno che copia o converte sta sopra.
  const CPU_LAVORA = 0.15;            // parte di un processore
  const BYTE_LAVORA = 200 * 1024;     // letti e scritti al secondo da un processo
  const RETE_LAVORA = 50 * 1024;      // al secondo, tutto il computer: una sincronizzazione lenta usa quasi solo la rete
  /** I processi che lavorano fra due letture { ora, rete, processi: [{ p, a, c, b }] }. null se non si possono confrontare. */
  function alLavoro(prima, dopo) {
    if (!prima || !dopo || !Array.isArray(prima.processi) || !Array.isArray(dopo.processi)) return null;
    const s = (dopo.ora - prima.ora) / 1000;
    if (!(s >= 2)) return null;
    const vecchi = new Map(prima.processi.map((x) => [`${x.p}:${x.a}`, x]));
    const processi = dopo.processi.filter((x) => {
      // Nato fra le due letture: conta ciò che ha fatto da allora.
      const v = vecchi.get(`${x.p}:${x.a}`) || { c: 0, b: 0 };
      return (x.c - v.c) / s > CPU_LAVORA || (x.b - v.b) / s > BYTE_LAVORA;
    }).map((x) => x.p);
    const rete = noto(prima.rete) && noto(dopo.rete) ? (dopo.rete - prima.rete) / s > RETE_LAVORA : true;
    return { processi, rete, quieto: !processi.length && !rete };
  }

  // ── Sveglie ────────────────────────────────────────────────────────────────
  // In pausa un timer non suona finché l'utente non lo riprende. `ora` può essere più avanti di adesso: una sveglia che si
  // ripete e prima di allora suona già conta per la volta dopo.
  function prossimaSveglia(timers, ora = Date.now()) {
    const M = global.SN_FILO_MEMORY;
    const quando = (Array.isArray(timers) ? timers : []).filter((t) => t && !t.paused)
      .map((t) => { const x = Date.parse(t.endsAt); return x > ora || !(M && M.isRecurring(t)) ? x : M.nextAlarmOccurrence(t, ora); }).filter((x) => x > ora);
    return quando.length ? Math.min(...quando) : null;
  }

  // ── Documenti ──────────────────────────────────────────────────────────────
  const piatto = (t) => String(t || '').normalize('NFC').toLowerCase().trim();
  const nomeFile = (p) => String(p || '').split(/[\\/]/).pop();
  const senzaEst = (n) => n.replace(/\.[^.\\/]{1,8}$/, '');
  // Uno script aperto per leggerlo, riaperto, potrebbe partire: dal doppio clic di Windows o da un interprete.
  const siRiapre = (p) => !global.SN_ESEGUIBILI.eEseguibile(nomeFile(p));
  // I documenti di Office si aprono col loro programma, e solo i suoi con lui: «Conti - Excel» non è Conti.pdf.
  const DI_OFFICE = { excel: /^(xl\w+|csv|ods)$/, winword: /^(do[ct]\w?|rtf|odt)$/, powerpnt: /^(pp\w+|pot\w?|odp)$/ };
  const estensione = (p) => piatto(nomeFile(p)).split('.').pop();
  function suoDi(exe, p) {
    const sue = DI_OFFICE[senzaEst(piatto(nomeFile(exe)))];
    return sue ? sue.test(estensione(p)) : !Object.values(DI_OFFICE).some((x) => x.test(estensione(p)));
  }
  /**
   * Il file aperto in una finestra di `exe`, dal suo titolo («*Conti.xlsx - Excel») e dai documenti recenti di Windows (i
   * più nuovi prima). '' se non si riconosce: il programma torna senza documento, e l'elenco lo dice.
   */
  function documentoDi(titolo, recenti, exe = '') {
    const pezzi = String(titolo || '').split(/\s+[-–—|]\s+/).map((x) => piatto(x).replace(/^[*●•]\s*|\s*[*●•]$/g, '')).filter(Boolean);
    const interi = piatto(titolo).replace(/^[*●•]\s*/, '');
    const noti = (Array.isArray(recenti) ? recenti : []).map((p) => ({ p, n: piatto(nomeFile(p)) })).filter(({ p, n }) => /.\.[^.]{1,8}$/.test(n) && siRiapre(p));
    // Un nome con « - » dentro non sta in un pezzo solo.
    const intero = noti.find(({ n }) => pezzi.includes(n) || interi.startsWith(`${n} - `));
    if (intero) return intero.p;
    // Windows di partenza nasconde le estensioni: dal solo nome si sceglie fra i tipi di quel programma, e nel dubbio niente.
    const omonimi = noti.filter(({ p, n }) => senzaEst(n).length > 2 && pezzi[0] === senzaEst(n) && pezzi.length > 1 && suoDi(exe, p));
    return new Set(omonimi.map(({ p }) => estensione(p))).size === 1 ? omonimi[0].p : '';
  }

  const chiaveDi = (w) => piatto(w.app || w.exe || w.nome || w.titolo);
  // Dalle finestre ai programmi: uno per eseguibile, coi suoi documenti. `senza`: le finestre che tornano vuote.
  function programmi(finestre, recenti, alLavoroPid = []) {
    const per = new Map();
    for (const w of Array.isArray(finestre) ? finestre : []) {
      const chiave = chiaveDi(w);
      const g = per.get(chiave) || { chiave, nome: w.nome || w.titolo || 'Programma', exe: w.exe || '', app: w.app || '', finestre: [], pid: [], documenti: [], titoli: [], lavora: false };
      g.finestre.push(w.h);
      g.pid.push(w.p);
      if (w.titolo) g.titoli.push(w.titolo);
      const d = documentoDi(w.titolo, recenti, w.exe);
      if (d && !g.documenti.includes(d)) g.documenti.push(d);
      if (alLavoroPid.includes(w.p)) g.lavora = true;
      per.set(chiave, g);
    }
    return [...per.values()].map((g) => ({ ...g, senza: g.finestre.length - g.documenti.length }))
      .sort((a, b) => Number(b.lavora) - Number(a.lavora) || a.nome.localeCompare(b.nome, 'it'));
  }
  // Il titolo di una finestra in incognito non si mostra e non si salva. Chrome nel titolo non sempre lo dice.
  const IN_INCOGNITO = /\((?:in )?incognito\)\s*$|[[(\s]InPrivate[\])\s]|\(private\)\s*$|^(?:nuova scheda in incognito|new incognito tab)\b/i;
  /** Un browser che riapre da sé le finestre di prima: quelle in incognito no. */
  function comeBrowser(g) {
    const titoli = g.titoli.filter((t) => !IN_INCOGNITO.test(t));
    return { ...g, browser: true, senza: 0, titoli, incognito: g.titoli.length - titoli.length };
  }
  /** «Conti.xlsx e 1 senza documento»: cosa torna di un programma. */
  function codaDi(g) {
    if (g.incognito) return g.incognito > 1 ? `${g.incognito} finestre in incognito non tornano` : 'la finestra in incognito non torna';
    if (g.browser && !g.documenti.length) return 'l’incognito non torna';
    if (!g.documenti.length) return g.senza ? 'senza documento' : '';
    return g.documenti.map(nomeFile).join(', ') + (g.senza ? ` e ${g.senza} senza documento` : '');
  }
  /**
   * I documenti salvati mentre i programmi si chiudevano. `viste`: le finestre di quei momenti; `recenti`: i documenti
   * recenti di adesso, `nuovi` quelli che prima non c'erano. Un nuovo che nessun titolo nomina è di chi ha chiesto di
   * salvare, se è uno solo.
   */
  function conSalvati(lista, viste, recenti, nuovi) {
    const perTitolo = new Map(programmi(viste, recenti).map((g) => [g.chiave, g.documenti]));
    const chiesto = new Set(viste.filter((w) => w.chiede).map(chiaveDi));
    const presi = new Set([...perTitolo.values()].flat());
    const orfani = nuovi.filter((d) => !presi.has(d) && siRiapre(d));
    const suoi = lista.filter((g) => g.senza > 0 && chiesto.has(g.chiave));
    return lista.map((g) => {
      const di = [...(perTitolo.get(g.chiave) || []), ...(suoi.length === 1 && suoi[0] === g ? orfani : [])].filter((d) => !g.documenti.includes(d)).slice(0, Math.max(0, g.senza));
      return di.length ? { ...g, documenti: [...g.documenti, ...di], senza: g.senza - di.length } : g;
    });
  }
  /** Cosa di `g` non è aperto adesso: lui intero, solo i suoi documenti, o null. */
  function daRiaprire(g, finestre) {
    const qui = programmi(finestre, g.documenti).find((x) => x.chiave === g.chiave);
    if (!qui) return g;
    const mancano = g.documenti.filter((d) => !qui.documenti.includes(d));
    return mancano.length ? { ...g, documenti: mancano } : null;
  }

  // ── Frasi ──────────────────────────────────────────────────────────────────
  const due = (n) => String(n).padStart(2, '0');
  const oraDi = (ms) => { const d = new Date(ms); return `${due(d.getHours())}:${due(d.getMinutes())}`; };
  function quandoDetto(ms, ora = Date.now()) {
    const g = giornoDi(ms);
    if (g === giornoDi(ora)) return `alle ${oraDi(ms)}`;
    if (g === giornoDi(domani(ora))) return `domani alle ${oraDi(ms)}`;
    const d = new Date(ms);
    return `il ${d.getDate()}/${d.getMonth() + 1} alle ${oraDi(ms)}`;
  }
  const finoA = (ms, ora = Date.now()) => `fino a ${quandoDetto(ms, ora)}`.replace('fino a alle', 'fino alle').replace('fino a il', 'fino al');
  function inFila(nomi, max = 4) {
    const l = (nomi || []).filter(Boolean);
    if (l.length > max) return `${l.slice(0, max).join(', ')} e altri ${l.length - max}`;
    return l.length > 1 ? `${l.slice(0, -1).join(', ')} e ${l[l.length - 1]}` : l[0] || '';
  }
  // `nomi`: i programmi aperti. `perse`: le voci di Filo dietro a «filo» e «testi», { passa, frase }. Ciò che l'utente può
  // cambiare viene prima di ciò che passa da sé. `sveglia`: quando suona quella che ferma.
  function perche(m, nomi = [], perse = [], sveglia = null, ora = Date.now()) {
    const ordine = [...m].sort((a, b) => Number(MOTIVI[a].passa) - Number(MOTIVI[b].passa));
    const sue = (k) => (k === 'filo' || k === 'testi' ? [...new Set(perse.filter((p) => p.passa === MOTIVI[k].passa).map((p) => p.frase))] : []);
    return ordine.flatMap((k) => {
      if (k === 'finestre' && nomi.length) return `${nomi.length > 1 ? 'sono aperti' : 'è aperto'} ${inFila(nomi)}`;
      if (k === 'sveglia' && sveglia) return `c’è una sveglia o un timer ${quandoDetto(sveglia, ora)}, che dopo il riavvio potrebbe non suonare`;
      return sue(k).length ? sue(k) : MOTIVI[k].perche;
    });
  }
  // Le stesse frasi raccontate dopo. Cambia solo il primo verbo: ciò che viene dopo può essere il nome di un programma.
  const IERI = [['c’è', 'c’era'], ["c'è", 'c’era'], ['ci sono', 'c’erano'], ['sono aperti', 'erano aperti'], ['è aperto', 'era aperto'], ['stai', 'stavi'], ['sta', 'stava'], ['sto', 'stavo'], ['non è', 'non era'], ['non riesco', 'non riuscivo'], ['gira', 'girava']];
  function alPassato(frase) {
    const trovati = IERI.map(([a, b]) => ({ a, b, i: ` ${frase} `.indexOf(` ${a} `) })).filter((x) => x.i >= 0).sort((x, y) => x.i - y.i);
    return trovati.length ? frase.slice(0, trovati[0].i) + trovati[0].b + frase.slice(trovati[0].i + trovati[0].a.length) : frase;
  }
  /** Un riavvio chiesto a un'ora che non è partito: { quando, motivi, aperti, perse, sveglia }. */
  const percheSaltato = (s, ora = Date.now()) => inFila(perche(s.motivi, s.aperti, s.perse, s.sveglia, ora).map(alPassato));
  const testoSaltato = (s, ora = Date.now()) => { const q = quandoDetto(s.quando, ora); return `${q[0].toUpperCase()}${q.slice(1)} non ho riavviato: ${percheSaltato(s, ora)}.`; };
  const TITOLO = 'Windows vuole riavviarsi per finire un aggiornamento';
  const titoloCarta = (scade, ora = Date.now()) => (noto(scade) && scade > ora ? `Windows si riavvia ${quandoDetto(scade, ora)}` : TITOLO);

  // La riga dopo il riavvio. «È tutto come prima» solo dopo aver controllato. `meno`: i browser tornati con meno finestre di
  // prima, { nome, tornate, prima, incognito }.
  function testoFatto({ quando, fallito = false, aggiornamento = true, mancano = [], meno = [], controllato = false }, ora = Date.now()) {
    const inizio = `Il PC si è riavviato ${quandoDetto(quando, ora)}${aggiornamento ? ' per un aggiornamento di Windows' : ''}.`;
    return [
      inizio, fallito ? 'L’aggiornamento però non è riuscito.' : '', mancano.length ? `Non ho potuto riaprire ${inFila(mancano)}.` : '',
      ...meno.map((b) => `${b.nome} è tornato con ${b.tornate} finestr${b.tornate > 1 ? 'e' : 'a'} su ${b.prima}${b.incognito ? ': quelle in incognito non tornano' : ''}.`),
      controllato && !fallito && !mancano.length && !meno.length ? 'È tutto come prima.' : '',
    ].filter(Boolean).join(' ');
  }

  global.SN_RIAVVIO_PC = {
    LIMITI, MOTIVI, CONTO_S, ATTESA_RISPOSTA_MS, AVVISO_ORA_MS, TITOLO,
    normalizza, motivi, mancaSoloTempo, dopoPiuTardi, daDire, alLavoro, prossimaSveglia, documentoDi, siRiapre, programmi, comeBrowser, codaDi, conSalvati, daRiaprire, nomeFile,
    giornoDi, domani, finoADomani, oraDelPromemoria, oraDi, quandoDetto, finoA, inFila, perche, percheSaltato, testoSaltato, titoloCarta, testoFatto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
