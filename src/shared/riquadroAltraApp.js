// Il riquadro e il costo di USA_COMPUTER (#781), nati da actionLevels.js: `_altraApp` lo scrive il main
// (src/main/services/azioni/altreApp.js) col livello sul controllo risolto, mai il modello. Senza, il costo è il più prudente.
// Prove: tests/unit/usoComputer.test.mjs.
(function (global) {
  'use strict';

  // La citazione è quella del registro (#592.7): il popup chiude il testo di altri in un riquadro suo.
  const cit = (testo, nuda) => global.SN_ACTION_LEVELS.citazione(testo, nuda);

  const altraApp = (a) => (a && a._altraApp && typeof a._altraApp === 'object' ? a._altraApp : null);
  function costo(a) {
    const x = altraApp(a);
    const l = x ? x.livello : null;
    return l === 1 || l === 2 || l === 3 ? l : 3;
  }
  const NOMI_RUOLO = {
    pulsante: 'il pulsante', campo: 'il campo', casella: 'la casella', opzione: 'l\'opzione', collegamento: 'il collegamento',
    'voce-menu': 'la voce di menu', menu: 'il menu', scheda: 'la scheda', 'elemento-elenco': 'la voce', 'elemento-albero': 'la voce',
    tendina: 'la tendina', cursore: 'il cursore', cella: 'la cella', documento: 'il documento', testo: 'il testo',
  };
  // `x.direzione` la scrive il main con la sua tabella dei sinonimi (usoComputer.js): qui solo le quattro che ne escono.
  const VERSI = { su: 'verso l\'alto', giu: 'verso il basso', sinistra: 'verso sinistra', destra: 'verso destra' };
  function controllo(x) {
    const ruolo = NOMI_RUOLO[x.ruolo] || 'il controllo';
    return x.nome ? [`${ruolo} `, cit(x.nome)] : [ruolo];
  }
  // «in il campo» → «nel campo», «su la finestra» → «sulla finestra».
  const ARTICOLATE = { in: [['il ', 'nel '], ['lo ', 'nello '], ['la ', 'nella '], ['l\'', 'nell\'']], su: [['il ', 'sul '], ['lo ', 'sullo '], ['la ', 'sulla '], ['l\'', 'sull\'']] };
  function con(prep, parti) {
    const [primo, ...resto] = parti;
    const art = ARTICOLATE[prep].find(([a]) => primo.startsWith(a));
    return art ? [art[1] + primo.slice(art[0].length), ...resto] : [`${prep} ${primo}`, ...resto];
  }
  function gesto(a, x) {
    const c = x.controllo || x.fuoco ? controllo(x) : ['la finestra'];
    const dentro = !(x.controllo || x.fuoco) || ['campo', 'documento'].includes(x.ruolo);
    switch (x.gesto) {
      case 'leggi': return ['Leggere i controlli della finestra'];
      case 'clic': return ['Cliccare ', ...c];
      case 'doppio_clic': return ['Fare doppio clic ', ...con('su', c)];
      case 'clic_destro': return ['Aprire il menu del tasto destro ', ...con('su', c)];
      case 'scrivi': return ['Scrivere ', ...con('in', c), ' questo testo:\n', cit(String((a && a.testo) ?? ''), true)];
      case 'scorri': return ['Scorrere ', ...c, ` ${VERSI[x.direzione] || 'verso il basso'}`];
      case 'tasto': {
        // Un incolla mostra quello che arriva al campo, come una scrittura (#783).
        if (typeof x.appunti === 'string' && x.appunti) return ['Incollare ', ...con('in', c), ' questo testo:\n', cit(x.appunti, true)];
        const mod = Array.isArray(a && a.modificatori) ? a.modificatori.map(String) : [];
        return ['Premere ', cit([...mod, String((a && a.tasto) ?? '')].join('+'), true), ' ', ...con(dentro ? 'in' : 'su', c)];
      }
      default: return ['Un gesto su ', ...c];
    }
  }
  function descrivi(a) {
    const x = altraApp(a);
    if (!x || x.elenco) return 'Leggere quali finestre sono aperte sul computer';
    const app = x.applicazione ? cit(x.applicazione, true) : null;
    const win = x.finestra ? cit(x.finestra, true) : null;
    const dove = [...(app ? ['Applicazione: ', app] : []), ...(win ? [app ? '\nFinestra: ' : 'Finestra: ', win] : [])];
    const g = gesto(a, x);
    const motivo = x.livello === 3 || x.livello === 2 ? [].concat(percheDi(x)) : [];
    // Dopo un riquadro (il nome di una fonte) il punto andrebbe a capo da solo: la frase finisce col riquadro.
    const perche = motivo.length ? ['\n\nPerché te lo chiedo: ', ...motivo, ...(typeof motivo[motivo.length - 1] === 'string' ? ['.'] : [])] : [];
    // #1007 — il primo OK vale anche dopo: il riquadro lo dice, perché l'utente sappia cosa concede.
    const prima = x.primaVolta
      ? ['\n\nCol tuo sì Filo potrà usare questa applicazione anche le prossime volte; i gesti che cambiano qualcosa te li chiede '
        + 'comunque. Lo cambi in Preferenze, alla voce Altre applicazioni.']
      : [];
    return [...g, ...(dove.length ? ['\n\n', ...dove] : []), ...perche, ...prima];
  }
  // `x.da` (#783): da dove viene il testo, [{ testo, nome? }] scritto dal main con le provenienze della porta delle uscite.
  // I nomi (applicazione, finestra, file) li ha scritti altri: stanno in una citazione, come applicazione e finestra.
  function daDove(x) {
    const voci = (Array.isArray(x.da) ? x.da : []).filter((v) => v && typeof v.testo === 'string' && v.testo);
    if (!voci.length) return ['lette in questo compito'];
    const parti = [];
    voci.forEach((v, i) => {
      if (i) parti.push(i === voci.length - 1 ? ' e ' : ', ');
      parti.push(v.testo);
      if (typeof v.nome === 'string' && v.nome) parti.push(' ', cit(v.nome, true));
    });
    return parti;
  }
  function percheDi(x) {
    const m = String(x.motivo || '');
    if (m === 'exfil') return ['l\'altra applicazione riceve cose ', ...daDove(x)];
    if (m === 'tasto:incolla') return x.appunti ? 'incolla quello che hai negli appunti' : 'incolla quello che hai negli appunti, che Filo non vede';
    if (m === 'tasto:uscita') return 'in molte applicazioni quel tasto invia quello che c\'è scritto';
    if (m === 'a-capo') return 'il testo va a capo, e in molte applicazioni l\'a capo invia quello che c\'è scritto';
    if (m === 'tasto:distruttivi') return 'quel tasto può cancellare quello che è selezionato, e da Filo non si disfa';
    if (m === 'fuoco-ignoto') return 'Filo non sa quale controllo riceve il tasto';
    if (/:distruttivi$/.test(m)) return 'il controllo cancella o toglie qualcosa, e da Filo non si disfa';
    if (/:uscita$/.test(m)) return 'il controllo manda qualcosa ad altri';
    if (/:denaro$/.test(m)) return 'il controllo spende soldi';
    if (x.livello === 3) return 'Filo non riesce a capire con certezza cosa tocca';
    return 'cambia qualcosa in un\'altra applicazione, e da Filo non si disfa';
  }
  // Il gesto più pericoloso vuole le parole (#1908): il dato è il nome del controllo o il tasto. `R` = SN_RIQUADRO; null
  // quando basta un clic, e lì resta la domanda a pezzi di `descrivi`.
  const VERBI = {
    clic: ['Cliccare ', '', 'clicca', 'Clicca'], doppio_clic: ['Fare doppio clic ', 'su', 'clicca', 'Clicca'],
    clic_destro: ['Aprire il menu del tasto destro ', 'su', 'apri', 'Apri il menu'], scrivi: ['Scrivere ', 'in', 'scrivi', 'Scrivi'],
    incolla: ['Incollare ', 'in', 'incolla', 'Incolla'], scorri: ['Scorrere ', '', 'scorri', 'Scorri'], altro: ['Fare un gesto ', 'su', 'tocca', 'Fai'],
  };
  function riquadro(a, R) {
    const x = altraApp(a);
    if (!x || x.elenco || costo(a) !== 3) return null;
    const ruolo = x.controllo || x.fuoco || x.nome ? NOMI_RUOLO[x.ruolo] || 'il controllo' : 'la finestra';
    const nome = String(x.nome || '').trim();
    const dove = x.applicazione ? ` in ${String(x.applicazione).trim()}` : '';
    const incolla = x.gesto === 'tasto' && typeof x.appunti === 'string' && !!x.appunti;
    const perche = R.inRiga([].concat(percheDi(x))).replace(/\s+/g, ' ').trim();
    const fatti = [
      x.finestra ? R.inRiga(['Finestra: ', { citazione: String(x.finestra) }]) : '',
      x.gesto === 'tasto' && !incolla && (nome || x.controllo || x.fuoco) ? R.inRiga([`Il tasto va ${con('su', [ruolo])[0]}`, ...(nome ? [' ', { citazione: nome }] : [])]) : '',
      `Perché te lo chiedo: ${perche}`,
      x.primaVolta ? 'Col tuo sì Filo potrà usare questa applicazione anche le prossime volte; lo cambi in Preferenze, alla voce Altre applicazioni' : '',
    ];
    const base = { fatti, cosa: 'questo gesto' };
    if (x.gesto === 'tasto' && !incolla) {
      const tasto = [...(Array.isArray(a.modificatori) ? a.modificatori.map(String) : []), String(a.tasto ?? '')].filter(Boolean).join('+') || 'il tasto';
      return R.generico({ ...base, titolo: 'Premere ', dato: tasto, dopo: `${dove}?`, parole: `premi ${tasto}`, ok: 'Premi' });
    }
    const [Verbo, prep, verbo, ok] = VERBI[incolla ? 'incolla' : x.gesto] || VERBI.altro;
    const davanti = `${Verbo}${prep ? con(prep, [ruolo])[0] : ruolo}`;
    const testo = incolla ? x.appunti : x.gesto === 'scrivi' ? String(a.testo ?? '') : '';
    if (!nome) {
      const p = ruolo.replace(/^(?:il|lo|la|l')\s*/, '');
      const i = davanti.lastIndexOf(p);
      return R.generico({ ...base, testo, titolo: davanti.slice(0, i), dato: p, dopo: `${davanti.slice(i + p.length)}${dove}?`, parole: `${verbo} ${p}`, ok });
    }
    const p = R.parolaDistintiva(nome);
    const [prima, dato, dopo] = pezziDelTitolo(R.conDato(`${davanti} «`, nome, `»${dove}?`, p));
    return R.generico({ ...base, testo, titolo: prima, dato, dopo, parole: `${verbo} ${p}`, ok });
  }
  const pezziDelTitolo = ([prima, x, dopo]) => [prima, x.dato, dopo];
  function descriviFatto(a) {
    const o = (a && a._output) || {};
    const x = altraApp(a) || {};
    if (Array.isArray(o.elenco)) return 'Lette le finestre aperte';
    if (o.letta) return ['Letta la finestra ', cit(o.finestra || x.finestra || '', true)];
    if (o.fatto) return [...gesto(a, { ...x, gesto: o.gesto || x.gesto }), ' fatto'];
    return 'Gesto non fatto';
  }

  global.SN_RIQUADRO_ALTRA_APP = { altraApp, costo, descrivi, descriviFatto, riquadro };
})(typeof globalThis !== 'undefined' ? globalThis : self);
