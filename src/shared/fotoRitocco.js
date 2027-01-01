// La sessione di una foto aperta (#2347, #3489): sorgente, storia, strumento acceso, anteprima dal vivo e copia che esce.
// Disegna fotoDisegno.js, i gesti sulla foto stanno in fotoPiano.js, le app della barra in fotoApp.js.
// L'originale non si tocca mai, e la foto che la pagina mostra è già quella che uscirebbe.

(function (global) {
  'use strict';

  const F = () => global.SN_FOTO_MODIFICHE;
  // L'anteprima di un gesto non serve più fitta dello schermo; la copia esce sempre alla misura vera.
  const TETTO_ANTEPRIMA = 2000;
  // Fermi per questo tempo, la copia si prepara: in mezzo a un gesto toglierebbe fluidità al cursore.
  const QUIETE_MS = 220;
  // «Condividi leggera»: oltre quanto si propone, e il lato lungo che basta a guardarla su uno schermo.
  const PESANTE = 4e6;
  const LATO_LEGGERA = 2048;
  const STRUMENTI = Object.freeze(['ritaglia', 'segna', 'copri', 'linea']);
  const RICORDO = 'filo_foto_strumenti';
  const FRASE_ILLEGGIBILE = 'Non riesco a leggere questa foto: gli strumenti restano spenti. Se viene da un iPhone, salvala prima in JPG';

  // ── chi ascolta: la colonna e le proposte restano gli stessi nodi, la sessione cambia sotto di loro ──
  let attiva = null;
  const ascoltatori = new Set();
  let annuncio = 0;
  // Con una foto in mano Ctrl+Z è suo: senza questo segno il content script tornerebbe alla pagina di prima (content.js).
  const segnaTasti = () => { if (attiva) document.documentElement.dataset.filoFoto = 'aperta'; else delete document.documentElement.dataset.filoFoto; };
  function annunciaOra() { annuncio = 0; segnaTasti(); for (const f of [...ascoltatori]) { try { f(attiva); } catch (e) { console.warn('[Filo] foto', e); } } }
  function annuncia() { if (!annuncio) { annuncio = 1; queueMicrotask(annunciaOra); } }
  function ascolta(f) { ascoltatori.add(f); return () => ascoltatori.delete(f); }

  // Le foto con una versione ancora da finire: chiudendo la scheda il main le aspetta (tabs/chiusuraConCaselle.js), o sul
  // disco resterebbe la copia senza l'ultima copertura.
  const incompiute = new Set();
  let detto = false;
  function incompiuta(finisci, si) {
    if (si) incompiute.add(finisci); else incompiute.delete(finisci);
    if (detto === incompiute.size > 0) return;
    detto = !detto;
    const MSG = global.SN_MSG && global.SN_MSG.MSG;
    try { Promise.resolve(chrome.runtime.sendMessage({ type: MSG.CASELLE_IN_SOSPESO, inSospeso: detto, motivo: 'foto' })).catch(() => {}); } catch (_) {}
  }
  try {
    chrome.runtime.onMessage.addListener((m) => { if (m && m.type === global.SN_MSG.MSG.FOTO_FINISCI) for (const f of [...incompiute]) f(); });
  } catch (_) {}

  // Il menu del tasto destro prende la foto da ciò che si vede: prima si fa finire (content/content.js).
  document.addEventListener('filo-foto-finisci', () => { if (attiva) attiva.finisci(); });

  // Su Mac Cmd+Z lo vede prima la barra dei menu, che chiede qui (main/menu.js): vero se era per una foto.
  let annullaPagina = null;
  const inCampo = (t) => !!(t && t.closest && t.closest('input:not([type="range"]), textarea, select'));
  function daMenu(verso) {
    if (inCampo(document.activeElement)) return false;
    return !!(annullaPagina && annullaPagina(verso)) || !!(attiva && attiva.daTasto(verso));
  }

  let avvisoPagina = null;
  const avviso = (t, opzioni) => {
    try {
      if (avvisoPagina) avvisoPagina(t, opzioni);
      else if (global.SN_POPUP && global.SN_POPUP.showToast) global.SN_POPUP.showToast(t, opzioni);
    } catch (_) {}
  };

  // L'ultima forma, il colore e lo spessore usati valgono per la foto dopo, in qualunque pagina.
  const ricordo = { forma: 'freccia', colore: '#e5352b', spessore: 'medio', tinta: '#111111' };
  function ricorda(parti, scrivi = true) {
    const M = F();
    if (M.FORME.some((f) => f.id === parti.forma)) ricordo.forma = parti.forma;
    if (/^#[0-9a-f]{6}$/i.test(parti.colore || '')) ricordo.colore = parti.colore.toLowerCase();
    if (/^#[0-9a-f]{6}$/i.test(parti.tinta || '')) ricordo.tinta = parti.tinta.toLowerCase();
    if (M.SPESSORI.some((s) => s.id === parti.spessore)) ricordo.spessore = parti.spessore;
    if (scrivi) { try { Promise.resolve(chrome.storage.local.set({ [RICORDO]: { ...ricordo } })).catch(() => {}); } catch (_) {} }
    annuncia();
  }
  let ricordoLetto = false;
  function leggiRicordo() {
    if (ricordoLetto) return;
    ricordoLetto = true;
    try { Promise.resolve(chrome.storage.local.get(RICORDO)).then((r) => ricorda((r && r[RICORDO]) || {}, false)).catch(() => {}); } catch (_) {}
  }

  // La pagina legge da sé solo le copie locali (data:, blob:, filo:); una foto del web (incollata nell'Editor) la scarica
  // il main, che il sito non respinge come farebbe con la pagina.
  async function byteDi(src) {
    if (/^(data|blob|filo):/i.test(src)) {
      const r = await fetch(src);
      if (!r.ok) throw new Error('foto non leggibile');
      return r.blob();
    }
    const MSG = global.SN_MSG && global.SN_MSG.MSG;
    if (!/^https?:/i.test(src) || !MSG || !MSG.IMAGE_BYTES) throw new Error('foto non leggibile');
    const r = await chrome.runtime.sendMessage({ type: MSG.IMAGE_BYTES, url: src });
    if (!r || !r.ok || !r.dataUrl) throw new Error('foto non leggibile');
    return (await fetch(r.dataUrl)).blob();
  }
  // Il file dice dove è stata scattata: com'è non deve uscire.
  const diceDove = ({ meta }) => !!(meta && (meta.gps || meta.gpsNascosta));
  // Un SVG non diventa una bitmap da solo: passa da un <img>, che il canvas disegna allo stesso modo.
  async function daImmagine(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const im = new Image();
      im.src = url;
      await im.decode();
      return { width: im.naturalWidth || 300, height: im.naturalHeight || 150, im };
    } finally { setTimeout(() => URL.revokeObjectURL(url), 60000); }
  }
  async function carica(src) {
    let blob = await byteDi(src);
    if (blob.type && !/^image\//i.test(blob.type)) throw new Error('non è una foto');
    const byte = new Uint8Array(await blob.arrayBuffer());
    const meta = (global.SN_FOTO_METADATI && global.SN_FOTO_METADATI.leggi(byte)) || {};
    // Il tipo scritto nei byte vince su quello dichiarato: un JPG chiamato .png deve restare un JPG.
    if (meta.tipo && meta.tipo !== blob.type) blob = new Blob([byte], { type: meta.tipo });
    let bitmap = null;
    try { bitmap = await createImageBitmap(blob); } catch (_) { bitmap = await daImmagine(blob); }
    const lato = Math.max(bitmap.width, bitmap.height);
    let base = bitmap;
    if (lato > TETTO_ANTEPRIMA && !bitmap.im) {
      const k = TETTO_ANTEPRIMA / lato;
      base = await createImageBitmap(bitmap, { resizeWidth: Math.round(bitmap.width * k), resizeHeight: Math.round(bitmap.height * k), resizeQuality: 'medium' });
    }
    return { blob, bitmap, base, meta, tipo: blob.type || 'image/png' };
  }

  // opts: { src (o la sua promessa), nome?, storia? (salvata),
  //         mostra(url) → la pagina mette quella foto dove la si vede ('' = la foto com'era),
  //         bersaglio() → l'<img> che la mostra; misura?(w, h) → la forma che la foto sta per avere;
  //         finestra?() → il rettangolo da cui la foto non deve uscire (il foglio che scorre); ospite? → dove sta il piano;
  //         campo?() → lo spazio attorno, che gira la foto col ritaglio aperto; area?() → dove sta l'originale tenendo premuto;
  //         conserva?(storia) → i passi, a ogni cambio; uscita?({ blob, w, h, originale, storia }) → la copia pronta;
  //         passo?(delta) → 0 un passo nuovo, altrimenti di quanti si è tornati o avanzati;
  //         tocca?(verso) → false se Ctrl+Z spetta ad altro (il testo dell'Editor); esci?() → Esc senza niente di acceso;
  //         scoperti?() → { nomi, copri } dei dati personali che si leggono ancora; copiata?() }
  function sessione(opts) {
    const M = F();
    let storia = M.storiaSalvata(opts.storia) || M.storia(M.iniziale());
    let prova = null;
    let anteprima = null;
    let bozza = null;
    let strumento = '';
    let scelto = null;
    let tieni = false;
    let foto = null;
    let chiusa = false;
    let rendering = 0;
    let quiete = null;
    let salva = null;
    let cache = null;
    let coda = Promise.resolve();
    let url = '';
    let urlDi = '';
    let pulita = '';
    let guasta = false;
    let api = null;
    let piano = null;
    const nome = String(opts.nome || '');
    avvisoPagina = typeof opts.avviso === 'function' ? opts.avviso : null;
    leggiRicordo();

    const chiave = (s) => JSON.stringify(s);
    const corrente = () => M.corrente(storia);
    const intera = () => !!bozza;
    function vista() {
      if (tieni) return M.iniziale();
      if (anteprima) return anteprima;
      if (bozza) return M.normalizza({ ...corrente(), angolo: bozza.angolo });
      return prova || corrente();
    }

    // ── disegnare: la tela dal vivo durante un gesto, la foto vera appena è pronta ──
    function mostra() {
      if (chiusa || !foto || rendering) return;
      rendering = requestAnimationFrame(disegna);
    }
    function disegna() {
      rendering = 0;
      if (chiusa || !foto || attiva !== api) return;
      const s = vista();
      const ferma = !tieni && !prova && !anteprima && !intera();
      const k = chiave(corrente());
      const o = intera() ? M.misureOrientate(foto.bitmap.width, foto.bitmap.height, s) : M.areaRitaglio(foto.bitmap.width, foto.bitmap.height, s);
      if (!tieni) { try { opts.misura && opts.misura(o.w, o.h); } catch (_) {} }
      if (piano) piano.disegna(s, { viva: !(ferma && urlDi === k), intera: intera(), tieni, w: o.w, h: o.h });
      if (ferma && urlDi !== k) prepara();
    }
    function prepara() {
      clearTimeout(quiete);
      quiete = setTimeout(posaFoto, QUIETE_MS);
    }
    // Finché la foto a schermo non è quella di adesso, chi la legge da lì (il menu del tasto destro) aspetta.
    function segnaAttesa() {
      const manca = !!foto && !guasta && urlDi !== chiave(corrente());
      const img = opts.bersaglio && opts.bersaglio();
      if (img && attiva === api) img.toggleAttribute('data-foto-attesa', manca || !!bozza);
      if (opts.uscita) incompiuta(finisci, (manca && !(chiusa && !posa)) || (!!bozza && !chiusa));
    }
    // Vale la foto com'è adesso, gesti a metà compresi, e la sua copia è scritta.
    async function finisci() {
      lasciaStrumento();
      subito();
      for (let i = 0; i < 3 && foto && !guasta && urlDi !== chiave(corrente()); i++) {
        clearTimeout(quiete);
        await posaFoto();
      }
    }
    let posa = null;
    function posaFoto() {
      if (chiusa || !foto) return Promise.resolve();
      const k = chiave(corrente());
      if (posa && posa.k === k) return posa.p;
      const voce = { k };
      voce.p = posaAdesso(corrente(), k, storia).finally(() => { if (posa === voce) posa = null; segnaAttesa(); });
      posa = voce;
      return voce.p;
    }
    async function posaAdesso(s, k, st) {
      let r = null;
      try { r = await uscita(); } catch (_) {
        if (!guasta) avviso('Non sono riuscito a preparare la foto: annulla l\'ultima modifica e riprova');
        guasta = true;
        return;
      }
      guasta = false;
      if (chiave(corrente()) !== k) return;
      const originale = M.eOriginale(s);
      const vecchia = url;
      url = originale && (pulita || !diceDove(foto)) ? pulita : URL.createObjectURL(r.blob);
      // La scrittura parte prima di mostrare: in una scheda che si chiude la foto non si decodifica più.
      const scritta = Promise.resolve(opts.uscita && opts.uscita({ ...r, originale, storia: st })).catch(() => {});
      try { opts.mostra && opts.mostra(url); } catch (_) {}
      const img = opts.bersaglio && opts.bersaglio();
      try { if (img && img.decode) await Promise.race([img.decode(), new Promise((ok) => setTimeout(ok, 1500))]); } catch (_) {}
      if (vecchia && vecchia !== pulita) setTimeout(() => URL.revokeObjectURL(vecchia), 4000);
      await scritta;
      if (chiusa || chiave(corrente()) !== k) return;
      urlDi = k;
      mostra();
      annuncia();
    }
    // La copia di adesso, una volta sola per stato e una alla volta: due foto da 12 megapixel insieme si fermano a vicenda.
    function uscita() {
      const s = corrente();
      const k = chiave(s);
      if (cache && cache.k === k && !cache.rotta) return cache.p;
      const voce = { k, r: null, rotta: false };
      voce.p = coda.catch(() => {}).then(() => global.SN_FOTO_USCITA.esporta({ bitmap: foto.bitmap, stato: s, blob: foto.blob, meta: foto.meta, tipo: foto.tipo }));
      voce.p.then((r) => { voce.r = r; if (cache === voce) annuncia(); }, () => { voce.rotta = true; });
      coda = voce.p;
      cache = voce;
      return voce.p;
    }

    // ── la storia ──
    function conserva() {
      if (!opts.conserva) return;
      clearTimeout(salva);
      // Prima della copia: chi chiude aspetta lei (incompiuta), e i passi devono essere già scritti.
      salva = setTimeout(subito, QUIETE_MS - 80);
    }
    function subito() {
      if (!salva) return;
      clearTimeout(salva);
      salva = null;
      try { opts.conserva(storia); } catch (_) {}
    }
    function cambiato() { mostra(); segnaAttesa(); if (attiva === api) annuncia(); }
    // Le frecce della tastiera spostano un segno e lo posano dopo una pausa: chi legge lo stato lo vuole già posato.
    const posato = () => { if (piano) piano.posaSpinta(); return corrente(); };
    function metti(s, nomePasso = '') {
      prova = null;
      anteprima = null;
      const prima = storia;
      storia = M.aggiungi(storia, s, nomePasso);
      if (storia !== prima) { conserva(); try { opts.passo && opts.passo(0); } catch (_) {} }
      cambiato();
      return storia !== prima;
    }
    const provaStato = (s) => { prova = s ? M.normalizza(s) : null; mostra(); };
    const mostraAnteprima = (s) => { anteprima = s && !bozza ? M.normalizza(s) : null; mostra(); };
    function muovi(st) {
      prova = null;
      anteprima = null;
      if (bozza) { bozza = null; strumento = ''; }
      const mosso = st.i !== storia.i;
      const delta = st.i - storia.i;
      storia = st;
      if (scelto && !corrente()[scelto.campo].some((x) => x.id === scelto.id)) scelto = null;
      if (mosso) { conserva(); try { opts.passo && opts.passo(delta); } catch (_) {} }
      cambiato();
      return mosso;
    }
    const indietro = () => { posato(); return muovi(M.indietro(storia)); };
    const avanti = () => { posato(); return muovi(M.avanti(storia)); };
    const vai = (i) => { posato(); return muovi(M.vai(storia, i)); };
    function ripristina() { lasciaStrumento(); return metti(M.iniziale()); }

    // ── gli strumenti sulla foto ──
    function usa(id) {
      const n = STRUMENTI.includes(id) ? id : '';
      if (n === strumento) return;
      if (piano) piano.finisciTesto();
      const conBozza = n === 'ritaglia' || n === 'linea';
      if (bozza && !conBozza) chiudiBozza();
      if (conBozza && !bozza) bozza = { ritaglio: corrente().ritaglio || { x: 0, y: 0, w: 1, h: 1 }, angolo: corrente().angolo, prop: 0 };
      strumento = n;
      scelto = null;
      // Il clic sulla barra lascia il cursore nella casella: da lì Esc e Canc non arriverebbero allo strumento.
      if (n && inCampo(document.activeElement)) document.activeElement.blur();
      cambiato();
    }
    function chiudiBozza() {
      const b = bozza;
      bozza = null;
      metti({ ...corrente(), ritaglio: b.ritaglio, angolo: b.angolo });
    }
    // Lasciare uno strumento non perde niente: il ritaglio in corso vale com'è, e Ctrl+Z lo toglie.
    function lasciaStrumento() {
      if (piano) piano.finisciTesto();
      if (bozza) chiudiBozza();
      strumento = '';
      scelto = null;
      cambiato();
    }
    function bozzaRitaglio(parti) {
      if (!bozza) return;
      bozza = { ...bozza, ...parti };
      if (bozza.prop && !parti.ritaglio) bozza.ritaglio = M.conProporzione(bozza.ritaglio, bozza.prop, aspetto(), 'centro');
      mostra();
      if (parti.prop !== undefined) annuncia();
    }
    function aspetto() { const o = M.misureOrientate(foto ? foto.bitmap.width : 1, foto ? foto.bitmap.height : 1, corrente()); return o.w / o.h; }
    function scegli(v) {
      const n = v && corrente()[v.campo] && corrente()[v.campo].some((x) => x.id === v.id) ? { campo: v.campo, id: v.id } : null;
      if (chiave(n) === chiave(scelto)) return;
      scelto = n;
      cambiato();
    }
    // Girare col ritaglio aperto: prima vale il ritaglio, poi si riapre sul risultato.
    function trasforma(fa, nomePasso) {
      const riapri = !!bozza;
      if (bozza) { chiudiBozza(); strumento = ''; }
      metti(fa(corrente()), nomePasso);
      if (riapri) usa('ritaglia');
    }

    // ── l'uscita ──
    async function comePng(r) {
      if (r.blob.type === 'image/png') return r.blob;
      const b = await createImageBitmap(r.blob);
      const c = document.createElement('canvas');
      c.width = b.width; c.height = b.height;
      c.getContext('2d').drawImage(b, 0, 0);
      return global.SN_FOTO_USCITA.comeBlob(c, 'image/png');
    }
    // `leggera`: la copia ridotta di condividiFoto(); `coda`: cosa farne, per chi aveva chiesto altro che copiarla.
    async function copia({ leggera = false, coda: poi = '' } = {}) {
      if (!foto) return false;
      lasciaStrumento();
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': (leggera ? ridotta() : uscita()).then(comePng) })]);
        avvisaUscita('Copiata', poi);
        return true;
      } catch (_) {
        avviso('Non sono riuscito a copiare la foto: riprova');
        return false;
      }
    }
    // La copia ridotta per mandarla: vale per quell'invio, la foto non cambia. Si prepara solo se pesa molto.
    let leggera = null;
    function ridotta() {
      const s = corrente();
      const k = chiave(s);
      if (leggera && leggera.k === k) return leggera.p;
      const voce = { k, r: null };
      const stato = M.esci(s, { lato: LATO_LEGGERA, formato: s.uscita.formato === 'image/webp' ? 'image/webp' : 'image/jpeg' });
      voce.p = coda.catch(() => {}).then(() => global.SN_FOTO_USCITA.esporta({ bitmap: foto.bitmap, stato, blob: foto.blob, meta: foto.meta, tipo: foto.tipo }));
      voce.p.then((r) => { voce.r = r; annuncia(); }, () => { if (leggera === voce) leggera = null; });
      coda = voce.p;
      leggera = voce;
      return voce.p;
    }
    // I byte della versione leggera: 0 se non serve o non manda davvero meno, null finché si prepara.
    function pesoLeggera() {
      const r = cache && cache.k === chiave(corrente()) && cache.r;
      if (!r || r.blob.size < PESANTE || corrente().uscita.maxByte) return 0;
      if (!leggera || leggera.k !== cache.k) { ridotta(); return null; }
      if (!leggera.r) return null;
      return leggera.r.blob.size < r.blob.size * 0.6 ? leggera.r.blob.size : 0;
    }
    // Il riquadro di condivisione del sistema c'è solo su Mac: altrove la foto va negli appunti, pronta da incollare.
    async function condividiFoto({ leggera: meno = false } = {}) {
      if (!foto) return false;
      lasciaStrumento();
      if (global.SN_TASTI && global.SN_TASTI.suMac()) {
        const MSG = global.SN_MSG.MSG;
        const gettone = await (meno ? ridotta().then(gettoneDi).catch(() => '') : preparaFuori());
        const r = gettone && await chrome.runtime.sendMessage({ type: MSG.FOTO_FILE, op: 'condividi', gettone }).catch(() => null);
        if (r && r.ok) { avvisaUscita('Pronta'); return true; }
      }
      return copia({ leggera: meno, coda: 'Incollala dove vuoi mandarla' });
    }
    // Cosa è uscito, detto nel momento in cui esce.
    function avvisaUscita(verbo, poi = '') {
      const s = corrente();
      const r = cache && cache.r;
      const inAppunti = verbo === 'Copiata';
      const peso = r ? global.SN_FOTO_USCITA.peso(r.blob.size) : '';
      const fatti = [];
      // Negli appunti va un'immagine senza compressione: il peso promesso ce l'ha solo il file.
      if (peso && !inAppunti) fatti.push(peso);
      const dati = s.coperture.filter((c) => c.tipo).length;
      const zone = s.coperture.length - dati;
      if (dati) fatti.push(dati === 1 ? '1 dato coperto' : `${dati} dati coperti`);
      if (zone) fatti.push(zone === 1 ? '1 zona coperta' : `${zone} zone coperte`);
      if (foto.meta && foto.meta.gps) fatti.push(s.posizione ? 'con la posizione' : 'senza posizione');
      let testo = fatti.length ? `${verbo}: ${fatti.join(', ')}` : verbo;
      if (inAppunti && s.uscita.maxByte && peso) testo += `. Il file da ${peso} si prende con «Salva una copia»`;
      else if (poi) testo += `. ${poi}`;
      const scoperti = opts.scoperti ? opts.scoperti() : null;
      if (scoperti && scoperti.nomi) {
        avviso(`${testo}. Si leggono ancora ${scoperti.nomi}`, { azione: { etichetta: 'Copri e ricopia', fa: async () => { scoperti.copri(); await copia(); } } });
      } else avviso(testo);
    }
    async function salvaCopia() {
      if (!foto) return '';
      lasciaStrumento();
      try {
        const { blob } = await uscita();
        const u = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = u;
        a.download = M.nomeCopia(nome, blob.type, corrente());
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(u), 60000);
        avvisaUscita('Salvata');
        return a.download;
      } catch (_) {
        avviso('Non sono riuscito a salvare la copia: riprova');
        return '';
      }
    }

    // Trascinata fuori la foto è un file vero (il campo di un sito, il desktop, la chat): lo prepara il main, prima che il
    // gesto cominci, perché un trascinamento non aspetta.
    let fuori = null;
    async function gettoneDi(r) {
      const e = await chrome.runtime.sendMessage({
        type: global.SN_MSG.MSG.FOTO_FILE, op: 'prepara', byte: new Uint8Array(await r.blob.arrayBuffer()),
        nome: M.eOriginale(corrente()) && nome && r.blob.type === foto.tipo ? nome : M.nomeCopia(nome, r.blob.type, corrente()),
      });
      return (e && e.ok && e.gettone) || '';
    }
    function preparaFuori() {
      if (!foto) return Promise.resolve(false);
      const k = chiave(posato());
      if (fuori && fuori.k === k) return fuori.p;
      const p = uscita().then(gettoneDi).catch(() => '').then((ok) => { if (!ok && fuori && fuori.k === k) fuori = null; return ok; });
      fuori = { k, p };
      return p;
    }
    async function portaFuori(e) {
      e.preventDefault();
      const MSG = global.SN_MSG && global.SN_MSG.MSG;
      const gettone = await preparaFuori();
      const r = gettone && await chrome.runtime.sendMessage({ type: MSG.FOTO_FILE, op: 'trascina', gettone }).catch(() => null);
      if (r && r.ok) avvisaUscita('Portata fuori'); else avviso('Non sono riuscito a prendere la foto: riprova, o salvane una copia col tasto destro');
    }

    // ── i tasti finché la foto è aperta: Ctrl+Z non deve finire al foglio sotto ──
    function daTasto(verso) {
      // Col ritaglio aperto Ctrl+Z lascia perdere quello che si stava facendo, non il passo prima.
      if (verso === 'indietro' && bozza) { bozza = null; strumento = ''; cambiato(); return true; }
      if (opts.tocca && opts.tocca(verso) === false) return false;
      if (verso === 'indietro') indietro(); else avanti();
      return true;
    }
    // Su Mac Cmd+C arriva dalla barra dei menu, senza tasto.
    function copiato(e) {
      if (attiva !== api || e.defaultPrevented || !foto || inCampo(e.target) || !global.getSelection().isCollapsed) return;
      e.preventDefault();
      copia();
    }
    function tasti(e) {
      if (attiva !== api || e.defaultPrevented || !foto || inCampo(e.target)) return;
      const k = String(e.key || '');
      const fatto = () => { e.preventDefault(); e.stopPropagation(); };
      if (e.altKey) return;
      if (e.ctrlKey || e.metaKey) {
        const l = k.toLowerCase();
        const verso = l === 'z' && !e.shiftKey ? 'indietro' : ((l === 'z' && e.shiftKey) || l === 'y') ? 'avanti' : '';
        if (verso) {
          if (daTasto(verso)) fatto();
        } else if (l === 'c' && !e.shiftKey && global.getSelection().isCollapsed) { fatto(); copia(); }
        return;
      }
      if (k === 'Escape') {
        if (strumento) { fatto(); lasciaStrumento(); }
        else if (scelto) { fatto(); scegli(null); }
        else if (opts.esci && opts.esci()) fatto();
      } else if (k === 'Enter' && bozza) { fatto(); lasciaStrumento(); }
      else if (piano && piano.tasto(k, e)) fatto();
    }
    document.addEventListener('keydown', tasti, true);
    document.addEventListener('copy', copiato, true);
    const uscendo = () => subito();
    window.addEventListener('pagehide', uscendo);

    // Rinuncia a mostrare e ai tasti senza perdere la storia: la riprende quando la foto torna scelta.
    function sospendi() {
      if (chiusa) return;
      lasciaStrumento();
      anteprima = null;
      tieni = false;
      subito();
      if (foto && urlDi !== chiave(corrente())) { clearTimeout(quiete); posaFoto(); }
      if (piano) piano.nascondi();
      const img = opts.bersaglio && opts.bersaglio();
      if (img) img.removeAttribute('data-foto-attesa');
      if (attiva === api) { attiva = null; annuncia(); }
    }
    function chiudi() {
      if (chiusa) return;
      sospendi();
      chiusa = true;
      segnaAttesa();
      document.removeEventListener('keydown', tasti, true);
      document.removeEventListener('copy', copiato, true);
      window.removeEventListener('pagehide', uscendo);
      clearTimeout(quiete);
      if (rendering) cancelAnimationFrame(rendering);
      if (piano) piano.via();
    }

    api = {
      nome, opts,
      stato: posato, vista, finisci, daTasto, metti, prova: provaStato, anteprima: mostraAnteprima, indietro, avanti, vai, ripristina, trasforma,
      storia: () => storia,
      puoIndietro: () => M.puoIndietro(storia),
      puoAvanti: () => M.puoAvanti(storia),
      modificata: () => !M.eOriginale(corrente()),
      pronta: () => !!foto,
      foto: () => foto,
      strumento: () => strumento,
      usa, lasciaStrumento, scegli,
      scelto: () => (scelto ? { ...scelto } : null),
      ritaglio: () => (bozza ? { ...bozza.ritaglio, prop: bozza.prop, angolo: bozza.angolo } : null),
      bozzaRitaglio, aspetto,
      tieni(v) { if (tieni !== !!v) { tieni = !!v; mostra(); } },
      // Ferma: la foto a schermo è quella vera, e la copia è quella di adesso.
      ferma: () => urlDi === chiave(corrente()) && !prova && !anteprima && !bozza,
      peso: () => (cache && cache.k === chiave(corrente()) && cache.r ? { byte: cache.r.blob.size, w: cache.r.w, h: cache.r.h, dentro: cache.r.dentro, leggibile: cache.r.leggibile } : null),
      misure: () => (foto ? M.areaRitaglio(foto.bitmap.width, foto.bitmap.height, corrente()) : null),
      esporta: () => (foto ? (posato(), uscita()) : Promise.reject(new Error('foto non pronta'))),
      copia, condividiFoto,pesoLeggera, salvaCopia, avvisaUscita, preparaFuori, portaFuori, piano: () => piano,
      ridisegna: mostra,
      riprendi() {
        if (chiusa || attiva === api) return;
        if (attiva) attiva.sospendi();
        attiva = api;
        avvisoPagina = typeof opts.avviso === 'function' ? opts.avviso : null;
        annuncia();
        mostra();
      },
      sospendi, chiudi,
      chiusa: () => chiusa,
      caricata: null,
    };
    if (global.SN_FOTO_PIANO) piano = global.SN_FOTO_PIANO.crea(api);
    if (attiva) attiva.sospendi();
    attiva = api;
    api.caricata = Promise.resolve(opts.src).then(carica).then(async (r) => {
      if (chiusa) return false;
      foto = r;
      // Anche la foto non toccata esce senza la posizione: quella a schermo è quella che il tasto destro copia.
      if (diceDove(r)) {
        const byte = global.SN_FOTO_METADATI.riscrivi(new Uint8Array(await r.blob.arrayBuffer()), { ai: r.meta.ai || '', gps: null, data: r.meta.data || '', orientamento: r.meta.orientamento || 1 });
        if (byte) pulita = URL.createObjectURL(new Blob([byte], { type: r.tipo }));
      }
      if (!diceDove(r) && M.eOriginale(corrente())) urlDi = chiave(corrente());
      cambiato();
      // Il peso della foto com'è: la barra lo dice già alla prima apertura. Gli stessi byte, non ricompressi.
      uscita().catch(() => {});
      return true;
    }).catch(() => {
      if (!chiusa) avviso(FRASE_ILLEGGIBILE);
      return false;
    });
    annuncia();
    return api;
  }

  global.SN_FOTO_RITOCCO = Object.freeze({
    sessione, ascolta, avviso, ricorda, carica, daMenu, diceDove,
    annullaCon(f) { annullaPagina = f; },
    ricordo: () => ({ ...ricordo }),
    attiva: () => attiva,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
