// Le carte della home (#870): il catalogo di quelle che l'utente tiene a destra, la griglia delle app (#2781) e le mosse
// che cambiano la disposizione. Logica pura: niente storage né DOM, salva il main e disegna la home.
// Regole: patterns/le-carte-della-home-hanno-un-contratto-unico.md
(function (global) {
  'use strict';

  // L'ordine qui è la disposizione di chi non ha ancora spostato niente.
  const CARTE = [
    {
      id: 'editor', titolo: 'Editor', icona: 'editor', url: 'filo://editor/editor.html',
      nomi: ['editor', 'documenti', 'documento', 'file', 'appunti'],
    },
    {
      id: 'mazzi', titolo: 'Mazzi', icona: 'decks', url: 'filo://decks/decks.html',
      nomi: ['mazzi', 'mazzo', 'deck', 'decks', 'magic', 'mtg', 'deck builder'],
    },
    {
      id: 'suggerimenti', titolo: 'Filo ti suggerisce', icona: 'sparkles',
      nomi: ['suggerimenti', 'suggerimento', 'suggerisce', 'consigli', 'suggeriti', 'filo ti suggerisce'],
    },
    {
      id: 'rapide', titolo: 'Impostazioni rapide', icona: 'options', url: 'filo://preferences/preferences.html',
      nomi: ['impostazioni rapide', 'rapide', 'preferenze rapide'],
    },
    {
      id: 'chatPura', titolo: 'Chat pura', icona: 'models', url: 'filo://chatpura/chatpura.html',
      nomi: ['chat pura', 'chat coi modelli', 'confronta modelli', 'modelli a confronto', 'parla coi modelli'],
    },
    // Il gioco preinstallato (#1378), come il solitario: si gioca anche senza rete.
    {
      id: 'scacchissimi', titolo: 'Scacchissimi', icona: 'scacchissimi', url: 'filo://scacchissimi/scacchissimi.html',
      nomi: ['scacchissimi', 'scacchi', 'arthropod chess', 'gioco degli scacchi', 'giochi', 'gioco'],
    },
  ];

  // Le app che una carta non ce l'hanno: in «altro» restano un tasto.
  const APP = [
    { id: 'perDopo', titolo: 'Aperti per dopo', icona: 'saveForLater', url: 'filo://home/home.html', nomi: ['aperti per dopo', 'per dopo', 'perdopo', 'salvati per dopo'] },
    // Niente «download» fra i nomi: a parole quello è lo scaricamento a sinistra.
    { id: 'scaricamenti', titolo: 'Download', icona: 'download', url: 'filo://downloads/downloads.html', nomi: ['tasto dei download', 'tasto download', 'pagina dei download', 'app dei download'] },
    // L'id resta quello della Cronologia, che il quaderno sostituisce (#872): le disposizioni salvate lo citano.
    { id: 'cronologia', titolo: 'Memorie', icona: 'memory', url: 'filo://quaderno/quaderno.html', nomi: ['memorie', 'quaderno', 'quaderno delle memorie', 'cronologia'] },
    { id: 'bacheca', titolo: 'Bacheca', icona: 'checklist', url: 'filo://board/board.html', nomi: ['bacheca', 'segnalazioni'] },
    { id: 'ricorrenti', titolo: 'Ricorrenti', icona: 'repeat', url: 'filo://ricorrenti/ricorrenti.html', nomi: ['ricorrenti', 'compiti ricorrenti', 'cerca bonus'] },
  ];
  // Con la Bacheca in pausa (#1592) il suo tasto porta alle sole segnalazioni dell'utente: così lo vedono la home e
  // l'agente.
  const SEGNALAZIONI = { id: 'bacheca', titolo: 'Segnalazioni', icona: 'feedback', url: 'filo://board/board.html#segnalazioni' };
  // I tasti della griglia (#2372): le app, la ricerca nel filo e i comandi che stavano in alto a destra. Il «+» non è un
  // tasto: è fisso nell'ultimo posto e tiene quelli fuori vista.
  const TASTI = [
    { id: 'cerca', titolo: 'Cerca nel filo', icona: 'search', nomi: ['cerca', 'cerca nel filo', 'ricerca', 'ricerca nel filo', 'lente'] },
    // #4486: le cartelle del computer, nella colonna o a tutta scheda.
    { id: 'file', titolo: 'File', icona: 'folder', nomi: ['app file', 'app dei file', 'cartelle', 'file del computer', 'esplora file'] },
    ...APP,
    { id: 'impostazioni', titolo: 'Impostazioni', icona: 'options', comando: 'settings', nomi: ['impostazioni', 'opzioni', 'ingranaggio', 'menu delle impostazioni'] },
    { id: 'profilo', titolo: 'Profilo', icona: 'user', comando: 'account', nomi: ['profilo', 'account', 'accedi', 'avatar'] },
  ];
  // Le pastiglie della carta Impostazioni rapide: le disegna la home e le nomina la mappa dell'assistente (#2363).
  const PASTIGLIE = [
    { id: 'tema', etichetta: 'Tema scuro' }, { id: 'terminale', etichetta: 'Terminale' }, { id: 'anteprima', etichetta: 'Anteprima schede' },
  ];
  const INTERRUTTORI = { bluetooth: 'Bluetooth', wifi: 'Wi-Fi', muto: 'Muto' };
  // Le carte di sinistra per tipo, coi nomi che legge l'assistente.
  const ACCADE = { timer: 'timer', sveglia: 'sveglie', download: 'scaricamenti', avviso: 'avvisi', cornice: 'avvisi', crediti: 'uso di Filo', lavoro: 'lavori', ascolto: 'audio in ascolto', posta: 'avvisi della posta' };
  // L'elenco a parole delle carte di sinistra: lo leggono la mappa dell'assistente e il manifesto delle capacità.
  function nomiSinistra() {
    return unici(Object.values(ACCADE)).join(', ');
  }
  // Cosa fa il clic su ogni carta e tasto: la mappa della home dell'assistente si scrive da qui (#2363), e chi cambia un
  // clic cambia la frase accanto. Sentinella: tests/unit/mappaHome.test.mjs.
  const CLIC = {
    editor: 'voce → la sua pagina, carta → l\'app',
    mazzi: 'voce → la sua pagina, carta → l\'app',
    suggerimenti: 'clic → fa il suggerimento',
    rapide: 'pastiglie → accendi e spegni {pastiglie}; carta → le Preferenze',
    chatPura: 'voce → la sua pagina, carta → l\'app',
    scacchissimi: 'carta → il gioco',
    cerca: 'la ricerca nella colonna',
    file: 'le cartelle del computer nella colonna, poi a tutta scheda',
    perDopo: 'la sua pagina',
    scaricamenti: 'la sua pagina',
    cronologia: 'la sua pagina',
    bacheca: 'la sua pagina',
    ricorrenti: 'la sua pagina',
    impostazioni: 'il suo menu',
    profilo: 'il suo menu',
  };
  // Cosa fa ogni app, in poche parole: l'hover nell'elenco di tutte (#4310).
  const COSA_FA = {
    editor: 'Scrivi e riprendi i tuoi documenti', mazzi: 'I tuoi mazzi di carte da gioco', suggerimenti: 'Cosa potresti fare adesso',
    rapide: 'Tema, terminale e altri interruttori', chatPura: 'Parla con un modello alla volta, o con più insieme', scacchissimi: 'Gli scacchi con insetti e robot',
    file: 'Le cartelle e i file del computer', cerca: 'Ritrova una cosa detta in una conversazione',perDopo: 'Le pagine che hai messo da parte', scaricamenti: 'I file che hai scaricato',
    cronologia: 'Pagine visitate e conversazioni', bacheca: 'Idee e segnalazioni di tutti', ricorrenti: 'Le azioni che Filo ripete da solo',
    impostazioni: 'Cambia come si comporta Filo', profilo: 'Il tuo account',
    ora: 'L\'ora, la data e la prossima sveglia', batteria: 'Quanto dura e cosa la consuma', rete: 'Le reti Wi-Fi intorno a te',
    bluetooth: 'Collega cuffie, casse e altri dispositivi', volume: 'Volume, uscite audio e microfono',
  };
  const cosaFa = (v) => (v.titolo === SEGNALAZIONI.titolo ? 'Le tue segnalazioni' : COSA_FA[v.id] || v.titolo);
  const CLIC_COLLEGAMENTO = 'il sito o il programma';
  const CLIC_SISTEMA = 'un riquadro coi comandi';
  // Le voci del computer (#873) sono app della griglia (#2781): si spostano come le altre, ma si mostrano e si nascondono
  // con l'impostazione `homeSistema`, che decide anche se il main le legge. A parole valgono solo i nomi esatti.
  // L'elenco è quello di src/shared/sistema.js, che nelle pagine si carica prima di questo file.
  if (!global.SN_SISTEMA && typeof require === 'function') require('./sistema.js');
  const SISTEMA = global.SN_SISTEMA.CATALOGO;
  // Quelle che legge il computer prendono un posto solo quando il computer le dice (mossa `colloca`): una che non c'è
  // non lascia un buco fra le altre. L'ora c'è sempre.
  const SISTEMA_SEMPRE = SISTEMA.filter((s) => !s.dalComputer).map((s) => s.id);
  const DAL_COMPUTER = SISTEMA.filter((s) => s.dalComputer).map((s) => s.id);
  // La griglia (#2781): tre colonne per sette righe, l'ultimo posto è del «+». Un posto vuoto è un buco voluto. I conti
  // dei posti sono quelli di src/shared/grigliaApp.js, che nelle pagine si carica prima di questo file.
  if (!global.SN_GRIGLIA_APP && typeof require === 'function') require('./grigliaApp.js');
  const G = global.SN_GRIGLIA_APP;
  const { COLONNE } = G;
  const CELLE = 20;

  // Le misure [larghezza, altezza] di ogni app (#4310), la prima è quella con cui entra nella griglia; chi non c'è è
  // un'icona. Una misura in più c'è solo dove dice qualcosa in più.
  const ICONA = [[1, 1]];
  const MISURE = {
    ora: [[1, 1], [2, 1], [2, 2], [3, 2]],
    rete: [[1, 1], [2, 1]], bluetooth: [[1, 1], [2, 1]], volume: [[1, 1], [2, 1]], batteria: [[1, 1], [2, 1]],
    editor: [[3, 2], [1, 1], [3, 1], [3, 3]],
    mazzi: [[3, 2], [1, 1], [3, 1], [3, 3]],
    suggerimenti: [[3, 1], [1, 1], [3, 2]],
    rapide: [[3, 1], [1, 1], [3, 2]],
    chatPura: [[3, 1], [1, 1], [3, 2]],
    scacchissimi: [[1, 1], [3, 1]],
  };
  const misureDi = (id) => MISURE[id] || ICONA;
  // La griglia di chi non ha ancora toccato niente: [app, cella, misura]. Ogni posto è preso; quello di una voce che il
  // computer non dice va alla prima della riserva.
  const DI_PARTENZA = [
    ['ora', 0, [2, 2]], ['batteria', 2], ['rete', 5], ['volume', 6], ['bluetooth', 7], ['cerca', 8],
    ['editor', 9, [3, 2]], ['suggerimenti', 15, [3, 1]], ['perDopo', 18], ['scaricamenti', 19],
  ];
  const RISERVA = ['file', 'impostazioni', 'cronologia', 'bacheca', 'profilo'];

  const VERSIONE = 3;
  // Chiavi di carte di sinistra già passate (download di ieri, timer finiti): ordine e «tolta» sono solo
  // promemoria di com'erano, e oltre questi numeri cade il più vecchio.
  const TETTO_ORDINE = 200;
  const TETTO_NASCOSTE = 500;
  const TETTO_CHIAVE = 200;

  const IDS = CARTE.map((c) => c.id);
  const ID_TASTI = TASTI.map((t) => t.id);
  const ID_SISTEMA = SISTEMA.map((s) => s.id);
  // Le app che si usano nella colonna stessa: si aprono anche a parole («apri il Wi-Fi», #4310).
  const APP_IN_COLONNA = [...ID_SISTEMA.filter((id) => id !== 'ora'), 'cerca', 'file'];
  // I collegamenti dell'utente (siti e programmi, #2711) sono app della griglia come le altre: l'id è quello della voce
  // in src/shared/barraSiti.js col prefisso. Quali esistono lo dice la mossa `collegamenti`, che scrive il main.
  const PREFISSO_COLLEGAMENTO = 'sito:';
  const COLLEGAMENTO = new RegExp(`^${PREFISSO_COLLEGAMENTO.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\S{1,200}$`);
  const collegamento = (id) => typeof id === 'string' && COLLEGAMENTO.test(id);
  const carta = (id) => CARTE.find((c) => c.id === id) || null;
  const tasto = (id) => TASTI.find((t) => t.id === id) || null;
  const voceSistema = (id) => SISTEMA.find((s) => s.id === id) || null;
  const titoloDi = (id, nomi = {}) => (collegamento(id) ? nomi[id] || 'collegamento' : (carta(id) || tasto(id) || voceSistema(id) || { titolo: id }).titolo);
  // Chi può avere una lettera del doppio tocco (#2372): i tasti, e le carte che aprono un'app («Filo ti suggerisce» non
  // ha dove portare). La chiedono il salvataggio, le Preferenze, il tasto destro e la home che la esegue.
  const conLettera = () => [...TASTI, ...CARTE.filter((c) => c.url)];
  const prendeLettera = (id) => conLettera().find((t) => t.id === id) || null;
  const lista = (v) => (Array.isArray(v) ? v : []);
  const unici = (arr) => [...new Set(arr)];
  const chiaveValida = (k) => typeof k === 'string' && k.length > 0 && k.length <= TETTO_CHIAVE;

  function predefinita() {
    return normalizza({});
  }

  // Una carta o un'app che il catalogo non conosceva quando l'utente ha salvato prende il primo posto libero: tolto è
  // solo quello che l'utente ha tolto. Nella griglia stanno i tasti, le voci del computer e le carte tolte; nel «+»
  // (`riposti`) quello che l'utente ci ha messo, o che non ci sta più.
  // `unica`: le carte stanno solo nella griglia, e sotto non ce n'è nessuna; chi aveva disposto la home prima della
  // griglia unica (#4310) le tiene sotto, dove le aveva. `partenza`: nessuno l'ha ancora toccata, e si rifà da sola.
  // `misure`: [larghezza, altezza] delle app più grandi di un posto, il loro id sta nella cella in alto a sinistra.
  function normalizza(raw) {
    const r = raw && typeof raw === 'object' ? raw : {};
    const mai = !['griglia', 'tasti', 'destra', 'tolte', 'riposti'].some((k) => Array.isArray(r[k]));
    const unica = mai || r.unica === true || r.partenza === true;
    const tolte = unica ? IDS.slice() : unici(lista(r.tolte).filter((id) => IDS.includes(id)));
    const destra = unici(lista(r.destra).filter((id) => IDS.includes(id) && !tolte.includes(id)));
    for (const id of IDS) if (!destra.includes(id) && !tolte.includes(id)) destra.push(id);
    const catalogo = [...ID_TASTI, ...tolte, ...ID_SISTEMA];
    const app = (id) => catalogo.includes(id) || collegamento(id);
    const daPosare = [...ID_TASTI, ...tolte, ...SISTEMA_SEMPRE];
    const assenti = unici(lista(r.assenti).filter((id) => DAL_COMPUTER.includes(id)));
    let griglia = new Array(CELLE).fill(null);
    let misure = {};
    let riposti;
    if (mai || r.partenza === true) {
      ({ griglia, misure, riposti } = grigliaDiPartenza(assenti, r));
    } else if (Array.isArray(r.griglia)) {
      riposti = unici(lista(r.riposti).filter(app));
      const prese = new Set();
      r.griglia.slice(0, CELLE).forEach((id, c) => {
        if (!app(id) || riposti.includes(id) || griglia.includes(id) || prese.has(c)) return;
        const [w, h] = misuraSalvata(r.misure, id);
        const mie = G.celle({ c, w, h });
        const ciSta = G.dentro(c, w) === c && mie.every((x) => x < CELLE && !prese.has(x));
        if (ciSta && w * h > 1) misure[id] = [w, h];
        for (const x of ciSta ? mie : [c]) prese.add(x);
        griglia[c] = id;
      });
    } else {
      // La disposizione di prima (#2781): i tasti in vista nel loro ordine, poi quello che stava nel «+», che adesso
      // sta nella griglia.
      riposti = [];
      for (const id of unici([...lista(r.tasti), ...lista(r.riposti)])) {
        const i = griglia.indexOf(null);
        if (catalogo.includes(id) && i >= 0) griglia[i] = id;
      }
    }
    for (const id of daPosare) {
      if (griglia.includes(id) || riposti.includes(id)) continue;
      // Nella griglia unica un'app nuova del catalogo aspetta nel «+»: un posto vuoto l'ha voluto l'utente. File no: da
      // lì passano tutti i file del computer, e prende un posto vuoto se c'è.
      const i = unica && id !== 'file' ? -1 : liberaIn({ griglia, misure });
      if (i >= 0) griglia[i] = id;
      else riposti.push(id);
    }
    const sinistra = unici(lista(r.sinistra).filter(chiaveValida)).slice(0, TETTO_ORDINE);
    const nascoste = unici(lista(r.nascoste).filter(chiaveValida)).slice(-TETTO_NASCOSTE);
    // La disposizione dell'utente messa da parte da «ripristina» (#2556.1): una sola, l'ultima, senza la sua di prima.
    // Con lei le voci del computer che erano nascoste (`spente`): le tiene un'impostazione, non la griglia.
    const daParte = r.daParte && typeof r.daParte === 'object'
      ? { daParte: { ...senzaDaParte(normalizza({ ...r.daParte, daParte: null })), ...conSpente(r.daParte) } } : {};
    return {
      // Una disposizione più vecchia tiene la sua versione finché la mossa `rinnova` non l'ha guardata.
      versione: unica || r.versione === VERSIONE ? VERSIONE : 2,
      destra, tolte, griglia, riposti, sinistra, nascoste, assenti,
      ...(Object.keys(misure).length ? { misure } : {}), ...(unica ? { unica } : {}), ...(!unica && r.fissa === true ? { fissa: true } : {}),
      ...(mai || r.partenza === true ? { partenza: true } : {}), ...daParte,
    };
  }
  function misuraSalvata(misure, id) {
    const m = misure && typeof misure === 'object' && Object.prototype.hasOwnProperty.call(misure, id) ? misure[id] : null;
    return (Array.isArray(m) && misureDi(id).find((x) => x[0] === m[0] && x[1] === m[1])) || [1, 1];
  }
  // I posti come li conta grigliaApp.js, e ritorno.
  const postiDi = (l) => l.griglia.map((id, c) => { const [w, h] = (id && l.misure && l.misure[id]) || [1, 1]; return { id, c, w, h }; }).filter((p) => p.id);
  function conPosti(l, posti) {
    const griglia = new Array(CELLE).fill(null);
    const misure = {};
    for (const p of posti) { griglia[p.c] = p.id; if (p.w * p.h > 1) misure[p.id] = [p.w, p.h]; }
    return { ...l, griglia, misure };
  }
  const liberaIn = (l, w = 1, h = 1) => G.libera(postiDi(l), w, h, CELLE);

  // I collegamenti dell'utente sono l'unica cosa che entra in una griglia non toccata: prendono il posto delle icone
  // messe da Filo, che restano nel «+», e tengono quello che hanno.
  function grigliaDiPartenza(assenti, r) {
    const riserva = RISERVA.slice();
    const messe = DI_PARTENZA.map(([id, c, m]) => (assenti.includes(id) ? { id: riserva.shift(), c, w: 1, h: 1, riserva: true } : { id, c, w: m ? m[0] : 1, h: m ? m[1] : 1 }));
    const cedono = [...messe.filter((p) => p.riserva), ...['scaricamenti', 'perDopo'].map((id) => messe.find((p) => p.id === id))];
    const prima = lista(r.griglia);
    const suoi = unici([...prima, ...lista(r.riposti)].filter(collegamento));
    const posti = new Map();
    for (const id of suoi) { const p = cedono.find((x) => x.c === prima.indexOf(id)); if (p) posti.set(p, id); }
    for (const id of suoi) { const p = [...posti.values()].includes(id) ? null : cedono.find((x) => !posti.has(x)); if (p) posti.set(p, id); }
    const { griglia, misure } = conPosti({}, messe.map((p) => (posti.has(p) ? { ...p, id: posti.get(p) } : p)));
    const riposti = [...ID_TASTI, ...IDS, ...suoi].filter((id) => !griglia.includes(id));
    return { griglia, misure, riposti };
  }
  const conSpente = (l) => (l && Array.isArray(l.spente) ? { spente: ID_SISTEMA.filter((id) => l.spente.includes(id)) } : {});
  function senzaDaParte(l) {
    const { daParte, ...resto } = l;
    return resto;
  }

  // Le voci che il computer non dice (`assenti`, scritte dalla home a ogni lettura) tengono il loro posto nella griglia
  // salvata ma non si vedono e non lasciano un buco (#2781.2): lo chiudono solo le app che le seguono fino al primo
  // posto vuoto, che diventa doppio, così un'app messa dopo un vuoto non si muove (#2781.3). La home, le mosse e Filo
  // contano i posti di questa. `rientri`: [posto, voce] nell'ordine in cui escono, per rifare la salvata.
  // Nella griglia unica, e in quella dove l'utente ha dato una misura a un'app (`fissa`), nessuna app scala: il posto
  // della voce resta vuoto, e lei ci torna se è ancora libero.
  const ferma = (l) => !!(l.unica || l.fissa);
  function senzaAssenti(l) {
    if (ferma(l)) return { griglia: l.griglia.map((id) => (l.assenti.includes(id) ? null : id)), rientri: [] };
    const g = l.griglia.slice();
    const rientri = [];
    for (let p = 0; p < g.length;) {
      if (!g[p] || !l.assenti.includes(g[p])) { p += 1; continue; }
      const vuoto = g.indexOf(null, p + 1);
      rientri.push([p, g[p]]);
      g.splice(p, 1);
      if (vuoto >= 0) g.splice(vuoto - 1, 0, null);
      else g.push(null);
    }
    return { griglia: g, rientri };
  }
  const vistaDi = (l) => senzaAssenti(l).griglia;
  const vista = (raw) => vistaDi(normalizza(raw));
  // I posti che si vedono, con le misure: { id, c, w, h }.
  const posti = (raw) => { const l = normalizza(raw); return postiDi({ ...l, griglia: vistaDi(l) }); };

  // Dopo una mossa la griglia vista torna salvata, all'inverso: ogni voce assente rientra nel suo posto della vista di
  // prima e il doppio vuoto che la segue torna uno. Se quel vuoto l'utente l'ha riempito, rientrando la voce
  // sposterebbe le app appena posate: perde il posto e, tornata, prende il primo libero.
  function salvataDa(vistaNuova, l) {
    const g = vistaNuova.slice();
    const { rientri } = senzaAssenti(l);
    for (let i = rientri.length - 1; i >= 0; i -= 1) {
      const [p, id] = rientri[i];
      const vuoto = g.indexOf(null, p);
      if (vuoto < 0 || (vuoto < g.length - 1 && g[vuoto + 1] != null)) continue;
      g.splice(vuoto, 1);
      g.splice(p, 0, id);
    }
    return g;
  }
  // Una mossa sulla griglia si fa su quella che si vede. → [layout, errore?]. `spente`: le voci del computer che l'utente
  // ha nascosto, il cui posto si vede vuoto e quindi si può prendere.
  function inVista(l, fai, spente = []) {
    if (!ferma(l)) {
      const [n, errore] = fai({ ...l, griglia: vistaDi(l) });
      if (errore) return [l, errore];
      // La prima misura data in una griglia che scalava la ferma com'è sullo schermo.
      if (Object.keys(n.misure || {}).length) return [{ ...n, fissa: true }];
      return [{ ...n, griglia: salvataDa(n.griglia, l) }];
    }
    const via = [...l.assenti, ...spente];
    const [n, errore] = fai({ ...l, griglia: l.griglia.map((id) => (via.includes(id) ? null : id)) });
    if (errore) return [l, errore];
    const finali = postiDi(n);
    for (const p of postiDi(l)) {
      if (!via.includes(p.id) || finali.some((x) => x.id === p.id)) continue;
      const prese = G.occupate(finali);
      if (G.celle(p).every((c) => !prese.has(c))) finali.push(p);
    }
    return [conPosti(n, finali)];
  }

  // Le voci del computer nascoste che stanno nel «+», per la home e per Filo: quelle che il computer dice, secondo
  // l'ultima lettura registrata. `visibili`: SN_SISTEMA.vociVisibili.
  function vociNelPiu(raw, visibili) {
    const l = normalizza(raw);
    const v = visibili && typeof visibili === 'object' ? visibili : {};
    return ID_SISTEMA.filter((id) => v[id] === false && !l.assenti.includes(id));
  }

  function senzaAccenti(s) {
    return String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  }

  function pulisciNome(nome) {
    // L'articolo vuole lo spazio dopo (o l'apostrofo): «impostazioni» non comincia con «i».
    return senzaAccenti(nome).replace(/^(?:(?:la|il|lo|le|i|gli)\s+|l'\s*)/, '').replace(/^carta\s+(de(i|gli|ll[ae']?|l)\s*)?/, '').trim();
  }

  // Il nome come lo dice l'utente («la carta dei mazzi», «Editor», «il tasto delle impostazioni») → id del catalogo
  // delle carte o dei tasti, o null. `esatto`: niente nomi contenuti nella frase («il file scaricato» non è l'Editor).
  // Un tasto si riconosce solo dai suoi nomi: il titolo «Download» a parole è lo scaricamento a sinistra.
  function risolvi(nome, { esatto = false } = {}) {
    if (collegamento(String(nome == null ? '' : nome).trim())) return String(nome).trim();
    const intero = pulisciNome(nome);
    const s = intero.replace(/^tasto\s+(de(i|gli|ll[ae']?|l)\s*)?/, '').trim();
    if (!s) return null;
    if (IDS.includes(s)) return s;
    for (const c of CARTE) if (senzaAccenti(c.titolo) === s || c.nomi.includes(s)) return c.id;
    for (const t of TASTI) if (t.nomi.includes(s) || t.nomi.includes(intero)) return t.id;
    for (const v of SISTEMA) if (v.nomi.includes(s) || v.nomi.includes(intero)) return v.id;
    if (esatto) return null;
    for (const c of CARTE) if (c.nomi.some((n) => s.includes(n))) return c.id;
    for (const t of TASTI) if (t.nomi.some((n) => s.includes(n))) return t.id;
    return null;
  }
  // L'app accanto a cui metterne un'altra («prima di Download»): qui il titolo sull'icona è l'app, non lo scaricamento.
  const risolviRiferimento = (nome) => risolvi(nome, { esatto: true })
    || (TASTI.find((t) => senzaAccenti(t.titolo) === pulisciNome(nome)) || {}).id || risolvi(nome);

  // ===== La colonna di sinistra: una regola sola per la home e per la chat =====
  // Uno scaricamento finito resta fra le cose accadute per un giorno: dopo lo si ritrova nei Download.
  const DOWNLOAD_RECENTE_MS = 24 * 60 * 60 * 1000;
  // Anche uno fermo per lo spazio o per un accesso (#4307): aspetta qualcosa dall'utente, e resta finché non arriva.
  const nonConcluso = (r) => !global.SN_AZIONI_SCARICAMENTO.svuotabile(r);
  function downloadVisibile(r, ora = Date.now()) {
    if (!r || !r.id) return false;
    if (nonConcluso(r)) return true;
    if (r.state !== 'completed' && r.state !== 'interrupted') return false;
    const fine = Date.parse(r.endedAt || r.startedAt || '');
    return Number.isFinite(fine) && ora - fine < DOWNLOAD_RECENTE_MS;
  }
  // Un lavoro diventa carta dopo qualche secondo (una risposta di un attimo non fa lampeggiare la colonna), e mai
  // nella conversazione che lo fa: lì si vede già al centro, e per la chat la richiesta in corso non è una carta.
  const LAVORO_LUNGO_MS = 3000;
  function lavoriAltrove(lavori, chat, ora = Date.now()) {
    return lista(lavori).filter((l) => l && l.id && !(chat && l.chat === chat) && ora - (Number(l.iniziato) || 0) >= LAVORO_LUNGO_MS);
  }
  const scadenza = (t) => { const v = Date.parse(t && t.endsAt); return Number.isFinite(v) ? v : Infinity; };
  const nomeTimer = (t) => t.label || (t.kind === 'alarm' ? 'Sveglia' : 'Timer');

  // Le chiavi delle carte che un avviso può nominare per farsi assorbire (#2390): chi avvisa le chiede qui, dove
  // nascono le carte, e chi le riceve le controlla con `cartaDiAvviso`.
  const chiaveTimer = (id) => `timer:${id}`;
  const chiaveDownload = (id) => `download:${id}`;
  const CARTA_DI_AVVISO = new RegExp(`^(${[chiaveTimer(''), chiaveDownload('')].join('|')})[A-Za-z0-9_-]{1,80}$`);
  const cartaDiAvviso = (k) => (typeof k === 'string' && CARTA_DI_AVVISO.test(k) ? k : '');

  // Le carte la cui frase «Apri nel filo» ripete un nome scelto da un sito o da chi ha fatto il file: nella chat entra
  // come testo di altri, non come parole di Filo. La home e il main leggono la provenienza da qui.
  const FRASI_DI_ALTRI = Object.freeze({ download: 'dal nome di un file scaricato', audio: 'dal nome di un file audio', posta: 'da una mail letta in sottofondo', riavvio: 'dal nome di un programma del computer' });

  // La posta letta in sottofondo (#535): dal riassunto del main (services/postaAvvisi.js) alle carte, prima il conto del
  // giro. Il titolo, che la chat legge, dice il mittente e non le parole della mail.
  function cartePosta(h) {
    if (!h || typeof h !== 'object') return [];
    const chi = (a) => (a.da && a.da.indirizzo) || 'un mittente senza indirizzo';
    return [
      ...(h.contatore ? [{ k: 'giro', id: 'giro', titolo: 'Lettura della posta', ...h.contatore }] : []),
      ...lista(h.avvisi).map((a) => ({ ...a, k: 'avviso', titolo: `Posta da ${chi(a)}` })),
      ...(h.altri > 0 ? [{ k: 'altri', id: 'altri', titolo: 'Altri avvisi della posta', quanti: h.altri }] : []),
      ...lista(h.zittite).map((z) => ({ ...z, k: 'zitta', id: `zitta-${z.classe}`, titolo: 'Avvisi della posta spenti' })),
    ];
  }

  // Gli avvisi volati nella colonna della home (#2390) stanno in cima, i più recenti per primi, finché li si chiude.
  // Quello che racconta una cosa che ha già la sua carta non è una carta in più: è quella.
  function avvisiVolati(cornice, chiavi) {
    return lista(cornice).filter((a) => a && a.id && !(a.carta && chiavi.has(a.carta))).map((a) => ({
      chiave: `cornice:${a.id}`, tipo: 'cornice', titolo: String(a.testo || a.titolo || 'avviso'), ref: a, fissa: true,
    }));
  }

  // Le carte di sinistra nell'ordine in cui si vedono, senza le nascoste: gli avvisi volati, i Crediti e ciò che
  // suona in cima, poi le altre nell'ordine dell'utente (le nuove davanti, nell'ordine di Filo: ascolto, lavori, scaricamenti
  // in corso, timer per scadenza, avvisi, scaricamenti finiti). Ogni voce porta `ref`, la cosa da cui la carta nasce.
  // `chat`: la conversazione di chi guarda; `cornice`: gli avvisi volati nella colonna della sua finestra.
  function sinistra({ timers = [], notifiche = [], downloads = [], lavori = [], crediti = false, chat = null, cornice = [], ascolto = null, posta = [] } = {}, layout, ora = Date.now()) {
    const nascoste = new Set(normalizza(layout).nascoste);
    const voce = (chiave, tipo, titolo, ref) => ({ chiave, tipo, titolo, ref });
    const vT = (t) => voce(chiaveTimer(t.id), t.kind === 'alarm' ? 'sveglia' : 'timer', nomeTimer(t), t);
    const vD = (r) => voce(chiaveDownload(r.id), 'download', r.filename || 'download', r);
    // `fissa`: sta in cima per regola, quindi né si sposta né la si scavalca (menu, trascinamento, chat).
    const cima = [];
    if (crediti && !nascoste.has('crediti')) cima.push(voce('crediti', 'crediti', 'Uso di Filo', null));
    for (const t of lista(timers).filter((x) => x && x.ringing)) cima.push(vT(t));
    for (const v of cima) v.fissa = true;
    const vis = lista(downloads).filter((r) => downloadVisibile(r, ora));
    const resto = [
      ...(ascolto ? [voce('ascolto', 'ascolto', ascolto.titolo || 'audio', ascolto)] : []),
      ...lavoriAltrove(lavori, chat, ora).map((l) => voce(`lavoro:${l.id}`, 'lavoro', l.testo || 'lavoro in corso', l)),
      ...vis.filter(nonConcluso).map(vD),
      ...lista(timers).filter((x) => x && !x.ringing).sort((a, b) => scadenza(a) - scadenza(b)).map(vT),
      ...lista(notifiche).filter((n) => n && n.id).map((n) => voce(`avviso:${n.id}`, 'avviso', String(n.text || ''), n)),
      ...lista(posta).map((p) => voce(`posta:${p.id}`, 'posta', p.titolo, p)),
      ...vis.filter((r) => !nonConcluso(r)).map(vD),
    ].filter((v) => !nascoste.has(v.chiave));
    const perChiave = new Map(resto.map((v) => [v.chiave, v]));
    const voci = [...cima, ...ordinaSinistra(resto.map((v) => v.chiave), layout).map((k) => perChiave.get(k))];
    return [...avvisiVolati(cornice, new Set(voci.map((v) => v.chiave))), ...voci];
  }

  // La pagina di Filo a cui porta un avviso (#855), scritta dal main in `action.apri`: solo un indirizzo filo://, e
  // gli avvisi che non la portano restano come sono.
  function paginaDiAvviso(n) {
    const a = n && n.action && typeof n.action === 'object' ? n.action : null;
    const url = a && typeof a.apri === 'string' ? a.apri.trim() : '';
    if (!/^filo:\/\/[a-z0-9-]+\/\S*$/i.test(url)) return null;
    const etichetta = typeof a.etichetta === 'string' && a.etichetta.trim() ? a.etichetta.trim() : 'Apri';
    return { url, etichetta };
  }

  // Le carte di sinistra che l'utente ha tolto e che ci sarebbero ancora: stanno in «altro», da cui si rimettono una per una.
  function nascosteSinistra(dati, layout, ora = Date.now()) {
    const l = normalizza(layout);
    const nascoste = new Set(l.nascoste);
    return sinistra(dati, { ...l, nascoste: [] }, ora).filter((v) => v.tipo !== 'cornice' && nascoste.has(v.chiave));
  }

  // Il primo incontro (#1661): finché l'accoglienza non si è chiusa la home tiene solo la colonna di sinistra, se la
  // strada per cominciare è una (i Crediti, o l'intervista). Senza un modello da scegliere resta intera: quella strada
  // sta fra i suggerimenti. `onb`: lo stato dell'accoglienza; `motivo`: SN_CONST.whyCannotServe ('' se Filo risponde).
  function primoIncontro(onb, motivo) {
    const s = onb && typeof onb === 'object' ? onb : {};
    return !s.done && s.rifatta !== true && (motivo === '' || motivo === 'chiave');
  }
  // Tolta la carta dei Crediti l'utente ha scelto la home intera, da cui la rimette. `crediti`: la carta ci sarebbe.
  function homeRidotta(primo, layout, crediti) {
    return !!primo && !(crediti && normalizza(layout).nascoste.includes('crediti'));
  }

  const TIPI_SINISTRA = {
    timer: ['timer'], sveglia: ['sveglia', 'sveglie'], download: ['scaricamento', 'scaricamenti', 'download', 'file scaricato'],
    avviso: ['avviso', 'avvisi', 'notifica', 'notifiche'], lavoro: ['lavoro', 'lavori', 'comando'], crediti: ['crediti'],
    ascolto: ['in ascolto', 'ascolto', 'musica', 'audio'],
    posta: ['posta', 'mail', 'email', 'avvisi della posta', 'avviso della posta'],
  };
  // Per chi parla, un avviso volato nella colonna è un avviso come gli altri.
  const STESSO_NOME = { avviso: ['avviso', 'cornice'] };
  const diTipo = (tipo) => (v) => (STESSO_NOME[tipo] || [tipo]).includes(v.tipo);
  // Di una carta di sinistra spostata o tolta a mano l'appunto di Filo dice il tipo: il nome di un file o di una mail
  // l'ha scelto un altro.
  const nomeDelTipo = (tipo) => (Object.entries(TIPI_SINISTRA).find(([t]) => diTipo(t)({ tipo })) || ['', ['']])[1][0];
  // Le carte di sinistra che l'utente intende con un nome («l'avviso del backup», «gli avvisi», la chiave della
  // carta). `perTipo`: il nome era solo il tipo, quindi valgono tutte quelle di quel tipo. `tipo`: il nome ne
  // nomina uno, quindi la carta cercata è di sinistra anche se non si trova.
  const VUOTE = ['del', 'dei', 'della', 'delle', 'dello', 'degli', 'per', 'con', 'che', 'dalla', 'home'];
  function trovaSinistra(nome, voci) {
    const tutte = lista(voci);
    const raw = String(nome == null ? '' : nome).trim();
    const esatta = tutte.find((v) => v.chiave === raw);
    if (esatta) return { voci: [esatta], perTipo: false, tipo: esatta.tipo };
    const s = pulisciNome(raw).replace(/^(de(i|gli|ll[ae']?|l)|di)\s*/, '');
    if (!s) return { voci: [], perTipo: false, tipo: null };
    for (const [tipo, nomi] of Object.entries(TIPI_SINISTRA)) {
      if (nomi.includes(s)) return { voci: tutte.filter(diTipo(tipo)), perTipo: true, tipo };
    }
    const tit = (v) => senzaAccenti(v.titolo);
    const parole = s.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
    const tipo = (Object.entries(TIPI_SINISTRA).find(([, nomi]) => nomi.some((n) => parole.includes(n) || s.includes(`${n} `))) || [null])[0];
    const candidate = tipo ? tutte.filter(diTipo(tipo)) : tutte;
    let trovate = candidate.filter((v) => tit(v) === s);
    if (!trovate.length) trovate = candidate.filter((v) => tit(v).length > 1 && (tit(v).includes(s) || s.includes(tit(v))));
    if (!trovate.length) {
      const piene = parole.filter((w) => !VUOTE.includes(w) && !Object.values(TIPI_SINISTRA).flat().includes(w));
      if (piene.length) trovate = candidate.filter((v) => piene.every((w) => tit(v).includes(w)));
      // «togli lo scaricamento» detto con altre parole: se di quel tipo ce n'è uno solo, è quello.
      if (!trovate.length && tipo && candidate.length === 1) trovate = candidate;
    }
    return { voci: trovate, perTipo: false, tipo };
  }

  // Mette `id` prima di `prima` (null = in fondo). Un `prima` che non c'è vale «in fondo».
  function inserisci(arr, id, prima) {
    const senza = arr.filter((x) => x !== id);
    const at = prima != null ? senza.indexOf(prima) : -1;
    if (at < 0) senza.push(id);
    else senza.splice(at, 0, id);
    return senza;
  }

  // Un verso in una lista di carte (destra e sinistra): un posto su o giù, e «prima» e «dopo» come nella griglia.
  const PASSI_LISTA = { su: -1, giu: 1, prima: -1, dopo: 1 };
  // Il posto di `id` dopo `verso`, contato nella lista senza di lui; undefined se il verso in una lista non vale.
  function postoInLista(lista, id, verso) {
    const n = lista.filter((x) => x !== id).length;
    if (verso === 'cima') return 0;
    if (verso === 'fondo') return n;
    if (!Object.prototype.hasOwnProperty.call(PASSI_LISTA, verso)) return undefined;
    return Math.min(n, Math.max(0, lista.indexOf(id) + PASSI_LISTA[verso]));
  }

  function primaDa(destra, id, verso) {
    const at = postoInLista(destra, id, verso);
    return at === undefined ? undefined : destra.filter((x) => x !== id)[at] ?? null;
  }

  const uguali = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  const GRIGLIA_PIENA = 'la griglia è piena: prima togli o rimpicciolisci un\'app';
  const NON_ENTRA = 'lì non ci sta: prima togli, sposta o rimpicciolisci un\'app';
  // L'avviso di chi è finito nel «+» chiuso: il nuovo che non ci sta, o l'app che gli ha fatto posto (#2711.2). Una
  // frase sola per l'avviso, la riga della chat e Filo; a pezzi, un nome può essere un riquadro `{ citazione }`.
  function partiNelPiu(nomi) {
    const n = lista(nomi).filter((x) => (typeof x === 'string' ? x : x && x.citazione));
    if (!n.length) return [];
    const out = [];
    n.forEach((x, i) => { if (i) out.push(i === n.length - 1 ? ' e ' : ', '); out.push(x); });
    out.push(` ${n.length === 1 ? 'è' : 'sono'} nel «+»: le app della home sono piene`);
    return out;
  }
  const fraseNelPiu = (nomi) => partiNelPiu(nomi).map((p) => (typeof p === 'string' ? p : p.citazione)).join('');
  const cellaValida = (n) => (Number.isInteger(n) && n >= 0 && n < CELLE ? n : null);
  const { PASSI } = G;
  // Il rifiuto dice le parole buone, lette dalla tabella dei passi che le accetta, così chi l'ha chiesto (di solito il
  // modello) riprova con una di quelle.
  const paroleDi = (passi) => [...Object.keys(passi), 'cima', 'fondo'];
  const sconosciuto = (passi) => { const p = paroleDi(passi); return `verso sconosciuto: ${p.slice(0, -1).join(', ')} o ${p[p.length - 1]}`; };
  const VERSO_SCONOSCIUTO = sconosciuto(PASSI_LISTA);
  const VERSO_SCONOSCIUTO_GRIGLIA = sconosciuto(PASSI);
  // I versi che valgono ovunque, per lo strumento del modello: quelli delle liste, che la griglia accetta tutti
  // (sentinella in tests/unit/carteHome.test.mjs).
  const VERSI = paroleDi(PASSI_LISTA);

  // `id` nel posto `cella`: chi ci stava prende il posto lasciato libero, così nient'altro si muove. Se `id` arriva da
  // fuori della griglia chi ci stava va nel primo posto libero, o nel «+» se non ce n'è.
  // Con un'app più grande di un posto (#4310) chi si sposta scambia il posto con chi trova, se ci sta, e altrimenti non
  // va: spostando, nessun'altra app salta altrove. Chi cresce o entra manda chi copre nel primo posto che lo tiene.
  // → [layout, errore?]
  function posa(l, id, cella, misura = null) {
    const posti = postiDi(l);
    const prima = posti.find((p) => p.id === id);
    const [w, h] = misura || (prima ? [prima.w, prima.h] : [1, 1]);
    const mio = { id, c: G.dentro(cella, w), w, h };
    const mie = G.celle(mio);
    if (mie[mie.length - 1] >= CELLE) return [l, NON_ENTRA];
    const con = (finali, fuori = []) => [{ ...conPosti(l, finali), riposti: [...l.riposti.filter((x) => x !== id), ...fuori] }];
    const sotto = posti.filter((p) => p.id !== id && G.celle(p).some((c) => mie.includes(c)));
    const fermi = posti.filter((p) => p.id !== id && !sotto.includes(p));
    if (!sotto.length) return con([...fermi, mio]);
    if (prima && prima.w === w && prima.h === h) {
      const r = G.posa(posti, id, mio.c, { celleMax: CELLE });
      const lasciate = G.celle(prima);
      const scambio = r.posti.every((p) => p.id === id || fermi.some((f) => f.id === p.id && f.c === p.c)
        || (sotto.some((s) => s.id === p.id) && G.celle(p).every((c) => lasciate.includes(c) && !mie.includes(c))));
      return scambio ? con(r.posti) : [l, NON_ENTRA];
    }
    const messi = [...fermi, mio];
    const fuori = [];
    for (const p of sotto.slice().sort((a, b) => b.w * b.h - a.w * a.h)) {
      const icone = p.w * p.h === 1 && w * h === 1;
      const c = icone || w * h > 1 ? G.libera(messi, p.w, p.h, CELLE) : -1;
      if (c >= 0) messi.push({ ...p, c });
      else if (icone) fuori.push(p.id);
      else return [l, NON_ENTRA];
    }
    return con(messi, fuori);
  }

  // Le app (collegamenti, voci del computer) che non stanno né nella griglia né nel «+», nel primo posto libero, poi nel «+».
  function posaMancanti(l, ids) {
    let x = l;
    for (const id of ids) {
      if (x.griglia.includes(id) || x.riposti.includes(id)) continue;
      const libero = liberaIn(x);
      x = libero >= 0 ? posa(x, id, libero)[0] : { ...x, riposti: [...x.riposti, id] };
    }
    return x;
  }

  // Le misure con cui un'app prova a entrare: nella griglia unica la sua, poi le più piccole.
  function misureIngresso(l, id) {
    const [sua, ...altre] = misureDi(id);
    if (!l.unica) return ICONA;
    return [sua, ...altre.filter((m) => m[0] * m[1] < sua[0] * sua[1]).sort((a, b) => b[0] * b[1] - a[0] * a[1])];
  }

  // In fondo alla griglia un'app grande sale quanto basta per starci: il bordo non è un motivo per dire di no.
  function sale(c, [w, h]) {
    let su = c;
    while (su >= COLONNE && G.riga(su) * COLONNE + (h - 1) * COLONNE + G.dentro(su, w) % COLONNE + w - 1 >= CELLE) su -= COLONNE;
    return su;
  }

  // `id` cambia misura: quella chiesta, o un passo più grande o più piccola.
  function ridimensiona(l, id, m) {
    const qui = postiDi(l).find((p) => p.id === id);
    const scala = misureDi(id).slice().sort((a, b) => a[0] * a[1] - b[0] * b[1]);
    if (scala.length < 2) return [l, `ha una misura sola: cambiano ${unici(Object.keys(MISURE)).map((x) => titoloDi(x)).join(', ')}`];
    if (!qui) return [l, 'è nel «+»: prima va messa nella griglia'];
    const adesso = scala.findIndex((x) => x[0] === qui.w && x[1] === qui.h);
    const meta = Array.isArray(m.misura) ? scala.find((x) => x[0] === m.misura[0] && x[1] === m.misura[1]) : scala[adesso + Math.sign(Number(m.passo) || 0)];
    if (!meta) return [l, Array.isArray(m.misura) ? 'questa misura non ce l\'ha' : Number(m.passo) > 0 ? 'è già alla misura più grande' : 'è già alla misura più piccola'];
    return posa(l, id, sale(qui.c, meta), meta);
  }

  // Quello che una disposizione porta e che non è una scelta dell'utente sul posto: le voci che il computer dice, poi i
  // collegamenti. Tornando di partenza o alla propria disposizione restano.
  function restano(l) {
    const app = [...l.griglia, ...l.riposti].filter(Boolean);
    return unici([...ID_SISTEMA.filter((id) => app.includes(id) && !l.assenti.includes(id)), ...app.filter(collegamento)]);
  }
  // Anche le carte di sinistra solo nascoste tornano a vedersi: «come all'inizio» vale per tutta la home.
  const diSerie = (l) => normalizza({ partenza: true, assenti: l.assenti, griglia: l.griglia.filter(collegamento), riposti: l.riposti.filter(collegamento) });
  // La disposizione è già quella di partenza? `spente`: le voci del computer che l'utente ha messo nel «+» (`vociNelPiu`),
  // che alla partenza si vedono.
  function diPartenza(raw, spente) {
    if (lista(spente).length) return false;
    const l = normalizza(raw);
    return !!l.partenza && !l.sinistra.length && !l.nascoste.length;
  }

  // La disposizione di partenza di prima della griglia unica (versione 2): serve a riconoscere chi non l'ha mai toccata.
  const predefinitaDiPrima = () => normalizza({ versione: 2, destra: IDS, tasti: [] });
  // Le app aggiunte al catalogo dopo la prima griglia: a chi l'aveva già stanno in coda, dopo le voci del computer.
  const ARRIVATE_DOPO = [[], ['file'], ['ricorrenti', 'file']];
  function maiToccata(l) {
    if (l.daParte || l.fissa || l.tolte.length || !uguali(l.destra, IDS) || l.riposti.some((id) => !l.assenti.includes(id))) return false;
    const v = vistaDi(l);
    const voci = ID_SISTEMA.filter((id) => v.includes(id));
    const piena = (ids) => uguali(v, [...ids, ...new Array(CELLE - ids.length).fill(null)]);
    return piena([...ID_TASTI, ...voci]) || piena([...ID_TASTI.filter((id) => !ARRIVATE_DOPO.includes(id)), ...voci, ...ARRIVATE_DOPO]);
  }

  // Le mosse sulle app della griglia (tasti, voci del computer, carte tolte): «togli» le mette nel «+», «aggiungi» le
  // riporta nel primo posto libero, «sposta» le porta in un posto (`cella`, quello di `rif` o un `verso`); senza un posto,
  // chi è fuori dalla griglia va nel primo libero.
  // → [layout, errore?]
  function mossaGriglia(l, tipo, id, m, rif) {
    const dove = l.griglia.indexOf(id);
    const cella = cellaValida(m.cella);
    const suRif = rif && rif !== id && l.griglia.includes(rif) ? l.griglia.indexOf(rif) : null;
    // Chi entra da fuori prova le sue misure, dalla più sua; il primo rifiuto è quello che si dice.
    const mette = (c) => {
      const misure = dove >= 0 ? [(l.misure && l.misure[id]) || ICONA[0]] : misureIngresso(l, id);
      const prove = misure.map((m2) => posa(l, id, sale(c, m2), m2));
      return prove.find((p) => !p[1]) || prove[0];
    };
    const primoCheVa = (celle) => celle.map(mette).find((p) => !p[1]) || [l, GRIGLIA_PIENA];
    const tutte = Array.from({ length: CELLE }, (_, i) => i);
    if (tipo === 'misura') return ridimensiona(l, id, m);
    if (tipo === 'togli') {
      if (ID_SISTEMA.includes(id)) return [l, 'le voci del computer non vanno nel «+»: si nascondono dalla loro impostazione'];
      return [{ ...l, griglia: l.griglia.map((x) => (x === id ? null : x)), riposti: [...l.riposti.filter((x) => x !== id), id] }];
    }
    if (tipo !== 'aggiungi' && tipo !== 'sposta') return [l, 'mossa sconosciuta'];
    if ((tipo === 'aggiungi' || dove < 0) && cella == null && suRif == null && !m.verso) {
      if (dove >= 0) return [l];
      for (const [w, h] of misureIngresso(l, id)) {
        const libero = liberaIn(l, w, h);
        if (libero >= 0) return posa(l, id, libero, [w, h]);
      }
      return [l, GRIGLIA_PIENA];
    }
    if (cella != null) return mette(cella);
    if (suRif != null) return mette(suRif);
    if (m.verso === 'cima') return primoCheVa(tutte);
    if (m.verso === 'fondo') return primoCheVa(tutte.reverse());
    if (!m.verso) return [l, `dove? serve un verso, un posto da 1 a ${CELLE} o un'altra app della griglia`];
    if (!Object.prototype.hasOwnProperty.call(PASSI, m.verso)) return [l, rifiutoVerso(m.verso, true)];
    if (dove < 0) return [l, 'è nel «+»: prima va rimessa in vista'];
    // Un passo che finirebbe su un'app più grande la scavalca; un'app larga quanto la griglia si muove di una riga.
    const w = (l.misure && l.misure[id] ? l.misure[id][0] : 1);
    const passo = w === COLONNE ? Math.sign(PASSI[m.verso]) * COLONNE : PASSI[m.verso];
    for (let c = dove + passo; c >= 0 && c < CELLE; c += passo) {
      const p = G.dentro(c, w) === c ? posa(l, id, c) : [l, NON_ENTRA];
      if (!p[1]) return p;
    }
    return [l, 'è già al bordo della griglia'];
  }

  // Una mossa → { layout, cambiato, errore? }. Una mossa che non si può fare dice perché e lascia tutto com'era.
  // Le parole di un verso, per ogni strada che sposta (la chat delle carte, quella dei collegamenti, i gesti).
  const SINONIMI_VERSO = { 'giù': 'giu', inizio: 'cima', testa: 'cima', fine: 'fondo', coda: 'fondo' };
  // Il verso lo porta la parola di testa (primo, ultimo, cima, fondo…), qualunque cosa le stia intorno (#2914.3): le
  // parole vuote si saltano, e un elenco chiuso del resto ricadrebbe nel rifiuto alla prima parola nuova.
  const LEGAMI = new Set(['a', 'ad', 'al', 'allo', 'alla', 'all', 'ai', 'agli', 'alle', 'in', 'nel', 'nello', 'nella', 'nell',
    'nei', 'negli', 'nelle', 'sul', 'sullo', 'sulla', 'sull', 'sui', 'sugli', 'sulle', 'da', 'dal', 'dallo', 'dalla', 'dall',
    'dai', 'dagli', 'dalle', 'di', 'd', 'del', 'dello', 'della', 'dell', 'dei', 'degli', 'delle', 'il', 'lo', 'la', 'l', 'i',
    'gli', 'le', 'un', 'una', 'uno', 'e']);
  const DAVANTI = new Set([...LEGAMI,'verso', 'per', 'come', 'proprio', 'tutto', 'tutta', 'più']);
  const DI = /^(?:di|d|del|dello|della|dell|dei|degli|delle)$/;
  // Le parole che mettono una carta accanto a un'altra: dopo di loro o viene un insieme («le altre») o un'altra carta.
  const RELAZIONI = new Set(['prima', 'dopo', 'sopra', 'sotto', 'accanto', 'davanti', 'dietro', 'vicino', 'fra', 'tra', 'oltre']);
  const TUTTE = /^(?:tutt[aeio]|altr[ei]|ogn[iu]\w*|ciascun[oa]?|qualunque|qualsiasi|resto)$/;
  const INSIEMI = new Set(['lista', 'elenco', 'colonna', 'colonne', 'fila', 'riga', 'righe', 'griglia', 'home', 'pagina',
    'schermata', 'gruppo', 'carte', 'app', 'posto', 'posti', 'posizione', 'posizioni', 'destra', 'sinistra']);
  // «Le altre», «la lista», «tutti i timer»: un insieme, non una carta. Vuoto vale insieme: «prima di» da solo.
  function insieme(parole) {
    const piene = parole.filter((p) => !LEGAMI.has(p));
    return piene.some((p) => TUTTE.test(p)) || piene.every((p) => INSIEMI.has(p));
  }
  // «prima» seguita da un «di» è un avverbio («prima della pasta»), senza è l'ordinale («prima posizione»).
  const avverbio = (parole, j) => parole[j] !== 'prima' || !parole[j + 1] || DI.test(parole[j + 1]);
  // → { verso, carta }: `carta` quando le parole nominano un'altra carta («prima della pasta», «in fondo dopo il
  // forno»): lì il posto è preciso, e non diventa la cima o il fondo.
  function leggiVerso(v) {
    const intero = String(v == null ? '' : v).toLowerCase().replace(/[’‘`´]/g, '\'').replace(/[,.;:!?«»"()]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    if (!intero) return { verso: undefined, carta: false };
    const parole = intero.split(/[\s']+/).filter(Boolean);
    let i = 0;
    while (i < parole.length - 1 && DAVANTI.has(parole[i])) i++;
    const testa = parole[i];
    const resto = parole.slice(i + 1);
    const precisa = { verso: intero, carta: true };
    // «prima» e «dopo» da sole sono il passo di un posto (il menu «Sposta prima»); «per prima», «la prima» no (#2914.1).
    if (testa === 'dopo' || (testa === 'prima' && (resto.length ? DI.test(resto[0]) : i === 0))) {
      if (!resto.length) return { verso: testa, carta: false };
      return insieme(resto) ? { verso: testa === 'prima' ? 'cima' : 'fondo', carta: false } : precisa;
    }
    const ordinale = /^(prim|ultim)(?:[oaie]|issim[oaie])$/.exec(testa);
    const verso = ordinale ? (ordinale[1] === 'prim' ? 'cima' : 'fondo') : SINONIMI_VERSO[testa] || testa;
    const dallaTesta = parole.slice(i);
    const nominaCarta = dallaTesta.some((p, j) => RELAZIONI.has(p) && avverbio(dallaTesta, j) && !insieme(dallaTesta.slice(j + 1)));
    if (nominaCarta) return precisa;
    if (verso === 'cima' || verso === 'fondo' || !resto.length || insieme(resto)) return { verso, carta: false };
    return { verso: intero, carta: false };
  }
  const versoDi = (v) => leggiVerso(v).verso;
  // Il rifiuto di un verso che non vale: a chi nomina un'altra carta dice come chiedere quel posto preciso.
  const VERSO_CON_CARTA = 'il verso nomina un\'altra carta: il posto accanto a lei si chiede con prima_di, la carta che starà subito dopo';
  const rifiutoVerso = (verso, griglia) => (leggiVerso(verso).carta ? VERSO_CON_CARTA : griglia ? VERSO_SCONOSCIUTO_GRIGLIA : VERSO_SCONOSCIUTO);

  function applica(raw, mossa) {
    const prima = normalizza(raw);
    const m0 = mossa && typeof mossa === 'object' ? mossa : {};
    const m = m0.verso == null ? m0 : { ...m0, verso: versoDi(m0.verso) };
    const tipo = String(m.tipo || '');
    // `spinte`: le app che la mossa ha lasciato nel «+» senza che fosse la richiesta (#2711.2), quella mossa compresa se
    // non ha trovato posto. `chiestaNelPiu`: quella che l'utente ci ha messo. Le mosse che la home fa da sé non lo dicono.
    let daDire = false;
    let chiestaNelPiu = null;
    const spente = lista(m.spente).filter((id) => ID_SISTEMA.includes(id));
    const fine = (layout, errore) => {
      if (errore) return { layout: prima, cambiato: false, errore };
      // La prima mossa su un'app della griglia di partenza la fa dell'utente: da qui Filo non la rifà più.
      const suoi = ['griglia', 'riposti', 'misure'];
      const sua = prima.partenza && layout.partenza && !['ripristina', 'riprendi', 'collegamenti', 'colloca'].includes(tipo) && suoi.some((k) => !uguali(layout[k], prima[k]));
      const n = normalizza(sua ? { ...layout, partenza: false } : layout);
      // Tornando di partenza le app di Filo rimaste fuori sono quelle che la partenza non ha: si dicono solo i collegamenti.
      const spinte = daDire ? n.riposti.filter((x) => x !== chiestaNelPiu && !prima.riposti.includes(x) && (tipo !== 'ripristina' || collegamento(x))) : [];
      return { layout: n, cambiato: !uguali(n, prima), ...(spinte.length ? { spinte } : {}) };
    };
    // Le due mosse su tutta la disposizione dicono anche quali voci del computer vanno nascoste (`spente`), partendo da
    // quelle che lo sono adesso: le applica chi tiene l'impostazione. Senza quel dato l'impostazione non si tocca.
    const adesso = conSpente(m);
    const conVoci = (esito, vanno) => (adesso.spente && vanno && !uguali(adesso.spente, vanno) ? { ...esito, cambiato: true, spente: vanno } : esito);
    // La disposizione di partenza mette da parte quella dell'utente, che «riprendi» rimette (#2556.1).
    if (tipo === 'ripristina') {
      daDire = true;
      return conVoci(fine({ ...diSerie(prima), daParte: diPartenza(prima, adesso.spente) ? prima.daParte : { ...prima, ...adesso } }), []);
    }
    // Una volta, alla prima home con la griglia unica (#4310): chi non aveva mai toccato niente riceve la partenza nuova, e
    // la sua torna con «Annulla». Una voce del computer nascosta (`spente`) è una cosa toccata. Nel dubbio non cambia.
    if (tipo === 'rinnova') {
      if (prima.versione >= VERSIONE) return fine(prima);
      if (spente.length || !maiToccata(prima)) return fine({ ...prima, versione: VERSIONE });
      return fine({ ...diSerie(prima), sinistra: prima.sinistra, nascoste: prima.nascoste, daParte: prima });
    }
    // Rimette la disposizione messa da parte, o `layout`, quella di un attimo prima («Annulla»). Quella che c'era si mette
    // da parte a sua volta, se era dell'utente. Un collegamento eliminato nel frattempo non torna.
    if (tipo === 'riprendi') {
      const torna = m.layout && typeof m.layout === 'object' ? normalizza(m.layout) : prima.daParte;
      if (!torna) return fine(prima, 'non c\'è una disposizione messa da parte');
      const ci = restano(prima);
      const via = (id) => collegamento(id) && !ci.includes(id);
      const l = {
        ...torna, versione: VERSIONE, assenti: prima.assenti, daParte: m.layout ? torna.daParte : diPartenza(prima, adesso.spente) ? null : { ...prima, ...adesso },
        griglia: torna.griglia.map((id) => (via(id) ? null : id)), riposti: torna.riposti.filter((id) => !via(id)),
      };
      return conVoci(fine(inVista(l, (v) => [posaMancanti(v, ci)])[0]), conSpente(m.layout || prima.daParte).spente);
    }
    // Dal main, a ogni cambio dei collegamenti (#2711): `ids` sono quelli che esistono. Un nuovo prende il primo posto
    // libero, o il «+» se la griglia è piena; uno che non esiste più lascia il suo posto vuoto.
    if (tipo === 'collegamenti') {
      const ids = unici(lista(m.ids).filter(collegamento));
      const via = (id) => collegamento(id) && !ids.includes(id);
      const pulita = { ...prima, griglia: prima.griglia.map((id) => (via(id) ? null : id)), riposti: prima.riposti.filter((id) => !via(id)) };
      return fine(inVista(pulita, (v) => [posaMancanti(v, ids)])[0]);
    }
    if (tipo === 'nascondi') {
      if (!chiaveValida(m.chiave)) return fine(prima, 'chiave della carta mancante');
      return fine({ ...prima, nascoste: [...prima.nascoste.filter((k) => k !== m.chiave), m.chiave] });
    }
    if (tipo === 'mostra') {
      if (!chiaveValida(m.chiave)) return fine(prima, 'chiave della carta mancante');
      return fine({ ...prima, nascoste: prima.nascoste.filter((k) => k !== m.chiave) });
    }
    // Dalla home, dopo una lettura del computer: `voci` sono quelle da mostrare, e chi non ha ancora un posto prende il
    // primo libero, nell'ordine del catalogo, o il «+» a griglia piena; `assenti` quelle che il computer non dice.
    if (tipo === 'colloca') {
      const assenti = Array.isArray(m.assenti) ? DAL_COMPUTER.filter((id) => m.assenti.includes(id)) : prima.assenti;
      if (prima.partenza) return fine({ ...prima, assenti });
      const voci = lista(m.voci).filter((id) => !assenti.includes(id));
      // Una che l'utente ha nascosto esce da `riposti`: rimostrata, riprende un posto se c'è invece di restare nel «+».
      const nascosta = (id) => Array.isArray(m.assenti) && ID_SISTEMA.includes(id) && !voci.includes(id) && !assenti.includes(id);
      return fine(inVista({ ...prima, assenti, riposti: prima.riposti.filter((id) => !nascosta(id)) },
        (v) => [posaMancanti(v, ID_SISTEMA.filter((id) => voci.includes(id)))])[0]);
    }
    if (tipo === 'ordina-sinistra') {
      const ordine = lista(m.ordine).filter(chiaveValida);
      if (!ordine.length) return fine(prima, 'ordine vuoto');
      return fine({ ...prima, sinistra: unici([...ordine, ...prima.sinistra]) });
    }
    const perId = (x) => ([...IDS, ...ID_TASTI, ...ID_SISTEMA].includes(x) || collegamento(x) ? x : risolvi(x));
    const id = perId(m.carta);
    if (!id) return fine(prima, 'carta sconosciuta');
    daDire = true;
    if (tipo === 'togli' && (m.nelPiu || !prima.destra.includes(id))) chiestaNelPiu = id;
    const rif = m.prima == null ? null : [...IDS, ...ID_TASTI, ...ID_SISTEMA].includes(m.prima) ? m.prima : risolviRiferimento(m.prima);
    // Una carta tolta diventa un'app della griglia, nel posto `cella` o nel primo libero; `nelPiu`: va nel «+».
    if (tipo === 'togli' && prima.destra.includes(id)) {
      const tolta = { ...prima, destra: prima.destra.filter((x) => x !== id), tolte: [...prima.tolte, id] };
      if (m.nelPiu) return fine({ ...tolta, riposti: [...tolta.riposti, id] });
      return fine(...inVista(tolta, (v) => {
        const cella = cellaValida(m.cella) ?? liberaIn(v);
        return cella >= 0 ? posa(v, id, cella) : [v];
      }));
    }
    if (prima.assenti.includes(id)) return fine(prima, 'il computer adesso non la dice: torna al suo posto quando la dirà');
    if (!IDS.includes(id) || prima.unica || (prima.tolte.includes(id) && tipo !== 'aggiungi')) {
      return fine(...inVista(prima, (v) => mossaGriglia(v, tipo, id, m, rif), spente.filter((x) => x !== id)));
    }
    if (tipo === 'misura') return fine(prima, 'sotto la griglia le carte hanno una misura sola: prima va tolta da lì, e diventa un\'app della griglia');
    if (tipo === 'aggiungi') {
      const dove = m.verso === 'cima' ? prima.destra.filter((x) => x !== id)[0] ?? null : rif;
      return fine({ ...prima, destra: inserisci(prima.destra, id, dove), tolte: prima.tolte.filter((x) => x !== id) });
    }
    if (tipo === 'sposta') {
      if (!prima.destra.includes(id)) return fine(prima, 'la carta non è fra quelle a destra: prima va rimessa');
      // La carta di riferimento vince sul verso, come nella griglia e a sinistra: è il posto preciso (#2914.3).
      const suRif = rif != null && rif !== id && prima.destra.includes(rif);
      const dove = suRif ? rif : m.verso ? primaDa(prima.destra, id, m.verso) : rif;
      if (dove === undefined) return fine(prima, rifiutoVerso(m.verso));
      return fine({ ...prima, destra: inserisci(prima.destra, id, dove) });
    }
    return fine(prima, 'mossa sconosciuta');
  }

  // Le carte a sinistra in ordine: prima le nuove (non ancora nell'ordine salvato), poi quelle già disposte.
  // `chiavi` arriva già nell'ordine di Filo (la più urgente prima).
  function ordinaSinistra(chiavi, layout) {
    const salvato = normalizza(layout).sinistra;
    const nuove = chiavi.filter((k) => !salvato.includes(k));
    const note = salvato.filter((k) => chiavi.includes(k));
    return [...nuove, ...note];
  }

  // Per il modello e per chi legge un esito: dove sta ogni carta, coi nomi che vede l'utente. `visibili`: le voci del
  // computer che l'utente tiene; una nascosta la home la mostra nel «+» lasciando vuoto il suo posto. `nomi`: il nome
  // di ogni collegamento per id (`sito:…`).
  function descrivi(raw, { visibili = {}, nomi = {} } = {}) {
    const l = normalizza(raw);
    const via = vociNelPiu(l, visibili);
    const nome = (id) => titoloDi(id, nomi);
    const inGriglia = posti(l).filter((p) => !via.includes(p.id));
    const celle = new Array(CELLE).fill(null);
    for (const p of inGriglia) for (const c of G.celle(p)) celle[c] = nome(p.id);
    const grandi = inGriglia.filter((p) => p.w * p.h > 1);
    return {
      destra: l.destra.map((id) => carta(id).titolo),
      // I posti della griglia dal primo, tre per riga: null è un posto vuoto, e un'app più grande ripete il suo nome in
      // ogni posto che copre.
      griglia: celle,
      ...(grandi.length ? { misure: Object.fromEntries(grandi.map((p) => [nome(p.id), `${p.w}x${p.h}`])) } : {}),
      // Nel «+»: quello che l'utente ci ha messo o non aveva posto. Una voce che il computer non dice non si vede.
      altro: unici([...l.riposti.filter((id) => !l.assenti.includes(id)), ...via]).map(nome),
    };
  }

  // Le due colonne della home per la mappa dell'assistente (#2363): fissa per versione, sta nella parte in cache.
  function mappa() {
    const numeri = { 2: 'due', 3: 'tre', 4: 'quattro', 20: 'venti' };
    const quanti = (n) => numeri[n] || String(n);
    const pastiglie = [...PASTIGLIE.map((p) => p.etichetta.toLowerCase()), ...Object.values(INTERRUTTORI)].join(', ');
    const clic = (id) => CLIC[id].replace('{pastiglie}', pastiglie);
    const nome = (t) => `${t.titolo}${t.id === SEGNALAZIONI.id ? ` (o ${SEGNALAZIONI.titolo})` : ''}`;
    // Chi apre la stessa cosa sta in un gruppo solo, nell'ordine del catalogo.
    const gruppi = new Map();
    for (const t of TASTI) gruppi.set(clic(t.id), [...(gruppi.get(clic(t.id)) || []), nome(t)]);
    gruppi.set(CLIC_COLLEGAMENTO, [...(gruppi.get(CLIC_COLLEGAMENTO) || []), 'i collegamenti']);
    gruppi.set(CLIC_SISTEMA, [...(gruppi.get(CLIC_SISTEMA) || []), ...SISTEMA.map((s) => s.titolo)]);
    const gruppiCarte = new Map();
    for (const c of CARTE) gruppiCarte.set(clic(c.id), [...(gruppiCarte.get(clic(c.id)) || []), c.titolo]);
    return [
      `- a sinistra le carte di ciò che accade (${nomiSinistra()}): clic → si apre nel filo (l'audio nel lettore), × → via;`,
      `- a destra la griglia delle app (${quanti(COLONNE)} colonne, ${quanti(CELLE)} posti, più il «+» con l'elenco di tutte), sempre visibile o a `
        + 'scomparsa se l\'utente ha aperto il lucchetto in fondo; clic: '
        + `${[...gruppi].map(([cosa, chi]) => `${chi.join(', ')} → ${cosa}`).join('; ')}. `
        + `Anche più grandi di un posto, o sotto la griglia per chi le teneva lì, le carte: ${[...gruppiCarte].map(([cosa, chi]) => `${chi.join(', ')} (${cosa})`).join(', ')};`,
    ].join('\n');
  }

  global.SN_CARTE_HOME = {
    PASTIGLIE, INTERRUTTORI, ACCADE, CLIC, cosaFa, mappa, nomiSinistra,
    CARTE, APP, TASTI, SISTEMA, SEGNALAZIONI, IDS, ID_TASTI, ID_SISTEMA, APP_IN_COLONNA, COLONNE, CELLE, VERSIONE, TETTO_ORDINE, TETTO_NASCOSTE,
    DOWNLOAD_RECENTE_MS, LAVORO_LUNGO_MS, PREFISSO_COLLEGAMENTO, VERSI, postoInLista,
    carta, tasto, voceSistema, collegamento, titoloDi, fraseNelPiu, partiNelPiu, conLettera, prendeLettera, predefinita, predefinitaDiPrima, diPartenza, normalizza, vista, posti, misureDi, GRIGLIA_PIENA, vociNelPiu, risolvi, risolviRiferimento, applica, leggiVerso, versoDi, rifiutoVerso,
    ordinaSinistra, descrivi,
    downloadVisibile, lavoriAltrove, sinistra, nascosteSinistra, trovaSinistra, paginaDiAvviso, primoIncontro, homeRidotta,
    chiaveTimer, chiaveDownload, nomeDelTipo, cartaDiAvviso, FRASI_DI_ALTRI, cartePosta,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
