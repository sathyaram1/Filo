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
    if (x && /:denaro$/.test(String(x.motivo || ''))) return 4;
    return l === 1 || l === 2 || l === 3 ? l : 3;
  }
  // Filo non sa che cosa tocca il gesto, o se ciò che elimina si recupera: lo rivede il guardiano coi fatti qui sotto.
  const elimina = (x) => /:distruttivi$/.test(String(x.motivo || ''));
  function ignota(a) {
    const x = altraApp(a);
    return !x || (costo(a) === 3 && (elimina(x) || ['', 'pixel', 'non-risolto', 'fuoco-ignoto'].includes(String(x.motivo || ''))));
  }
  function fatti(a) {
    const x = altraApp(a);
    if (!x) return [];
    // I nomi li sceglie l'altro programma, o la pagina che mostra: stanno citati, mai fra le parole del programma.
    const q = (v) => JSON.stringify(String(v));
    return [
      x.applicazione && `applicazione: ${q(x.applicazione)}`, x.finestra && `finestra: ${q(x.finestra)}`,
      x.nome ? `controllo: ${NOMI_RUOLO[x.ruolo] || 'controllo'} ${q(x.nome)}` : (x.controllo || x.fuoco) && 'controllo senza nome',
      elimina(x) && percheDi(x),
    ];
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
        if (x.appunti === true) return ['Incollare ', ...con('in', c), ' il testo che l\'utente ha negli appunti'];
        const mod = Array.isArray(a && a.modificatori) ? a.modificatori.map(String) : [];
        return ['Premere ', cit([...mod, String((a && a.tasto) ?? '')].join('+'), true), ' ', ...con(dentro ? 'in' : 'su', c)];
      }
      default: return ['Un gesto su ', ...c];
    }
  }
  // Gli appunti li vede l'utente nel riquadro, mai un modello né l'archivio: possono essere una password appena copiata,
  // e una corta nessun filtro la riconosce (#1762). Al loro posto resta il fatto che ci sono.
  function senzaAppunti(a) {
    const x = altraApp(a);
    return x && typeof x.appunti === 'string' && x.appunti ? { ...a, _altraApp: { ...x, appunti: true } } : a;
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
      ? ['\n\nCon OK Filo potrà usare questa applicazione anche le prossime volte; i gesti che cambiano qualcosa te li chiede '
        + 'comunque. Lo cambi in Preferenze, alla voce Altre applicazioni.']
      : [];
    if (!global.SN_DESTINATARI && typeof require === 'function') require('./destinatari.js');
    return [...g, ...(dove.length ? ['\n\n', ...dove] : []), ...global.SN_DESTINATARI.parti(x.destinatari), ...perche, ...prima];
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
  function descriviFatto(a) {
    const o = (a && a._output) || {};
    const x = altraApp(a) || {};
    if (Array.isArray(o.elenco)) return 'Lette le finestre aperte';
    if (o.letta) return ['Letta la finestra ', cit(o.finestra || x.finestra || '', true)];
    if (o.fatto) return [...gesto(a, { ...x, gesto: o.gesto || x.gesto }), ' fatto'];
    return 'Gesto non fatto';
  }

  global.SN_RIQUADRO_ALTRA_APP = { altraApp, costo, ignota, fatti, descrivi, descriviFatto, senzaAppunti };
})(typeof globalThis !== 'undefined' ? globalThis : self);
