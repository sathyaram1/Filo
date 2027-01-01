// Filo modifica una foto a parole (#3489): il modello guarda la foto com'è adesso e risponde con gli stessi gesti degli
// strumenti; qui si traducono in stati di fotoModifiche.js, uno per passo, così ognuno si vede e si annulla.
// Le istruzioni al modello stanno in promptsImmaginiVoce.js (fotoStrumenti). Nessun passo tocca il disco da solo.

(function (global) {
  'use strict';

  const MAX_GIRI = 4;
  // Una risposta con più passi di così è un errore in serie, non un lavoro.
  const MAX_PASSI = 60;
  const LATO_VISTA = 1568;
  const M = () => global.SN_FOTO_MODIFICHE;

  const num = (v) => (v === null || v === '' || typeof v === 'boolean' ? NaN : Number(v));
  const sono = (...v) => v.every((x) => Number.isFinite(num(x)));
  const mille = (v) => Math.max(0, Math.min(1000, num(v)));

  // ── le coordinate: 0-1000 sulla foto che si vede ↔ frazioni della sorgente ──
  function allaSorgente(w, h, s, x, y) {
    const r = s.ritaglio || { x: 0, y: 0, w: 1, h: 1 };
    return M().allaSorgente(w, h, s, [r.x + x / 1000 * r.w, r.y + y / 1000 * r.h]);
  }
  function aVista(w, h, s, p) {
    const r = s.ritaglio || { x: 0, y: 0, w: 1, h: 1 };
    const [x, y] = M().alPiano(w, h, s, p);
    return [Math.round((x - r.x) / r.w * 1000), Math.round((y - r.y) / r.h * 1000)];
  }
  const scatola = (punti) => {
    const xs = punti.map((p) => p[0]);
    const ys = punti.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const angoliDi = (d) => [[d.x, d.y], [d.x + d.w, d.y], [d.x + d.w, d.y + d.h], [d.x, d.y + d.h]];

  // Un dato si copre con un margine: i riquadri trovati stanno a filo delle lettere, e una gamba che spunta si legge.
  function copertura(dato, w, h, colore) {
    const m = Math.max(1.5, dato.h * h * 0.12);
    const [dx, dy] = [m / w, m / h];
    const d = { x: Math.max(0, dato.x - dx), y: Math.max(0, dato.y - dy) };
    return { p: angoliDi({ ...d, w: Math.min(1, dato.x + dato.w + dx) - d.x, h: Math.min(1, dato.y + dato.h + dy) - d.y }), colore, tipo: dato.tipo };
  }

  // Si legge ancora? Falso se è fuori dal ritaglio o tutto sotto una copertura. Punti dentro il dato, non il suo bordo.
  function leggibile(dato, w, h, s) {
    const dentro = (p, q) => {
      let segno = 0;
      for (let i = 0; i < 4; i++) {
        const [a, b] = [q[i], q[(i + 1) % 4]];
        const v = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
        if (Math.abs(v) < 1e-12) continue;
        if (segno && Math.sign(v) !== segno) return false;
        segno = Math.sign(v);
      }
      return true;
    };
    const r = s.ritaglio || { x: 0, y: 0, w: 1, h: 1 };
    for (const fy of [0.15, 0.5, 0.85]) {
      for (let i = 0; i <= 8; i++) {
        const p = [dato.x + dato.w * (0.03 + 0.94 * i / 8), dato.y + dato.h * fy];
        const [x, y] = M().alPiano(w, h, s, p);
        if (x < r.x || y < r.y || x > r.x + r.w || y > r.y + r.h) continue;
        if (!s.coperture.some((c) => dentro(p, c.p))) return true;
      }
    }
    return false;
  }

  const FORMATI = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
  const FILTRI = { 'bianco e nero': 'bn', bn: 'bn', 'scala di grigi': 'bn', seppia: 'seppia', vivido: 'vivido', sbiadito: 'sbiadito', nessuno: 'nessuno' };
  const REGOLE = { luminosita: 'luce', 'luminosità': 'luce', luce: 'luce', contrasto: 'contrasto', saturazione: 'saturazione', calore: 'calore' };
  const DI_MANO = new Set(['annulla', 'ripristina', 'copia', 'salva', 'sostituisci']);

  // Com'è la foto adesso, in parole: gli id servono a togliere o a coprire un oggetto preciso.
  function situazione({ foto, stato: s, dati = [], limite = null, peso = 0, barra = '' }) {
    const [w, h] = [foto.bitmap.width, foto.bitmap.height];
    const a = M().areaRitaglio(w, h, s);
    const righe = [`Misure: ${a.w} × ${a.h} pixel${s.ritaglio ? `, ritagliata da ${w} × ${h}` : ''}. Formato: ${M().tipoUscita(foto.tipo, s).split('/')[1]}${peso ? `, ${Math.round(peso / 1e4) / 100} MB` : ''}.`];
    if (limite && (limite.maxByte || limite.formati.length)) {
      righe.push(`La pagina aperta di ${limite.host} chiede${limite.maxByte ? ` file fino a ${limite.maxByte / 1e6} MB` : ''}${limite.formati.length ? ` in ${limite.formati.map((f) => f.split('/')[1]).join(', ')}` : ''}.`);
    }
    const regolati = M().REGOLAZIONI.filter((k) => s[k]).map((k) => `${k === 'luce' ? 'luminosita' : k} ${s[k]}`);
    if (regolati.length || s.filtro !== 'nessuno') righe.push(`Regolazioni: ${[...regolati, ...(s.filtro !== 'nessuno' ? [`filtro ${s.filtro} al ${s.forza}%`] : [])].join(', ')}.`);
    if (s.angolo) righe.push(`Raddrizzata di ${s.angolo} gradi.`);
    if (s.uscita.maxByte || s.uscita.lato || s.uscita.formato) righe.push(`Copia che esce:${s.uscita.maxByte ? ` massimo ${s.uscita.maxByte / 1e6} MB` : ''}${s.uscita.lato ? ` lato lungo ${s.uscita.lato}` : ''}.`);
    if (foto.meta && foto.meta.gps) righe.push(`Posizione dello scatto: ${s.posizione ? 'resta nella copia' : 'si toglie dalla copia'}.`);
    const dove = (punti) => scatola(punti.map((p) => aVista(w, h, s, p))).join(',');
    if (s.coperture.length) righe.push('Coperture già messe (x1,y1,x2,y2):', ...s.coperture.map((c) => `- ${c.id}: ${c.tipo || 'zona'} ${dove(c.p)}`));
    if (s.segni.length) righe.push('Segni già messi:', ...s.segni.map((g) => `- ${g.id}: ${g.forma}${g.testo ? ` «${g.testo.slice(0, 80)}»` : ''} ${dove(g.p)}`));
    if (barra) righe.push(barra);
    const vivi = dati.map((d, i) => ({ d, id: `d${i + 1}` })).filter((x) => leggibile(x.d, w, h, s));
    if (vivi.length) righe.push('Dati personali trovati da Filo e ancora leggibili (posizioni esatte):', ...vivi.map((x) => `- ${x.id}: ${x.d.tipo} ${dove(angoliDi(x.d))}`));
    return righe.join('\n');
  }

  // I passi del modello, uno stato dopo l'altro. `s0` è la foto che il modello ha visto: tutte le coordinate sono sue.
  // Torna [{ nome, stato, ids } | { nome, azione, quanti }]: quello che non si capisce si salta.
  function traduci(passi, s0, { w, h, dati = [], misure = null, tinta = '#111111', ricordo = {} }) {
    const F = M();
    const out = [];
    let s = s0;
    const src = (x, y) => allaSorgente(w, h, s0, mille(x), mille(y));
    const metti = (nome, n, ids = []) => { if (!F.uguali(n, s)) { s = n; out.push({ nome, stato: n, ids }); } };
    const colore = (c, d) => (/^#[0-9a-f]{6}$/i.test(String(c || '')) ? String(c).toLowerCase() : d);
    const quattro = (o) => sono(o.x1, o.y1, o.x2, o.y2) && Math.abs(o.x2 - o.x1) >= 1 && Math.abs(o.y2 - o.y1) >= 1;
    const coppia = (p) => Array.isArray(p) && sono(p[0], p[1]);
    for (const p of (Array.isArray(passi) ? passi : []).slice(0, MAX_PASSI)) {
      if (!p || typeof p !== 'object') continue;
      const fai = String(p.fai || '').toLowerCase();
      if (fai === 'barra') { out.push({ nome: '', azione: 'barra', quanti: p }); continue; }
      if (DI_MANO.has(fai)) { out.push({ nome: '', azione: fai, quanti: Math.max(1, Math.min(200, Math.round(num(p.quanti)) || 1)) }); continue; }
      if (fai === 'copri') {
        const c = colore(p.colore, tinta);
        const nuove = (Array.isArray(p.dati) ? p.dati : []).map((id) => dati[Number(String(id).replace(/^d/i, '')) - 1]).filter(Boolean).map((d) => copertura(d, w, h, c));
        for (const a of Array.isArray(p.aree) ? p.aree : []) {
          if (!a || !quattro(a)) continue;
          const [x1, y1, x2, y2] = [Math.min(a.x1, a.x2) - 2, Math.min(a.y1, a.y2) - 2, Math.max(a.x1, a.x2) + 2, Math.max(a.y1, a.y2) + 2];
          nuove.push({ p: [[x1, y1], [x2, y1], [x2, y2], [x1, y2]].map(([x, y]) => src(x, y)), colore: c, tipo: typeof a.tipo === 'string' ? a.tipo : '' });
        }
        let n = s;
        const ids = [];
        for (const k of nuove) { const id = F.nuovoId('coperture'); ids.push(id); n = F.metti(n, 'coperture', { ...k, id }); }
        const tipi = [...new Set(nuove.map((k) => k.tipo).filter(Boolean))];
        metti(tipi.length && tipi.length < 4 ? `Copri ${global.SN_DATI_PERSONALI ? global.SN_DATI_PERSONALI.elenco(tipi) : tipi.join(', ')}` : nuove.length > 1 ? `Copri ${nuove.length} zone` : 'Copri', n, ids);
      } else if (fai === 'segna') {
        const id = F.nuovoId('segni');
        const testo = typeof p.testo === 'string' ? p.testo : '';
        const base = { id, testo, colore: colore(p.colore, ricordo.colore || '#e5352b'), spessore: F.SPESSORI.some((x) => x.id === p.spessore) ? p.spessore : ricordo.spessore || 'medio' };
        let g = null;
        if (p.forma === 'freccia' && coppia(p.da) && coppia(p.a)) g = { ...base, forma: 'freccia', p: [src(p.da[0], p.da[1]), src(p.a[0], p.a[1])] };
        else if (p.forma === 'riquadro' && quattro(p)) g = { ...base, forma: 'riquadro', p: [[p.x1, p.y1], [p.x2, p.y1], [p.x2, p.y2], [p.x1, p.y2]].map(([x, y]) => src(x, y)) };
        else if (p.forma === 'testo' && testo.trim() && coppia(p.da)) g = { ...base, forma: 'testo', p: [src(p.da[0], p.da[1])] };
        else if (p.forma === 'penna' && Array.isArray(p.punti)) g = { ...base, forma: 'penna', p: p.punti.filter(coppia).map(([x, y]) => src(x, y)) };
        if (g) metti(`${{ freccia: 'Freccia', riquadro: 'Riquadro', testo: 'Scritta', penna: 'Tratto' }[g.forma]}${testo ? ` «${testo.slice(0, 40)}»` : ''}`, F.metti(s, 'segni', g), [id]);
      } else if (fai === 'togli') {
        const tutti = p.quali === 'tutti' || (Array.isArray(p.quali) && p.quali.includes('tutti'));
        const via = Array.isArray(p.quali) ? p.quali.map(String) : [];
        let n = s;
        for (const campo of ['coperture', 'segni']) n = F.leva(n, campo, tutti ? n[campo].map((x) => x.id) : via);
        metti('Togli', n);
      } else if (fai === 'ritaglia') {
        const prop = /^(\d{1,2}(?:\.\d+)?):(\d{1,2}(?:\.\d+)?)$/.exec(String(p.proporzione || ''));
        if (p.intera === true) metti('Foto intera', F.ritaglia(s, null));
        else if (quattro(p)) {
          // Nell'ordine in cui la foto si è trasformata nel frattempo: girata o raddrizzata, il punto resta quello.
          const [x1, y1, x2, y2] = scatola([[p.x1, p.y1], [p.x2, p.y1], [p.x2, p.y2], [p.x1, p.y2]].map(([x, y]) => F.alPiano(w, h, s, src(x, y))));
          const x = Math.max(0, x1); const y = Math.max(0, y1);
          metti('Ritaglia', F.ritaglia(s, { x, y, w: Math.min(1, x2) - x, h: Math.min(1, y2) - y }));
        } else if (prop && Number(prop[1]) && Number(prop[2])) {
          const o = F.misureOrientate(w, h, s);
          metti(`Ritaglia ${prop[0]}`, F.ritaglia(s, F.conProporzione(s.ritaglio || { x: 0, y: 0, w: 1, h: 1 }, prop[1] / prop[2], o.w / o.h, 'centro')));
        }
      } else if (fai === 'raddrizza') {
        if (coppia(p.da) && coppia(p.a)) {
          const o = F.misureOrientate(w, h, s);
          const [a, b] = [F.alPiano(w, h, s, src(p.da[0], p.da[1])), F.alPiano(w, h, s, src(p.a[0], p.a[1]))];
          metti('Raddrizza', F.raddrizza(s, F.angoloDaLinea((b[0] - a[0]) * o.w, (b[1] - a[1]) * o.h, s.angolo)));
        } else if (sono(p.gradi)) metti('Raddrizza', F.raddrizza(s, s.angolo + num(p.gradi)));
        else if (misure && misure.angolo) metti('Raddrizza', F.raddrizza(s, misure.angolo));
      } else if (fai === 'ruota') {
        const g = Math.round(num(p.gradi) / 90) || 0;
        let n = s;
        for (let i = 0; i < Math.abs(g) % 4; i++) n = F.ruota(n, g);
        metti('Ruota', n);
      } else if (fai === 'specchia') metti('Specchia', F.capovolgi(s, p.asse === 'verticale' ? 'v' : 'h'));
      else if (fai === 'regola') {
        let n = s;
        for (const [k, campo] of Object.entries(REGOLE)) if (sono(p[k])) n = F.regola(n, campo, num(p[k]));
        metti(F.differenza(s, n), n);
      } else if (fai === 'filtro') {
        const id = FILTRI[String(p.nome || '').toLowerCase()];
        if (id) metti(id === 'nessuno' ? 'Filtro tolto' : `Filtro ${F.FILTRI.find((f) => f.id === id).nome.toLowerCase()}`, F.filtra(s, id, sono(p.intensita) ? num(p.intensita) : 100));
      } else if (fai === 'file') {
        const u = {};
        if (sono(p.maxMB)) u.maxByte = Math.round(num(p.maxMB) * 1e6);
        if (sono(p.latoLungo)) u.lato = num(p.latoLungo);
        const f = FORMATI[String(p.formato || '').toLowerCase()];
        if (f) u.formato = f;
        const come = [u.maxByte ? `sotto i ${String(num(p.maxMB)).replace('.', ',')} MB` : '', f ? `in ${F.FORMATI.find((x) => x.id === f).nome}` : '', u.lato ? `lato lungo ${u.lato}` : ''].filter(Boolean).join(', ');
        metti(`File ${come}`, F.esci(s, u));
      } else if (fai === 'posizione') metti(p.lascia === true ? 'Lascia la posizione' : 'Togli la posizione', F.normalizza({ ...s, posizione: p.lascia === true }));
    }
    return out;
  }

  // Lo stato senza un passo fatto prima, tenendo quello che è venuto dopo: si rimettono i soli campi che quel passo cambiò.
  function senza(adesso, prima, dopo) {
    const F = M();
    let n = F.normalizza(adesso);
    for (const k of Object.keys(prima)) {
      if (JSON.stringify(prima[k]) === JSON.stringify(dopo[k])) continue;
      if (k === 'coperture' || k === 'segni') {
        const aggiunti = dopo[k].filter((x) => !prima[k].some((y) => y.id === x.id)).map((x) => x.id);
        const tolti = prima[k].filter((x) => !dopo[k].some((y) => y.id === x.id) && !n[k].some((y) => y.id === x.id));
        n = F.normalizza({ ...n, [k]: [...n[k].filter((x) => !aggiunti.includes(x.id)), ...tolti] });
      } else n = F.normalizza({ ...n, [k]: prima[k] });
    }
    return n;
  }

  function leggiJson(testo) {
    const t = String(testo || '');
    const [a, b] = [t.indexOf('{'), t.lastIndexOf('}')];
    if (a < 0 || b <= a) return null;
    try { return JSON.parse(t.slice(a, b + 1)); } catch (_) { return null; }
  }
  const comeDataUrl = (tela) => new Promise((ok, no) => {
    tela.toBlob((b) => {
      if (!b) { no(new Error('foto non creata')); return; }
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => no(new Error('foto non creata'));
      r.readAsDataURL(b);
    }, 'image/jpeg', 0.88);
  });
  const vedi = (sorgente, stato, maxLato = LATO_VISTA) => comeDataUrl(global.SN_FOTO_DISEGNO.rendi(sorgente, stato, { maxLato }));
  const domanda = async (action, payload, riprova = false) => {
    const MSG = global.SN_MSG.MSG;
    const r = await chrome.runtime.sendMessage({ type: MSG.AI_REQUEST, action, payload, riprova }).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    return r || { ok: false, error: 'nessuna risposta' };
  };

  // La foto col suo orientamento di partenza, senza ciò che l'utente ha già coperto o tagliato via: al modello non va.
  function soloVisibile({ bitmap }, s) {
    const tela = global.SN_FOTO_DISEGNO.rendi(bitmap, { ...M().iniziale(), coperture: s.coperture }, { maxLato: 1920 });
    if (!s.ritaglio) return tela;
    const x = tela.getContext('2d');
    x.fillStyle = '#000';
    x.beginPath();
    x.rect(0, 0, tela.width, tela.height);
    [[0, 0], [1000, 0], [1000, 1000], [0, 1000]].forEach(([a, b], i) => {
      const p = allaSorgente(bitmap.width, bitmap.height, s, a, b);
      if (i) x.lineTo(p[0] * tela.width, p[1] * tela.height); else x.moveTo(p[0] * tela.width, p[1] * tela.height);
    });
    x.closePath();
    x.fill('evenodd');
    return tela;
  }
  // I dati personali che il modello vede nella foto, in frazioni di quella di partenza: { ok, dati } o la risposta d'errore.
  async function cercaDati(foto, stato, riprova) {
    const r = await domanda(global.SN_CONST.ACTIONS.PHOTO_DATA, { dataUrl: await comeDataUrl(soloVisibile(foto, stato)) }, riprova);
    if (!r.ok) return r;
    const j = leggiJson(r.text);
    if (!j || !Array.isArray(j.dati)) return { ok: false, error: 'risposta non leggibile' };
    return { ok: true, dati: global.SN_DATI_PERSONALI.pulisci(j.dati.filter((d) => d && sono(d.x1, d.y1, d.x2, d.y2)).map((d) => ({
      tipo: d.tipo, x: Math.min(d.x1, d.x2) / 1000, y: Math.min(d.y1, d.y2) / 1000, w: Math.abs(d.x2 - d.x1) / 1000, h: Math.abs(d.y2 - d.y1) / 1000,
    })), true) };
  }

  // Una richiesta: guarda, fa i passi uno alla volta, e se serve riguarda. `conosce()` → { dati, misure, limite };
  // `passo(p)` a ogni passo fatto; `azione(nome, quanti)` per ciò che non è uno stato (per la barra, il passo intero); `fermo()` → vero se l'utente ha fermato.
  async function lavora({ sess, richiesta, prima = [], conosce, passo, azione, fermo }) {
    const foto = sess.foto();
    const fatti = [];
    let risposta = '';
    for (let giro = 0; giro < MAX_GIRI; giro++) {
      const s0 = sess.stato();
      const noto = conosce();
      const p = sess.peso();
      const r = await domanda(global.SN_CONST.ACTIONS.PHOTO_EDIT, {
        dataUrl: await vedi(foto.bitmap, s0), richiesta, prima, fatti,
        situazione: situazione({ foto, stato: s0, dati: noto.dati, limite: noto.limite, barra: noto.barra, peso: p ? p.byte : M().eOriginale(s0) ? foto.blob.size : 0 }),
      });
      if (fermo()) return { ok: true, fermata: true, risposta, fatti };
      if (!r.ok) return { ...r, fatti };
      const j = leggiJson(r.text);
      if (!j) return { ok: false, error: 'risposta non leggibile', fatti };
      if (typeof j.risposta === 'string') risposta = j.risposta.trim();
      // L'utente può toccare la foto mentre il modello guarda, o fra un passo e l'altro: ogni passo cambia solo il suo.
      const passi = traduci(j.passi, s0, { w: foto.bitmap.width, h: foto.bitmap.height, dati: noto.dati, misure: noto.misure, tinta: noto.tinta, ricordo: noto.ricordo });
      // Dei passi chiesti nessuno vale: la frase del modello direbbe fatta una cosa che non c'è.
      if (!passi.length && !fatti.length && Array.isArray(j.passi) && j.passi.length) risposta = '';
      let ultimo = s0;
      for (const x of passi) {
        if (fermo() || sess.chiusa()) return { ok: true, fermata: true, risposta, fatti };
        if (x.azione) { await azione(x.azione, x.quanti); continue; }
        const adesso = sess.stato();
        const nuovo = M().uguali(adesso, ultimo) ? x.stato : unito(adesso, ultimo, x.stato);
        sess.metti(nuovo, x.nome);
        passo({ nome: x.nome, ids: x.ids, prima: adesso, dopo: sess.stato() });
        fatti.push(x.nome);
        ultimo = x.stato;
        // Uno alla volta, con un fotogramma in mezzo: si vedono comparire.
        await new Promise((ok) => setTimeout(ok, 120));
      }
      if (j.ancora !== true || !passi.length) break;
    }
    return { ok: true, risposta, fatti };
  }
  // Solo ciò che il passo cambia, sopra la foto com'è adesso.
  function unito(adesso, da, a) { return senza(adesso, a, da); }

  global.SN_FOTO_AGENTE = Object.freeze({ lavora, cercaDati, traduci, situazione, senza, copertura, leggibile, aVista, leggiJson });
})(typeof globalThis !== 'undefined' ? globalThis : this);
