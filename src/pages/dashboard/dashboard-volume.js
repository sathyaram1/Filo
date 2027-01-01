// L'app Volume della colonna destra della home (#2406): il volume del computer, da dove esce, chi suona e il microfono; e il
// cursore del riquadro rapido della voce. Elenco, nomi e ordine li dà il main (audioComandi.js), che fa anche i comandi.
// Prove: tests/home-app-volume.spec.mjs.
(function (global) {
  'use strict';

  let d = null;
  let host = null;
  let aperta = false;
  // Quello che si vede nella colonna: { el, tutto, avviso, uscite, suona, microfono }; null ad app chiusa.
  let vista = null;
  let timer = null;
  let ultimo = null;

  const S = () => global.SN_DASH_SISTEMA;
  const P = () => global.SN_DASH_SIS_PEZZI;
  const ICONS = () => (d && d.ICONS) || global.SN_ICONS || {};
  const icona = (nome, ...a) => (typeof ICONS()[nome] === 'function' ? ICONS()[nome](...a) : '');
  const alPercento = (n) => global.SN_SISTEMA.alPercento(n);
  const el = (tag, cls, testo) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  };
  const testoIn = (n, t) => { if (n.textContent !== t) n.textContent = t; };
  const comanda = (q) => S().comanda({ cosa: 'volume', ...q });

  // Dalla fine di una lettura all'inizio della prossima: chi suona e le uscite si aggiornano da soli finché si guarda.
  const RILEGGI_MS = 2000;
  const RILEGGI_GUASTO_MS = 10000;
  const FRESCO_MS = 60 * 1000;

  function init(deps) {
    d = deps;
    host = deps.host;
    global.SN_VOCI_PAGINA = Array.isArray(global.SN_VOCI_PAGINA) ? global.SN_VOCI_PAGINA : [];
    if (!global.SN_VOCI_PAGINA.includes(vociMenu)) global.SN_VOCI_PAGINA.push(vociMenu);
    if (!host) return;
    Misura.prepara();
    P().frecceFraRighe(host);
    document.addEventListener('visibilitychange', () => {
      if (!aperta) return;
      if (document.visibilityState === 'visible') leggi();
      else { clearTimeout(timer); Misura.ferma(); }
    });
  }

  // ── I comandi di un cursore ──

  // Mentre si trascina parte un comando alla volta, sempre con l'ultimo valore.
  function coda(fai) {
    let voluto = null;
    let inVolo = false;
    return {
      async metti(v) {
        voluto = v;
        if (inVolo) return;
        inVolo = true;
        try { while (voluto != null) { const x = voluto; voluto = null; await fai(x); } } finally { inVolo = false; }
      },
      libero: () => !inVolo,
    };
  }

  // Un cursore con la sua percentuale. `manda(n, intanto)`: `intanto` è un valore di passaggio, col dito ancora giù.
  function cursore(etichetta, manda) {
    const c = el('input');
    c.type = 'range';
    c.min = '0';
    c.max = '100';
    c.step = '1';
    c.setAttribute('aria-label', etichetta);
    const valore = el('span', 'dash-sis-valore', '–');
    let preso = false;
    c.addEventListener('pointerdown', () => { preso = true; });
    for (const t of ['pointerup', 'pointercancel', 'blur']) c.addEventListener(t, () => { preso = false; });
    c.addEventListener('input', () => { valore.textContent = `${c.value}%`; if (manda.length > 1) manda(Number(c.value), true); });
    c.addEventListener('change', () => manda(Number(c.value), false));
    return {
      c, valore, preso: () => preso,
      imposta(n) {
        if (preso) return;
        c.disabled = n == null;
        if (n != null && c.value !== String(Math.min(100, n))) c.value = String(Math.min(100, n));
        testoIn(valore, n == null ? '–' : `${n}%`);
      },
    };
  }

  // Il volume del computer: lo muovono il riquadro rapido e l'app, uno alla volta. `dove`: chi mostra un errore.
  const tutto = coda(async ({ n, intanto, dove }) => {
    const r = await comanda({ livello: n, ...(intanto ? { intanto: true } : {}) });
    if (r.ok && !intanto) S().contaVoce('volume', 'comando_dato');
    dove(r.ok ? null : r);
  });

  // Il cursore accanto alla voce, quando il volume occupa due posti della griglia (dashboard-griglia.js).
  function cursoreGriglia() {
    const dove = (r) => { if (r) global.SN_DASH_CARTE.avviso([r.frase, r.dove].filter(Boolean).join(' ')); };
    const k = cursore('Volume del computer', (n, intanto) => tutto.metti({ n, intanto, dove }));
    const riga = el('div', 'dash-sis-cursore dash-vol-griglia');
    riga.appendChild(k.c);
    return { el: riga, aggiorna: (x) => { if (tutto.libero()) k.imposta(x ? x.livello : null); } };
  }

  // ── Il riquadro rapido della voce (dashboard-sistema.js) ──

  function comandiRiquadro(q, wrap) {
    const riga = el('div', 'dash-sis-cursore');
    const ico = el('span', 'dash-sis-icona');
    const { c, valore } = cursore('Volume del computer', (n) => { chiediDalRiquadro(q, n); });
    riga.append(ico, c, valore);
    const muto = P().creaOpzione('', (o) => S().esegui(o, { cosa: 'volume', muto: !(q.ultimo && q.ultimo.muto) }));
    wrap.append(riga, muto);
    Object.assign(q, { cursore: c, valore, muto, icoVolume: ico, cursoreRiga: riga });
  }
  async function chiediDalRiquadro(q, n) {
    q.cursoreRiga.classList.add('dash-sis-occupato');
    await tutto.metti({ n, dove: (r) => { if (S().viva(q)) S().mostraErrore(q.errore, r); } });
    if (tutto.libero()) q.cursoreRiga.classList.remove('dash-sis-occupato');
  }
  function aggiornaRiquadro(q, x) {
    if (tutto.libero() && document.activeElement !== q.cursore) {
      q.cursore.value = String(Math.min(100, x.livello));
      q.valore.textContent = `${x.livello}%`;
    }
    q.icoVolume.innerHTML = icona(x.icona, 14);
    if (!q.muto.classList.contains('dash-sis-occupato')) q.muto.textContent = x.muto ? 'Togli il muto' : 'Metti muto';
  }

  // ── Il tasto destro ──

  const PRONTI = [0, 25, 50, 100];
  const vociPronte = (fai) => PRONTI.map((n) => ({ ...S().voceMenu(`Volume ${alPercento(n)}`, '', () => fai(n)), icon: icona('volumeLivello', 16, n) }));
  // `icona`: il verbo dell'audio ha un disegno solo, qui si vede quello che il clic fa.
  const voceMuto = (muto, fai) => ({ ...S().voceMenu(muto ? 'Togli il muto' : 'Metti muto', '', fai), icona: muto ? 'volume' : 'volumeMute' });
  const voceSistema = () => (S().haPannello('audio') ? [S().voceMenu('Impostazioni audio del sistema', 'options', () => S().apriPannello('audio'))] : []);

  function vociRiquadro(q) {
    const muto = !!(q.ultimo && q.ultimo.muto);
    return [...vociPronte((n) => chiediDalRiquadro(q, n)), voceMuto(muto, () => S().esegui(q.muto, { cosa: 'volume', muto: !muto })), ...voceSistema()];
  }

  function vociDispositivo(riga) {
    const { x, ingresso } = riga;
    const out = [];
    if (!x.attuale) out.push(S().voceMenu(ingresso ? 'Usa questo microfono' : 'Usa questa uscita', ingresso ? 'mic' : 'volume', () => scegli(riga)));
    else if (ingresso && !Misura.attiva()) out.push(S().voceMenu('Prova il microfono', 'mic', () => Misura.parti(x)));
    out.push(S().voceMenu('Copia il nome', 'copy', () => S().copiaNome(x.nome)));
    return [...out, ...voceSistema()];
  }

  function vociProgramma(riga) {
    const { x } = riga;
    const out = x.tipo === 'scheda' ? [S().voceMenu('Vai alla scheda', 'openTab', () => vaiAllaScheda(riga))] : [];
    if (x.regolabile) out.push(...vociPronte((n) => riga.regola(n)));
    out.push(voceMuto(x.muto, () => riga.zittisci()));
    if (x.portabile && ultimo) {
      const { uscite } = ultimo.audio;
      const ora = uscite.find((u) => u.id === x.uscita);
      const altrove = !!ora && !ora.attuale;
      for (const u of uscite) if (!u.attuale && u !== ora) out.push(S().voceMenu(`Porta su «${u.nome}»`, disegnoDi(u), () => riga.comanda({ idUscita: u.id })));
      if (altrove) out.push(S().voceMenu('Riporta sull\'uscita del computer', 'undo', () => riga.comanda({ uscita: 'predefinita' })));
    }
    return [...out, ...voceSistema()];
  }

  async function vaiAllaScheda(riga) {
    const r = await d.send({ type: d.MSG.FOCUS_TAB, id: riga.x.id.replace(/^scheda:/, '') }).catch(() => null);
    if (r && r.ok) return;
    await leggi();
    if (vista) S().mostraErrore(vista.suona.errore, { frase: 'Quella scheda non c\'è più.' });
  }

  // Letto da src/content/content.js: il tasto destro su una riga dell'app.
  function vociMenu(target) {
    if (!vista) return [];
    const n = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    if (!n || !vista.el.contains(n)) return [];
    const riga = n.closest('.dash-vol-riga');
    if (riga && riga._voci) return riga._voci();
    return [];
  }

  // ── L'app nella colonna ──

  function apri() {
    if (!host) return;
    if (!aperta) {
      aperta = true;
      global.SN_DASH_COLONNA.prendi('volume', { host, chiudi, clicFuori: true });
      costruisci();
      leggi();
    }
    const x = host.querySelector('.dash-pannello-x');
    if (x) x.focus({ preventScroll: true });
  }

  function chiudi() {
    if (!aperta) return;
    aperta = false;
    const altra = global.SN_DASH_COLONNA.inCambio();
    clearTimeout(timer);
    Misura.ferma();
    host.replaceChildren();
    vista = null;
    global.SN_DASH_COLONNA.lascia('volume');
    if (!altra && d.chat) d.chat.focus({ preventScroll: true });
  }

  function bottoneMuto(cosa, fai) {
    const b = el('button', 'dash-vol-muto');
    b.type = 'button';
    // Mai `disabled`: un tasto spento perde il fuoco, e chi usa la tastiera si ritrova nella chat.
    let inCorso = false;
    b.addEventListener('click', async () => { if (inCorso) return; inCorso = true; try { await fai(); } finally { inCorso = false; } });
    let ora = null;
    return {
      b,
      imposta(muto) {
        if (ora === muto) return;
        ora = muto;
        b.innerHTML = icona(muto ? 'volumeMute' : 'volume', 18);
        b.title = muto ? 'Togli il muto' : 'Metti muto';
        b.setAttribute('aria-label', `${b.title}: ${cosa}`);
        b.setAttribute('aria-pressed', String(!!muto));
      },
    };
  }

  function costruisci() {
    host.replaceChildren();
    const x = el('button', 'dash-pannello-x dash-bt-x');
    x.type = 'button';
    x.title = 'Chiudi';
    x.setAttribute('aria-label', 'Chiudi il volume');
    x.innerHTML = icona('close', 14);
    x.addEventListener('click', (e) => { e.preventDefault(); chiudi(); });
    const corpo = el('div', 'dash-sis-box dash-bt-vista dash-vol-vista');
    const gen = rigaTutto();
    const avviso = el('div', 'dash-vol-avviso');
    avviso.hidden = true;
    vista = { el: corpo, tutto: gen, avviso, uscite: sezione('Esce da'), suona: sezione('Chi suona'), microfono: sezione('Microfono') };
    const attesa = P().rigaAttesa('Leggo uscite e programmi…');
    vista.attesa = attesa;
    corpo.append(gen.el, gen.errore, avviso, attesa, vista.uscite.el, vista.suona.el, vista.microfono.el);
    host.append(x, corpo);
    // Ciò che è rimasto fermo sotto il puntatore o il fuoco si sistema quando se ne vanno.
    for (const s of sezioni()) s.righe.addEventListener('pointerleave', sistema);
    corpo.addEventListener('focusout', () => setTimeout(() => {
      if (vista && sezioni().some((s) => [...s.nodi.values()].some((riga) => riga.sparita))) sistema();
    }, 0));
    statoNuovo(S().descritto('volume'));
    if (fresco()) disegna(ultimo);
  }

  function sezione(titolo) {
    const s = { el: el('div', 'dash-vol-sezione'), righe: el('div', 'dash-vol-righe'), errore: el('div', 'dash-sis-errore'), nodi: new Map() };
    s.errore.hidden = true;
    s.el.hidden = true;
    s.righe.setAttribute('role', 'group');
    s.righe.setAttribute('aria-label', titolo);
    s.el.append(el('div', 'dash-sis-titolo', titolo), s.righe, s.errore);
    return s;
  }

  function rigaTutto() {
    const riga = el('div', 'dash-sis-cursore dash-vol-riga dash-vol-tutto');
    const errore = el('div', 'dash-sis-errore');
    errore.hidden = true;
    const dove = (r) => S().mostraErrore(errore, r);
    const k = cursore('Volume del computer', (n, intanto) => tutto.metti({ n, intanto, dove }));
    let ora = null;
    const zitto = async () => { const r = await comanda({ muto: !(ora && ora.muto) }); if (r.ok) S().contaVoce('volume', 'comando_dato'); dove(r.ok ? null : r); };
    const m = bottoneMuto('tutto il computer', zitto);
    riga.append(m.b, k.c, k.valore);
    riga._voci = () => [...vociPronte((n) => tutto.metti({ n, dove })), voceMuto(!!(ora && ora.muto), zitto), ...voceSistema()];
    return {
      el: riga, errore,
      aggiorna(x) {
        ora = x;
        if (tutto.libero()) k.imposta(x ? x.livello : null);
        m.imposta(!!(x && x.muto));
      },
    };
  }

  // Lo stato della voce, che il main manda a ogni cambio (anche dai tasti del computer).
  function statoNuovo(x) {
    if (vista) vista.tutto.aggiorna(x || null);
  }

  // ── Leggere, e disegnare senza rifare le righe ──

  async function leggi() {
    clearTimeout(timer);
    const questa = vista;
    if (!questa || document.visibilityState === 'hidden') return;
    const t = performance.now();
    const r = await comanda({ elenca: true });
    if (vista !== questa) return;
    if (r.ok && r.audio) { ultimo = { ...r, t }; disegna(ultimo); } else mostraAvviso(r);
    clearTimeout(timer);
    timer = setTimeout(leggi, r.ok && !r.guasto ? RILEGGI_MS : RILEGGI_GUASTO_MS);
  }

  // Alla home in vista, prima del clic: la prima lettura è quella lenta (il lettore compila i suoi pezzi).
  const fresco = () => !!ultimo && performance.now() - ultimo.t < FRESCO_MS;
  async function precarica() {
    if (aperta || fresco()) return;
    const t = performance.now();
    const r = await comanda({ elenca: true });
    if (r.ok && r.audio && !aperta) ultimo = { ...r, t };
  }

  const sezioni = () => [vista.uscite, vista.suona, vista.microfono];
  // La sezione che l'utente ha sotto mano, o -1: lì e sopra niente cambia altezza né ordine, o il clic cadrebbe altrove.
  const sottoMano = () => sezioni().findIndex((s) => s.righe.matches(':hover') || [...s.nodi.values()].some((riga) => riga.presa && riga.presa()));
  function sistema() {
    if (!vista || !ultimo) return;
    disegna(ultimo);
    if (vista.avvisoFermo && sottoMano() < 0) mostraAvviso(vista.avvisoFermo.r);
  }

  function mostraAvviso(r) {
    vista.avvisoFermo = sottoMano() >= 0 ? { r } : null;
    if (vista.avvisoFermo) return;
    const a = vista.avviso;
    const firma = r ? `${r.frase || ''}|${r.dove || ''}` : '';
    vista.attesa.hidden = true;
    if (a.dataset.firma === firma) return;
    a.dataset.firma = firma;
    a.replaceChildren();
    a.hidden = !r;
    if (!r) return;
    const e = el('div', 'dash-sis-errore');
    S().mostraErrore(e, r);
    const di = P().creaOpzione('Rileggi', async (o) => { P().inAttesa(o, true); delete a.dataset.firma; await leggi(); P().inAttesa(o, false); });
    a.append(e, di);
  }

  function disegna(r) {
    const { t } = r;
    const { uscite, ingressi, programmi, microfono } = r.audio;
    mostraAvviso(r.guasto || null);
    allinea(vista.uscite, uscite, (x) => rigaDispositivo(x, false), t);
    allinea(vista.suona, programmi, rigaProgramma, t);
    allinea(vista.microfono, ingressi, (x) => rigaDispositivo(x, true), t);
    Misura.segui(ingressi.find((x) => x.attuale) || null, microfono || {});
  }

  // Le righe restano gli stessi nodi. Una che non c'è più, sotto le mani di chi usa l'app, resta spenta al suo posto
  // finché puntatore e fuoco della tastiera non se ne vanno (il fuoco lasciato da un clic non conta).
  function allinea(s, voci, crea, t) {
    const mano = sottoMano();
    const ferma = mano >= sezioni().indexOf(s);
    const sopra = mano > sezioni().indexOf(s);
    for (const [id, riga] of [...s.nodi]) {
      const via = !voci.some((x) => x.id === id);
      if (via && !ferma && !riga.el.matches(':focus-visible, :has(:focus-visible)')) { riga.el.remove(); s.nodi.delete(id); continue; }
      riga.sparita = via;
      riga.el.classList.toggle('dash-vol-sparita', via);
      if (via) riga.el.classList.remove('dash-sis-attuale');
    }
    const qui = voci.filter((x) => s.nodi.has(x.id) || !sopra);
    for (const x of qui) {
      let riga = s.nodi.get(x.id);
      if (!riga) { riga = crea(x); s.nodi.set(x.id, riga); s.righe.appendChild(riga.el); }
      riga.aggiorna(x, t);
    }
    if (!ferma) qui.forEach((x, i) => { const n = s.nodi.get(x.id).el; if (s.righe.children[i] !== n) sposta(s.righe, n, s.righe.children[i] || null); });
    s.el.hidden = !s.nodi.size;
    if (s.el.hidden) S().mostraErrore(s.errore, null);
  }
  // `moveBefore` tiene il fuoco e il cursore preso, che `insertBefore` fa cadere.
  function sposta(padre, n, prima) {
    if (typeof padre.moveBefore === 'function') padre.moveBefore(n, prima); else padre.insertBefore(n, prima);
  }

  function disegnoDi(x, ingresso = false) {
    if (ingresso && !x.bluetooth) return 'mic';
    const k = x.icona ? `${x.icona[0].toUpperCase()}${x.icona.slice(1)}` : '';
    return [`disp${k}`, `uscita${k}`].find((n) => typeof ICONS()[n] === 'function') || (ingresso ? 'mic' : 'volume');
  }

  // Un'uscita o un microfono: il clic lo rende quello del computer.
  function rigaDispositivo(x0, ingresso) {
    const riga = { x: x0, ingresso, el: null, disegno: '' };
    const opt = P().creaOpzione('', () => scegli(riga), 'dash-sis-disp dash-vol-riga dash-vol-disp');
    const ico = el('span', 'dash-sis-disp-icona');
    const testo = el('span', 'dash-sis-disp-testo');
    const nome = el('span', 'dash-sis-disp-nome');
    testo.appendChild(nome);
    opt.append(ico, testo);
    riga.el = opt;
    opt.dataset.id = x0.id;
    opt._voci = () => vociDispositivo(riga);
    P().conMenu(opt, opt._voci);
    S().trascinabile(opt, () => `${riga.x.nome}, ${ingresso ? 'microfono' : 'uscita audio'}${riga.x.attuale ? ' in uso' : ''}`);
    riga.aggiorna = (x) => {
      riga.x = x;
      testoIn(nome, x.nome);
      const k = disegnoDi(x, ingresso);
      if (riga.disegno !== k) { riga.disegno = k; ico.innerHTML = icona(k, 18); }
      opt.classList.toggle('dash-sis-attuale', x.attuale);
      riga.dici();
      if (ingresso) Misura.nella(riga);
    };
    // Sulla riga in uso il clic non ha niente da fare, tranne accendere un livello che aspetta di essere chiesto.
    riga.dici = () => {
      const x = riga.x;
      const prova = ingresso && x.attuale && Misura.aRichiesta() && !Misura.attiva();
      if (!opt.classList.contains('dash-sis-occupato')) {
        if (riga.sparita || (x.attuale && !prova)) opt.setAttribute('aria-disabled', 'true'); else opt.removeAttribute('aria-disabled');
      }
      const fa = prova ? 'Clic per vedere il livello mentre parli' : x.attuale ? 'In uso' : ingresso ? 'Usa questo microfono' : 'Porta qui l\'audio';
      opt.title = `${fa}${x.completo && x.completo !== x.nome ? `\n${x.completo}` : `\n${x.nome}`}`;
      opt.setAttribute('aria-label', `${x.nome}${x.attuale ? ', in uso' : ''}`);
    };
    return riga;
  }

  async function scegli(riga) {
    const { x, ingresso } = riga;
    if (x.attuale) { if (ingresso) Misura.parti(x); return; }
    const s = ingresso ? vista.microfono : vista.uscite;
    P().inAttesa(riga.el, true);
    const r = await comanda({ [ingresso ? 'idMicrofono' : 'idUscita']: x.id });
    P().inAttesa(riga.el, false);
    if (!vista) return;
    S().mostraErrore(s.errore, r.ok ? null : r);
    if (!r.ok) { riga.dici(); return; }
    S().contaVoce('volume', 'comando_dato');
    await leggi();
  }

  // Un programma o una scheda: muto, nome, percentuale e cursore. Trascinato in chat dal nome: il cursore si trascina già.
  function rigaProgramma(x0) {
    const riga = { x: x0, el: el('div', 'dash-vol-riga dash-vol-prog'), finito: 0 };
    const errore = (r) => { if (vista) S().mostraErrore(vista.suona.errore, r); };
    riga.comanda = async (q) => {
      const r = await comanda({ idProgramma: riga.x.id, ...q });
      riga.finito = performance.now();
      if (r.ok && !q.intanto) S().contaVoce('volume', 'comando_dato');
      errore(r.ok ? null : r);
      if (r.ok && r.volume !== undefined) riga.mostra({ ...riga.x, volume: r.volume ?? riga.x.volume, muto: r.muto ?? riga.x.muto });
      if (r.ok && r.uscita !== undefined) await leggi();
      return r;
    };
    const fila = coda(({ n, intanto }) => riga.comanda({ livello: n, ...(intanto ? { intanto: true } : {}) }));
    riga.regola = (n, intanto) => fila.metti({ n, intanto });
    riga.zittisci = () => riga.comanda({ muto: !riga.x.muto });
    const m = bottoneMuto(x0.nome, riga.zittisci);
    const k = cursore(`Volume di ${x0.nome}`, (n, intanto) => riga.regola(n, intanto));
    const nome = el('span', 'dash-vol-nome');
    const dove = el('span', 'dash-sis-disp-vero');
    const testa = el('div', 'dash-vol-testa');
    testa.append(nome, dove, k.valore);
    // L'etichetta coprirebbe il cursore: c'è solo quando un nome è tagliato.
    testa.addEventListener('pointerenter', () => {
      testa.title = [nome, dove].filter((n) => n.scrollWidth > n.clientWidth).map((n) => n.textContent).join('\n');
    });
    riga.el.append(m.b, testa, k.c);
    riga.el.dataset.id = x0.id;
    riga.el._voci = () => vociProgramma(riga);
    P().conMenu(riga.el, riga.el._voci);
    S().trascinabile(testa, () => {
      const x = riga.x;
      return `${x.nome}${x.volume == null ? '' : `, volume ${x.volume}%`}${x.muto ? ', in muto' : ''}${x.attivo ? '' : ', in pausa'}`;
    });
    riga.presa = () => k.preso() || !fila.libero();
    riga.mostra = (x) => {
      riga.x = x;
      testoIn(nome, x.nome);
      const u = ultimo && ultimo.audio.uscite.find((y) => y.id === x.uscita);
      testoIn(dove, u && !u.attuale ? u.nome : '');
      riga.el.classList.toggle('dash-vol-pausa', !x.attivo);
      k.c.hidden = !x.regolabile;
      k.valore.hidden = !x.regolabile;
      if (fila.libero()) k.imposta(x.volume);
      m.imposta(x.muto);
    };
    // Una lettura partita prima dell'ultimo comando dice com'era prima: volume e muto restano quelli del comando.
    riga.aggiorna = (x, t) => riga.mostra(k.preso() || !fila.libero() || t < riga.finito ? { ...x, volume: riga.x.volume, muto: riga.x.muto } : x);
    return riga;
  }

  // ── Il livello del microfono ──
  // Si ascolta solo con l'app aperta e in vista, e l'audio non lascia la pagina: qui se ne misura la forza e basta.

  const Misura = (() => {
    let flusso = null;
    let ctx = null;
    let di = null;
    let giro = 0;
    let quadro = 0;
    let aperto = false;
    let chiede = true;
    let info = {};
    let barra = null;
    let piena = null;

    function prepara() {
      barra = el('span', 'dash-vol-livello');
      piena = el('span');
      barra.setAttribute('aria-hidden', 'true');
      barra.appendChild(piena);
    }

    function ferma() {
      giro += 1;
      cancelAnimationFrame(quadro);
      if (flusso) for (const t of flusso.getTracks()) t.stop();
      if (ctx) ctx.close().catch(() => {});
      flusso = null;
      ctx = null;
      di = null;
      aperto = false;
      piena.style.transform = '';
    }

    async function parti(x) {
      ferma();
      // Una rilettura può finire con la home già dietro: tornando in vista l'app rilegge, e il livello riparte da lì.
      if (!vista || document.visibilityState !== 'visible') return;
      const questo = giro;
      di = x.id;
      let r = null;
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
        if (questo !== giro) { for (const t of s.getTracks()) t.stop(); return; }
        flusso = s;
        aperto = true;
      } catch (e) {
        if (questo !== giro) return;
        const vietato = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        r = vietato ? { frase: 'Il computer non lascia usare il microfono a Filo.', dove: 'Si concede dalle impostazioni della privacy.', apri: info.apri }
          : { frase: 'Il microfono non risponde: può darsi che lo stia usando un altro programma.' };
      }
      if (vista) { S().mostraErrore(vista.microfono.errore, r); ridici(); }
      if (aperto) ascolta(questo);
    }

    function ascolta(questo) {
      ctx = new AudioContext();
      const a = ctx.createAnalyser();
      a.fftSize = 1024;
      ctx.createMediaStreamSource(flusso).connect(a);
      const campioni = new Float32Array(a.fftSize);
      let livello = 0;
      const passo = () => {
        if (questo !== giro) return;
        a.getFloatTimeDomainData(campioni);
        let somma = 0;
        for (const v of campioni) somma += v * v;
        // Decibel, come si sente: una voce normale sta a metà barra, una stanza silenziosa a zero.
        const forza = Math.max(0, Math.min(1, (10 * Math.log10(somma / campioni.length + 1e-10) + 55) / 50));
        livello = Math.max(forza, livello * 0.9);
        piena.style.transform = `scaleX(${livello.toFixed(3)})`;
        quadro = requestAnimationFrame(passo);
      };
      passo();
    }

    const ridici = () => { for (const riga of vista.microfono.nodi.values()) riga.dici(); };
    return {
      prepara, ferma, parti, attiva: () => aperto, aRichiesta: () => chiede,
      // Un microfono Bluetooth acceso toglie alle cuffie l'audio in stereo, e su Mac la prima volta il sistema chiede il
      // permesso: lì il livello parte a un clic dell'utente, non all'apertura.
      segui(x, i) {
        info = i;
        chiede = !!(x && x.bluetooth) || i.accesso === 'not-determined';
        if (!x) { ferma(); return; }
        if (di !== x.id) { ferma(); if (!chiede) parti(x); }
        ridici();
      },
      nella(riga) {
        const testo = riga.el.querySelector('.dash-sis-disp-testo');
        if (riga.x.attuale && barra.parentNode !== testo) testo.appendChild(barra);
      },
    };
  })();

  global.SN_DASH_VOLUME = { init, apri, chiudi, precarica, statoNuovo, cursoreGriglia, comandiRiquadro, aggiornaRiquadro, vociRiquadro, aperta: () => aperta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
