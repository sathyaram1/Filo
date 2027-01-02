// Il documento grande dell'app File (#4486): foto, PDF, documenti, fogli, testi, archivi, video e audio, o la pila dei file
// quando non ce n'è uno solo. Ogni anteprima pronta resta da parte, così con le frecce non si aspetta. Niente di ciò che
// si vede qui esce dal computer. Prove: tests/file-app.spec.mjs.
(function (global) {
  'use strict';

  const A = () => global.SN_FILE_APP;
  const E = () => global.SN_DASH_FILE_ELENCO;
  const M = () => global.SN_DASH_FILE_MINI;
  const MSG = () => global.SN_MSG.MSG;
  const el = (...a) => E().el(...a);
  // Il selezionato, i suoi vicini e qualcuno di prima: oltre, la memoria costa più dell'attesa.
  const TENUTE = 7;
  const PAGINE_GRANDI_MAX = 200 * 1e6;
  const RIGHE_FOGLIO = 200;
  const COLONNE_FOGLIO = 30;

  let d = null;
  let ante = null;
  let sotto = null;
  let attuale = null;
  const pronte = new Map();

  const chiave = (v) => `${v.p}|${v.d}|${v.s}`;
  const indirizzo = (v) => M().url('file-anteprima', v);
  const chiedi = (type, q) => d.send({ type, ...q });

  // ── I lavoratori: uno per i PDF e uno per ogni foglio, nati alla prima richiesta ──
  function lavoratore(file, opz) {
    const w = new Worker(file, opz);
    let n = 0;
    const attese = new Map();
    w.addEventListener('message', ({ data }) => {
      const x = data && attese.get(data.n);
      if (!x) return;
      attese.delete(data.n);
      if (data.errore) x.no(Object.assign(new Error(data.errore), { name: data.nome || 'Error' })); else x.ok(data.esito);
    });
    w.addEventListener('error', () => { for (const x of attese.values()) x.no(new Error('illeggibile')); attese.clear(); });
    return {
      chiedi: (op, dati, passa) => new Promise((ok, no) => { attese.set(++n, { ok, no }); w.postMessage({ n, op, dati }, passa || []); }),
      chiudi: () => w.terminate(),
    };
  }
  let pdf = null;
  const PDF = () => (pdf = pdf || lavoratore('dashboard-file-pdf.js', { type: 'module' }));

  // ── I tipi ── Ognuno riempie il suo strato; ciò che ritorna è { chiudi, suona, trova, detto }.
  function foto(v, s) {
    const img = el('img', 'file-foto');
    img.alt = v.n;
    img.decoding = 'async';
    img.draggable = false;
    const mostra = (src) => new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('illeggibile')); img.src = src; });
    s.appendChild(img);
    return mostra(A().FOTO_IN_PAGINA.has(A().estensione(v.n)) ? indirizzo(v) : `${M().url('file-miniatura', v)}&l=1600`).then(() => ({}));
  }

  let prossimoPdf = 1;
  async function unPdf(v, s, trovata) {
    if (v.s > PAGINE_GRANDI_MAX) throw new Error('grande');
    const id = prossimoPdf++;
    const info = await PDF().chiedi('apri', { id, url: indirizzo(v) });
    const scorre = el('div', 'file-pagine');
    s.appendChild(scorre);
    const larga = () => Math.round((scorre.firstChild ? scorre.firstChild.clientWidth : 400) * (global.devicePixelRatio || 1) * 1.2);
    const fogli = [];
    for (let i = 1; i <= info.pagine; i++) {
      const f = el('div', 'file-pagina');
      f.style.setProperty('--r', String(info.w / info.h));
      f._i = i;
      scorre.appendChild(f);
      fogli.push(f);
    }
    const disegna = async (f) => {
      const l = larga();
      if (f._larga >= l * 0.85 || f._in) return;
      f._in = true;
      try {
        const r = await PDF().chiedi('pagina', { id, i: f._i, larga: Math.max(300, l) });
        if (!r) return;
        f.style.setProperty('--r', String(r.w / r.h));
        const c = f.querySelector('canvas') || f.insertBefore(el('canvas'), f.firstChild);
        c.width = r.bm.width; c.height = r.bm.height;
        c.getContext('bitmaprenderer').transferFromImageBitmap(r.bm);
        f._larga = l;
      } catch (_) {} finally { f._in = false; }
    };
    const guarda = new IntersectionObserver((xs) => { for (const x of xs) { x.target._vista = x.isIntersecting; if (x.isIntersecting) disegna(x.target); } }, { root: scorre, rootMargin: '120% 0px' });
    fogli.forEach((f) => guarda.observe(f));
    const mis = new ResizeObserver(() => { clearTimeout(mis.t); mis.t = setTimeout(() => fogli.filter((f) => f._vista).forEach(disegna), 250); });
    mis.observe(scorre);
    await disegna(fogli[0]);
    const trova = async (t) => {
      const r = await PDF().chiedi('trova', { id, frase: t.frase, parole: t.parole, da: t.pagina }).catch(() => null);
      if (!r) return;
      const f = fogli[r.i - 1];
      f.querySelectorAll('.file-segno').forEach((x) => x.remove());
      for (const q of r.riquadri) {
        const m = el('div', 'file-segno');
        Object.assign(m.style, { left: `${q.x * 100}%`, top: `${q.y * 100}%`, width: `${q.w * 100}%`, height: `${q.h * 100}%` });
        f.appendChild(m);
      }
      scorre.scrollTop = f.offsetTop + (r.riquadri[0] ? r.riquadri[0].y * f.offsetHeight : 0) - scorre.clientHeight / 3;
      disegna(f);
    };
    if (trovata) trova(trovata);
    return { trova, detto: info.pagine > 1 ? `${info.pagine} pagine` : '', chiudi() { guarda.disconnect(); mis.disconnect(); PDF().chiedi('chiudi', { id }).catch(() => {}); } };
  }

  let pezziDoc = null;
  function leggePezziDoc() {
    pezziDoc = pezziDoc || ['xml', 'zip', 'docx-stili', 'docx', 'odt', 'foglio'].reduce((p, n) => p.then(() => new Promise((ok, no) => {
      const s = el('script');
      s.src = `filo://documento/${n}.js`;
      s.onload = ok;
      s.onerror = () => { pezziDoc = null; no(new Error('illeggibile')); };
      document.head.appendChild(s);
    })), Promise.resolve());
    return pezziDoc;
  }
  async function documento(v, s) {
    await leggePezziDoc();
    const r = await fetch(indirizzo(v));
    if (!r.ok) throw new Error('illeggibile');
    const zip = await global.SN_DOC_ZIP.apri(new Uint8Array(await r.arrayBuffer()));
    const odt = zip.voci.has('content.xml');
    const doc = await (odt ? global.SN_DOC_ODT : global.SN_DOC_DOCX).apri(zip);
    const scorre = el('div', 'file-pagine');
    const radice = scorre.attachShadow({ mode: 'open' });
    const css = el('link');
    css.rel = 'stylesheet';
    css.href = 'filo://documento/documento.css';
    const suo = el('style', '', `:host{--dc-carta:#fffefb;--dc-inchiostro:#1a1918;--dc-campo:transparent;--dc-campo-vivo:transparent}
      .fogli{display:flex;flex-direction:column;align-items:center;gap:14px;width:max-content;min-width:100%;pointer-events:none;user-select:text}
      ::highlight(file-trova){background:color-mix(in srgb,var(--dash-accent) 32%,transparent)}`);
    const fogli = el('div', 'fogli');
    radice.append(css, suo, fogli);
    s.appendChild(scorre);
    await new Promise((ok) => { css.onload = ok; css.onerror = ok; });
    const F = global.SN_DOC_FOGLIO.crea({ doc, host: fogli });
    const adatta = () => {
      const g = F.pagine[0];
      if (!g || !scorre.clientWidth) return;
      const z = Number(fogli.style.zoom) || 1;
      const k = Math.max(0.2, Math.min((scorre.clientWidth - 8) / g.offsetWidth, (scorre.clientHeight - 8) / g.offsetHeight, 1.6));
      if (Math.abs(k - z) < 0.01) return;
      fogli.style.zoom = String(k);
      F.scala(k);
    };
    const finito = F.disegna({ primaDi: 1 });
    adatta();
    const mis = new ResizeObserver(adatta);
    mis.observe(scorre);
    finito.then(adatta, () => {});
    return { dentro: fogli, scorre, quando: finito, chiudi() { mis.disconnect(); F.chiudi(); } };
  }

  async function foglio(v, s) {
    const e = A().estensione(v.n);
    let dati;
    let parziale = false;
    if (e === 'csv' || e === 'tsv') {
      const r = await chiedi(MSG().CARTELLE_LEGGI, { p: v.p });
      if (!r || !r.ok) throw new Error((r && r.motivo) || 'illeggibile');
      dati = r.testo; parziale = !!r.parziale;
    } else {
      const r = await fetch(indirizzo(v));
      if (!r.ok) throw new Error('illeggibile');
      dati = new Uint8Array(await r.arrayBuffer());
    }
    const w = lavoratore('dashboard-file-foglio.js');
    try {
      const { fogli } = await w.chiedi('apri', { dati, nome: v.n }, typeof dati === 'string' ? [] : [dati.buffer]);
      const vista = await w.chiedi('vista', { i: 0, stato: { titoli: -1 } });
      const { righe } = await w.chiedi('finestra', { i: 0, da: 0, a: RIGHE_FOGLIO });
      const scorre = el('div', 'file-foglio');
      const t = el('table');
      let larghe = 0;
      for (const r of righe) r.celle.forEach((c, j) => { if (c && c.t) larghe = Math.max(larghe, j + 1); });
      const oltre = larghe > COLONNE_FOGLIO;
      for (const r of righe) {
        if (r.nascosta) continue;
        const tr = el('tr');
        for (let j = 0; j < Math.min(larghe, COLONNE_FOGLIO); j++) {
          const testo = String((r.celle[j] && r.celle[j].t) ?? '');
          tr.appendChild(el('td', /^[-+€$£\s\d.,%]+$/.test(testo) && /\d/.test(testo) ? 'numero' : '', testo));
        }
        t.appendChild(tr);
      }
      scorre.appendChild(t);
      s.appendChild(scorre);
      const tutte = (vista && vista.righe) || righe.length;
      const detto = parziale || tutte > RIGHE_FOGLIO || oltre ? 'qui si vede l’inizio' : fogli.length > 1 ? `${fogli.length} fogli, qui il primo` : '';
      return { dentro: t, scorre, detto };
    } finally { w.chiudi(); }
  }

  async function letto(v, s) {
    const r = await chiedi(MSG().CARTELLE_LEGGI, { p: v.p });
    if (!r || !r.ok) throw new Error((r && r.motivo) || 'illeggibile');
    if (r.tipo === 'archivio') {
      const box = el('div', 'file-testo file-archivio');
      for (const x of r.voci) {
        const riga = el('div');
        riga.append(el('span', '', x.n), el('span', '', x.c ? '' : A().peso(x.s)));
        box.appendChild(riga);
      }
      s.appendChild(box);
      return { dentro: box, scorre: box, detto: r.totale > r.voci.length ? `${A().elementi(r.totale)}, qui i primi ${r.voci.length}` : A().elementi(r.totale) };
    }
    if (r.tipo !== 'testo') throw new Error('niente');
    if (A().famiglia(v.n) === 'pagina') {
      // Ferma: il riquadro non esegue niente e non esce in rete, nemmeno per un'immagine.
      const f = el('iframe', 'file-web');
      f.setAttribute('sandbox', '');
      f.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">${r.testo}`;
      f.title = v.n;
      s.append(f, el('div', 'file-web-velo'));
      return { detto: r.parziale ? 'qui si vede l’inizio' : '' };
    }
    const pre = el('pre', `file-testo${v.t === 'testo' && !/^(txt|md|markdown|log)$/.test(A().estensione(v.n)) ? ' codice' : ''}`, r.testo);
    pre.tabIndex = -1;
    s.appendChild(pre);
    return { dentro: pre, scorre: pre, detto: r.parziale ? 'qui si vede l’inizio' : '' };
  }

  function suono(v, s) {
    const video = v.t === 'video';
    const m = el(video ? 'video' : 'audio', video ? 'file-video' : 'file-audio');
    m.preload = 'metadata';
    m.src = `${indirizzo(v)}${video ? '#t=0.1' : ''}`;
    const play = el('button', 'file-play');
    play.type = 'button';
    play.title = 'Riproduci';
    play.innerHTML = global.SN_ICONS.play(26);
    const scena = el('div', 'file-scena');
    if (!video) { const i = el('div', 'file-iconona'); i.innerHTML = E().iconaDi(v, 96); scena.appendChild(i); }
    scena.append(m, play);
    s.appendChild(scena);
    const suona = () => { if (m.paused) { m.controls = true; m.play().catch(() => {}); } else m.pause(); };
    play.addEventListener('click', suona);
    m.addEventListener('play', () => { play.hidden = true; });
    m.addEventListener('pause', () => { play.hidden = m.currentTime > 0 && !m.ended; });
    return new Promise((ok, no) => {
      const fine = { suona, chiudi() { m.pause(); m.removeAttribute('src'); m.load(); }, ferma() { m.pause(); }, fermo: () => m.paused };
      m.addEventListener('loadedmetadata', () => { const t = Math.round(m.duration); fine.detto = Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : ''; ok(fine); }, { once: true });
      m.addEventListener('error', () => no(new Error('niente')), { once: true });
    });
  }

  function iconona(v, s, frase) {
    const i = el('div', 'file-iconona');
    i.innerHTML = E().iconaDi(v, 120);
    s.appendChild(i);
    if (frase) s.appendChild(el('p', 'file-frase', frase));
    return {};
  }
  const FRASI = {
    cloud: 'È solo nel cloud', grande: 'È molto grande: aprilo per vederlo', permesso: 'Il sistema non lascia leggere questo file',
    assente: 'Questo file non c’è più', protetto: 'È protetto da una password',
  };
  const DOC = /^(docx|docm|dotx|odt|ott)$/;
  const FOGLIO = /^(xlsx|xlsm|xltx|xls|ods|csv|tsv)$/;
  async function disegna(v, s, trovata) {
    if (v.w) return iconona(v, s, FRASI.cloud);
    const e = A().estensione(v.n);
    const t = v.t || A().famiglia(v.n);
    try {
      if (v.c) return await unaCartella(v, s);
      if (t === 'foto') return await foto(v, s);
      if (t === 'pdf') return await unPdf(v, s, trovata);
      if (DOC.test(e)) return await documento(v, s);
      if (FOGLIO.test(e)) return await foglio(v, s);
      if (t === 'video' || t === 'audio') return await suono(v, s);
      if (t === 'archivio' || t === 'testo' || t === 'pagina' || t === 'altro') return await letto(v, s);
    } catch (x) {
      s.textContent = '';
      return iconona(v, s, FRASI[x.name === 'PasswordException' ? 'protetto' : x.message] || '');
    }
    return iconona(v, s);
  }
  async function unaCartella(v, s) {
    const r = await chiedi(MSG().CARTELLE_LEGGI, { p: v.p });
    if (!r || !r.ok) return iconona(v, s, (r && r.frase) || '');
    const dentro = r.voci.map((x) => ({ ...x, g: r.g }));
    const file = dentro.filter((x) => !x.c);
    if (!dentro.length) iconona(v, s); else s.appendChild(pila(file.length ? file : dentro));
    return { detto: A().elementi(r.totale) };
  }

  // ── La pila ── Le prime quattro carte, con la miniatura appena c'è.
  function pila(voci) {
    const box = el('div', 'file-pila');
    const carte = voci.slice(0, 4).map((v, i) => {
      const n = el('div', 'file-carta');
      n.style.setProperty('--giro', `${i * 7 - 9}deg`);
      n._ico = el('span', 'file-riquadro');
      n._ico.innerHTML = E().iconaDi(v, 56);
      n._v = v;
      n.appendChild(n._ico);
      box.appendChild(n);
      return n;
    });
    requestAnimationFrame(() => M().vista(carte, { cima: 0, alta: 1e6, chi: 'pila' }));
    return box;
  }

  // ── Cosa si vede ──
  function strato(v, trovata) {
    const k = chiave(v) + (trovata ? `|${trovata.frase}` : '');
    let x = pronte.get(k);
    if (x) { pronte.delete(k); pronte.set(k, x); return x; }
    const s = el('div', 'file-strato');
    ante.appendChild(s);
    x = { s, v, k, pronta: false, esito: {} };
    x.promessa = disegna(v, s, trovata).then((r) => { x.esito = r || {}; x.pronta = true; s.classList.add('pronto'); if (attuale === x) { scriviSotto(); if (trovata) segna(x, trovata); } else if (x.chiusa && x.esito.chiudi) x.esito.chiudi(); });
    pronte.set(k, x);
    for (const [vk, vx] of pronte) {
      if (pronte.size <= TENUTE) break;
      if (vx === attuale || vx === x) continue;
      pronte.delete(vk);
      butta(vx);
    }
    return x;
  }
  function butta(x) { x.chiusa = true; if (x.esito.chiudi) x.esito.chiudi(); x.s.remove(); }

  // La frase trovata, dentro il testo del documento.
  async function segna(x, t) {
    const { dentro, scorre, quando } = x.esito;
    if (!dentro) return;
    if (quando) await Promise.race([quando, new Promise((r) => { setTimeout(r, 1500); })]).catch(() => {});
    const nodi = [];
    const gira = document.createTreeWalker(dentro, NodeFilter.SHOW_TEXT);
    let testo = '';
    while (gira.nextNode()) for (let i = 0; i < gira.currentNode.data.length; i++) {
      const c = A().piega(gira.currentNode.data[i]);
      for (const q of c) if (/\S/.test(q)) { testo += q; nodi.push([gira.currentNode, i]); }
    }
    for (const cosa of [t.frase, ...(t.parole || [])]) {
      const c = A().piega(cosa || '').replace(/\s+/g, '').replace(/^…|…$/g, '');
      const i = c.length > 2 ? testo.indexOf(c) : -1;
      if (i < 0) continue;
      const r = new Range();
      r.setStart(...nodi[i]);
      r.setEnd(nodi[i + c.length - 1][0], nodi[i + c.length - 1][1] + 1);
      global.CSS.highlights.set('file-trova', new Highlight(r));
      const q = r.getBoundingClientRect(); const o = scorre.getBoundingClientRect();
      scorre.scrollTop += q.top - o.top - o.height / 3;
      return;
    }
  }

  /** `cosa`: { voce, trova } | { voci } | { cartella: {n, voci, p} } | null */
  function mostra(cosa) {
    const prima = attuale;
    if (cosa && cosa.voce) {
      const x = strato(cosa.voce, cosa.trova);
      attuale = x;
      if (x.pronta && cosa.trova && prima !== x) segna(x, cosa.trova);
    } else {
      const voci = cosa ? cosa.voci || cosa.cartella.voci : [];
      const file = cosa && cosa.cartella ? voci.filter((v) => !v.c) : voci;
      const chi = (file.length ? file : voci).slice(0, 4);
      const k = `pila|${chi.map(chiave).join('|')}`;
      if (!prima || prima.k !== k) {
        const s = el('div', 'file-strato pronto');
        if (chi.length) s.appendChild(pila(chi));
        ante.appendChild(s);
        attuale = { s, k, pila: true, pronta: true, esito: {} };
      }
      attuale.cosa = cosa;
    }
    if (prima && prima !== attuale) {
      prima.s.classList.remove('vista');
      if (prima.esito.ferma) prima.esito.ferma();
      if (prima.pila) prima.s.remove();
    }
    attuale.s.classList.add('vista');
    clearTimeout(attesa);
    ante.classList.remove('aspetta');
    // Una rotella solo se si aspetta davvero.
    if (!attuale.pronta) { const io = attuale; attesa = setTimeout(() => { ante.classList.toggle('aspetta', attuale === io && !io.pronta); io.promessa.finally(() => ante.classList.remove('aspetta')); }, 250); }
    scriviSotto();
  }
  let attesa = 0;

  function scriviSotto() {
    const x = attuale;
    if (!x) return;
    let nome = ''; let righe = [];
    if (x.v) {
      nome = x.v.n;
      righe = [A().nomeDelTipo(x.v), x.v.c ? '' : A().peso(x.v.s), A().quando(x.v.d), x.esito.detto];
    } else if (x.cosa && x.cosa.voci) {
      const v = x.cosa.voci;
      const nc = v.filter((y) => y.c).length;
      nome = nc === v.length ? `${v.length} cartelle` : nc ? A().elementi(v.length) : `${v.length} file`;
      righe = nc ? [] : [A().peso(v.reduce((s, y) => s + (y.s || 0), 0))];
    } else if (x.cosa && x.cosa.cartella) {
      nome = x.cosa.cartella.n;
      righe = [A().elementi(x.cosa.cartella.voci.length)];
    }
    const testo = righe.filter(Boolean).join(', ');
    if (sotto._k === `${nome}|${testo}`) return;
    sotto._k = `${nome}|${testo}`;
    sotto.textContent = '';
    if (nome) sotto.append(el('b', '', nome), el('span', '', testo));
  }

  let giro = 0;
  /** I vicini, uno alla volta e solo quando il selezionato è pronto: con le frecce la prossima è già lì. */
  async function precarica(vicine) {
    const io = ++giro;
    if (attuale && attuale.promessa) await attuale.promessa.catch(() => {});
    for (const v of vicine) {
      if (io !== giro || !v || v.w || v.s > 60 * 1e6) continue;
      await strato(v).promessa.catch(() => {});
    }
  }

  function init(deps) {
    d = deps;
    ante = el('div', 'file-ante');
    sotto = el('div', 'file-sotto-doc');
    d.host.append(ante, sotto);
    ante.addEventListener('dblclick', (e) => { if (attuale && attuale.v && !e.target.closest('button, video, audio')) d.apri(attuale.v); });
  }
  global.SN_DASH_FILE_DOC = {
    init, mostra, precarica,
    suona() { const s = attuale && attuale.esito.suona; if (s) s(); return !!s; },
    ferma() { if (attuale && attuale.esito.ferma) attuale.esito.ferma(); },
    // Ciò che non si guarda più non tiene memoria.
    svuota() { giro += 1; for (const x of pronte.values()) butta(x); pronte.clear(); if (attuale && attuale.pila) attuale.s.remove(); attuale = null; if (sotto) { sotto.textContent = ''; sotto._k = ''; } },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
