// La home: la casella della chat (immagini, file e riferimenti in attesa, l'ingrandimento) e gli avvisi di Filo in chat.
// Fetta di dashboard.js: solo dichiarazioni, lo stato e il cablaggio restano lì (patterns/una-pagina-divisa-in-parti-la-pagina-possiede-lo-stato.md).

'use strict';

const Rinomina = window.SN_RINOMINA_UI;
const percorsoDelFile = (f) => {
  try { return (window.filo && window.filo.percorsoDelFile) ? window.filo.percorsoDelFile(f) : ''; } catch (_) { return ''; }
};
// Il tasto destro su un file della barra di scrittura: il nome sensato prima di mandarlo, o toglierlo.
function menuFileInArrivo(e, { percorso, apri, togli, suRinominato }) {
  e.preventDefault();
  const ancora = e.currentTarget;
  const r = ancora.getBoundingClientRect();
  const x = e.type === 'contextmenu' && e.clientX ? e.clientX : r.left;
  const y = e.type === 'contextmenu' && e.clientY ? e.clientY : r.bottom;
  const nome = nomeDaPercorso(percorso);
  Promise.resolve(Rinomina ? Rinomina.disponibile() : false).then((disp) => {
    if (!Rinomina) return;
    const voci = apri ? [['Apri', apri]] : [];
    if (disp &&Rinomina.tipoSupportato(nome)) {
      voci.push([Rinomina.VOCE, () => Rinomina.apri({ ancora, percorso, nome, suRinominato, suRimesso: suRinominato })]);
    }
    if (Rinomina.nomeDiPrima(percorso)) {
      voci.push([Rinomina.VOCE_RIMETTI, () => Rinomina.rimetti({ ancora, percorso, suRimesso: suRinominato })]);
    }
    voci.push(['Togli dal messaggio', togli]);
    Rinomina.menu(x, y, voci, { ancora });
  });
}
function conMenuFile(el, opzioni) {
  el.addEventListener('contextmenu', (e) => menuFileInArrivo(e, opzioni()));
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) menuFileInArrivo(e, opzioni());
  });
}

function renderImagePreviews() {
  aggiornaTasto();
  imgPreviewsEl.innerHTML = '';
  imgPreviewsEl.hidden = pendingImages.length === 0 && pendingFiles.length === 0 && inArrivo.length === 0 && riferimenti.length === 0;
  for (const r of riferimenti) imgPreviewsEl.appendChild(gettoneRiferimento(r, { togli: true }));
  pendingImages.forEach((dataUrl, idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'dash-img-preview';
    // La prima anteprima conserva l'id #imgPreview: lo usano i test.
    if (idx === 0) wrap.id = 'imgPreview';
    const img = document.createElement('img');
    img.src = dataUrl;
    img.alt = 'Immagine incollata';
    attachImageLightbox(img, dataUrl);
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dash-img-remove';
    rm.textContent = '×';
    rm.setAttribute('aria-label', 'Rimuovi immagine');
    rm.title = 'Togli';
    rm.addEventListener('click', () => {
      pendingImages.splice(idx, 1);
      percorsiImmagini.delete(dataUrl);
      renderImagePreviews();
    });
    wrap.appendChild(img);
    wrap.appendChild(rm);
    if (percorsiImmagini.has(dataUrl)) {
      wrap.title = percorsiImmagini.get(dataUrl);
      img.title = `Ingrandisci\n${percorsiImmagini.get(dataUrl)}`;
      conMenuFile(img, () => ({
        percorso: percorsiImmagini.get(dataUrl),
        togli: () => { pendingImages = pendingImages.filter((d) => d !== dataUrl); percorsiImmagini.delete(dataUrl); renderImagePreviews(); },
        suRinominato: (r) => { if (r && r.a) percorsiImmagini.set(dataUrl, r.a); renderImagePreviews(); },
      }));
    }
    imgPreviewsEl.appendChild(wrap);
  });
  for (const s of inArrivo) {
    const wrap = document.createElement('div');
    wrap.className = 'dash-img-preview dash-img-attesa';
    wrap.setAttribute('role', 'img');
    wrap.setAttribute('aria-busy', 'true');
    wrap.setAttribute('aria-label', 'Immagine in preparazione');
    wrap.title = s.nome ? `Preparo ${s.nome}…` : 'Preparo l’immagine…';
    const rotella = document.createElement('span');
    rotella.className = 'dash-sis-rotella';
    rotella.setAttribute('aria-hidden', 'true');
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dash-img-remove';
    rm.textContent = '×';
    rm.setAttribute('aria-label', 'Togli l’immagine');
    rm.title = 'Togli';
    rm.addEventListener('click', () => { togliPosto(s); inputEl.focus(); });
    wrap.append(rotella, rm);
    imgPreviewsEl.appendChild(wrap);
  }
  for (const f of pendingFiles) {
    const chip = document.createElement('div');
    chip.className = 'dash-file-chip';
    chip.tabIndex = 0;
    chip.title = f.percorso;
    const nome = document.createElement('span');
    nome.className = 'dash-file-chip-nome';
    nome.textContent = f.nome;
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dash-img-remove dash-file-chip-togli';
    rm.textContent = '×';
    rm.setAttribute('aria-label', 'Togli il file');
    rm.title = 'Togli';
    const togli = () => { pendingFiles = pendingFiles.filter((x) => x !== f); renderImagePreviews(); };
    rm.addEventListener('click', togli);
    // Un foglio di calcolo si guarda come tabella: il clic lo apre, e resta allegato alla domanda (#3495).
    const apri = window.SN_FOGLIO_LETTURA.eFoglio(f.percorso) ? () => send({ type: MSG.FILE_APRI, percorso: f.percorso }).then((r) => {
      if (r && r.frase) window.SN_POPUP?.showToast?.(r.frase);
    }).catch(() => {}) : null;
    if (apri) {
      chip.style.cursor = 'pointer';
      chip.addEventListener('click', (e) => { if (e.target !== rm) apri(); });
      chip.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target === chip) { e.preventDefault(); apri(); } });
    }
    conMenuFile(chip, () => ({
      percorso: f.percorso,
      apri,
      togli,
      suRinominato: (r) => { if (r && r.a) { f.percorso = r.a; f.nome = r.nome || nomeDaPercorso(r.a); } renderImagePreviews(); },
    }));
    chip.append(nome, rm);
    imgPreviewsEl.appendChild(chip);
  }
}
function addPendingImage(dataUrl, percorso) {
  pendingImages.push(dataUrl);
  if (percorso) percorsiImmagini.set(dataUrl, percorso);
  renderImagePreviews();
}
function addPendingFile(percorso) {
  if (!percorso || pendingFiles.some((f) => f.percorso === percorso)) return;
  pendingFiles.push({ percorso, nome: nomeDaPercorso(percorso) });
  renderImagePreviews();
}
function clearImagePreviews() {
  pendingImages = [];
  pendingFiles = [];
  inArrivo = [];
  riferimenti = [];
  aspettaInvio = false;
  percorsiImmagini.clear();
  renderImagePreviews();
}
// Lo chiede il main prima di chiudere Filo da solo (#4296): un messaggio cominciato, anche fatto di soli allegati.
self.SN_MESSAGGIO_A_META = () => !!inputEl.value.trim()
  || [pendingImages, pendingFiles, inArrivo, riferimenti].some((x) => x.length > 0) || Rispondi.inCorso() || !!barra?.altrove();
// Quello che non entra lo si dice, in un avviso per gesto (#1298).
const nonEntrate = { grandi: 0, rotte: 0, nonScaricate: 0, motivo: '' };
let avvisoInArrivo = false;
function avvisaNonEntrate(tipo, n = 1, motivo = '') {
  nonEntrate[tipo] += n;
  if (motivo && !nonEntrate.motivo) nonEntrate.motivo = String(motivo).slice(0, 200);
  if (avvisoInArrivo) return;
  avvisoInArrivo = true;
  setTimeout(() => {
    const A = self.SN_CONST.ALLEGATI_CHAT;
    const frasi = [];
    if (nonEntrate.grandi) frasi.push(A.fraseTroppoGrandi(nonEntrate.grandi));
    if (nonEntrate.rotte) frasi.push(A.fraseIlleggibili(nonEntrate.rotte));
    if (nonEntrate.nonScaricate) frasi.push(A.fraseNonScaricate(nonEntrate.nonScaricate, nonEntrate.motivo));
    Object.assign(nonEntrate, { grandi: 0, rotte: 0, nonScaricate: 0, motivo: '' });
    avvisoInArrivo = false;
    try { window.SN_POPUP?.showToast?.(frasi.join(' ')); } catch (_) {}
  }, 250);
}
// #1623.4 — il segnaposto c'è dal rilascio; se l'utente lo toglie, l'immagine che arriva dopo non entra.
function nuovoPosto(nome = '', lotto = '') {
  const s = { nome: String(nome || '').slice(0, 260), lotto, preso: false };
  inArrivo.push(s);
  return s;
}
function togliPosto(s) {
  const c = inArrivo.length;
  inArrivo = inArrivo.filter((x) => x !== s);
  if (c === inArrivo.length) return false;
  renderImagePreviews();
  if (aspettaInvio && !inArrivo.length) inviaAspettato();
  return true;
}
function inviaAspettato() {
  aspettaInvio = false;
  aggiornaTasto();
  try { inputForm.requestSubmit(); } catch (_) {}
}
function handleImageFile(file, percorso = '', { posto = null, prendi = null } = {}) {
  if (!prendi && (!file || !window.SN_TIPI_IMMAGINE?.eImmagine(file))) { if (posto) togliPosto(posto); return; }
  const A = self.SN_CONST.ALLEGATI_CHAT;
  if (file && file.size > A.tettoImmagineByte && percorso) { addPendingFile(percorso); if (posto) togliPosto(posto); return; }
  if (file && file.size > A.tettoLetturaByte) { avvisaNonEntrate('grandi'); if (posto) togliPosto(posto); return; }
  const s = posto || nuovoPosto(file && file.name);
  renderImagePreviews();
  let motivo = null;
  const pronta = Promise.resolve(prendi || file).then((b) => {
    if (b && !(b instanceof Blob)) { motivo = String(b.motivo || ''); return ''; }
    return b ? window.SN_IMMAGINI_CHAT?.perLaChat(b) : '';
  }).catch(() => '');
  immaginiInFila = immaginiInFila.then(() => pronta).then((url) => {
    if (!inArrivo.includes(s)) return;
    inArrivo = inArrivo.filter((x) => x !== s);
    if (url) addPendingImage(url, percorso);
    else if (percorso) addPendingFile(percorso);
    else if (motivo !== null) avvisaNonEntrate('nonScaricate', 1, motivo);
    else avvisaNonEntrate('rotte');
    renderImagePreviews();
    if (aspettaInvio && !inArrivo.length) inviaAspettato();
  });
}
// Un file dal disco: le immagini si vedono (e il modello le guarda), gli altri entrano col loro percorso.
function handleDroppedFile(file) {
  if (!file) return;
  const percorso = percorsoDelFile(file);
  if (window.SN_TIPI_IMMAGINE?.eImmagine(file)) handleImageFile(file, percorso);
  else if (percorso) addPendingFile(percorso);
}
// #870.1 — il riferimento di una carta com'è adesso: un timer non arriva fermo al momento del rilascio.
function aggiornato(r) {
  const ora = r.carta ? self.SN_DASH_CARTE?.riferimentoCarta?.(r.carta) : null;
  return (ora && self.SN_RIFERIMENTI_CHAT.forma(ora)) || r;
}
// Il titolo in grassetto, il contenuto al passaggio o al fuoco; nella barra anche la × per toglierlo.
function gettoneRiferimento(r, { togli = false } = {}) {
  const chip = document.createElement('div');
  chip.className = 'dash-file-chip dash-rif';
  chip.tabIndex = 0;
  const b = document.createElement('b');
  b.textContent = r.titolo;
  const anteprima = document.createElement('div');
  anteprima.className = 'dash-rif-anteprima';
  anteprima.setAttribute('role', 'tooltip');
  anteprima.textContent = r.testo;
  const rinfresca = () => { if (togli) anteprima.textContent = aggiornato(r).testo; };
  chip.addEventListener('mouseenter', rinfresca);
  chip.addEventListener('focus', rinfresca);
  chip.append(b, anteprima);
  if (togli) {
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'dash-img-remove dash-file-chip-togli';
    rm.textContent = '×';
    rm.setAttribute('aria-label', 'Togli dal messaggio');
    rm.title = 'Togli';
    rm.addEventListener('click', () => { riferimenti = riferimenti.filter((x) => x !== r); renderImagePreviews(); inputEl.focus(); });
    chip.appendChild(rm);
  }
  return chip;
}
function aggiungiRiferimento(v) {
  const r = self.SN_RIFERIMENTI_CHAT.forma(v);
  if (!r) return false;
  const carta = v && typeof v.carta === 'string' ? v.carta.slice(0, 200) : '';
  // La stessa carta lasciata due volte resta una, com'è adesso: è la stessa cosa.
  const gia = riferimenti.findIndex((x) => (carta && x.carta === carta) || (x.titolo === r.titolo && x.testo === r.testo));
  if (gia < 0) riferimenti.push({ ...r, carta }); else riferimenti[gia] = { ...r, carta };
  renderImagePreviews();
  inputEl.focus();
  return true;
}
// Un riferimento che il main non conosce l'ha scritto altri (una pagina web): entra il suo testo, a vista.
function riferimentoNelCampo(dt) {
  if (!self.SN_TRASCINO_INTERNO?.porta(dt, 'riferimento')) return false;
  // Il gomitolo di questa stessa chat (#1394) lasciato sul suo campo: la conversazione c'è già.
  if (self.SN_DASH_GOMITOLO?.inMano()) return true;
  const { aVista, dati } = self.SN_TRASCINO_INTERNO.arriva(dt, 'riferimento');
  dati.then((v) => { if (!aggiungiRiferimento(v)) testoNelCampo(aVista); });
  return true;
}
// #1623.1 — un'immagine presa da una pagina porta solo il suo indirizzo: la scarica il main, per conto della scheda
// da cui è partita.
function immagineDaPagina(dt) {
  const I = self.SN_INDIRIZZI_TRASCINATI;
  const im = I && I.forseImmagine(dt) ? I.immagine(dt) : null;
  if (!im) return false;
  const prendi = /^data:/i.test(im.url) ? Promise.resolve(window.SN_IMMAGINI_CHAT?.blobDa(im.url) || null)
    : send({ type: MSG.IMMAGINE_TRASCINATA, url: im.url }).then((r) => (r && r.ok && typeof r.dataUrl === 'string'
      ? window.SN_IMMAGINI_CHAT?.blobDa(r.dataUrl) || null : { motivo: (r && r.motivo) || '' })).catch(() => ({ motivo: '' }));
  handleImageFile(null, '', { posto: nuovoPosto(im.nome), prendi });
  inputEl.focus();
  return true;
}
function fileNelCampo(dt) {
  if (daChat(dt)) {
    const { aVista, dati } = self.SN_TRASCINO_INTERNO.arriva(dt, 'file');
    // Un percorso che il main non riconosce l'ha scritto altri (una pagina web): entra come testo, a vista.
    dati.then(async (p) => {
      if (typeof p !== 'string' || !p) { testoNelCampo(aVista); return; }
      if (!(await Term.percorsiNellaRiga([p]))) addPendingFile(p);
      inputEl.focus();
    });
    return true;
  }
  if (!dt?.files || !dt.files.length) return immagineDaPagina(dt);
  const files = Array.from(dt.files);
  // #968.1 — sulla riga di un comando un file col suo percorso su disco scrive il percorso; quello che non ce l'ha
  // (un'immagine da una pagina) e un rilascio che la riga non prende restano allegati.
  const nellaRiga = Term.rilascioNellaRiga() ? files.filter((f) => percorsoDelFile(f)) : [];
  for (const f of files) if (!nellaRiga.includes(f)) handleDroppedFile(f);
  if (nellaRiga.length) {
    Term.percorsiNellaRiga(nellaRiga.map(percorsoDelFile)).then((ok) => { if (!ok) for (const f of nellaRiga) handleDroppedFile(f); });
  }
  inputEl.focus();
  return true;
}
function testoNelCampo(testo) {
  if (!testo) return;
  const prima = inputEl.value.slice(0, inputEl.selectionStart);
  const dopo = inputEl.value.slice(inputEl.selectionEnd);
  const spazioDopo = dopo && !/^\s/.test(dopo) ? ' ' : '';
  const pezzo = `${prima && !/\s$/.test(prima) ? ' ' : ''}${testo}${spazioDopo}`;
  inputEl.setRangeText(pezzo, inputEl.selectionStart, inputEl.selectionEnd, 'end');
  segnaDaFuori();
  pezziDaFuori.push(testo);
  inputEl.focus();
  autoGrowInput();
  Comandi.updateInputClass();
  Term.virgoletteSuInserito(testo, inputEl.selectionEnd - spazioDopo.length);
}
function ensureLightbox() {
  if (lightboxEl) return lightboxEl;
  lightboxEl = document.createElement('div');
  lightboxEl.className = 'dash-lightbox';
  lightboxEl.id = 'lightbox';
  document.body.appendChild(lightboxEl);
  // Lo stesso lettore della pagina delle foto (#3489). Un clic fuori dalla foto non la chiude: porterebbe via un gesto a metà.
  fotoLightbox = window.SN_FOTO_VISTA.crea({
    radice: lightboxEl, chiudi: closeLightbox, sfoglia: sfogliaLightbox, pannello: BarraApp.pannello(), inUso: BarraApp.prestaAllaFoto,
  });
  return lightboxEl;
}
let fotoLightbox = null;
function openLightbox(src, fila = null) {
  const el = ensureLightbox();
  filaLightbox = Array.isArray(fila) && fila.length > 1 && fila.includes(src) ? fila.slice() : [];
  // Prima si vede, poi si apre: la foto si misura sullo spazio che ha.
  el.classList.add('open');
  fotoLightbox.apri({ src });
}
function sfogliaLightbox(verso) {
  const n = filaLightbox.length;
  if (!n) return false;
  openLightbox(filaLightbox[(Math.max(0, filaLightbox.indexOf(srcLightbox())) + verso + n) % n], filaLightbox);
  return true;
}
// L'indirizzo della foto aperta: quello che si vede può essere la versione ritoccata.
function srcLightbox() {
  return (fotoLightbox && fotoLightbox.img.dataset.originale) || '';
}
function closeLightbox() {
  if (!lightboxEl) return;
  filaLightbox = [];
  lightboxEl.classList.remove('open');
  fotoLightbox.chiudi();
}
function attachImageLightbox(img, src) {
  img.style.cursor = 'zoom-in';
  img.title = 'Ingrandisci';
  img.addEventListener('click', (e) => {
    e.stopPropagation();
    openLightbox(src);
  });
}
// Quello che la barra fa da sé, senza il modello: vero se l'ha fatto.
async function comandoLocale(text, { incollato } = {}) {
  Comandi.lasciaNonRisolto();
  Coda.fineRisali();
  // «cerca nel filo X» apre la stessa ricerca del suo tasto (#2372), con X già scritto.
  const cerca = incollato ? null : self.SN_FILO_CODA.paroleDaCercare(text);
  if (cerca != null) {
    inputEl.value = '';
    autoGrowInput();
    Comandi.updateInputClass();
    Cerca.apri(cerca);
    return true;
  }
  // "/dominio.tld": non navigare DI SLANCIO verso un sito inesistente
  // (porterebbe a una pagina bianca). Verifica il DNS (await se non già in
  // cache) e, se il dominio non esiste, dillo e offri di aprire lo stesso —
  // mai restare in silenzio (#433).
  if (text.startsWith('/') && Comandi.isSiteToken(text)) {
    const host = Comandi.siteHostOf(text);
    const stato = host ? await Comandi.statoSito(host) : 'esiste';
    if (stato === 'non_esiste') { Comandi.updateInputClass(); Comandi.showUnresolvedSite(text, host); return true; }
    if (stato === 'senza_rete') { Comandi.apriAlRitornoDellaRete(text, host); return true; }
  }
  const fatto = await Comandi.handleSlashCommand(text, { incollato });
  // Chi la chiama, se non è un comando, la manda al modello: un «/qualcosa» che non è niente parte così (#1473).
  if (!fatto && text.startsWith('/')) { Comandi.contaComando('sconosciuto_inviato'); if (!incollato) comandoIgnoto = text; }
  return fatto;
}

// La textarea parte a una riga e cresce (fino al max-height del CSS). Va richiamata anche
// quando si svuota il campo da codice.
function autoGrowInput() {
  inputEl.style.height = 'auto';
  inputEl.style.height = `${inputEl.scrollHeight}px`;
}

// A ogni pausa la bozza va al main, che prepara la risposta della corsia veloce (#3271). Più lunga dello stacco fra due
// tasti: più corta, ogni lettera sarebbe una richiesta.
const PAUSA_BOZZA_MS = 400;
let bozzaTimer = null;
let bozzaMandata = false;
// Solo parole scritte qui dall'utente e dirette al modello: un testo incollato o trascinato, un comando con la barra, un
// allegato, una citazione o l'intervista aspettano l'invio. Un turno in corso no: chi scrive intanto manda dopo.
function bozzaDaPreparare() {
  const t = inputEl.value.trim();
  if (!t || t.startsWith('/') || self.SN_FILO_CODA.paroleDaCercare(t) != null) return '';
  // Nella barra sopra una pagina (#4303) ci finisce anche ciò che era per il sito: niente esce prima di Invio.
  if (barraAccesa || testoDaFuori || testoDelModello || Accoglienza.isActive() || Rispondi.inCorso()) return '';
  if (pendingImages.length || pendingFiles.length || riferimenti.length || inArrivo.length) return '';
  return Gettoni && Gettoni.schede().length ? '' : t;
}
// La chiama `aggiornaTasto`, cioè ogni cambio del campo o di ciò che lo accompagna: tolto l'allegato che la fermava, la
// bozza parte senza aspettare un altro tasto. Un testo già preparato il main non lo rilegge.
function preparaBozza() {
  clearTimeout(bozzaTimer);
  bozzaTimer = setTimeout(() => {
    const testo = bozzaDaPreparare();
    if (!testo && !bozzaMandata) return;
    bozzaMandata = !!testo;
    Promise.resolve(send({ type: MSG.FILO_BOZZA, testo })).catch(() => {});
  }, PAUSA_BOZZA_MS);
}
// Il messaggio è partito: il campo vuoto non deve far buttare al main la bozza che il turno sta per prendere.
function bozzaPartita() {
  clearTimeout(bozzaTimer);
  bozzaMandata = false;
}

// La frase a metà torna con la sua scheda quando Filo si riapre (#4308): la tiene la sessione, col segno di chi l'ha
// scritta. Ciò che con lei non può tornare (un allegato, una citazione, una risposta all'intervista) si dice, e il riavvio
// del computer non parte da solo.
const casellaAlSicuro = self.SN_CASELLE.crea();
let casellaDetta = '';
let casellaRipresa = false;
function diCasella() {
  const testo = inputEl.value;
  const altro = !!(pendingImages.length || pendingFiles.length || riferimenti.length || inArrivo.length || Rispondi.inCorso() || (Gettoni && Gettoni.schede().length));
  const piena = !!testo.trim() || altro;
  const casella = piena ? { piena, intera: !altro && !Accoglienza.isActive(), testo, daFuori: testoDaFuori, daModello: testoDelModello, pezzi: pezziDaFuori } : { piena };
  const ora = JSON.stringify(casella);
  if (ora === casellaDetta) return;
  casellaDetta = ora;
  Promise.resolve(send({ type: MSG.CASA_CASELLA, casella })).catch(() => {});
}
casellaAlSicuro.registra('casella', diCasella);
async function riprendiCasella() {
  const r = await send({ type: MSG.CASA_CASELLA, leggi: true }).catch(() => null);
  casellaRipresa = true;
  const c = r && r.ok && r.casella;
  if (c && !inputEl.value && !Accoglienza.isActive()) {
    inputEl.value = c.testo;
    segnaDaFuori(c.daFuori);
    testoDelModello = c.daModello;
    if (testoDelModello) richiesteDelModello.ricorda(c.testo);
    pezziDaFuori = c.pezzi;
    autoGrowInput();
    Comandi.updateInputClass();
    inputEl.setSelectionRange(c.testo.length, c.testo.length);
  }
  aggiornaTasto();
}

// ===== Bridge cambio stato live dal background =====
// Filo ha scritto di sua iniziativa (#869): il suo turno in fondo al filo, o al posto del suo messaggio di prima.
function filoParla(msg) {
  if (Accoglienza.isActive()) { Accoglienza.posaSalute(msg); return; }
  const voce = { k: 'msg', key: `m:${msg.chat}:${msg.i}`, chat: msg.chat, role: 'filo', text: String(msg.testo || ''), ts: msg.ts, spontaneo: true, ...(msg.salute ? { salute: msg.salute } : {}) };
  Coda.metti(voce);
  if (!chatId && !sending) chatId = msg.chat;
  if (msg.chat !== chatId) return;
  const ultimo = threadHistory[threadHistory.length - 1];
  // La conversazione adottata dal disco lo porta già, se l'ha letta dopo che il main l'ha scritto.
  if (ultimo && ultimo.role === 'filo' && ultimo.text === voce.text) return;
  if (msg.fuso && ultimo && ultimo.spontaneo) ultimo.text = voce.text;
  else threadHistory.push({ role: 'filo', text: voce.text, actions: [], spontaneo: true });
}

// #592.5 — i ricordi passati dal guardiano: sotto la risposta di quel turno, con la regola della chat riaperta
// (SN_ESITO.rispostaDelTurno, #1835.1). Le bolle del filo portano la loro chat; quelle del turno in diretta sono della
// chat di questa scheda.
function lezioniImparate(msg, prove = 0) {
  if (msg.alPosto) { window.SN_DASH_ATT_RICORDI.sostituisci(bubblesEl, msg.voci, { chat: msg.chat }); return; }
  const bolle = [...bubblesEl.querySelectorAll('.dash-bubble-filo')]
    .filter((b) => (b.dataset.chat ? b.dataset.chat === msg.chat : msg.chat === chatId));
  const turno = String(msg.turno || '');
  // Il giudizio può arrivare un attimo prima che la risposta sia finita anche qui: messo adesso andrebbe sotto un'altra.
  if (sending && turno && prove < 20 && !bolle.some((b) => b.dataset.ts === turno)) { setTimeout(() => lezioniImparate(msg, prove + 1), 250); return; }
  const bolla = bolle[window.SN_ESITO.rispostaDelTurno(bolle.map((b) => b.dataset.ts || ''), turno)];
  if (!bolla) return;
  const inFondo = bubblesEl.scrollHeight - bubblesEl.scrollTop - bubblesEl.clientHeight < 40;
  window.SN_DASH_ATT_RICORDI.aggiungi(bolla, msg.voci, { chat: msg.chat });
  if (inFondo) bubblesEl.scrollTop = bubblesEl.scrollHeight;
}
