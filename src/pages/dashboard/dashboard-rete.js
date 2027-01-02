// Come va ogni rete Wi-Fi e il cambio da solo, nella home (#4309): la frase sotto una rete, «Torna a …», il testo di «Come
// va», le voci del tasto destro. Le righe sono di dashboard-wifi.js e dashboard-sistema.js; i dati li scrive il main
// (reteMiglioreHome.js). Non tocca il DOM al caricamento.
(function (global) {
  'use strict';

  let d = null;
  let attivo = true;
  // Dove il sistema non dice quali reti ci sono intorno Filo non cambia da solo, e l'interruttore non c'è.
  let possibile = false;
  // Il testo di «Come va» aperto: { q, rete, nome, el, r }. Uno solo.
  let aperto = null;

  const S = () => global.SN_DASH_SISTEMA;
  const P = () => global.SN_DASH_SIS_PEZZI;
  const el = (tag, cls, testo) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  };
  const avvisa = (t, opz) => { try { global.SN_POPUP?.showToast?.(t, opz); } catch (_) {} };
  const salva = (settings) => d.send({ type: d.MSG.UPDATE_SETTINGS, settings }).catch(() => {});

  // deps: { send, MSG, chiedi(testo, { daFuori }) }
  function init(deps) { d = deps; }

  function applica(settings) {
    attivo = ((settings && settings.reteMigliore) || {}).attivo !== false;
    guardaPossibile();
  }
  function guardaPossibile() {
    if (possibile || !d) return;
    d.send({ type: d.MSG.RETE_DA_SOLA }).then((r) => { if (r && r.ok) possibile = r.possibile === true; }).catch(() => {});
  }

  // L'interruttore fra le azioni del riquadro della rete: [etichetta, cosa fa, hover], o null.
  function interruttore(dopo) {
    if (!possibile) return null;
    return [attivo ? 'Non passare da solo alla rete migliore' : 'Passa da solo alla rete migliore', () => { dopo(); salva({ reteMigliore: { attivo: !attivo } }); },
      'Quando la rete in uso va male, Filo passa da solo a una che conosci e che va meglio. Mai a un hotspot, a una rete a consumo, aperta o nuova.'];
  }

  // ── La riga ──

  function frase(testo, v) {
    if (!v.stato || !v.stato.frase) return;
    const s = el('span', 'dash-sis-disp-vero dash-rete-stato', v.stato.frase);
    if (v.stato.hover) s.title = v.stato.hover;
    testo.appendChild(s);
  }

  // Ciò che cambia una riga. I numeri dell'hover no: si muovono a ogni misura, e si aggiornano al loro posto.
  const perFirma = (elenco) => elenco.map((v) => ({ ...v, stato: v.stato ? v.stato.frase : '', torna: v.torna ? v.torna.nome : '' }));
  const righeDi = (q) => [...q.elenco.querySelectorAll('.sn-select-option')].filter((o) => o._riga && o._riga.cosa === 'wifi');
  function aggiornaHover(q, elenco) {
    const per = new Map(elenco.map((v) => [v.nome, v]));
    for (const o of righeDi(q)) {
      const s = o.querySelector('.dash-rete-stato');
      const v = per.get(o._riga.v.nome);
      if (s && v && v.stato && v.stato.hover) s.title = v.stato.hover;
    }
  }
  // Una frase che compare più in alto del puntatore gli sposterebbe la riga da sotto: si aspetta che se ne vada.
  function spostaIlPuntato(q, elenco) {
    const righe = righeDi(q);
    const sotto = righe.findIndex((o) => o.matches(':hover'));
    if (sotto <= 0) return false;
    const detto = (v) => `${v.stato ? v.stato.frase : ''}|${v.torna ? v.torna.nome : ''}`;
    const per = new Map(elenco.map((v) => [v.nome, v]));
    // Cambiata la rete in uso, l'elenco si rifà subito: direbbe collegata quella sbagliata.
    if (righe.some((o) => { const v = per.get(o._riga.v.nome); return v && (v.attiva === true) !== (o._riga.v.attiva === true); })) return false;
    return righe.slice(0, sotto).some((o) => { const v = per.get(o._riga.v.nome); return v && detto(v) !== detto(o._riga.v); });
  }

  // Dopo ogni disegno dell'elenco: «Torna a …» sotto la collegata, e il testo di «Come va» sotto la sua rete.
  function dopoElenco(q) {
    for (const o of righeDi(q)) {
      const { v, collegato } = o._riga;
      if (!collegato || !v.torna) continue;
      const t = P().creaOpzione(`Torna a «${v.torna.mostrato}»`, (x) => torna(x, q, v), 'dash-rete-torna');
      t.title = v.torna.perche;
      o.after(t);
    }
    if (aperto && aperto.q === q) rimetti();
  }
  // Un collegamento come gli altri, quindi una scelta a mano: Filo non la cambia più finché risponde.
  const torna = (opt, q, v) => S().esegui(opt, { cosa: 'wifi', rete: v.torna.nome }, () => S().ricaricaVista(q));

  // ── «Come va» ──

  function rimetti() {
    const o = righeDi(aperto.q).find((x) => x._riga.v.nome === aperto.rete);
    if (!o) { chiudi(); return; }
    const dopo = o.nextElementSibling;
    (dopo && dopo.classList.contains('dash-rete-torna') ? dopo : o).after(aperto.el);
    // Chiuso il suo gruppo («Altre reti», «Non in vista»), sparisce con la sua riga.
    aperto.el.hidden = o.hidden;
  }
  function chiudi() {
    if (!aperto) return;
    aperto.el.remove();
    aperto = null;
  }

  async function apri(opt) {
    const { v, questo } = opt._riga;
    chiudi();
    const r = await S().comanda({ cosa: 'wifi', rete: v.nome, comeVa: true });
    if (!S().viva(questo)) return;
    if (!r.ok || !r.comeVa) { S().mostraErrore(questo.errore, r.ok ? {} : r); return; }
    chiudi();
    const nome = S().nomeDi(v);
    const box = el('div', 'dash-rete-comeva');
    box.tabIndex = -1;
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', `Come va ${nome}`);
    aperto = { q: questo, rete: v.nome, nome, el: box, r: r.comeVa };
    riempi();
    box.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      const o = righeDi(questo).find((x) => x._riga.v.nome === v.nome);
      chiudi();
      if (o) o.focus();
    });
    S().trascinabile(box, testo);
    rimetti();
    if (aperto) box.focus({ preventScroll: true });
  }

  const quando = (t) => new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  function riempi() {
    const { el: box, r } = aperto;
    box.replaceChildren();
    const x = el('button', 'dash-rete-x');
    x.type = 'button';
    x.title = 'Chiudi';
    x.setAttribute('aria-label', 'Chiudi come va');
    x.innerHTML = (global.SN_ICONS || {}).close ? global.SN_ICONS.close(12) : '';
    x.addEventListener('click', (e) => { e.preventDefault(); chiudi(); });
    box.appendChild(x);
    if (r.mai) box.appendChild(el('div', '', 'Non l\'ho ancora provata'));
    for (const v of r.righe) {
      const riga = el('div', 'dash-rete-riga');
      riga.append(global.SN_SPIEGAZIONI.testoCon(document, v.k, { parola: v.k, testo: v.spiega }), el('span', 'dash-rete-valore', v.v));
      box.appendChild(riga);
    }
    for (const c of r.cambi) box.appendChild(el('div', 'dash-rete-cambio', `${quando(c.ora)}: ${c.testo}`));
  }
  function testo() {
    const { nome, r } = aperto;
    return [`Come va la rete Wi-Fi ${nome}`, ...(r.mai ? ['Filo non l\'ha ancora provata'] : r.righe.map((v) => `${v.k}: ${v.v}`)), ...r.cambi.map((c) => `${quando(c.ora)}: ${c.testo}`)].join('\n');
  }

  async function rileggi() {
    if (!aperto) return;
    const mio = aperto;
    const r = await S().comanda({ cosa: 'wifi', rete: mio.rete, comeVa: true });
    if (aperto !== mio || !r.ok || !r.comeVa) return;
    mio.r = r.comeVa;
    riempi();
  }
  async function cancella() {
    const { q, rete, nome } = aperto;
    const r = await S().comanda({ cosa: 'wifi', rete, cancellaStorico: true });
    if (!r.ok) { if (S().viva(q)) S().mostraErrore(q.errore, r); return; }
    rileggi();
    avvisa(`Cancellato lo storico di «${nome}».`, !r.annulla ? {} : { azione: { etichetta: 'Annulla', fa: async () => {
      const u = await S().comanda({ cosa: 'wifi', rimettiStorico: r.annulla });
      if (!u.ok) avvisa(u.frase || P().NON_RISPOSTO);
      rileggi();
    } } });
  }
  // Il tasto destro sul testo di «Come va».
  function vociPannello(nodo) {
    if (!aperto || !aperto.el.contains(nodo)) return [];
    const V = S().voceMenu;
    return [
      V('Copia', 'copy', () => S().copiaNome(testo())),
      V('Chiedi a Filo', 'filoLogo', () => d.chiedi(`${testo()}\n\nCosa vuol dire, e conviene usarla?`, { daFuori: true })),
      ...(aperto.r.mai ? [] : [V('Cancella lo storico di questa rete', 'trash', cancella)]),
    ];
  }

  // ── Il tasto destro e i tre puntini di una rete conosciuta ──

  async function evita(opt) {
    const { v, questo } = opt._riga;
    const r = await S().comanda({ cosa: 'wifi', rete: v.nome, evita: !v.evitata });
    if (!r.ok) { S().mostraErrore(questo.errore, r); return; }
    const nome = S().nomeDi(v);
    avvisa(v.evitata ? `Filo può di nuovo passare da solo a «${nome}».` : `Filo non passerà mai da solo a «${nome}».`);
    S().ricaricaVista(questo);
  }
  function vociRiga(opt) {
    const { v, questo, collegato } = opt._riga;
    if (v.nuova) return [];
    const V = S().voceMenu;
    const mio = aperto && aperto.q === questo && aperto.rete === v.nome;
    return [
      ...(collegato && v.torna ? [V(`Torna a «${v.torna.mostrato}»`, 'undo', () => torna(opt, questo, v))] : []),
      V(mio ? 'Chiudi come va' : 'Come va', 'history', () => (mio ? chiudi() : apri(opt))),
      ...(v.siEvita ? [V(v.evitata ? 'Passa a questa rete anche da solo' : 'Non passare mai a questa rete da solo', v.evitata ? 'check' : 'blocked', () => evita(opt))] : []),
    ];
  }

  global.SN_DASH_RETE = { init, applica, guardaPossibile, interruttore, frase, perFirma, aggiornaHover, spostaIlPuntato, dopoElenco, rimetti: () => { if (aperto) rimetti(); }, vociPannello, vociRiga };
})(typeof globalThis !== 'undefined' ? globalThis : self);
