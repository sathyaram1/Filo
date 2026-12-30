// Le regole del correttore senza DOM (#1446): i candidati che il codice trova da sé (anche i segnaposti, #1448), il pezzo
// nuovo da far giudicare al modello, la sua risposta riga per riga e il segno ritrovato nel testo di adesso. Il disegno,
// i tempi e le chiamate stanno in spellcheck.js. Prove: tests/unit/correttoreRegole.test.mjs, correttoreSegnaposti.test.mjs.

(function (global) {
  'use strict';

  const t = (k, ...a) => (global.SN_I18N ? global.SN_I18N.t(k, ...a) : k);

  // Un pezzo da giudicare ha lettere o cifre: «alle 18» → «alle 19» è un cambio vero, uno spazio o una virgola no.
  const CONTENUTO = /[\p{L}\p{M}\p{N}]/u;
  const DI_PAROLA = /[\p{L}\p{M}\p{N}'’-]/u;
  const diParola = (c) => !!c && DI_PAROLA.test(c);
  const conContenuto = (s) => CONTENUTO.test(String(s || ''));

  // Le parole come le conta il dizionario: lettere, con apostrofi e trattini dentro («l'America», «e-mail», «po'»).
  const PAROLA = /[\p{L}\p{M}]+(?:['’-][\p{L}\p{M}]+)*['’]?/gu;
  // Il pezzo che il controllo rapido giudica in una volta: un documento incollato si giudica a tratti, uno per controllo.
  const REGIONE_MAX = 6000;
  // Il controllo ragionato rilegge il campo intero fino a qui; oltre, l'ultima parte (#1580, D3).
  const TESTO_INTERO_MAX = 12000;
  const MOTIVO_MAX = 160;
  // Il segno sbiadito subito solo su una parola minuscola in alfabeto latino: maiuscole e altri alfabeti sono quasi
  // sempre nomi, sigle o lingue che il dizionario non ha, e aspettano il modello (#1580, D6).
  const LATINA_MINUSCOLA = /^[\p{Script=Latin}\p{M}'’-]+$/u;
  const minuscolaLatina = (p) => p === p.toLowerCase() && LATINA_MINUSCOLA.test(p);

  // Le stesse parole a meno di spazi e punteggiatura: il giudizio sarebbe lo stesso (#1097.5). Apostrofo e trattino
  // invece cambiano le parole («un amico» / «un'amico», «e-mail»).
  const ossatura = (s) => String(s ?? '').replace(/’/g, "'").replace(/‐/g, '-')
    .replace(/(?:(?!['-])[\s\p{P}])+/gu, ' ').trim();

  // La correzione nella forma della parola scritta: «PERCHÈ» → «PERCHÉ», «Perchè» → «Perché».
  function comeScritto(originale, correzione) {
    if (!originale || !correzione) return correzione;
    if (originale.length > 1 && originale === originale.toUpperCase() && originale !== originale.toLowerCase()) {
      return correzione.toUpperCase();
    }
    const p = originale[0];
    if (p === p.toUpperCase() && p !== p.toLowerCase()) return correzione[0].toUpperCase() + correzione.slice(1);
    return correzione;
  }

  function segno(testo, start, end, campi) {
    return {
      start, end, segment: testo.slice(start, end), segno: 'errore', dubbio: true, fonte: '', tipo: '', motivo: '',
      correzioni: [], citazione: '', ...campi,
    };
  }

  // Il nome dell'app e il suo sito non sono mai errori, nemmeno per il modello (#1655): «Filo» a metà frase non è il
  // filo da cucire scritto maiuscolo.
  const ZONE_DI_FILO = [
    /(?<![\p{L}\p{N}'’-])(?:Filo|FILO)(?:['’]s)?(?![\p{L}\p{N}'’-])/gu,
    /(?<![\p{L}\p{N}._-])(?:[\p{L}\p{N}-]+\.)*filo\.red(?:\/\S*)?(?![\p{L}\p{N}_-])/giu,
  ];
  // Indirizzi, email, menzioni, etichette e codice fra apici inversi: lì una «parola» non è una parola da correggere.
  // Anche un dominio senza indirizzo intorno («amazon.it», #1655), col suffisso minuscolo e non di sole x: «andato.Poi»
  // è uno spazio dimenticato, «x.xxx» un numero da cercare. Così «fnito.dell'anno», ma non «amazon.com's».
  const DOMINIO = /(?<![\p{L}\p{N}@._%+-])(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]*[\p{L}\p{N}])?\.)+(?!x+(?![\p{L}\p{N}]))\p{Ll}{2,}(?![\p{L}\p{N}_-]|\.[\p{L}\p{N}]|['’](?!s(?!\p{L}))\p{L})/gu;
  const ZONE = [
    /\b(?:https?:\/\/|www\.)[^\s<>"]+/giu,
    /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu,
    /(?<![\p{L}\p{N}])[@#][\p{L}\p{N}_]+/gu,
    /`[^`\n]+`/g,
    /(?<![\p{L}\p{N}@])[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+\/\S*/gu,
    DOMINIO,
    ...ZONE_DI_FILO,
  ];
  function zoneDi(testo, lista, attaccati = null) {
    const out = [];
    for (const re of lista) {
      for (const m of String(testo ?? '').matchAll(re)) {
        if (re === DOMINIO && attaccati && attaccati.has(m.index)) continue;
        out.push([m.index, m.index + m[0].length]);
      }
    }
    return out;
  }
  // `attaccati`: dove cominciano le forme di dominio che sono una frase senza lo spazio dopo il punto (#1690.1).
  const zoneEscluse = (testo, attaccati = null) => zoneDi(testo, ZONE, attaccati);

  // Le forme di dominio che potrebbero essere due parole: «sono stnaco.no grazie». Se lo sono lo dice il main
  // (puntoAttaccato.js); qui si tolgono quelle che il testo intorno dà già per indirizzi: sole sulla riga, dopo «su» o
  // «sito», dentro un percorso, con una porta.
  const ANNUNCIA_SITO = /(?:^|[^\p{L}])(?:su|sul|sito|dominio|indirizzo|link|visita|apri|website|site|visit|open|on)[ :]+["'“«(]?$/iu;
  function puntiStretti(testo) {
    testo = String(testo ?? '');
    const out = [];
    for (const m of testo.matchAll(DOMINIO)) {
      const nome = m[0];
      const start = m.index;
      const end = start + nome.length;
      if (nome.indexOf('.') !== nome.lastIndexOf('.')) continue;
      if (/[/\\]/.test(testo[start - 1] || '') || /^[:?#/\\=]\S/.test(testo.slice(end, end + 2))) continue;
      const riga = testo.lastIndexOf('\n', start - 1) + 1;
      const fine = testo.indexOf('\n', end);
      if (!conContenuto(testo.slice(riga, start)) && !conContenuto(testo.slice(end, fine < 0 ? testo.length : fine))) continue;
      if (ANNUNCIA_SITO.test(testo.slice(Math.max(riga, start - 20), start))) continue;
      out.push({ start, end, nome });
    }
    return out;
  }

  function parole(testo) {
    const out = [];
    for (const m of String(testo || '').matchAll(PAROLA)) out.push({ start: m.index, end: m.index + m[0].length, parola: m[0] });
    return out;
  }

  // La lingua di un testo dalle sue parole grammaticali (#2756): il dizionario e il modello correggono l'inglese in
  // inglese anche su un sistema italiano. Fuori le parole delle due lingue («a», «i», «in», «come», «no», «so»).
  const SPIE = {
    it: new Set(('il lo la gli le di da del dello della dei degli delle nel nello nella nei negli nelle al allo alla ai ' +
      'agli alle dal dallo dalla dai dagli dalle sul sulla sui che è e ed non un una uno sono abbiamo hanno questo questa ' +
      'questi queste quello quella anche ma più però perché perche cosa sei siamo sia essere fare stato stata molto tutto ' +
      'tutti tutte ancora già poi quando chi cui tra fra con per se mi ti si ci io tu lui lei noi voi loro mio mia tuo tua ' +
      'suo sua così bene grazie ciao sì era erano fatto fa va sta qui qua adesso ora oggi domani ieri niente nulla qualcosa ' +
      'sempre mai quindi allora invece dopo senza').split(' ')),
    en: new Set(('the and of to is are was were be been being that this these those it its you your we our they their ' +
      'them he she his her him what which who whom whose when where why how there here would could should will shall ' +
      'have has had having does did not but or if than then too very just about with from for on at by into out up over ' +
      'some any all more most other such only also because while think know get got like really much many well even ' +
      'my').split(' ')),
  };
  // Le parole grammaticali che sono anche domini di paese e che SPIE lascia fuori perché stanno nelle due lingue.
  const BREVI = { it: new Set('no me in su so li ne vi do'.split(' ')), en: new Set('no me in so am as do us one now'.split(' ')) };
  const grammaticale = (parola, lingua) => !!SPIE[lingua] && (SPIE[lingua].has(parola) || BREVI[lingua].has(parola));
  // Le lingue che il correttore riconosce: l'elenco è questo, e i nomi per il modello lo seguono (sentinella in
  // tests/unit/correttoreLingua.test.mjs).
  const LINGUE = Object.freeze(Object.keys(SPIE));
  const ELISIONE_IT = /^(?:l|un|dell|nell|all|dall|sull|c|d|s|m|t|v|n|quest|quell|anch|com|dov|nient|tutt)'\p{L}/iu;
  const CONTRAZIONE_EN = /\p{L}'(?:s|t|re|ve|ll|d|m)$/iu;
  const SEGNI = { it: ELISIONE_IT, en: CONTRAZIONE_EN };
  // La lingua che ha almeno `minimo` voti e il doppio di ogni altra.
  function vince(conta, minimo) {
    const [prima, seconda] = LINGUE.map((l) => [l, conta[l] || 0]).sort((a, b) => b[1] - a[1]);
    return prima[1] >= minimo && prima[1] >= 2 * (seconda ? seconda[1] : 0) ? prima[0] : null;
  }
  function contaSpie(testo) {
    const conta = {};
    for (const { parola } of parole(testo)) {
      const p = parola.replace(/’/g, "'").toLowerCase();
      const l = LINGUE.find((x) => SPIE[x].has(p) || SEGNI[x].test(p));
      if (l) conta[l] = (conta[l] || 0) + 1;
    }
    return conta;
  }
  function linguaDi(testo) {
    return vince(contaSpie(testo), 2);
  }
  function somma(conti) {
    const out = {};
    for (const c of conti) for (const l in c) out[l] = (out[l] || 0) + c[l];
    return out;
  }
  // I conti delle frasi dei testi chiesti per ultimi: a ogni tasto cambia una frase sola, e un documento di migliaia di
  // paragrafi riletto per intero bloccava la pagina (#810.26). Tre generazioni: chi chiede alterna testi diversi.
  let frasiViste = [];
  const base = (lingua) => {
    const l = String(lingua || '').toLowerCase().split(/[-_]/)[0];
    return LINGUE.includes(l) ? l : null;
  };
  // Le righe senza parole grammaticali a sufficienza («great video! loved the ending») le decide il dizionario: la lingua
  // che da sola conosce più parole della riga. `sbagliate(parole, lingua)` → booleani, una domanda per lingua.
  function lingueDalDizionario(righe, sbagliate) {
    const nella = (r) => parole(r).map((w) => w.parola.replace(/’/g, "'")).filter((p) => p.length > 1);
    const tutte = [...new Set(righe.flatMap(nella))];
    if (!tutte.length) return righe.map(() => null);
    const ignote = {};
    for (const l of LINGUE) {
      const v = sbagliate(tutte, l);
      if (!Array.isArray(v)) return righe.map(() => null);
      ignote[l] = new Set(tutte.filter((_, i) => v[i] === true));
    }
    return righe.map((r) => {
      const conta = {};
      for (const p of nella(r)) {
        const sue = LINGUE.filter((l) => !ignote[l].has(p));
        if (sue.length === 1) conta[sue[0]] = (conta[sue[0]] || 0) + 1;
      }
      return vince(conta, 1);
    });
  }
  // Dentro una riga, la frase con parole grammaticali sue tiene la sua lingua: «ieri sono andatto al cinema. The ending
  // was great…» è una frase italiana e una inglese (#2756.2). Le altre prendono quella della riga. Una parola non
  // scavalca la fine di una frase (FINE), quindi i conti della riga e del testo sono la somma di quelli delle frasi.
  function perFrase(frasi, start, lingua) {
    const out = [];
    for (const { a, f, conta } of frasi) {
      const l = vince(conta, 2) || lingua;
      const prima = out[out.length - 1];
      if (prima && prima.lingua === l) prima.end = start + f;
      else out.push({ start: start + a, end: start + f, lingua: l });
    }
    return out;
  }
  // Una lingua per frase, perché una citazione può stare in un'altra: le parole grammaticali della frase, poi quelle della
  // riga, poi il dizionario, poi la lingua del testo intero e infine quella dichiarata dalla pagina (`pagina`, come
  // «en-US»). `null` vuol dire le lingue di serie del dizionario.
  function lingueDelTesto(testo, { sbagliate = null, pagina = null } = {}) {
    const s = String(testo ?? '');
    const memo = new Map();
    const contaDi = (pezzo) => {
      let c = memo.get(pezzo);
      for (let i = 0; !c && i < frasiViste.length; i++) c = frasiViste[i].get(pezzo);
      if (!c) c = contaSpie(pezzo);
      memo.set(pezzo, c);
      return c;
    };
    const righe = s.split('\n');
    const lette = righe.map((riga) => {
      const frasi = [];
      let a = 0;
      for (const f of [...finiDiFrase(riga).filter((x) => x < riga.length), riga.length]) {
        frasi.push({ a, f, conta: contaDi(riga.slice(a, f)) });
        a = f;
      }
      const conta = somma(frasi.map((x) => x.conta));
      return { frasi, conta, lingua: vince(conta, 2) };
    });
    frasiViste = [memo, ...frasiViste].slice(0, 3);
    const perRiga = lette.map((r) => r.lingua);
    const aperte = righe.map((r, i) => (perRiga[i] ? '' : r));
    const dalDizionario = typeof sbagliate === 'function' && aperte.some(conContenuto) ? lingueDalDizionario(aperte, sbagliate) : [];
    const tutto = vince(somma(lette.map((r) => r.conta)), 2) || base(pagina);
    const out = [];
    let start = 0;
    lette.forEach((r, i) => {
      for (const x of perFrase(r.frasi, start, perRiga[i] || dalDizionario[i] || tutto)) out.push(x);
      start += righe[i].length + 1;
    });
    return out;
  }
  // La lingua comune alle frasi fra `start` e `end`; `null` se cambia o non si sa.
  function linguaFra(tratti, start, end) {
    const toccati = (Array.isArray(tratti) ? tratti : []).filter((x) => x.end >= start && x.start <= end && (x.start < end || start === end));
    const lingue = new Set(toccati.map((x) => x.lingua));
    return lingue.size === 1 ? [...lingue][0] : null;
  }
  function linguaIn(tratti, pos) {
    const t = (Array.isArray(tratti) ? tratti : []).find((x) => pos >= x.start && pos <= x.end);
    return t ? t.lingua : null;
  }

  // `sbagliata(parola, start)`: il dizionario, nella lingua del punto; `nota(parola)`: le parole che Filo sa giuste
  // (dizionario personale, scarti del modello). Una parola attaccata a cifre («2m», «x86») non si chiede. `attende`: il
  // candidato parte verso il modello ma non si disegna finché il modello non lo conferma.
  function candidatiDizionario(testo, { sbagliata, nota = () => false, attaccati = null } = {}) {
    if (typeof sbagliata !== 'function') return [];
    const fuori = zoneEscluse(testo, attaccati);
    const out = [];
    for (const { start, end, parola } of parole(testo)) {
      if (parola.replace(/['’-]/g, '').length < 2) continue;
      if (diParola(testo[start - 1]) || diParola(testo[end])) continue;
      if (fuori.some(([a, b]) => start < b && end > a)) continue;
      if (nota(parola) || !sbagliata(parola.replace(/’/g, "'"), start)) continue;
      out.push(segno(testo, start, end, { fonte: 'dizionario', tipo: 'ortografia', ...(minuscolaLatina(parola) ? {} : { attende: true }) }));
    }
    return out;
  }

  // Ripetizioni, errori fissi e date impossibili sono sbagliati comunque: segno pieno subito, nessun giudizio da
  // aspettare né da chiedere (#1580, D5).
  const CERTO = { dubbio: false, certo: true };

  // Le parole grammaticali, che ripetute di fila sono un refuso. Le parole piene no («piano piano», «quasi quasi»), né
  // quelle che ripetute possono essere giuste: «se se ne va», «si si», «that that», «had had», gli articoli tedeschi.
  const GRAMMATICALI = new Set([
    'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una', 'di', 'a', 'da', 'in', 'con', 'su', 'per', 'tra', 'fra',
    'del', 'dello', 'della', 'dei', 'degli', 'delle', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'dal', 'dallo',
    'dalla', 'dai', 'dagli', 'dalle', 'nel', 'nello', 'nella', 'nei', 'negli', 'nelle', 'col', 'coi', 'sul', 'sullo',
    'sulla', 'sui', 'sugli', 'sulle', 'e', 'ed', 'o', 'od', 'ma', 'che', 'non', 'mi', 'ti', 'ci', 'vi',
    'the', 'an', 'of', 'to', 'on', 'at', 'for', 'with', 'from', 'by', 'and', 'or', 'but',
  ]);
  const SOLO_SPAZI = /^[ \t ]+$/;

  // «il il»: due volte di fila, non tre («la la la» si canta). Il segno prende la seconda con lo spazio davanti.
  function ripetizioni(testo) {
    const ps = parole(testo);
    const out = [];
    const uguali = (x, y) => !!x && !!y && x.parola.toLowerCase() === y.parola.toLowerCase();
    const vicine = (x, y) => SOLO_SPAZI.test(testo.slice(x.end, y.start));
    for (let i = 1; i < ps.length; i++) {
      const [p, q] = [ps[i - 1], ps[i]];
      if (!uguali(p, q) || !vicine(p, q) || !GRAMMATICALI.has(q.parola.toLowerCase())) continue;
      if ((uguali(ps[i - 2], p) && vicine(ps[i - 2], p)) || (uguali(q, ps[i + 1]) && vicine(q, ps[i + 1]))) continue;
      out.push(segno(testo, p.end, q.end, {
        ...CERTO, fonte: 'ripetizione', tipo: 'ripetizione', correzioni: [''], motivo: t('spell_ripetuta', q.parola),
      }));
    }
    return out;
  }

  // Gli errori che non dipendono dalla frase: sbagliati sempre, con una correzione sola.
  const FISSI = new Map(Object.entries({
    "qual'è": 'qual è', "qual'era": 'qual era', "qual'erano": 'qual erano', 'pò': "po'", "e'": 'è',
    'perchè': 'perché', 'poichè': 'poiché', 'affinchè': 'affinché', 'benchè': 'benché', 'finchè': 'finché',
    'purchè': 'purché', 'giacchè': 'giacché', 'cosicchè': 'cosicché', 'fuorchè': 'fuorché', 'nè': 'né', 'sè': 'sé',
    'fà': 'fa', 'stà': 'sta', 'và': 'va', 'quà': 'qua', 'quì': 'qui', 'sù': 'su', 'blù': 'blu',
    "un'altro": 'un altro', "qualcun'altro": 'qualcun altro', "nessun'altro": 'nessun altro', "tutt'ora": 'tuttora',
    "d'avvero": 'davvero', alot: 'a lot', noone: 'no one',
  }));

  // L'apice dopo la parola che comincia in `start` chiude una virgoletta semplice aperta prima sulla riga («'e'»,
  // «‘vengo perche'»): lì non è un accento (#1447).
  const LETTERA = /[\p{L}\p{M}]/u;
  function chiudeVirgolette(testo, start) {
    testo = String(testo ?? '');
    let aperta = false;
    for (let j = testo.lastIndexOf('\n', start - 1) + 1; j < start; j++) {
      const c = testo[j];
      if (c !== "'" && c !== '’' && c !== '‘') continue;
      const prima = LETTERA.test(testo[j - 1] || '');
      const dopo = LETTERA.test(testo[j + 1] || '');
      if (!prima && dopo) aperta = true;
      else if (prima && !dopo) aperta = false;
    }
    return aperta;
  }

  function erroriFissi(testo, { attaccati = null } = {}) {
    const fuori = zoneEscluse(testo, attaccati);
    const out = [];
    for (const { start, end, parola } of parole(testo)) {
      if (/['’]$/.test(parola) && chiudeVirgolette(testo, start)) continue;
      const giusta = FISSI.get(parola.replace(/’/g, "'").toLowerCase());
      if (!giusta || diParola(testo[start - 1]) || diParola(testo[end])) continue;
      if (fuori.some(([a, b]) => start < b && end > a)) continue;
      const correzione = comeScritto(parola, giusta);
      out.push(segno(testo, start, end, {
        ...CERTO, fonte: 'fisso', tipo: 'fisso', correzioni: [correzione], motivo: t('spell_fisso', correzione),
      }));
    }
    return out;
  }

  // ── I segnaposti (#1448): le x scritte al posto di un dato che non si ricorda ──────────────────────────────────
  // Con le cifre bastano due x in coda («14xx», «3,xx»); da sole, minuscole, servono un numero annunciato prima o
  // un'unità dopo («di soli xx», «xx euro»). Non lo sono «x te», «3x4», «0x1f», i baci («a domani xx»), «XX secolo».
  const GRUPPO_X = /(?<![\p{L}\p{N}_@#])[0-9xX]+(?:[.,'’][0-9xX]+)*(?![\p{L}\p{N}_])/gu;
  const ANNUNCIANO = new Set([
    'di', 'da', 'a', 'al', 'ai', 'alle', 'nel', 'nei', 'negli', 'del', 'dei', 'degli', 'dal', 'dai', 'il', 'i', 'in',
    'con', 'per', 'su', 'tra', 'fra', 'verso', 'entro', 'è', "e'", 'era', 'erano', 'sono', 'fu', 'furono', 'sarà', 'circa',
    'quasi', 'oltre', 'sopra', 'sotto', 'almeno', 'solo', 'soli', 'sola', 'sole', 'appena', 'ben', 'ha', 'hanno', 'aveva',
    'avevano', 'costa', 'costano', 'costava', 'vale', 'valeva', 'pesa', 'pesava', 'misura', 'misurava', 'conta',
    'contava', 'supera', 'superava', 'raggiunge', 'toccato', 'pari', 'media', 'quota', 'numero', 'anno', 'nr', 'n',
    'of', 'is', 'was', 'are', 'were', 'about', 'around', 'over', 'under', 'nearly', 'almost', 'only', 'just', 'at',
    'by', 'to', 'from', 'has', 'had', 'have', 'costs', 'cost', 'weighs', 'roughly', 'approximately', 'than', 'year',
    'since', 'until', 'reached', 'hit', 'with', 'average',
  ]);
  const UNITA = new Set([
    'euro', 'eur', 'dollari', 'dollaro', 'dollars', 'dollar', 'usd', 'sterline', 'franchi', 'yen', 'anni', 'anno',
    'years', 'year', 'mesi', 'months', 'giorni', 'days', 'ore', 'hours', 'minuti', 'minutes', 'secondi', 'seconds',
    'metri', 'metro', 'm', 'km', 'cm', 'mm', 'kg', 'g', 'grammi', 'chili', 'tonnellate', 'litri', 'l', 'gradi', 'mila',
    'milioni', 'milione', 'miliardi', 'miliardo', 'million', 'millions', 'billion', 'billions', 'thousand', 'k', 'mln',
    'mld', 'persone', 'abitanti', 'people', 'inhabitants', 'volte', 'times', 'punti', 'points', 'percento', 'kwh', 'gb',
    'mb', 'tb', 'ghz', 'cv', 'hp', 'mph', 'pagine', 'pages', 'copie', 'voti', 'votes', 'utenti', 'users', 'dipendenti',
    'employees', 'morti', 'vittime', 'deaths', 'casi', 'cases', 'ettari', 'piedi', 'feet', 'miglia', 'miles', 'pollici',
    'inches', 'mq', 'kmq', 'gol', 'goals', 'squadre', 'paesi', 'stati', 'specie',
  ]);
  const PAROLA_PRIMA = /(?:^|[^\p{L}\p{N}'’])([\p{L}][\p{L}'’]*)\.? +$/u;
  const VALUTA_PRIMA = /[$€£¥] ?$/u;
  const SEGNO_DOPO = /^ ?(?:%|‰|°|[$€£¥])/u;
  const PAROLA_DOPO = /^ +([\p{L}]+)/u;
  // Un verbo prima e le cose contate dopo, al plurale: «ha scritto xx sinfonie», «vinse xx scudetti», «released xx albums».
  // Le due condizioni insieme, perché un saluto («bene xx», «a presto xx») non ha né l'uno né l'altro.
  const VERBO = /(?:[aiu]t[oaie]|(?:scritt|vint|fatt|pres|mess|lett|dett|vist|pers|spes|cors|chius|apert|prodott|condott|tradott|raccolt|scelt|tolt|rott|compost|dipint|raggiunt|uccis|decis|divis|inclus)[oaie]|[^aeiu]s[ei]|ss[ei]|ò|arono|erono|irono|[^e]ed)$/u;
  const VERBI_BREVI = new Set(['won', 'wrote', 'sold', 'made', 'built', 'took', 'gave', 'spent', 'lost', 'got', 'fece', 'diede', 'ebbe']);
  const NON_CONTATE = new Set(['che', 'come', 'bene', 'sempre', 'anche', 'dove', 'mentre', 'oppure', 'grazie', 'baci', 'kisses', 'thanks', 'this', 'his', 'yes', 'xoxo']);
  const contate = (w) => w.length >= 3 && w === w.toLowerCase() && !NON_CONTATE.has(w) && /[ies]$/.test(w);

  function numeroAttorno(testo, start, end) {
    const prima = testo.slice(Math.max(0, start - 40), start);
    if (VALUTA_PRIMA.test(prima)) return true;
    const p = PAROLA_PRIMA.exec(prima);
    const parolaPrima = p ? p[1].replace(/’/g, "'").toLowerCase() : '';
    if (parolaPrima && ANNUNCIANO.has(parolaPrima)) return true;
    const dopo = testo.slice(end, end + 30);
    if (SEGNO_DOPO.test(dopo)) return true;
    const d = PAROLA_DOPO.exec(dopo);
    if (!d) return false;
    return UNITA.has(d[1].toLowerCase()) || (((parolaPrima.length >= 4 && VERBO.test(parolaPrima)) || VERBI_BREVI.has(parolaPrima)) && contate(d[1]));
  }

  function segnaposti(testo) {
    testo = String(testo ?? '');
    if (!/x/i.test(testo)) return [];
    const fuori = zoneEscluse(testo);
    const out = [];
    for (const m of testo.matchAll(GRUPPO_X)) {
      const g = m[0];
      const start = m.index;
      const end = start + g.length;
      if ((g.match(/x/gi) || []).length < 2 || /x\d/i.test(g)) continue;
      if (fuori.some(([a, b]) => start < b && end > a)) continue;
      const nudo = g.replace(/[.,'’]/g, '');
      if (/\d/.test(g)) {
        if (!/^\d+x+$/i.test(nudo)) continue;
      } else if (/X/.test(g) || nudo.length > 6 || !numeroAttorno(testo, start, end)) continue;
      out.push(segno(testo, start, end, {
        segno: 'suggerimento', fonte: 'segnaposto', tipo: 'segnaposto', motivo: t('spell_segnaposto_forse'),
      }));
    }
    return out;
  }

  // I segni che non si sovrappongono, nell'ordine: a parità di inizio vince il primo della lista (i più certi davanti).
  function senzaSovrapposti(lista) {
    const ordinati = lista.map((it, i) => ({ it, i })).sort((a, b) => a.it.start - b.it.start || a.i - b.i);
    const out = [];
    // In ordine di inizio e senza sovrapposti, l'ultimo tenuto è quello che finisce più in là: basta lui. Confrontarli
    // tutti, su un testo lungo di un'altra lingua, fermava la pagina per minuti.
    for (const { it } of ordinati) {
      const o = out[out.length - 1];
      if (o && it.start < o.end && it.end > o.start) continue;
      out.push(it);
    }
    return out;
  }

  // La parola su cui sta il cursore mentre si scrive: { start, end }, o null se il cursore segue uno spazio.
  function parolaAlCursore(testo, caret) {
    testo = String(testo ?? '');
    if (typeof caret !== 'number' || caret <= 0 || caret > testo.length || !diParola(testo[caret - 1])) return null;
    let a = caret;
    while (a > 0 && diParola(testo[a - 1])) a--;
    let b = caret;
    while (b < testo.length && diParola(testo[b])) b++;
    return { start: a, end: b };
  }

  // Cosa è cambiato fra `base` e `adesso`, a parole intere: { start, end } in `adesso`, o null se non c'è niente da
  // giudicare. Una cancellazione porta con sé le due parole che fa toccare («la grande zaino» → «la zaino»).
  function regioneNuova(base, adesso) {
    base = String(base ?? '');
    adesso = String(adesso ?? '');
    if (base === adesso || (base && ossatura(base) === ossatura(adesso))) return null;
    const corto = Math.min(base.length, adesso.length);
    let p = 0;
    while (p < corto && base[p] === adesso[p]) p++;
    let s = 0;
    while (s < corto - p && base[base.length - 1 - s] === adesso[adesso.length - 1 - s]) s++;
    let a = p;
    let b = adesso.length - s;
    if (!conContenuto(adesso.slice(a, b))) {
      while (a > 0 && !diParola(adesso[a - 1])) a--;
      while (b < adesso.length && !diParola(adesso[b])) b++;
      if (a > 0) a--;
      if (b < adesso.length) b++;
    }
    if (diParola(adesso[a])) while (a > 0 && diParola(adesso[a - 1])) a--;
    if (diParola(adesso[b - 1])) while (b < adesso.length && diParola(adesso[b])) b++;
    if (!conContenuto(adesso.slice(a, b))) return null;
    return { start: a, end: b };
  }

  // Una zona da rivedere (una risposta arrivata su un testo cambiato nel frattempo, #1302) si unisce al nuovo, a parole
  // intere: la base la dava già per giudicata, e senza questo nessun controllo la riprenderebbe. A frasi intere: il pezzo
  // perso è spesso un moncone («Marco e Luca è»), e una frase lasciata a metà il modello non la giudica.
  function conRiaperta(r, riapri, adesso) {
    adesso = String(adesso ?? '');
    if (!riapri || !(riapri.end > riapri.start)) return r;
    let a = Math.max(0, Math.min(adesso.length, riapri.start));
    let b = Math.max(a, Math.min(adesso.length, riapri.end));
    while (a > 0 && diParola(adesso[a - 1])) a--;
    while (b < adesso.length && diParola(adesso[b])) b++;
    if (!conContenuto(adesso.slice(a, b))) return r;
    const f = aFrasiIntere(adesso, a, b);
    a = Math.min(a, f.start);
    b = Math.max(b, f.end);
    return r ? { start: Math.min(r.start, a), end: Math.max(r.end, b) } : { start: a, end: b };
  }

  // Il pezzo da mandare e la base per il giro dopo. La parola in scrittura, e quello che resta oltre il tetto, non vanno:
  // la base li perde, così il confronto dopo li ritrova nuovi. `null` se non c'è niente da mandare.
  function daGiudicare(base, adesso, { inScrittura = null, max = REGIONE_MAX, regione = null } = {}) {
    adesso = String(adesso ?? '');
    const r = regione || regioneNuova(base, adesso);
    if (!r) return null;
    const start = r.start;
    let end = r.end;
    let resta = r.end;
    if (inScrittura && inScrittura.end > start && inScrittura.start < r.end) {
      end = Math.max(start, inScrittura.start);
      resta = Math.max(r.end, inScrittura.end);
    }
    if (end - start > max) {
      let taglio = start + max;
      while (taglio > start && diParola(adesso[taglio - 1]) && diParola(adesso[taglio])) taglio--;
      end = taglio > start ? taglio : start + max;
      resta = Math.max(resta, r.end);
    }
    if (end <= start || !conContenuto(adesso.slice(start, end))) return null;
    return { start, end, base: adesso.slice(0, end) + adesso.slice(resta) };
  }

  // Le frasi intorno a [start, end): da dopo la fine della frase prima a dopo la fine dell'ultima.
  const FINE = /[.!?…]+["'»”)\]]*(?=\s|$)|\n/gu;
  function finiDiFrase(testo) {
    const out = [];
    for (const m of testo.matchAll(FINE)) out.push(m.index + m[0].length);
    return out;
  }
  function aFrasiIntere(testo, start, end) {
    const fini = finiDiFrase(testo);
    let a = 0;
    for (const f of fini) if (f <= start) a = f;
    let b = testo.length;
    for (const f of fini) if (f >= end) { b = f; break; }
    while (a < b && /\s/.test(testo[a])) a++;
    return { start: a, end: b };
  }

  // Dove finisce l'ultima frase chiusa prima di `pos`: il controllo ragionato a fine frase non giudica quella aperta.
  function ultimaFineFrase(testo, pos) {
    let a = 0;
    for (const f of finiDiFrase(testo)) if (f <= pos) a = f;
    return a;
  }

  // Il controllo ragionato rilegge il campo intero, se qualcosa è cambiato: oltre `max` caratteri l'ultima parte, o la
  // parte che comincia con la frase cambiata se il cambio sta tutto prima. `finoA`: la frase aperta resta al giro dopo.
  // `nuovo`: quello che è cambiato davvero, dove si cerca un pezzo che la risposta cita più volte.
  function testoDaRileggere(base, adesso, { finoA = null, max = TESTO_INTERO_MAX, riapri = null } = {}) {
    adesso = String(adesso ?? '');
    const r = conRiaperta(regioneNuova(base, adesso), riapri, adesso);
    if (!r) return null;
    const fine = typeof finoA === 'number' ? Math.max(0, Math.min(adesso.length, finoA)) : adesso.length;
    if (r.start >= fine) return null;
    let start = Math.max(0, fine - max);
    if (r.end <= start) start = aFrasiIntere(adesso, r.start, r.end).start;
    while (start > 0 && start < adesso.length && diParola(adesso[start - 1]) && diParola(adesso[start])) start++;
    const g = daGiudicare(base, adesso, {
      max, regione: { start, end: Math.min(adesso.length, start + max) },
      inScrittura: fine < adesso.length ? { start: fine, end: adesso.length } : null,
    });
    return g && { ...g, nuovo: { start: Math.max(g.start, r.start), end: Math.min(g.end, r.end) } };
  }

  // ── La risposta del modello ───────────────────────────────────────────────

  function corta(s, max) {
    const v = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return v.length > max ? `${v.slice(0, max - 1).trimEnd()}…` : v;
  }

  // Una riga per segno: [pezzo][correzione][motivo][tipo], più [citazione] per una contraddizione; il resto si ignora.
  // Una riga a tre campi ha perso il tipo (`tipo: ''`, lo decide chi legge), o il motivo se il terzo è un tipo (#1580, D8).
  const TIPI = new Set(['errore', 'suggerimento', 'contraddizione', 'giusto', 'nessuno']);
  function leggiRighe(raw) {
    const out = [];
    for (const riga of String(raw == null ? '' : raw).split(/\r?\n/)) {
      const r = riga.trim().replace(/^[-*•]\s*/, '');
      if (!r.startsWith('[') || !r.endsWith(']')) continue;
      const campi = r.slice(1, -1).split(/\]\s*\[/);
      if (campi.length < 3 || campi.length > 5) continue;
      if (campi.length === 3) {
        if (TIPI.has(campi[2].trim().toLowerCase())) campi.splice(2, 0, '');
        else campi.push('');
      }
      const [pezzo, correzione, motivo, tipo, citazione = ''] = campi;
      out.push({ pezzo, correzione, motivo: motivo.trim(), tipo: tipo.trim().toLowerCase(), citazione: citazione.trim() });
      if (out.length >= 60) break;
    }
    return out;
  }

  // Una risposta senza nessuna riga leggibile che non dice nemmeno «nessuno» o «NIENTE»: la chiamata si ripete una volta.
  const senzaRighe = (raw) => !leggiRighe(raw).length && !/nessun|niente/i.test(String(raw ?? ''));

  // Il pezzo nel testo di adesso. Le file di spazi valgono uno spazio e apici e virgolette tipografiche quelli dritti
  // (#1580, D8). Se compare più volte vale l'unica occorrenza che tocca `nuovo`, il testo nuovo di quella chiamata; se no
  // si scarta. Prima le occorrenze a parole intere: «sono» non si cerca dentro «persono».
  const APICI = /['‘’‚‛]/;
  const VIRGOLETTE = /["“”„]/;
  const esc = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function formaDelPezzo(pezzo) {
    let out = '';
    for (const pezzetto of pezzo.split(/(\s+)/)) {
      if (!pezzetto) continue;
      if (/^\s+$/.test(pezzetto)) { out += '\\s+'; continue; }
      for (const c of pezzetto) out += APICI.test(c) ? '[\'‘’‚‛]' : VIRGOLETTE.test(c) ? '["“”„]' : esc(c);
    }
    return new RegExp(out, 'gu');
  }
  function trovaPezzo(testo, pezzo, nuovo = null) {
    testo = String(testo ?? '');
    pezzo = String(pezzo ?? '').trim();
    if (!pezzo) return null;
    const tutte = [...testo.matchAll(formaDelPezzo(pezzo))].map((m) => ({ start: m.index, end: m.index + m[0].length }));
    const intere = tutte.filter((o) => !(diParola(pezzo[0]) && diParola(testo[o.start - 1]))
      && !(diParola(pezzo[pezzo.length - 1]) && diParola(testo[o.end])));
    const lista = intere.length ? intere : tutte;
    if (lista.length === 1) return lista[0];
    const vicine = nuovo ? lista.filter((o) => o.start < nuovo.end && o.end > nuovo.start) : [];
    return vicine.length === 1 ? vicine[0] : null;
  }

  // Dove cade nel testo una posizione del pezzo citato, quando le file di spazi hanno lunghezze diverse.
  function posizioniNelTesto(pezzo, visto) {
    const out = new Array(pezzo.length + 1);
    let i = 0;
    let j = 0;
    while (i < pezzo.length) {
      if (/\s/.test(pezzo[i])) {
        let fi = i;
        while (fi < pezzo.length && /\s/.test(pezzo[fi])) fi++;
        let fj = j;
        while (fj < visto.length && /\s/.test(visto[fj])) fj++;
        for (let k = i; k < fi; k++) out[k] = j;
        i = fi;
        j = fj;
      } else {
        out[i++] = j++;
      }
    }
    out[pezzo.length] = visto.length;
    return out;
  }

  // Il segno sta su quello che la correzione cambia, a parole intere: «oggi sonno andato» → «oggi sono andato» segna
  // «sonno» e mette «sono». `null` se pezzo e correzione sono uguali. Le posizioni sono dentro il pezzo.
  function restringi(pezzo, correzione) {
    pezzo = String(pezzo ?? '');
    correzione = String(correzione ?? '');
    if (pezzo === correzione) return null;
    const max = Math.min(pezzo.length, correzione.length);
    let p = 0;
    while (p < max && pezzo[p] === correzione[p]) p++;
    let s = 0;
    while (s < max - p && pezzo[pezzo.length - 1 - s] === correzione[correzione.length - 1 - s]) s++;
    while (p > 0 && diParola(pezzo[p - 1]) && (diParola(pezzo[p]) || diParola(correzione[p]))) p--;
    while (s > 0 && diParola(pezzo[pezzo.length - s]) && (diParola(pezzo[pezzo.length - s - 1]) || diParola(correzione[correzione.length - s - 1]))) s--;
    return { da: p, a: pezzo.length - s, sostituto: correzione.slice(p, correzione.length - s) };
  }

  // `restringi` sul pezzo com'è nel testo (`visto`): pezzo e correzione si confrontano a spazi compressi e apici dritti,
  // così uno spazio citato in più non incolla due parole («oggisono») e un apice curvo non allarga il segno a tutto il
  // pezzo (#1580.2). Le posizioni sono in `visto`.
  const unSoloSpazio = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
  const apiciDritti = (s) => s.replace(/[‘’‚‛]/g, "'").replace(/[“”„]/g, '"');
  function restringiNelTesto(pezzo, correzione, visto) {
    const p = unSoloSpazio(pezzo);
    const c = unSoloSpazio(correzione);
    const stretto = restringi(apiciDritti(p), apiciDritti(c));
    if (!stretto) return null;
    const pos = posizioniNelTesto(p, String(visto ?? ''));
    return { da: pos[stretto.da], a: pos[stretto.a], sostituto: c.slice(stretto.da, c.length - (p.length - stretto.a)) };
  }

  // La correzione con gli apici e le virgolette di chi scrive, non con quelli del modello: «l’albro» diventa «l’albero»
  // (#1690). Lo stile è quello del pezzo segnato; se lì non ce n'è, quello del campo; misto, la correzione resta com'è.
  function comeGliApici(sostituto, scritto, testo, primaDelPezzo = '') {
    const stile = (dritto, curvo) => {
      for (const s of [scritto, testo]) {
        const d = dritto.test(s);
        const c = curvo.test(s);
        if (d !== c) return c ? 'curvo' : 'dritto';
        if (d) return '';
      }
      return '';
    };
    let out = String(sostituto ?? '');
    const apice = stile(/'/, /[‘’]/);
    if (apice === 'curvo') out = out.replace(/'/g, '’');
    else if (apice === 'dritto') out = out.replace(/[‘’]/g, "'");
    const virgolette = stile(/"/, /[“”]/);
    if (virgolette === 'dritto') out = out.replace(/[“”]/g, '"');
    else if (virgolette === 'curvo') {
      out = out.replace(/"/g, (_m, i, s) => (/^$|[\s([{«“‘]/.test(i ? s[i - 1] : String(primaDelPezzo || '')) ? '“' : '”'));
    }
    return out;
  }

  // Le x dentro il pezzo che il modello ha copiato («di soli xx» → «xx»): { da, a } nel pezzo, o null.
  function xDelPezzo(pezzo) {
    for (const m of String(pezzo).matchAll(GRUPPO_X)) {
      if ((m[0].match(/x/gi) || []).length >= 2 && !/x\d/i.test(m[0])) return { da: m.index, a: m.index + m[0].length };
    }
    return null;
  }
  const DOVE_CERCARE = /^(?:wiki(?::([a-z]{2,3}))?|web)$/;

  // Un segnaposto riempito ([pezzo][valore][motivo][segnaposto]) o da cercare ([pezzo][][ricerca][cerca][dove]): il
  // segno sta sulle sole x, e una riga che non le ha non è un segnaposto.
  function segnoDelSegnaposto(r, testo, dove, fonte) {
    const base = { segno: 'suggerimento', dubbio: false, fonte, tipo: 'segnaposto', citazione: '' };
    const pezzo = r.pezzo.trim();
    const visto = testo.slice(dove.start, dove.end);
    if (r.tipo === 'segnaposto') {
      const stretto = r.correzione.trim() ? restringiNelTesto(pezzo, r.correzione, visto) : null;
      if (!stretto) return null;
      const start = dove.start + stretto.da;
      const end = dove.start + stretto.a;
      const valore = stretto.sostituto.trim();
      if (end <= start || !/x/i.test(testo.slice(start, end)) || !valore || /xx/i.test(valore)) return null;
      return { ...base, start, end, segment: testo.slice(start, end), motivo: corta(r.motivo, MOTIVO_MAX), correzioni: [valore] };
    }
    const x = xDelPezzo(pezzo);
    const dc = DOVE_CERCARE.exec(r.citazione.toLowerCase());
    const domanda = corta(r.motivo, 200);
    if (!x || !dc || !domanda) return null;
    const pos = posizioniNelTesto(pezzo, visto);
    const start = dove.start + pos[x.da];
    const end = dove.start + pos[x.a];
    return {
      ...base, start, end, segment: testo.slice(start, end), motivo: '', correzioni: [],
      cerca: { domanda, dove: dc[0].startsWith('web') ? 'web' : `wiki:${dc[1] || 'en'}` },
    };
  }

  // Lo stesso dato è la stessa ricerca: la chiave è la domanda, non la frase, che cambia a ogni ritocco o pausa a metà e
  // rifarebbe la ricerca (#1448). Due x della stessa frase con domande diverse restano due ricerche.
  function chiaveRicerca(segment, cerca) {
    const domanda = String(cerca?.domanda || '').toLowerCase().replace(/\s+/g, ' ').trim();
    return [String(segment || '').toLowerCase(), domanda, cerca?.dove || ''].join('\u0000');
  }

  // Quando la rilettura tace su un segnaposto già deciso, il dato resta se la frase è ancora quella, a meno di parole
  // aggiunte e refusi corretti anche corti («a» → «ha»); se la rilettura chiede, decide la domanda (#1448). Un numero
  // vale solo uguale: «nel 2020» e «nel 2021» sono due dati.
  const lontane = (a, b, max) => {
    if (Math.abs(a.length - b.length) > max) return true;
    let pp = null;
    let p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      for (let j = 1; j <= b.length; j++) {
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (pp && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], pp[j - 2] + 1);
      }
      pp = p;
      p = c;
    }
    return p[b.length] > max;
  };
  const paroleDi = (s) => String(s ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  function stessaFrase(allora, adesso) {
    const prima = paroleDi(allora);
    const ora = paroleDi(adesso);
    if (!prima.length) return false;
    return prima.every((w, i) => ora.some((u) => u === w
      || (i === prima.length - 1 && u.startsWith(w))
      || (!/\d/.test(w) && !/\d/.test(u) && !lontane(w, u, w.length >= 8 ? 2 : 1))));
  }

  // La risposta della ricerca di un segnaposto, una riga [valore][motivo][fonte][data][indirizzo] che il main ha
  // ricomposto: { valore, motivo, fonte, data, url }, o null se il dato non si è trovato.
  function valoreTrovato(raw) {
    for (const riga of String(raw == null ? '' : raw).split(/\r?\n/)) {
      const r = riga.trim();
      if (!r.startsWith('[') || !r.endsWith(']')) continue;
      const [valore = '', motivo = '', fonte = '', data = '', url = ''] = r.slice(1, -1).split(/\]\s*\[/).map((x) => x.trim());
      if (!valore || /^nessuno$/i.test(valore) || /^nessuno$/i.test(data) || /xx/i.test(valore)) return null;
      return {
        valore: corta(valore, 80), motivo: corta(motivo, MOTIVO_MAX), fonte: corta(fonte, 120), data: corta(data, 40),
        url: /^https:\/\/[^\s]+$/i.test(url) ? url.slice(0, 500) : '',
      };
    }
    return null;
  }

  // Le tolleranze della lettura valgono anche per il giudizio: una correzione che cambia solo spazi o la forma degli apici
  // è uguale al pezzo, e non è un errore da correggere.
  const formaLetta = (s) => String(s ?? '').replace(/[‘’‚‛]/g, "'").replace(/[“”„]/g, '"').replace(/\s+/g, ' ').trim();

  const soloPiuMaiuscole = (scritto, correzione) => scritto !== correzione && scritto.length === correzione.length
    && [...scritto].every((c, i) => c === correzione[i] || c === correzione[i].toLowerCase());

  // I segni di una risposta sul testo di adesso. `tipi`: quelli che questo controllo può dare; `senzaTipo`: quello di una
  // riga che l'ha perso; `citata(c)`: la prova di una contraddizione, che deve stare nella pagina; `inScrittura`: la
  // parola che non si segna; `nuovo`: il testo nuovo della chiamata, per un pezzo citato che compare più volte.
  function segniDaRisposta(raw, testo, { tipi = ['errore'], senzaTipo = 'errore', citata = () => false, inScrittura = null, fonte = 'rapido', nuovo = null } = {}) {
    const ammessi = new Set(tipi);
    const segni = [];
    const giusti = [];
    const diFilo = zoneDi(testo, ZONE_DI_FILO);
    for (const r of leggiRighe(raw)) {
      const tipo = r.tipo || senzaTipo;
      if (!ammessi.has(tipo) && tipo !== 'giusto') continue;
      const pezzo = r.pezzo.trim();
      const dove = trovaPezzo(testo, pezzo, nuovo);
      if (!dove) continue;
      if (tipo === 'giusto') { giusti.push(dove); continue; }
      if (tipo === 'contraddizione' && !citata(r.citazione)) continue;
      if (tipo === 'segnaposto' || tipo === 'cerca') {
        const s = segnoDelSegnaposto(r, testo, dove, fonte);
        if (s && !(inScrittura && s.start < inScrittura.end && s.end > inScrittura.start)) segni.push(s);
        continue;
      }
      const errore = tipo === 'errore';
      let start = dove.start;
      let end = dove.end;
      let correzioni = [];
      const correzione = r.correzione.trim();
      if (correzione || errore) {
        const stretto = correzione && formaLetta(correzione) === formaLetta(pezzo) ? null
          : restringiNelTesto(pezzo, correzione, testo.slice(dove.start, dove.end));
        if (stretto) {
          start = dove.start + stretto.da;
          end = dove.start + stretto.a;
          correzioni = [stretto.sostituto];
        } else if (errore) continue;
      }
      // Ristretto ai soli spazi, il segno torna sul pezzo intero con la correzione intera: quella ristretta lo cancellerebbe.
      if (end <= start || !testo.slice(start, end).trim()) {
        start = dove.start;
        end = dove.end;
        if (correzioni.length) correzioni = [unSoloSpazio(correzione)];
      }
      if (inScrittura && start < inScrittura.end && end > inScrittura.start) continue;
      if (diFilo.some(([a, b]) => start >= a && end <= b)) continue;
      if (correzioni.length) correzioni = [comeGliApici(correzioni[0], testo.slice(start, end), testo, testo[start - 1])];
      // Una minuscola dove la correzione vuole la maiuscola non è un errore: un nome scritto minuscolo o si corregge
      // da sé (correttoreAutomatica.js) o si lascia stare (#1447).
      if (errore && correzioni.length && soloPiuMaiuscole(testo.slice(start, end), correzioni[0])) continue;
      segni.push({
        start, end, segment: testo.slice(start, end), segno: errore ? 'errore' : 'suggerimento', dubbio: false, fonte,
        tipo, motivo: corta(r.motivo, MOTIVO_MAX), correzioni,
        citazione: tipo === 'contraddizione' ? corta(r.citazione, 240) : '',
      });
    }
    const perSegno = (k) => senzaSovrapposti(segni.filter((x) => x.segno === k));
    return { segni: [...perSegno('errore'), ...perSegno('suggerimento')], giusti };
  }

  // Lo stato che il modello ha dato a un candidato vale per quel pezzo in tutto il campo: lo stesso refuso due volte, lo
  // stesso nome proprio due volte.
  const chiaveVerdetto = (it) => `${it.fonte}\u0001${String(it.segment || '').replace(/’/g, "'").toLowerCase()}`;

  global.SN_CORRETTORE = {
    REGIONE_MAX, TESTO_INTERO_MAX, FISSI, chiudeVirgolette, ossatura, comeScritto, zoneEscluse, puntiStretti, grammaticale, parole, LINGUE, linguaDi, lingueDelTesto, linguaIn, linguaFra,
    candidatiDizionario, ripetizioni, erroriFissi,
    senzaSovrapposti, parolaAlCursore, regioneNuova, conRiaperta, daGiudicare, aFrasiIntere, ultimaFineFrase, testoDaRileggere,
    leggiRighe, senzaRighe, trovaPezzo, restringi, segniDaRisposta, chiaveVerdetto, GRAMMATICALI, CERTO, segnaposti, xDelPezzo,
    valoreTrovato, chiaveRicerca, stessaFrase,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
