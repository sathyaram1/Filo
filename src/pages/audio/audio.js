// La pagina del lettore audio (#3492): suona un file, ricorda dove si era e cosa ci si è fatto, prepara il brano dopo.
// Il file non si scrive mai: punto, segni, testo e scelte li tiene il main (services/lettoreAudio.js).
// Pezzi: attrezzi.js, onda.js, testo.js, coda.js, segni.js, esce.js, aiuto.js. Prove: tests/lettore-audio.spec.mjs.

(function () {
  'use strict';

  const L = window.SN_LETTORE_AUDIO;
  const A = window.SN_AUDIO_ATTREZZI;
  const MSG = window.SN_MSG.MSG;
  const $ = (id) => document.getElementById(id);
  const icona = (n, l) => window.SN_ICONS[n](l);
  const manda = async (m) => { try { return await chrome.runtime.sendMessage(m); } catch (_) { return null; } };

  const SALTO_S = 3;
  const PAUSA_LUNGA_MS = 30000;
  const SALVA_OGNI_MS = 5000;
  const RACCONTA_OGNI_MS = 10000;
  // Un file corto è pronto prima: un avviso che lampeggia dice meno di niente.
  const ATTESA_VISTA_MS = 600;

  const el = $('suono');
  const pila = A.pila();

  let d = null;          // la voce aperta, come la dà il main
  let S = {};            // il suo stato: punto, segni, testo, scelte
  let imp = L.opzioni(null);
  let coda = null;       // { brani, tipi, scelte, qui, cartella }
  let ritorni = [];
  let proposta = null;   // il pezzo su cui si è tornati tre volte
  let corso = null;      // la trascrizione in corso
  let fermoDalle = 0;
  let apertura = 0;
  let giro = null;       // il timer del ritorno all'inizio del pezzo
  let cercaAperta = false;
  let codaAperta = false;
  let guasto = false;    // il file aperto non si riesce a suonare
  let oltre = false;     // ci è arrivata la coda da sola: se è guasto si passa al brano dopo
  let ascolto = false;   // l'onda si sta ancora preparando, e si vede
  let diretta = false;   // una radio: suona, ma non ha una durata, un'onda, un testo o una copia
  // I file della cartella che non si aprono o non si suonano: la coda li salta.
  const guasti = new Set();
  const traduzioni = new Map();

  // ── cosa si vede ───────────────────────────────────────────────────────────
  const tipo = () => S.tipoScelto || S.tipo || 'incerto';
  const frasi = () => (S.testo && S.testo.frasi) || [];
  const conTesto = () => frasi().length > 0 && tipo() !== 'musica';
  const durata = () => (diretta ? 0 : (Number.isFinite(el.duration) && el.duration) || S.durata || 0);
  const titolo = () => L.senzaEstensione(d ? d.nome : '');
  const suona = () => !el.paused && !el.ended;

  const segni = window.SN_AUDIO_SEGNI.crea({
    lista: () => S.segni || [], pila, durata: () => durata(), casa: $('onda'),
    cambia(op) {
      S.segni = L.conSegni(S.segni, op);
      manda({ type: MSG.LETTORE_AUDIO_SALVA, id: d.id, cambi: { segni: op } });
      onda.segni(S.segni);
      strumenti.aggiorna();
    },
  });
  const esce = window.SN_AUDIO_ESCE.crea({ voce: () => d, stato: () => S, frasi: () => frasi(), titolo, durata });

  const onda = window.SN_AUDIO_ONDA.crea($('onda'), {
    vai: (t) => vai(t),
    pezzo(p, finito, prima) { if (finito) ripeti(p, { prima, parti: true }); else mostraTempo(p.da); },
    pezzoRiparti() { if (S.ripeti) { vai(S.ripeti.da, { ritorno: false }); play(); } },
    segno: (i) => vai(S.segni[i].t),
    segnoMenu: (i, x, y, n) => A.menu(x, y, segni.voci(S.segni[i]), n),
    menu: (t, x, y) => A.menu(x, y, [
      { label: 'Metti un segno', icona: 'pin', onClick: () => segni.segno(t) },
      { label: 'Ripeti da qui', icona: 'repeat', onClick: () => ripeti({ da: t, a: durata() }, { parti: true }) },
      { label: 'Copia il minuto', icona: 'copy', onClick: () => A.copia(L.tempo(t)) },
    ]),
    pezzoMenu: (x, y, n) => A.menu(x, y, [
      { label: 'Salva il pezzo', icona: 'download', onClick: esce.salvaPezzo },
      { label: 'Copia', icona: 'copy', onClick: esce.copiaPezzo },
      { label: 'Togli la ripetizione', icona: 'remove', onClick: () => ripeti(null) },
    ], n),
    sopra(t) {
      const f = conTesto() ? frasi()[L.fraseA(frasi(), t)] : null;
      const s = (S.segni || []).find((x) => Math.abs(x.t - t) < durata() / 200);
      return [L.tempo(t), s && s.nome, f && (f.testo.length > 70 ? `${f.testo.slice(0, 69)}…` : f.testo)].filter(Boolean).join('  ');
    },
    trascina: esce.portaFuori,
  });

  const testo = window.SN_AUDIO_TESTO.crea($('scorre'), {
    suona(t) { vai(t); play(); },
    comEra: () => ({ t: el.currentTime, suonava: suona(), ritorni, proposta }),
    rimetti(era) {
      vai(era.t, { ritorno: false });
      if (!era.suonava) el.pause();
      ({ ritorni, proposta } = era);
      mostraProposte();
    },
    corretta: (f, nuovo) => correggi([{ f, nuovo }]),
    bozza(f, t) {
      const q = t === null && frasi().find((x) => x.da === f.da);
      if (q) { Object.assign(q, { testo: f.testo, corretta: !!f.corretta }); testo.cambia(q); }
      salvaFrase(f.da, t === null ? f.testo : t, t === null ? !!f.corretta : true);
    },
    titolo,
    menu: (f, x, y, n) => A.menu(x, y, [
      { label: 'Correggi', icona: 'pencil', onClick: () => testo.modifica(f) },
      { label: 'Copia col minuto', icona: 'copy', onClick: () => A.copia(L.citazione(f, titolo())) },
      { label: 'Metti un segno', icona: 'pin', onClick: () => segni.segno(f.da) },
      { label: traduzioni.has(f.da) ? 'Togli la traduzione' : 'Traduci sotto', icona: 'translate', onClick: () => traduci(f) },
    ], n),
  });

  const listaCoda = window.SN_AUDIO_CODA.crea($('coda'), {
    vai: (n) => passaA(n, { dallaCoda: true }),
    ordina: (brani) => ordina(brani),
    menu: (n, x, y, nodo) => A.menu(x, y, [
      coda.scelte.salta.includes(n)
        ? { label: 'Non saltarlo più', icona: 'putBack', onClick: () => saltaSempre(n, false) }
        : { label: 'Salta sempre', icona: 'forward', onClick: () => saltaSempre(n, true) },
    ], nodo),
  });

  const strumenti = window.SN_COLONNA_STRUMENTI.crea({
    app: 'audio', colonna: $('strumenti'), apriMenu: A.menu,
    strumenti: {
      velocita: {
        icona: 'timer', scritta: () => L.nomeVelocita(S.velocita || 1), acceso: () => (S.velocita || 1) !== 1,
        clic: () => velocita((S.velocita || 1) !== 1 ? 1 : S.ultimaVelocita || (tipo() === 'parlato' ? 1.5 : 0.75)),
        destro: () => L.VELOCITA.map((v) => ({ label: L.nomeVelocita(v), valore: true, scelto: v === (S.velocita || 1), onClick: () => velocita(v) })),
      },
      segno: {
        nome: () => 'Metti un segno', icona: 'pin', clic: () => segni.segno(el.currentTime), pronto: () => !diretta,
        destro: () => {
          const s = S.segni || [];
          return s.length ? [...s.map((x) => ({ label: `${L.tempo(x.t)}  ${x.nome}`, valore: true, onClick: () => vai(x.t) })),
            { label: 'Copia tutti', valore: true, onClick: () => A.copia(s.map((x) => `${L.tempo(x.t)}  ${x.nome}`).join('\n')) }] : [];
        },
      },
      trova: {
        pronto: () => conTesto() || !!(coda && coda.brani.length > 1),
        nome: () => (conTesto() ? 'Cerca nel testo' : 'Coda'), icona: () => (conTesto() ? 'search' : 'list'),
        acceso: () => (conTesto() ? cercaAperta : codaAperta),
        clic: () => (conTesto() ? apriCerca(!cercaAperta) : apriCoda(!codaAperta)),
        destro: () => (conTesto() ? [
          { label: opzioniCerca.maiuscole ? 'Ignora le maiuscole' : 'Distingui le maiuscole', icona: 'typeText', onClick: () => cambiaCerca('maiuscole') },
          { label: opzioniCerca.intere ? 'Anche dentro le parole' : 'Solo parole intere', icona: 'quote', onClick: () => cambiaCerca('intere') },
        ] : [
          { label: coda.scelte.registrazioni ? 'Salta le registrazioni' : 'Includi le registrazioni', icona: 'mic', onClick: () => registrazioni(!coda.scelte.registrazioni) },
          ...(coda.scelte.ordinata ? [{ label: 'Ordina per nome', icona: 'list', onClick: () => ordina([]) }] : []),
        ]),
      },
      copia: {
        pronto: () => !diretta && (!d || !d.manca || conTesto()),
        icona: 'download', clic: () => esce.salvaCopia(),
        destro: () => [
          { label: 'Solo l\'audio', valore: true, onClick: () => esce.salvaCopia('audio') },
          ...(frasi().length ? [
            { label: 'Solo il testo', valore: true, onClick: () => esce.salvaCopia('testo') },
            { label: 'Il testo coi minuti', valore: true, onClick: () => esce.salvaCopia('minuti') },
          ] : []),
        ],
      },
    },
  });

  function mostra() {
    const v = conTesto() ? 'testo' : 'onda';
    if ($('pagina').dataset.vista !== v) $('pagina').dataset.vista = v;
    $('testo').hidden = v !== 'testo';
    if (v !== 'testo') cercaAperta = false;
    $('cerca').hidden = !cercaAperta;
    const mostraCoda = codaAperta && !!coda && coda.brani.length > 1 && v === 'onda';
    $('coda').hidden = !mostraCoda;
    $('pagina').classList.toggle('con-coda', mostraCoda);
    mostraTitolo();
    mostraDopo();
    mostraProposte();
    strumenti.aggiorna();
  }

  function mostraTitolo() {
    if (!d) return;
    document.title = titolo();
    const h = $('titolo');
    if (!h.isContentEditable) h.textContent = titolo();
    const e = d.etichette || {};
    h.title = [d.percorso || d.url || d.nome, [e.titolo, e.artista, e.album].filter(Boolean).join(', ')].filter(Boolean).join('\n');
    const quando = d.data ? new Date(d.data).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
    $('dati').textContent = [durata() ? L.tempo(durata()) : '-', quando, S.nonMandare && 'non va ai modelli'].filter(Boolean).join(' · ');
    const c = $('copertina');
    c.hidden = !e.copertina;
    if (e.copertina && c.src !== e.copertina) c.src = e.copertina;
  }

  function mostraPlay() {
    const b = $('play');
    const n = suona() ? 'Pausa' : 'Riproduci';
    if (b.dataset.stato === n) return;
    b.dataset.stato = n;
    b.innerHTML = icona(suona() ? 'pause' : 'play', 26);
    b.title = n;
    b.setAttribute('aria-label', n);
  }

  function mostraTempo(t = el.currentTime) {
    const p = $('tempo');
    const s = `${L.tempo(t)} di ${durata() ? L.tempo(durata()) : '-'}`;
    if (p.dataset.s === s) return;
    p.dataset.s = s;
    p.innerHTML = '<b></b><span></span>';
    p.firstChild.textContent = L.tempo(t);
    p.lastChild.textContent = ` di ${durata() ? L.tempo(durata()) : '-'}`;
  }

  // ── aprire ─────────────────────────────────────────────────────────────────
  async function apri(id, { r = null, dallaCoda = false, daSola = false } = {}) {
    const mia = ++apertura;
    r = r || await manda({ type: MSG.LETTORE_AUDIO_LEGGI, id });
    if (mia !== apertura) return false;
    if (!r || !r.ok) { assente('Questo audio non è più aperto: riaprilo dal file.'); return false; }
    // Ciò che si stava scrivendo è del file di prima: si chiude finché c'è lui.
    if (d) chiudiScrittura();
    salvaPunto();
    d = r;
    A.usaChiave(r.chiave);
    diretta = false;
    guasto = false;
    oltre = daSola;
    ascolto = false;
    if (!daSola) guasti.delete(d.nome);
    S = r.stato || {};
    // La domanda a metà segue chi la sta scrivendo; una lasciata qui la volta prima torna nella casella vuota.
    if (chiedi.value.trim()) salvaDomanda(); else chiedi.value = S.domanda || '';
    imp = L.opzioni(r.impostazioni);
    ritorni = [];
    proposta = null;
    traduzioni.clear();
    pila.vuota();
    fermoDalle = 0;
    corso = r.trascrive ? { fase: 'leggo' } : null;
    if (location.hash.slice(1) !== d.id) history.replaceState(null, '', `#${d.id}`);
    // Dalla coda un brano parte dall'inizio e a velocità normale: la velocità da studio è di chi lo apre per studiarlo.
    if (dallaCoda) S = { ...S, velocita: 1, ripeti: null, punto: 0 };
    onda.carica({ onda: ondaSalvata(), durata: S.durata || 0 });
    onda.segni(S.segni || []);
    onda.pezzo(S.ripeti || null);
    onda.punto(S.punto || 0);
    testo.nuovo(frasi());
    $('manca').hidden = true;
    $('onda').hidden = false;
    $('tempo').hidden = false;
    $('play').disabled = false;
    let da = S.punto || 0;
    if (d.manca) assente(frasi().length || (S.segni || []).length ? 'L\'audio non è più dove stava. Il testo e i segni restano qui.' : 'L\'audio non è più dove stava.');
    else {
      el.src = A.indirizzo(d.id);
      el.loop = !!S.ripetiTutto;
      el.playbackRate = S.velocita || 1;
      if (S.durata && da > S.durata - 2) da = 0;
      else if (S.tipo === 'parlato' || S.tipoScelto === 'parlato') da = Math.max(0, da - SALTO_S);
      if (da) el.currentTime = da;
      onda.punto(da);
      mostraTempo(da);
    }
    mostra();
    // Dopo mostra(): un testo nascosto non scorre.
    testo.a(da, true);
    mostraPlay();
    leggiCoda(mia);
    if (d.manca) return true;
    // Quello che si conosce già parte subito; altrimenti si aspetta di sapere se è musica.
    const parti = () => {
      if (dallaCoda || r.parti === 'riprendi') return play();
      if (r.parti === 'file' && (imp.partenza === 'sempre' || (imp.partenza === 'musica' && tipo() === 'musica'))) return play();
      return null;
    };
    if (S.tipo && S.onda) parti();
    else {
      if (dallaCoda || S.tipo || r.parti === 'riprendi' || imp.partenza === 'sempre') parti();
      await prepara(mia, () => { if (el.paused && !fermoDalle) parti(); });
      if (mia !== apertura) return false;
    }
    if (imp.trascriviDaSolo && tipo() === 'parlato' && !S.testo && !S.nonMandare && !corso) trascrivi();
    return true;
  }

  // `rimedio`: { label, fn }, l'unica cosa che resta da fare con un file così.
  function assente(frase, rimedio = null) {
    el.removeAttribute('src');
    $('manca').textContent = frase;
    if (rimedio) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'au-proposta';
      b.textContent = rimedio.label;
      b.addEventListener('click', rimedio.fn);
      $('manca').append(b);
    }
    $('manca').hidden = false;
    $('onda').hidden = true;
    $('tempo').hidden = true;
    $('play').disabled = true;
    mostraPlay();
  }

  const ondaSalvata = () => { try { return S.onda ? { alSecondo: S.onda.alSecondo, punti: A.daBase64(S.onda.punti) } : null; } catch (_) { return null; } };

  // `saputo`: si sa se è musica o parlato. Di un file lungo lo dice l'inizio, senza aspettare l'onda intera.
  async function prepara(mia, saputo) {
    const v = d;
    const dopoUnPo = setTimeout(() => { if (mia === apertura && !guasto) { ascolto = true; mostraProposte(); } }, ATTESA_VISTA_MS);
    const come = { nome: v.nome, etichette: v.etichette };
    let assaggiato = 'incerto';
    try {
      if (v.url && !await A.finisce(v.id)) {
        if (mia !== apertura) return;
        diretta = true;
        throw new Error('diretta');
      }
      if (!S.durata && !Number.isFinite(el.duration)) await new Promise((ok) => { el.addEventListener('loadedmetadata', ok, { once: true }); el.addEventListener('error', ok, { once: true }); });
      if (mia !== apertura) return;
      if (!guasto && A.lungo({ durata: durata(), peso: v.peso || 0 })) {
        assaggiato = await A.assaggia(v.id, come);
        if (mia !== apertura) return;
        if (assaggiato !== 'incerto') { salva({ tipo: assaggiato }); mostra(); saputo(); }
      }
      if (guasto || A.troppo({ durata: durata(), peso: v.peso || 0 })) throw new Error('senza onda');
      const x = await A.ascolta(v.id, come);
      if (mia !== apertura) return;
      onda.carica({ onda: x.onda, durata: x.durata });
      salva({ onda: { alSecondo: x.onda.alSecondo, punti: A.inBase64(x.onda.punti) }, durata: x.durata, tipo: x.tipo === 'incerto' ? assaggiato : x.tipo });
    } catch (_) {
      if (mia !== apertura) return;
      onda.carica({ durata: durata() });
      // Senza i campioni resta il nome a dire se è una registrazione.
      salva({ durata: durata() || undefined, tipo: assaggiato !== 'incerto' ? assaggiato : L.musicaOParlato([], 1, { nome: v.nome, ...v.etichette }) });
    } finally {
      clearTimeout(dopoUnPo);
      if (mia === apertura) ascolto = false;
    }
    mostra();
    if (diretta) mostraTempo();
    if (assaggiato === 'incerto') saputo();
    preparaDopo();
  }

  // Segni e testo cambiati in un'altra scheda aperta sullo stesso audio.
  async function rileggi() {
    const { id } = d;
    const r = await manda({ type: MSG.LETTORE_AUDIO_LEGGI, id });
    if (!r || !r.ok || d.id !== id) return;
    S.segni = r.stato.segni || [];
    onda.segni(S.segni);
    if (JSON.stringify(S.testo) !== JSON.stringify(r.stato.testo)) { S.testo = r.stato.testo; testo.metti(frasi()); }
    mostra();
  }

  function salva(cambi) {
    const c = Object.fromEntries(Object.entries(cambi).filter(([, x]) => x !== undefined));
    Object.assign(S, c);
    if (d) manda({ type: MSG.LETTORE_AUDIO_SALVA, id: d.id, cambi: c });
  }
  let salvatoAlle = 0;
  function salvaPunto() {
    if (!d || d.manca || !el.src || !(el.currentTime >= 0) || el.readyState < 1) return;
    salvatoAlle = Date.now();
    salva({ punto: el.ended ? 0 : el.currentTime });
  }

  // ── suonare ────────────────────────────────────────────────────────────────
  async function play() {
    if (!d || d.manca) return;
    if (tipo() === 'parlato' && fermoDalle && Date.now() - fermoDalle > PAUSA_LUNGA_MS) el.currentTime = Math.max(0, el.currentTime - SALTO_S);
    try { await el.play(); } catch (e) { if (e && e.name === 'NotSupportedError') nonSuona(); }
  }
  const alterna = () => (suona() ? el.pause() : play());

  // `ritorno`: chi torna indietro da sé può star studiando un passaggio.
  function vai(t, { ritorno = true } = {}) {
    const da = el.currentTime;
    const a = Math.max(0, Math.min(durata() || t, t));
    el.currentTime = a;
    fermoDalle = 0;
    onda.punto(a);
    mostraTempo(a);
    if (conTesto()) testo.a(a);
    if (ritorno && a < da - 1) {
      ritorni = [...ritorni.slice(-2), { da, a }];
      const p = L.pezzoRipetuto(ritorni);
      if (p && !S.ripeti) { proposta = p; mostraProposte(); }
    }
    programmaGiro();
  }

  // Il pezzo gira anche con la scheda dietro, dove il disegno si ferma: lo riporta all'inizio un timer.
  function programmaGiro() {
    clearTimeout(giro);
    const p = S.ripeti;
    if (!p || el.paused || el.currentTime > p.a + 0.3) return;
    giro = setTimeout(() => {
      if (!S.ripeti || el.paused) return;
      if (el.currentTime >= S.ripeti.a - 0.03) el.currentTime = S.ripeti.da;
      programmaGiro();
    }, Math.max(5, ((p.a - el.currentTime) / el.playbackRate) * 1000 - 15));
  }

  function ripeti(p, { prima = S.ripeti || null, parti = false } = {}) {
    const metti = (x) => { salva({ ripeti: x }); onda.pezzo(x); onda.accendi(null); esce.preparaPezzo(); programmaGiro(); mostraProposte(); };
    pila.fai({ fa: () => metti(p), disfa: () => metti(prima) });
    proposta = null;
    ritorni = [];
    if (p && parti) { vai(p.da, { ritorno: false }); play(); }
    mostraProposte();
  }

  function velocita(v) {
    el.playbackRate = v;
    salva({ velocita: v, ...(v !== 1 ? { ultimaVelocita: v } : {}) });
    strumenti.aggiorna();
    programmaGiro();
    racconta();
  }

  function disegnaPunto() {
    if (!onda.staTrascinando()) { onda.punto(el.currentTime); mostraTempo(); }
    if (conTesto()) testo.a(el.currentTime);
  }
  (function ogniQuadro() {
    if (suona()) disegnaPunto();
    requestAnimationFrame(ogniQuadro);
  })();

  el.addEventListener('play', () => { fermoDalle = 0; mostraPlay(); programmaGiro(); racconta(); preparaDopo(); });
  el.addEventListener('pause', () => { fermoDalle = Date.now(); mostraPlay(); clearTimeout(giro); if (!el.ended) salvaPunto(); racconta(); });
  el.addEventListener('seeked', () => { disegnaPunto(); programmaGiro(); racconta({ salto: true }); });
  el.addEventListener('loadedmetadata', () => { if (!S.durata) onda.carica({ durata: durata() }); mostraTempo(); mostraTitolo(); });
  el.addEventListener('timeupdate', () => {
    if (S.ripeti && !el.paused && el.currentTime >= S.ripeti.a && el.currentTime < S.ripeti.a + 0.6) el.currentTime = S.ripeti.da;
    if (Date.now() - salvatoAlle > SALVA_OGNI_MS) salvaPunto();
    if (Date.now() - raccontatoAlle > RACCONTA_OGNI_MS) racconta();
  });
  el.addEventListener('error', () => { if (el.getAttribute('src')) nonSuona(); });
  el.addEventListener('ended', async () => {
    if (S.ripeti && S.ripeti.a >= durata() - 0.5) { el.currentTime = S.ripeti.da; play(); return; }
    salva({ punto: 0 });
    if (poi() && await avanti()) return;
    mostraPlay();
    racconta();
  });
  window.addEventListener('pagehide', () => { chiudiScrittura(); salvaPunto(); salvaDomanda(); });

  // L'errore del suono e il rifiuto di play() arrivano tutti e due per lo stesso file.
  async function nonSuona() {
    if (guasto) return;
    guasto = true;
    ascolto = false;
    guasti.add(d.nome);
    const mia = apertura;
    if (oltre && (await avanti() || mia !== apertura)) return;
    const paese = !!d.url && await A.altroPaese(d.id);
    if (mia !== apertura) return;
    assente(paese ? 'Questo audio arrivava da un altro paese, ma adesso quella connessione non è disponibile: per non mostrare al sito la tua, non l\'ho chiesto.' : 'Questo file non si riesce a suonare.', d.percorso ? { label: 'Apri col suo programma', fn: conProgramma }
      : d.url ? { label: 'Riprova', fn: () => apri(d.id) } : null);
    mostraProposte();
    racconta();
  }

  // ── la coda ────────────────────────────────────────────────────────────────
  async function leggiCoda(mia = apertura) {
    const r = await manda({ type: MSG.LETTORE_AUDIO_CARTELLA, id: d.id });
    if (mia !== apertura || !r || !r.ok) return;
    coda = r;
    disegnaCoda();
    mostra();
    preparaDopo();
  }
  const regole = () => ({ ...coda.scelte, salta: [...coda.scelte.salta, ...guasti], tipi: coda.tipi });
  const dopo = () => (coda && coda.brani.length > 1 ? L.prossimo(coda.brani, coda.qui, regole()) : null);
  // Il brano che partirà davvero alla fine di questo.
  const poi = () => (tipo() === 'musica' && imp.coda && !S.fermati && !S.ripetiTutto ? dopo() : null);
  function disegnaCoda() {
    if (!coda) return;
    const saltati = new Set(coda.brani.filter((n) => n !== coda.qui && L.prossimo([coda.qui, n], coda.qui, regole()) === null));
    listaCoda.disegna({ brani: coda.brani, qui: coda.qui, saltati });
  }
  // Una riga sola per ciò che succede alla fine: il brano dopo, la fermata, o il file che ricomincia.
  function mostraDopo() {
    const b = $('dopo');
    const gira = !!S.ripetiTutto && !guasto && !!d && !d.manca;
    const n = !gira && tipo() === 'musica' && imp.coda ? dopo() : null;
    b.hidden = !n && !gira;
    b.draggable = !!n;
    b.dataset.nome = n || '';
    if (b.hidden) return;
    const m = durateDopo.get(n);
    b.textContent = gira ? 'Si ripete da capo' : S.fermati ? 'Si ferma alla fine' : `Poi: ${L.senzaEstensione(n)}`;
    b.title = gira ? 'Un clic e non si ripete più' : [coda.cartella, m && L.tempo(m)].filter(Boolean).join(', ');
  }
  const durateDopo = new Map();

  // Il brano che verrà si ascolta prima: se è parlato la coda lo salta, e quando tocca a lui l'onda è già pronta.
  let preparando = false;
  async function preparaDopo() {
    if (preparando || !coda || tipo() !== 'musica' || !imp.coda) return;
    preparando = true;
    try {
      for (let giri = 0; giri < 40; giri++) {
        const mia = apertura;
        const n = dopo();
        if (!n || durateDopo.has(n)) break;
        const r = await manda({ type: MSG.LETTORE_AUDIO_VAI, id: d.id, nome: n, guarda: true });
        if (!r) break;
        const rotto = () => { guasti.add(n); disegnaCoda(); mostraDopo(); racconta(); };
        if (!r.ok) { if (r.error) break; rotto(); continue; }
        let s = r.stato || {};
        if (!s.onda || !s.tipo) {
          try {
            const x = await A.ascolta(r.id, { nome: r.nome, etichette: r.etichette });
            s = { onda: { alSecondo: x.onda.alSecondo, punti: A.inBase64(x.onda.punti) }, tipo: x.tipo, durata: x.durata };
            await manda({ type: MSG.LETTORE_AUDIO_SALVA, id: r.id, cambi: s });
          } catch (_) {
            if (!await A.siSuona(r.id)) { rotto(); continue; }
            s = { tipo: 'incerto' };
          }
        }
        durateDopo.set(n, s.durata || 0);
        if (mia !== apertura || !coda) break;
        coda.tipi[n] = r.stato && r.stato.tipoScelto ? r.stato.tipoScelto : s.tipo;
        disegnaCoda();
        mostraDopo();
        racconta();
      }
    } finally { preparando = false; }
  }

  async function passaA(nome, { dallaCoda = false, daSola = false } = {}) {
    if (!coda || nome === coda.qui) { if (nome) { vai(0, { ritorno: false }); play(); } return true; }
    const r = await manda({ type: MSG.LETTORE_AUDIO_VAI, id: d.id, nome });
    if (!r || !r.ok) {
      if (daSola) return false;
      A.avviso((r && r.frase) || 'Questo file non si apre.');
      leggiCoda();
      return false;
    }
    apri(r.id, { r, dallaCoda, daSola });
    return true;
  }
  // Al primo brano dopo che si apre: uno tolto dalla cartella o rovinato non ferma l'ascolto.
  async function avanti() {
    for (let n = dopo(); n; n = dopo()) {
      if (await passaA(n, { dallaCoda: true, daSola: true })) return true;
      guasti.add(n);
    }
    return false;
  }

  function cambiaCartella(ora, prima) {
    const metti = async (x) => { await manda({ type: MSG.LETTORE_AUDIO_CARTELLA, id: d.id, scelte: x }); await leggiCoda(); racconta(); };
    pila.fai({ fa: () => metti(ora), disfa: () => metti(prima) });
  }
  const saltaSempre = (n, si) => cambiaCartella({ salta: { nome: n, si } }, { salta: { nome: n, si: !si } });
  const ordina = (brani) => cambiaCartella({ ordine: brani }, { ordine: coda.scelte.ordinata ? coda.brani : [] });
  const registrazioni = (si) => cambiaCartella({ registrazioni: si }, { registrazioni: coda.scelte.registrazioni });
  function fermati(si = !S.fermati) { salva({ fermati: si }); mostraDopo(); racconta(); }
  function ripetiFile(si) {
    const metti = (x) => { salva({ ripetiTutto: x }); el.loop = x; mostraDopo(); racconta(); };
    pila.fai({ fa: () => metti(si), disfa: () => metti(!si) });
  }
  const voceRipetiFile = () => ({ label: S.ripetiTutto ? 'Non ripeterlo' : 'Ripeti il file', icona: 'repeat', onClick: () => ripetiFile(!S.ripetiTutto) });
  const voceFermati = () => (S.fermati ? { label: 'Continua con la cartella', icona: 'forward', onClick: () => fermati(false) } : { label: 'Fermati alla fine', icona: 'stop', onClick: () => fermati(true) });

  $('dopo').addEventListener('click', async () => {
    if (S.ripetiTutto) ripetiFile(false);
    else if (S.fermati) fermati(false);
    else if (!await avanti()) { A.avviso('Dopo questo non c\'è altro che si possa suonare.'); mostra(); disegnaCoda(); }
  });
  $('dopo').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    A.menu(e.clientX, e.clientY, S.ripetiTutto ? [voceRipetiFile()]
      : [voceFermati(), { label: 'Salta sempre questo file', icona: 'remove', onClick: () => saltaSempre($('dopo').dataset.nome, true) }], $('dopo'));
  });
  $('dopo').addEventListener('dragstart', (e) => listaCoda.inMano(e, $('dopo').dataset.nome));

  function apriCoda(si) {
    codaAperta = si;
    mostra();
    if (si) { disegnaCoda(); listaCoda.mostraQui(); }
  }

  // ── segni ──────────────────────────────────────────────────────────────────
  function mettiSegni(s) { salva({ segni: s }); onda.segni(s); strumenti.aggiorna(); }
  function segno(t, nome = null) {
    const prima = S.segni || [];
    let k = prima.length + 1;
    while (prima.some((s) => s.nome === `Segno ${k}`)) k++;
    const nuovo = { t: Math.round(t * 100) / 100, nome: nome === null ? `Segno ${k}` : String(nome).trim().slice(0, 300) };
    const dopoDi = [...prima, nuovo].sort((x, y) => x.t - y.t);
    const fatto = (ora) => pila.fai({ fa: () => mettiSegni(ora), disfa: () => mettiSegni(prima) });
    if (nome !== null) { fatto(dopoDi); return nuovo; }
    // Segno e nome sono un gesto solo: un Ctrl+Z li toglie insieme.
    mettiSegni(dopoDi);
    nomina(nuovo, fatto);
    return nuovo;
  }
  function cambiaSegni(ora) { const prima = S.segni || []; pila.fai({ fa: () => mettiSegni(ora), disfa: () => mettiSegni(prima) }); }
  function nomina(s, nato = null) {
    const i = S.segni.indexOf(s);
    const casa = $('onda');
    casa.querySelector('.au-nome-segno')?.remove();
    const campo = document.createElement('input');
    campo.className = 'au-nome-segno';
    campo.value = s.nome;
    campo.maxLength = 300;
    campo.setAttribute('aria-label', 'Nome del segno');
    casa.appendChild(campo);
    campo.style.left = `${Math.max(0, Math.min((s.t / (durata() || 1)) * casa.clientWidth, casa.clientWidth - 170))}px`;
    campo.focus();
    campo.select();
    let chiuso = false;
    const fine = (tieni) => {
      if (chiuso) return;
      chiuso = true;
      campo.remove();
      const n = campo.value.trim();
      const cambia = tieni && n && n !== s.nome;
      if (nato || cambia) (nato || cambiaSegni)(cambia ? S.segni.map((x, k) => (k === i ? { ...x, nome: n } : x)) : S.segni);
    };
    for (const ev of ['pointerdown', 'click', 'contextmenu', 'dblclick']) campo.addEventListener(ev, (e) => e.stopPropagation());
    campo.addEventListener('blur', () => fine(true));
    campo.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') fine(true); if (e.key === 'Escape') fine(false); });
  }
  const vociSegno = (s) => [
    { label: 'Rinomina', icona: 'rename', onClick: () => nomina(s) },
    { label: 'Copia il minuto', icona: 'copy', onClick: () => A.copia(`${s.nome} ${L.tempo(s.t)}`.trim()) },
    { label: 'Togli il segno', icona: 'remove', onClick: () => cambiaSegni(S.segni.filter((x) => x !== s)) },
  ];

  // ── il testo ───────────────────────────────────────────────────────────────
  function correggi(f, nuovo) {
    const era = { testo: f.testo, corretta: !!f.corretta };
    const metti = (t, corretta) => {
      const q = frasi().find((x) => x.da === f.da);
      if (!q) return;
      Object.assign(q, { testo: t, corretta });
      testo.cambia(q);
      manda({ type: MSG.LETTORE_AUDIO_SALVA, id: d.id, cambi: { frase: { da: f.da, testo: t, corretta } } });
    };
    pila.fai({ fa: () => metti(nuovo, true), disfa: () => metti(era.testo, era.corretta) });
  }

  async function traduci(f) {
    if (traduzioni.has(f.da)) { traduzioni.delete(f.da); testo.sotto(f, ''); return; }
    traduzioni.set(f.da, '');
    testo.sotto(f, 'Traduco…');
    const r = await manda({ type: MSG.AI_REQUEST, action: window.SN_CONST.ACTIONS.TRANSLATE_SELECTION, payload: { selection: f.testo } });
    if (!traduzioni.has(f.da)) return;
    if (r && r.ok && r.text) { traduzioni.set(f.da, r.text); testo.sotto(f, r.text.trim()); return; }
    traduzioni.delete(f.da);
    testo.sotto(f, '');
    if (r && r.code === 'VIETATO') { chiediIlVia('tradurre', () => traduci(f)); return; }
    window.SN_POPUP?.avvisoErrore?.(r || {});
  }

  const opzioniCerca = { maiuscole: false, intere: false };
  function apriCerca(si) {
    cercaAperta = si;
    mostra();
    if (si) { $('cerca-testo').focus(); $('cerca-testo').select(); cerca(); } else testo.trova('', opzioniCerca);
  }
  function conto(r) { $('cerca-conto').textContent = $('cerca-testo').value.trim() ? (r.quanti ? `${r.qui + 1} di ${r.quanti}` : 'nessuno') : ''; }
  function cerca() { conto(testo.trova($('cerca-testo').value, opzioniCerca)); }
  function cambiaCerca(k) { opzioniCerca[k] = !opzioniCerca[k]; if (cercaAperta) cerca(); else apriCerca(true); }
  $('cerca-testo').addEventListener('input', cerca);
  $('cerca').addEventListener('submit', (e) => e.preventDefault());
  $('cerca-testo').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); conto(testo.passa(e.shiftKey ? -1 : 1)); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); apriCerca(false); }
  });

  // ── la trascrizione ────────────────────────────────────────────────────────
  // Due pezzi da mezzo minuto insieme, qualche secondo l'uno: una stima, finché non ci sono i tempi veri.
  const stima = () => Math.max(5, Math.round((durata() / 30) * 1.6 + 3));
  const inParole = (s) => (s < 50 ? `${Math.max(5, Math.round(s / 5) * 5)} secondi` : `${Math.round(s / 60) || 1} ${Math.round(s / 60) > 1 ? 'minuti' : 'minuto'}`);

  function chiediIlVia(cosa, poi) {
    const { id } = d;
    A.avviso(`Hai chiesto di non mandare questo file ai modelli: per ${cosa} serve toglierlo.`, { label: 'Togli e continua', fn: () => { if (d.id === id) { nonMandare(false); poi(); } } });
  }
  const togliDivieto = () => chiediIlVia('usarlo con Filo', () => {});
  async function trascrivi() {
    if (corso || !d || d.manca || guasto) return;
    if (S.nonMandare) { chiediIlVia('trascriverlo', trascrivi); return; }
    const id = d.id;
    corso = { fase: 'leggo', dalle: Date.now() };
    mostraProposte();
    const r = await manda({ type: MSG.LETTORE_AUDIO_TRASCRIVI, id });
    if (d.id !== id) return;
    corso = null;
    mostraProposte();
    if (r && r.ok) { if (!frasi().length) A.avviso('In questo audio non si sente parlare.'); return; }
    if (r && r.fermata) return;
    // Lo stesso contenuto può avere il divieto da un'altra copia, che questa pagina non ha visto.
    if (r && r.code === 'VIETATO') { chiediIlVia('trascriverlo', trascrivi); return; }
    window.SN_POPUP?.avvisoErrore?.(r || {}, { azione: { etichetta: window.SN_I18N.t('msg_riprova'), fa: trascrivi } });
  }
  function avanzamento(m) {
    if (!d || m.id !== d.id) return;
    if (m.finito) corso = null;
    else {
      corso = { ...(corso || {}), ...m };
      if (m.totale && !corso.primo) corso.primo = { alle: Date.now(), fatti: m.fatti };
    }
    if (m.frasi) {
      const era = conTesto();
      S.testo = { ...(S.testo || {}), frasi: m.frasi, completo: !!m.completo, totale: m.totale || (S.testo || {}).totale };
      testo.metti(frasi());
      if (!era && conTesto()) { mostra(); testo.a(el.currentTime); }
    }
    mostraProposte();
  }
  function manca() {
    const c = corso;
    if (!c.totale) return stima();
    const fatti = c.fatti - c.primo.fatti;
    const resto = c.totale - c.fatti;
    return fatti ? ((Date.now() - c.primo.alle) / 1000 / fatti) * resto : resto * 1.6 + 2;
  }

  // ── proposte ───────────────────────────────────────────────────────────────
  function mostraProposte() {
    const casa = $('proposte');
    const out = [];
    if (corso) {
      const x = document.createElement('span');
      x.className = 'au-corso';
      x.setAttribute('role', 'status');
      x.innerHTML = '<progress></progress><span></span><button type="button" title="Ferma" aria-label="Ferma la trascrizione"></button>';
      const p = x.querySelector('progress');
      if (corso.totale) { p.max = corso.totale; p.value = corso.fatti; }
      x.children[1].textContent = corso.totale ? `Trascrivo, ${corso.fatti} di ${corso.totale}, ancora ${inParole(manca())}` : 'Leggo l\'audio…';
      x.lastChild.innerHTML = icona('close', 15);
      x.lastChild.addEventListener('click', () => manda({ type: MSG.LETTORE_AUDIO_TRASCRIVI, id: d.id, ferma: true }));
      out.push(x);
    }
    // Un file lungo si ascolta per secondi, e un'onda ancora piatta sembra un file muto.
    if (ascolto && !corso) {
      const x = document.createElement('span');
      x.className = 'au-corso';
      x.setAttribute('role', 'status');
      x.innerHTML = '<progress></progress><span>Ascolto il file…</span>';
      out.push(x);
    }
    const spenta = (q) => imp.spente.includes(q);
    const aMeta = !!(S.testo && !S.testo.completo && frasi().length);
    if (d && !d.manca && !guasto && !corso && !spenta('trascrivi') && !S.nonMandare && tipo() !== 'musica' && S.tipo && (!S.testo || aMeta)) {
      const chi = d.modello ? `al modello ${d.modello.split('/').pop()}, quello scelto per «Detta»` : 'al modello scelto per «Detta»';
      out.push(chip('trascrivi', aMeta ? 'Finisci di trascrivere' : 'Trascrivi', 'transcribe', `Circa ${inParole(stima())}. L'audio va ${chi}.`, trascrivi,
        [imp.trascriviDaSolo ? { label: 'Non farlo più da solo', icona: 'toggleOff', onClick: () => preferenza({ trascriviDaSolo: false }) }
          : { label: 'Fallo sempre da solo', icona: 'toggleOn', onClick: () => { preferenza({ trascriviDaSolo: true }); trascrivi(); } }]));
    }
    if (proposta && !S.ripeti && !spenta('ripeti')) {
      const p = proposta;
      const c = chip('ripeti', `Ripeti ${L.tempo(p.da)}–${L.tempo(p.a)}`, 'repeat', 'Gira in tondo su questo pezzo', () => ripeti(p, { parti: true }));
      for (const [ev, x] of [['mouseenter', p], ['focus', p], ['mouseleave', null], ['blur', null]]) c.addEventListener(ev, () => onda.accendi(x));
      out.push(c);
    }
    const era = [...casa.children].map((n) => n.outerHTML).join('');
    // Un pulsante sotto il puntatore non si ridisegna se non cambia.
    if (era !== out.map((n) => n.outerHTML).join('')) { onda.accendi(null); casa.replaceChildren(...out); }
  }
  function chip(id, scritta, disegno, hover, fai, altre = []) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'au-proposta';
    b.dataset.proposta = id;
    b.innerHTML = `${icona(disegno, 16)}<span></span>`;
    b.lastChild.textContent = scritta;
    b.title = hover;
    b.addEventListener('click', fai);
    b.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      A.menu(e.clientX, e.clientY, [...altre, { label: 'Non proporlo più', icona: 'eyeOff', onClick: () => {
        const prima = imp.spente;
        preferenza({ spente: [...prima, id] });
        A.avviso('Non te lo propongo più.', { label: 'Annulla', fn: () => preferenza({ spente: prima }) });
      } }], b);
    });
    return b;
  }
  async function preferenza(cambi) {
    imp = L.opzioni({ ...imp, ...cambi });
    mostraProposte();
    try { await window.SN_STORAGE.updateSettings({ lettoreAudio: { ...imp } }); } catch (_) {}
  }

  // ── il titolo e le scelte sul file ─────────────────────────────────────────
  function modificaTitolo() {
    const h = $('titolo');
    if (h.isContentEditable || !d) return;
    h.contentEditable = 'plaintext-only';
    h.draggable = false;
    h.focus();
    getSelection().selectAllChildren(h);
    const fine = (tieni) => {
      if (!h.isContentEditable) return;
      h.removeEventListener('blur', alBlur);
      h.removeEventListener('keydown', tasti);
      h.removeAttribute('contenteditable');
      h.draggable = true;
      getSelection().removeAllRanges();
      h.scrollLeft = 0;
      const n = h.textContent.replace(/\s+/g, ' ').trim();
      mostraTitolo();
      if (tieni && n && n !== titolo()) rinomina(n);
    };
    const alBlur = () => fine(true);
    const tasti = (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); fine(true); } if (e.key === 'Escape') { e.preventDefault(); fine(false); } };
    h.addEventListener('blur', alBlur);
    h.addEventListener('keydown', tasti);
  }
  async function rinomina(nome, { esatto = false, muto = false } = {}) {
    const r = await manda({ type: MSG.LETTORE_AUDIO_RINOMINA, id: d.id, nome, esatto });
    if (!r || !r.ok) { A.avviso((r && r.frase) || 'Non sono riuscito a rinominarlo.'); return false; }
    d.nome = r.nome;
    if (r.percorso) d.percorso = r.percorso;
    mostraTitolo();
    leggiCoda();
    racconta();
    if (muto || r.nome === r.prima) return true;
    const g = pila.fai({ fa() { if (this.fatta) rinomina(r.nome, { esatto: true, muto: true }); this.fatta = true; }, disfa: () => rinomina(r.prima, { esatto: true, muto: true }) });
    A.avviso(`Ora il file si chiama «${r.nome}».`, { label: 'Annulla', fn: () => pila.annulla(g) });
    return true;
  }
  $('titolo').addEventListener('click', modificaTitolo);
  $('testa').addEventListener('contextmenu', (e) => { if (!$('titolo').isContentEditable && d) { e.preventDefault(); A.menu(e.clientX, e.clientY, vociTitolo(), $('titolo')); } });
  $('titolo').addEventListener('dragstart', (e) => {
    const t = frasi().length ? `${titolo()} (audio, ${L.tempo(durata())})\n\n${L.testoDi(frasi(), { minuti: true })}` : d.percorso || d.url || d.nome;
    e.dataTransfer.setData('text/plain', t);
    e.dataTransfer.effectAllowed = 'copy';
  });

  function scegliTipo(t) {
    const prima = S.tipoScelto || null;
    const metti = (x) => { salva({ tipoScelto: x }); mostra(); racconta(); preparaDopo(); };
    pila.fai({ fa: () => metti(t), disfa: () => metti(prima) });
  }
  function nonMandare(si) {
    if (si && S.nonMandare) return;
    const metti = (x) => { salva({ nonMandare: x }); if (x && corso) manda({ type: MSG.LETTORE_AUDIO_TRASCRIVI, id: d.id, ferma: true }); mostraTitolo(); mostraProposte(); };
    pila.fai({ divieto: si, fa: () => metti(si), disfa: () => metti(!si) });
  }
  async function conProgramma() {
    const r = await manda({ type: MSG.LETTORE_AUDIO_PROGRAMMA, id: d.id });
    if (r && r.ok) el.pause(); else A.avviso((r && r.frase) || 'Non si apre con un altro programma.');
  }
  async function dimentica() {
    const id = d.id;
    const r = await manda({ type: MSG.LETTORE_AUDIO_DIMENTICA, id });
    if (!r || !r.ok) return;
    for (const k of ['testo', 'segni', 'ripeti', 'punto']) delete S[k];
    pila.vuota();
    ridisegna();
    const rimetti = async () => {
      const x = await manda({ type: MSG.LETTORE_AUDIO_DIMENTICA, id, annulla: true });
      if (x && x.ok && d.id === id) { S = x.stato; ridisegna(); }
    };
    A.avviso('Testo e segni dimenticati.', { label: 'Annulla', fn: () => pila.annulla(g) });
    const g = pila.fai({ fa() { if (this.fatta) dimentica(); this.fatta = true; }, disfa: rimetti });
  }
  function ridisegna() {
    traduzioni.clear();
    onda.segni(S.segni || []);
    onda.pezzo(S.ripeti || null);
    testo.metti(frasi());
    mostra();
  }
  function vociTitolo() {
    const t = tipo();
    return [
      ...(t !== 'musica' ? [{ label: 'È musica', icona: 'dispCuffie', onClick: () => scegliTipo('musica') }] : []),
      ...(t !== 'parlato' ? [{ label: 'È parlato', icona: 'mic', onClick: () => scegliTipo('parlato') }] : []),
      { label: 'Rinomina', icona: 'rename', onClick: modificaTitolo },
      ...(d.percorso ? [
        { label: 'Mostra nella cartella', icona: 'folder', onClick: async () => { const r = await manda({ type: MSG.FILE_MOSTRA_CARTELLA, percorso: d.percorso }); if (!r || !r.ok) A.avviso((r && r.frase) || 'La cartella non si apre.'); } },
        { label: 'Apri col suo programma', icona: 'apps', onClick: conProgramma },
      ] : []),
      S.nonMandare ? { label: 'Può andare ai modelli', icona: 'allow', onClick: () => nonMandare(false) } : { label: 'Non mandare ai modelli', icona: 'blocked', onClick: () => nonMandare(true) },
      ...(frasi().length || (S.segni || []).length ? [{ label: 'Dimentica testo e segni', icona: 'trash', onClick: dimentica }] : []),
    ];
  }

  // ── ciò che esce ───────────────────────────────────────────────────────────
  async function salvaCopia(cosa = 'tutto') {
    const usciti = [];
    try {
      if (cosa === 'tutto' || cosa === 'audio') {
        if (d.manca) { if (cosa === 'audio') throw new Error('manca'); } else {
          A.scarica(await (await fetch(A.indirizzo(d.id))).blob(), d.nome);
          usciti.push('l\'audio');
        }
      }
      if (cosa !== 'audio' && frasi().length) {
        const minuti = cosa === 'minuti';
        A.scarica(new Blob([`${L.testoDi(frasi(), { minuti })}\n`], { type: 'text/plain;charset=utf-8' }), `${titolo()}.txt`);
        usciti.push(`il testo${minuti ? ' coi minuti' : ''}${frasi().some((f) => f.corretta) ? ', con le tue correzioni' : ''}`);
      }
      A.avviso(`Copia nei Download: ${usciti.join(' e ')}.${(S.velocita || 1) !== 1 && usciti[0] === 'l\'audio' ? ' La velocità cambia solo l\'ascolto, il file resta a 1×.' : ''}`);
    } catch (_) { A.avviso('Non sono riuscito a salvare la copia.', { label: 'Riprova', fn: () => salvaCopia(cosa) }); }
  }

  // Un pezzo si trascina fuori solo se il suo file è già pronto: il trascinamento non aspetta.
  let pezzo = null;
  let attesaPezzo = null;
  const nomePezzo = (p) => `${titolo()} ${L.tempo(p.da)}-${L.tempo(p.a)}`.replace(/:/g, '.') + '.wav';
  function preparaPezzo() {
    clearTimeout(attesaPezzo);
    if (pezzo) { URL.revokeObjectURL(pezzo.url); pezzo = null; }
    const p = S.ripeti;
    if (p && p.a - p.da <= 600) attesaPezzo = setTimeout(() => filePezzo().catch(() => {}), 500);
  }
  async function filePezzo() {
    const p = S.ripeti;
    if (pezzo && pezzo.da === p.da && pezzo.a === p.a) return pezzo;
    const blob = await A.wavDi(d.id, durata(), p.da, p.a);
    if (S.ripeti !== p) throw new Error('cambiato');
    pezzo = { ...p, blob, url: URL.createObjectURL(blob) };
    return pezzo;
  }
  async function salvaPezzo() {
    const p = S.ripeti;
    try { A.scarica((await filePezzo()).blob, nomePezzo(p)); A.avviso(`Il pezzo ${L.tempo(p.da)}–${L.tempo(p.a)} è nei Download.`); } catch (_) { A.avviso('Non sono riuscito a salvare il pezzo.', { label: 'Riprova', fn: salvaPezzo }); }
  }
  const testoPezzo = (p) => {
    const f = frasi().filter((x) => x.da < p.a - 0.1 && x.a > p.da + 0.1);
    return f.length ? `«${L.testoDi(f)}» (${titolo()}, ${L.tempo(p.da)}–${L.tempo(p.a)})` : `${titolo()}, ${L.tempo(p.da)}–${L.tempo(p.a)}`;
  };
  function copiaPezzo() { A.copia(testoPezzo(S.ripeti)); }
  function portaFuori(e) {
    const p = S.ripeti;
    if (!p) { e.preventDefault(); return; }
    e.dataTransfer.setData('text/plain', testoPezzo(p));
    if (pezzo) e.dataTransfer.setData('DownloadURL', `audio/wav:${nomePezzo(p)}:${pezzo.url}`);
    e.dataTransfer.effectAllowed = 'copy';
  }

  // ── chi ascolta da un'altra pagina ─────────────────────────────────────────
  let raccontatoAlle = 0;
  function racconta({ salto = false } = {}) {
    if (!d) return;
    raccontatoAlle = Date.now();
    const n = poi();
    manda({
      type: MSG.LETTORE_AUDIO_STATO, id: d.id, suona: suona(), tipo: tipo(), titolo: titolo(), prossimo: n ? L.senzaEstensione(n) : '',
      t: el.currentTime || 0, durata: durata(), velocita: el.playbackRate, salto,
    });
    const M = navigator.mediaSession;
    if (!M) return;
    const e = d.etichette || {};
    M.metadata = new MediaMetadata({ title: e.titolo || titolo(), artist: e.artista || '', album: e.album || '', artwork: e.copertina ? [{ src: e.copertina }] : [] });
    M.playbackState = suona() ? 'playing' : 'paused';
    try { M.setActionHandler('nexttrack', n ? avanti : null); } catch (_) {}
  }
  if (navigator.mediaSession) {
    for (const [a, fa] of [['play', play], ['pause', () => el.pause()], ['seekbackward', () => vai(el.currentTime - SALTO_S, { ritorno: false })],
      ['seekforward', () => vai(el.currentTime + SALTO_S)], ['previoustrack', () => vai(0, { ritorno: false })], ['seekto', (x) => vai(x.seekTime)]]) {
      try { navigator.mediaSession.setActionHandler(a, fa); } catch (_) {}
    }
  }
  function comando(m) {
    if (m.comando === 'play') play();
    else if (m.comando === 'pausa') el.pause();
    else if (m.comando === 'indietro3') vai(el.currentTime - SALTO_S, { ritorno: false });
    else if (m.comando === 'avanti') avanti();
    else if (m.comando === 'divieto' && d && m.id === d.id) { S.nonMandare = m.acceso; mostraTitolo(); mostraProposte(); }
  }
  try {
    chrome.runtime.onMessage.addListener((m) => {
      if (!m) return;
      if (m.type === MSG.LETTORE_AUDIO_COMANDO) comando(m);
      else if (m.type === MSG.LETTORE_AUDIO_TRASCRIZIONE) avanzamento(m);
      else if (m.type === MSG.SETTINGS_UPDATED) window.SN_STORAGE.getSettings().then((s) => { imp = L.opzioni(s.lettoreAudio); mostraDopo(); mostraProposte(); }).catch(() => {});
    });
  } catch (_) {}

  // ── tasti e casella ────────────────────────────────────────────────────────
  // Senza, Ctrl+Z fuori da un campo torna alla pagina di prima e non arriva qui.
  document.documentElement.dataset.filoCtrlZ = 'pagina';
  const scrive = (n) => !!n && (n.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(n.tagName));
  // Il fuoco che un clic lascia su un pulsante non è una scelta: Spazio lo preme solo a chi ci è arrivato coi tasti.
  let coiTasti = false;
  document.addEventListener('pointerdown', () => { coiTasti = false; }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Tab') coiTasti = true; }, true);
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || !d || scrive(e.composedPath()[0])) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    let fatto = true;
    if (ctrl && !e.altKey) {
      if (k === 'z') { if (!(e.shiftKey ? pila.rifai() : pila.annulla())) A.avviso(e.shiftKey ? 'Niente da rifare.' : 'Niente da annullare.'); } else if (k === 'y') pila.rifai();
      else if (k === 'f' && conTesto()) apriCerca(true);
      else fatto = false;
    } else if (e.altKey) fatto = false;
    else if (k === ' ' && !(e.target.closest && e.target.closest(coiTasti ? 'button:not(.au-play), a, [role="menu"]' : '[role="menu"]'))) alterna();
    else if (k === 'arrowleft') vai(el.currentTime - SALTO_S);
    else if (k === 'arrowright') vai(el.currentTime + SALTO_S);
    else if (k === 'home') vai(0);
    else fatto = false;
    if (fatto) e.preventDefault();
  });

  $('play').addEventListener('click', alterna);
  $('play').addEventListener('contextmenu', (e) => {
    e.preventDefault();
    A.menu(e.clientX, e.clientY, [
      voceRipetiFile(),
      ...(tipo() === 'musica' && !S.ripetiTutto && dopo() ? [voceFermati()] : []),
    ], $('play'));
  });

  const chiedi = $('chiedi');
  const invia = () => { const t = chiedi.value.trim(); if (t && window.SN_SIDEBAR && window.SN_SIDEBAR.chiediDaPagina(t, { invia: true })) chiedi.value = ''; };
  $('casella').addEventListener('submit', (e) => { e.preventDefault(); invia(); });
  chiedi.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); invia(); } });

  // L'Aiuto aperto è la stessa chat, più grande: finché c'è, la casella in fondo sarebbe la seconda.
  const conAiuto = () => {
    const S2 = window.SN_SIDEBAR;
    $('pagina').classList.toggle('con-aiuto', !!(S2 && S2.isOpen && S2.isOpen()));
  };
  new MutationObserver(conAiuto).observe(document.documentElement, { childList: true });
  new MutationObserver(conAiuto).observe(document.body, { childList: true });
  setTimeout(conAiuto, 0);

  // Ciò che l'Aiuto legge e fa qui (aiuto.js).
  window.SN_LETTORE_PAGINA = {
    voce: () => d, stato: () => S, titolo, tipo, frasi, durata, adesso: () => el.currentTime, suona, dopo, poi, corso: () => corso, guasto: () => guasto,
    fai: {
      vai: (t) => vai(t), play, pausa: () => el.pause(), velocita, ripeti, segno,
      togliSegno: (s) => cambiaSegni(S.segni.filter((x) => x !== s)),
      trascrivi, tipo: scegliTipo, prossimo: avanti, rinomina, correggi, copia: salvaCopia, pezzo: salvaPezzo, fermati, vieta: () => nonMandare(true), togliDivieto,
      annulla: () => { if (!pila.ultimo()?.divieto) return pila.annulla(); togliDivieto(); return true; },
    },
  };

  window.addEventListener('hashchange', () => { const id = location.hash.slice(1); if (d && id && id !== d.id) apri(id); });
  mostraPlay();
  apri(decodeURIComponent(location.hash.slice(1)));
})();
