// La finestra della registrazione (#2373): sceglie lo schermo, registra in tre file (schermo e telecamera col microfono,
// e il microfono da solo), fa da indicatore e da riquadro finale. Non decide dove vanno i file: li manda al main a pezzi.
(() => {
  'use strict';
  const api = window.filoRegistra;
  const R = window.SN_REGISTRAZIONE;
  const ICONE = window.SN_ICONS || {};
  if (!api || !R) return;

  const $ = (id) => document.getElementById(id);
  const VISTE = { scelta: $('scelta'), pillola: $('pillola'), fine: $('fine'), salvati: $('salvati'), avviso: $('avviso-riquadro') };
  // Il margine attorno al riquadro, per l'ombra: lo stesso di registra.css. Sotto l'indicatore c'è posto per il fumetto.
  const MARGINE = 24;
  const SOTTO_PILLOLA = 40;
  const ICONA_TRACCIA = { schermo: 'record', microfono: 'mic', telecamera: 'camera' };
  const NOME_TRACCIA = { schermo: 'Schermo', microfono: 'Microfono', telecamera: 'Telecamera' };
  let stato = {};
  let vista = '';
  let timer = null;
  const scelta = { schermo: true, microfono: true, telecamera: true };
  let chiudiDopo = false;
  let menuDi = '';

  function icona(el, nome, lato = 18) {
    const f = ICONE[nome];
    el.innerHTML = typeof f === 'function' ? f(lato) : '';
  }

  function applicaTema(t) {
    const tema = (t && typeof t.theme === 'string' && t.theme) || 'system';
    const scuro = tema === 'dark' || (tema !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.snTheme = scuro ? 'dark' : 'light';
    try { window.SN_THEME_TOKENS?.applyToDocument(document, (t && t.tokens) || {}); } catch (_) {}
  }

  function mostra(v) {
    vista = v;
    for (const [k, el] of Object.entries(VISTE)) el.hidden = k !== v;
    document.body.dataset.vista = v;
    requestAnimationFrame(misura);
  }

  function misura() {
    const el = VISTE[vista];
    if (!el || el.hidden) return;
    const r = el.getBoundingClientRect();
    const sotto = vista === 'pillola' ? SOTTO_PILLOLA : MARGINE;
    api.manda('registra:misura', { vista, w: Math.ceil(r.width) + 2 * MARGINE, h: Math.ceil(r.height) + MARGINE + sotto });
  }
  new ResizeObserver(() => misura()).observe(document.body);
  for (const el of Object.values(VISTE)) new ResizeObserver(() => { if (!el.hidden) misura(); }).observe(el);

  // ── Le tracce come piccole icone: barrate se mancano, col perché al passaggio e il posto dove si concedono ──
  // `corte`: nell'indicatore il fumetto ha lo spazio di una riga; il perché intero lo dice la sua riga d'avviso.
  const CORTA = { permesso: (t) => `Concedi ${t === 'microfono' ? 'il microfono' : 'la telecamera'}`, assente: (t) => `${NOME_TRACCIA[t]} assente`, errore: (t) => `${NOME_TRACCIA[t]} ferma` };
  function tracce(dove, { corte = false } = {}) {
    dove.replaceChildren();
    for (const t of ['microfono', 'telecamera']) {
      const m = stato.mancanti && stato.mancanti[t];
      const el = document.createElement(m && m.pannello ? 'button' : 'span');
      el.className = 'traccia' + (m ? ' manca' : '');
      el.dataset.traccia = t;
      icona(el, ICONA_TRACCIA[t], 16);
      el.title = m ? (corte ? (CORTA[m.motivo] || CORTA.errore)(t) : m.frase) : (corte ? NOME_TRACCIA[t] : `${NOME_TRACCIA[t]}: registro anche questo`);
      el.setAttribute('aria-label', el.title);
      if (m && m.pannello) {
        el.type = 'button';
        el.addEventListener('click', () => api.manda('registra:impostazioni', { traccia: t }));
      }
      dove.appendChild(el);
    }
  }

  // ── Scelta dello schermo ──
  function mostraScelta(fonti) {
    const box = $('fonti');
    box.replaceChildren();
    for (const f of fonti || []) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'fonte';
      b.dataset.id = String(f.id);
      b.dataset.tipo = String(f.tipo || '');
      const v = document.createElement('span');
      v.className = 'vista';
      if (typeof f.anteprima === 'string' && f.anteprima.startsWith('data:image/')) {
        const img = document.createElement('img');
        img.alt = '';
        img.src = f.anteprima;
        v.appendChild(img);
      } else icona(v, f.tipo === 'schermo' ? 'record' : 'windowFrame', 28);
      const n = document.createElement('span');
      n.className = 'nome';
      n.textContent = String(f.nome || '');
      b.title = String(f.nome || '');
      b.append(v, n);
      b.addEventListener('click', () => {
        for (const x of box.querySelectorAll('button')) x.disabled = true;
        api.manda('registra:scegli', { id: String(f.id) });
      });
      box.appendChild(b);
    }
    tracce($('tracce-scelta'));
    mostra('scelta');
  }

  // ── La registrazione ──
  const rec = { registratori: [], flussi: [], catene: {} };

  function motivo(e) { return R.motivoErrore(e && e.name); }

  function registra(sorgente, tracceDelFlusso, opz) {
    const conVideo = tracceDelFlusso.some((t) => t.kind === 'video');
    const conAudio = tracceDelFlusso.some((t) => t.kind === 'audio');
    const tipo = conVideo ? `video/webm;codecs=vp8${conAudio ? ',opus' : ''}` : 'audio/webm;codecs=opus';
    const r = new MediaRecorder(new MediaStream(tracceDelFlusso), {
      mimeType: MediaRecorder.isTypeSupported(tipo) ? tipo : (conVideo ? 'video/webm' : 'audio/webm'),
      ...(conVideo ? { videoBitsPerSecond: opz.video } : {}),
      ...(conAudio ? { audioBitsPerSecond: opz.audio } : {}),
    });
    // I pezzi vanno al main in ordine: arrayBuffer() è asincrono, e due pezzi vicini potrebbero scavalcarsi.
    rec.catene[sorgente] = Promise.resolve();
    r._primo = new Promise((ok) => { r._conPezzo = ok; });
    r.ondataavailable = (e) => {
      if (!e.data || !e.data.size) return;
      r._conPezzo();
      rec.catene[sorgente] = rec.catene[sorgente].then(() => e.data.arrayBuffer()).then((b) => api.pezzo(sorgente, new Uint8Array(b))).catch(() => {});
    };
    r._fine = new Promise((ok) => { r.onstop = () => ok(); });
    r._sorgente = sorgente;
    rec.registratori.push(r);
    return r;
  }

  async function avvia({ salta = [], bitrate = R.BITRATE } = {}) {
    let schermo;
    try {
      schermo = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 30, max: 30 } }, audio: false });
    } catch (e) {
      api.manda('registra:fallita', { motivo: motivo(e) });
      return;
    }
    const chiedi = (traccia, vincoli) => (salta.includes(traccia) ? Promise.resolve(null)
      : navigator.mediaDevices.getUserMedia(vincoli).catch((e) => { api.manda('registra:manca', { traccia, motivo: motivo(e) }); return null; }));
    const [mic, cam] = await Promise.all([
      chiedi('microfono', { audio: { echoCancellation: true, noiseSuppression: true } }),
      chiedi('telecamera', { video: { width: { ideal: 1280 }, height: { ideal: 720 } } }),
    ]);
    rec.flussi = [schermo, mic, cam].filter(Boolean);
    const audio = mic ? mic.getAudioTracks() : [];
    const video = schermo.getVideoTracks();
    registra('schermo', [...video, ...audio], { video: bitrate.schermo, audio: bitrate.audio });
    if (cam) registra('telecamera', [...cam.getVideoTracks(), ...audio], { video: bitrate.telecamera, audio: bitrate.audio });
    if (mic) registra('microfono', audio, { audio: bitrate.audio });
    // Lo schermo smette da sé (la finestra registrata si chiude, il sistema toglie la condivisione): ci si ferma.
    for (const t of video) t.addEventListener('ended', () => api.manda('registra:clic-ferma'));
    for (const r of rec.registratori) r.start(1000);
    api.manda('registra:partita', { presenti: { schermo: true, microfono: !!mic, telecamera: !!cam } });
  }
  api.on('registra:avvia', (d) => { avvia(d || {}).catch((e) => api.manda('registra:fallita', { motivo: motivo(e) })); });

  // Fermata appena partita: un registratore che non ha ancora consegnato un pezzo lascerebbe un file vuoto. Gli si chiede
  // quello che ha, e si aspetta il primo pezzo per poco (arriva entro un secondo, il passo di start()).
  const PRIMO_PEZZO_MS = 2500;
  async function fermaTutto() {
    const senza = rec.registratori.filter((r) => r.state === 'recording');
    for (const r of senza) { try { r.requestData(); } catch (_) {} }
    await Promise.race([Promise.all(senza.map((r) => r._primo)), new Promise((ok) => setTimeout(ok, PRIMO_PEZZO_MS))]);
    for (const r of rec.registratori) { try { if (r.state !== 'inactive') r.stop(); } catch (_) {} }
    await Promise.all(rec.registratori.map((r) => r._fine));
    await Promise.all(Object.values(rec.catene));
    for (const f of rec.flussi) for (const t of f.getTracks()) { try { t.stop(); } catch (_) {} }
    rec.registratori = [];
    rec.flussi = [];
    clearInterval(timer);
    api.manda('registra:fermata');
  }

  // ── L'indicatore ──
  // Le tracce che mancano si dicono per intero nei primi secondi; poi resta l'icona barrata.
  const MANCANTI_MS = 8000;
  let mancantiFino = 0;
  function mostraPillola() {
    icona($('ferma'), 'stop', 16);
    tracce($('tracce-pillola'), { corte: true });
    mancantiFino = Date.now() + MANCANTI_MS;
    setTimeout(aggiornaAvviso, MANCANTI_MS + 50);
    aggiornaAvviso();
    const tic = () => { $('tempo').textContent = R.durata(Date.now() - (stato.inizio || Date.now())); };
    tic();
    clearInterval(timer);
    timer = setInterval(tic, 500);
    mostra('pillola');
  }
  function aggiornaAvviso() {
    const a = $('avviso');
    const mancanti = Date.now() < mancantiFino ? Object.values(stato.mancanti || {}).map((m) => m.frase) : [];
    const testo = [stato.avviso, ...mancanti].filter(Boolean).join(' ');
    a.textContent = testo;
    a.hidden = !testo;
    $('pillola').classList.toggle('in-avviso', !!testo);
    $('pillola').classList.toggle('in-errore', !!stato.avviso);
    misura();
  }

  // ── Il riquadro finale ──
  const presente = (t) => !!(stato.presenti && stato.presenti[t]);
  const url = (s) => `filo://registra/file/${encodeURIComponent(stato.id)}/${s}.webm`;

  // MediaRecorder non scrive la durata: il lettore la trova se gli si chiede la fine una volta.
  function conDurata(v) {
    v.addEventListener('loadedmetadata', () => {
      if (Number.isFinite(v.duration)) return;
      // A ricerca finita (timeupdate) la durata vera è nota: si torna all'inizio.
      v.addEventListener('timeupdate', () => { v.currentTime = 0; }, { once: true });
      v.currentTime = 1e101;
    }, { once: true });
  }

  function mostraFine() {
    const grande = $('v-grande');
    const piccolo = $('v-piccolo');
    const principale = presente('schermo') ? 'schermo' : presente('telecamera') ? 'telecamera' : 'microfono';
    grande.dataset.sorgente = principale;
    grande.src = url(principale);
    conDurata(grande);
    const pip = principale === 'schermo' && presente('telecamera');
    piccolo.hidden = !pip;
    if (pip) { piccolo.src = url('telecamera'); conDurata(piccolo); }
    $('scelte').replaceChildren(...['schermo', 'microfono', 'telecamera'].filter(presente).map((t) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'scelta';
      b.dataset.traccia = t;
      const i = document.createElement('span');
      icona(i, ICONA_TRACCIA[t], 16);
      const n = document.createElement('span');
      n.textContent = NOME_TRACCIA[t];
      b.append(i, n);
      b.addEventListener('click', () => { scelta[t] = !scelta[t]; aggiornaScelte(); });
      return b;
    }));
    const note = [stato.nota, ...Object.values(stato.mancanti || {}).map((m) => m.frase)].filter(Boolean);
    mostraNota(note.join(' '));
    aggiornaScelte();
    mostra('fine');
  }

  function mostraNota(testo, { errore = false } = {}) {
    const n = $('nota');
    n.textContent = testo || '';
    n.hidden = !testo;
    n.classList.toggle('errore', errore);
  }

  // Quello che si toglie si vede togliere nell'anteprima: senza microfono è muta, la telecamera sparisce.
  function aggiornaScelte() {
    for (const b of $('scelte').querySelectorAll('.scelta')) b.setAttribute('aria-pressed', String(!!scelta[b.dataset.traccia]));
    const grande = $('v-grande');
    grande.muted = !scelta.microfono;
    grande.classList.toggle('tolta', !scelta[grande.dataset.sorgente] && grande.dataset.sorgente !== 'microfono');
    $('v-piccolo').classList.toggle('tolta', !scelta.telecamera);
    const p = R.piano(scelta, stato.presenti);
    $('salva').disabled = !!p.rifiuto;
    $('salva').title = p.rifiuto || '';
  }

  // La telecamera segue lo schermo: stesso tempo, stessa pausa.
  (() => {
    const g = $('v-grande');
    const p = $('v-piccolo');
    const segui = () => { if (p.hidden) return; if (Math.abs(p.currentTime - g.currentTime) > 0.3) p.currentTime = g.currentTime; };
    g.addEventListener('play', () => { if (!p.hidden) { segui(); p.play().catch(() => {}); } });
    g.addEventListener('pause', () => { p.pause(); });
    g.addEventListener('seeked', segui);
  })();

  function salva() {
    $('salva').disabled = true;
    $('scarta').disabled = true;
    mostraNota('Salvo…');
    for (const v of [$('v-grande'), $('v-piccolo')]) { try { v.pause(); } catch (_) {} }
    api.manda('registra:salva', { scelta: { ...scelta } });
  }

  // Scarta si annulla per qualche secondo, dal tasto che sta al suo posto.
  let scartaTimer = null;
  function scarta() {
    const b = $('scarta');
    if (scartaTimer) {
      clearTimeout(scartaTimer);
      scartaTimer = null;
      b.textContent = 'Scarta';
      $('salva').disabled = false;
      aggiornaScelte();
      mostraNota('');
      return;
    }
    b.textContent = 'Annulla';
    $('salva').disabled = true;
    mostraNota('La registrazione sparisce fra pochi secondi.');
    scartaTimer = setTimeout(() => { scartaTimer = null; api.manda('registra:scarta'); }, 6000);
  }

  const peso = (n) => {
    const b = Number(n);
    if (!Number.isFinite(b)) return '–';
    return b >= 1024 * 1024 ? `${(b / (1024 * 1024)).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} kB`;
  };

  function mostraSalvati(file) {
    const ul = $('file');
    ul.replaceChildren(...(file || []).map((f) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'riga';
      b.dataset.id = String(f.id);
      b.draggable = true;
      b.title = 'Apri';
      const i = document.createElement('span');
      icona(i, ICONA_TRACCIA[f.sorgente] || 'windowFrame', 18);
      const n = document.createElement('span');
      n.className = 'nome';
      n.textContent = String(f.nome || '');
      const p = document.createElement('span');
      p.className = 'peso';
      p.textContent = peso(f.byte);
      b.append(i, n, p);
      b.addEventListener('click', () => api.manda('registra:apri', { id: String(f.id) }));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); apriMenu(String(f.id), e.clientX, e.clientY); });
      b.addEventListener('dragstart', (e) => { e.preventDefault(); api.manda('registra:trascina', { id: String(f.id) }); });
      li.appendChild(b);
      return li;
    }));
    mostra('salvati');
    if (chiudiDopo) api.manda('registra:chiudi');
  }

  function apriMenu(id, x, y) {
    const m = $('menu');
    menuDi = id;
    m.hidden = false;
    const r = m.getBoundingClientRect();
    m.style.left = `${Math.min(x, innerWidth - r.width - 8)}px`;
    m.style.top = `${Math.min(y, innerHeight - r.height - 8)}px`;
    m.querySelector('button').focus();
  }
  function chiudiMenu() { $('menu').hidden = true; menuDi = ''; }
  $('menu').addEventListener('click', (e) => {
    const v = e.target.closest('[data-voce]');
    if (!v || !menuDi) return;
    api.manda(v.dataset.voce === 'cartella' ? 'registra:cartella' : 'registra:apri', { id: menuDi });
    chiudiMenu();
  });
  document.addEventListener('pointerdown', (e) => { if (!e.target.closest('#menu')) chiudiMenu(); });

  // ── I tasti ──
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-azione]');
    if (!b || b.disabled) return;
    const a = b.dataset.azione;
    if (a === 'annulla') api.manda('registra:annulla');
    else if (a === 'ferma') { b.disabled = true; api.manda('registra:clic-ferma'); }
    else if (a === 'salva') salva();
    else if (a === 'scarta') scarta();
    else if (a === 'chiudi') api.manda('registra:chiudi');
    else if (a === 'impostazioni') api.manda('registra:impostazioni', { traccia: b.dataset.traccia || 'schermo' });
  });

  // Esc: annulla la scelta, salva quello che è spuntato e chiude, chiude un riquadro già letto. Il menu si chiude prima.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    if (!$('menu').hidden) { chiudiMenu(); return; }
    if (vista === 'scelta') api.manda('registra:annulla');
    else if (vista === 'fine') { if (!scartaTimer && !$('salva').disabled) { chiudiDopo = true; salva(); } }
    else if (vista === 'salvati' || vista === 'avviso') api.manda('registra:chiudi');
  });

  // ── Dal main ──
  api.on('registra:mostra', (d) => {
    stato = d || {};
    applicaTema(stato.tema);
    if (stato.vista === 'scelta') mostraScelta(stato.fonti);
    else if (stato.vista === 'pillola') mostraPillola();
    else if (stato.vista === 'fine') mostraFine();
    else if (stato.vista === 'avviso') {
      $('avviso-frase').textContent = String(stato.frase || '');
      const imp = $('apri-impostazioni');
      imp.hidden = !stato.pannello;
      imp.dataset.traccia = String(stato.traccia || 'schermo');
      mostra('avviso');
    }
  });
  api.on('registra:stato', (d) => {
    stato = { ...stato, ...(d || {}) };
    if (vista === 'pillola') { tracce($('tracce-pillola'), { corte: true }); aggiornaAvviso(); }
  });
  api.on('registra:ferma', (d) => {
    if (d && d.salvaEChiudi) {
      if (vista === 'fine' && !scartaTimer && !$('salva').disabled) { chiudiDopo = true; salva(); }
      return;
    }
    const f = $('ferma');
    f.disabled = true;
    fermaTutto();
  });
  api.on('registra:salvati', (d) => mostraSalvati(d && d.file));
  api.on('registra:errore', (d) => {
    chiudiDopo = false;
    $('scarta').disabled = false;
    aggiornaScelte();
    mostraNota(String((d && d.frase) || 'Non sono riuscito a salvare: riprova.'), { errore: true });
  });
  try { matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applicaTema(stato.tema)); } catch (_) {}
})();
