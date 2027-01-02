// La pagina Ricorrenti (#3452): i compiti che Filo rifà da solo, e cosa hanno trovato. Lo stato sta nel main e qui si rilegge a
// ogni cambio; il cerca bonus ha il suo pezzo in ricorrentiBonus.js. Regole:
// patterns/i-compiti-ricorrenti-tornano-solo-col-nuovo.md.
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const C = window.SN_COMPITI_RICORRENTI;
  const $ = (x) => document.getElementById(x);
  const send = (m) => Promise.resolve(chrome.runtime.sendMessage(m)).catch(() => null);
  const chiedi = (cosa, altro) => send({ type: MSG.COMPITI_RICORRENTI, cosa, ...(altro || {}) });

  let stato = null;
  let scelto = decodeURIComponent(location.hash.slice(1));
  // Il compito che l'utente sta correggendo a parole: finché scrive, la sua casella non si ridisegna.
  let inModifica = null;
  let appenaCambiato = null;

  function el(tag, cls, testo) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  }
  function azione(testo, titolo, fai, cls = 'ric-azione') {
    const b = el('button', cls, testo);
    b.type = 'button';
    if (titolo) b.title = titolo;
    b.addEventListener('click', fai);
    return b;
  }
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };

  // ── Le parole ───────────────────────────────────────────────────────────────
  const giorni = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400e3);
  function giornoDetto(g) {
    const n = giorni(stato.oggi, g);
    if (n === 0) return 'oggi';
    if (n === 1) return 'domani';
    if (n === -1) return 'ieri';
    return new Date(`${g}T12:00:00`).toLocaleDateString('it-IT', { weekday: Math.abs(n) < 7 ? 'long' : undefined, day: 'numeric', month: 'long' });
  }
  const maiuscola = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const quante = (c, n) => (c.tipo === C.BONUS ? (n === 1 ? 'un bonus' : `${n} bonus`) : (n === 1 ? 'una novità' : `${n} novità`));
  function esitoDetto(c) {
    const u = c.ultimo;
    if (!u) return '';
    if (u.error) {
      // Che riparte da solo si promette solo se una prossima corsa c'è.
      const poi = !c.prossima ? '' : { crediti: ': riparte da solo appena si può', errore: '. Filo ci riprova da solo' }[u.esito] || '';
      return `${u.error}${poi}.`.replace(/\.\.$/, '.');
    }
    const fermo = { tetto: ', fermato al limite di spesa', giri: ', fermato dopo troppi passaggi' }[u.esito] || '';
    const saltate = u.saltate ? ` Non ho letto ${u.saltate === 1 ? 'una pagina' : `${u.saltate} pagine`}: il controllo automatico non rispondeva.` : '';
    return `${maiuscola(giornoDetto(u.giorno))}: ${u.nuovi ? quante(c, u.nuovi) : 'niente di nuovo'}${fermo}.${saltate}`;
  }
  function rigaDiStato(c) {
    if (c.inCorso) return `${c.inCorso}…`;
    if (c.stato === 'spento') return 'Da avviare';
    const poi = c.stato === 'sospeso' ? 'Sospeso.' : c.prossima ? `Prossima corsa ${giornoDetto(c.prossima)}.` : '';
    return [esitoDetto(c), poi].filter(Boolean).join(' ') || 'Non è ancora partito.';
  }
  // Quanto è costato l'ultimo giro: si legge passandoci sopra, dove serve a decidere la cadenza.
  function costoDetto(c) {
    const u = c.ultimo;
    if (!u) return '';
    const min = Math.floor(u.ms / 60000);
    return `Ultimo giro: ${u.costo}, ${min ? `${min} min ` : ''}${Math.round((u.ms % 60000) / 1000)} s`;
  }

  // ── Gli errori ──────────────────────────────────────────────────────────────
  function errore(testo) { $('errore').hidden = !testo; $('errore').textContent = testo || ''; }
  // Un'azione e il suo esito: un rifiuto si legge sempre.
  async function fai(cosa, altro) {
    errore('');
    const r = await chiedi(cosa, altro);
    if (!r || !r.ok) errore(`Non riuscito: ${(r && r.error) || 'Filo non ha risposto, riprova'}.`.replace(/\.\.$/, '.'));
    await rileggi();
    return r;
  }

  // ── Le liste che si rileggono: chi non è cambiato resta lo stesso nodo ────────
  // Il fuoco resta dov'era anche dentro un pezzo ridisegnato, al comando con lo stesso posto: da tastiera si va avanti.
  const COMANDI = 'a[href], button, input, textarea, summary, [tabindex]';
  function portaFuoco(vecchio, fresco) {
    const i = [...vecchio.querySelectorAll(COMANDI)].indexOf(document.activeElement);
    return () => ((i >= 0 && fresco.querySelectorAll(COMANDI)[i]) || fresco).focus({ preventScroll: true });
  }
  function aggiorna(box, dati, chiave, nuovo) {
    const vecchi = new Map([...box.children].map((n) => [n.dataset.k, n]));
    dati.forEach((x, i) => {
      const k = chiave(x);
      const firma = JSON.stringify(x);
      let n = vecchi.get(k);
      if (!n || n._firma !== firma) {
        const fresco = nuovo(x);
        fresco.dataset.k = k;
        fresco._firma = firma;
        const fuoco = n && n.contains(document.activeElement) && portaFuoco(n, fresco);
        if (n) n.replaceWith(fresco);
        if (fuoco) fuoco();
        n = fresco;
      }
      if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
      vecchi.delete(k);
    });
    for (const n of vecchi.values()) n.remove();
  }

  // ── Tasto destro e trascinamento ─────────────────────────────────────────────
  function menu(e, voci, nodo) {
    const s = window.getSelection();
    if (s && !s.isCollapsed && String(s).trim() && nodo.contains(s.anchorNode)) return;
    const I = window.SN_MENU_ICONS;
    if (!I || !I.apriVoci) return;
    e.preventDefault();
    const r = nodo.getBoundingClientRect();
    I.apriVoci({ x: e.clientX || r.left + 12, y: e.clientY || r.bottom, voci, elemento: nodo });
  }
  function conMenu(nodo, voci) {
    nodo.addEventListener('contextmenu', (e) => { e.stopPropagation(); menu(e, voci(), nodo); });
    nodo.addEventListener('keydown', (e) => { if (e.target === nodo && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) menu(e, voci(), nodo); });
  }
  // In una chat arriva col nome in grassetto e il contenuto all'hover. Del cerca bonus viaggia solo ciò che è pubblico.
  function trascinabile(nodo, titolo, testo) {
    nodo.draggable = true;
    nodo.addEventListener('dragstart', (e) => {
      if (!e.dataTransfer) return;
      e.stopPropagation();
      window.SN_TRASCINO_INTERNO?.parte(e.dataTransfer, 'riferimento', { titolo, testo: testo() });
      e.dataTransfer.setData('text/plain', `${titolo}\n\n${testo()}`);
      e.dataTransfer.effectAllowed = 'copy';
    });
  }
  const contesto = (c) => [`Compito ricorrente, ${C.CADENZE[c.cadenza].nome}.`, c.testo,
    ...(c.tipo === C.BONUS ? [] : c.risultati.map((r) => `- ${r.titolo}${r.data ? ` (${r.data})` : ''}: ${r.fonte}\n  ${r.testo}`))].join('\n\n');

  function vociDi(c) {
    const bonus = c.tipo === C.BONUS;
    const v = [];
    const voce = (label, onClick) => v.push({ label, onClick });
    if (c.stato === 'spento') voce('Avvia', () => scegli(c.id));
    else {
      if (c.inCorso) voce('Ferma', () => fai('ferma', { id: c.id })); else voce('Lancia adesso', () => fai('lancia', { id: c.id }));
      voce('Modifica', () => { scegli(c.id); if (bonus) window.SN_RICORRENTI_BONUS.apriChat(); else modificaAParole(c.id); });
      if (c.annullabile) voce('Annulla l’ultima modifica', () => fai('annullaModifica', { id: c.id }));
      if (c.stato === 'sospeso') voce('Riprendi', () => fai('stato', { id: c.id, stato: 'riprendi' })); else voce('Sospendi', () => fai('stato', { id: c.id, stato: 'sospendi' }));
    }
    voce('Elimina', () => elimina(c));
    return v;
  }
  async function elimina(c) {
    if (c.tipo === C.BONUS && (c.stato !== 'spento' || c.illeggibile || Object.keys(c.profilo).length)) {
      const ok = await window.SN_CONFIRM_UI.confirm({ title: 'Elimina il cerca bonus', text: 'Cancella per sempre anche i dati che mi hai dato e i bonus trovati.', okLabel: 'Elimina' });
      if (!ok) return;
    }
    const r = await fai('stato', { id: c.id, stato: 'elimina' });
    if (r && r.ok) $('eliminati').open = true;
  }

  // ── A sinistra: i compiti ────────────────────────────────────────────────────
  function rigaCompito({ c, su }) {
    const n = el('div', 'ric-compito');
    n.setAttribute('role', 'option');
    n.setAttribute('aria-selected', su ? 'true' : 'false');
    n.tabIndex = su ? 0 : -1;
    n.toggleAttribute('data-spento', c.stato !== 'attivo');
    n.title = costoDetto(c);
    n.append(el('div', 'ric-nome', c.titolo), el('div', `ric-stato${c.inCorso ? ' ric-gira' : ''}`, rigaDiStato(c)));
    n.addEventListener('click', () => scegli(c.id));
    conMenu(n, () => vociDi(c));
    trascinabile(n, c.titolo, () => contesto(c));
    return n;
  }
  $('compiti').addEventListener('keydown', (e) => {
    const passo = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!passo) return;
    e.preventDefault();
    const tutti = stato.compiti;
    const i = tutti.findIndex((c) => c.id === scelto) + passo;
    if (!tutti[i]) return;
    scegli(tutti[i].id);
    $('compiti').children[i].focus();
  });
  function scegli(quale) {
    if (scelto !== quale) { scelto = quale; inModifica = null; history.replaceState(null, '', `#${encodeURIComponent(quale)}`); }
    disegna();
    inVista();
  }
  // Un clic deve far vedere quello che ha aperto: con tanti compiti, o la scheda sotto l'elenco, sarebbe fuori dalla finestra.
  function inVista() {
    $('compiti').querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    const t = $('scheda').querySelector('h2');
    if (!t) return;
    const r = t.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) $('scheda').scrollIntoView({ block: 'start' });
  }

  // ── A destra: il compito scelto ──────────────────────────────────────────────
  function testa(c) {
    const t = el('div', 'ric-testa');
    t.append(el('h2', '', c.titolo));
    if (c.stato !== 'spento') {
      t.append(c.inCorso ? azione('Ferma', 'Ferma questo giro', () => fai('ferma', { id: c.id }), 'sn-btn sn-btn-secondary')
        : azione('Lancia adesso', 'Fai un giro adesso', () => fai('lancia', { id: c.id }), 'sn-btn sn-btn-secondary'));
    }
    conMenu(t, () => vociDi(c));
    trascinabile(t, c.titolo, () => contesto(c));
    return t;
  }
  function statoGrande(c) { return el('p', `ric-nota${c.inCorso ? ' ric-gira' : ''}`, rigaDiStato(c)); }
  // Ogni scelta porta accanto quanto costa al mese (filo_design § GESTIONE DEI MODELLI).
  function cadenze(c) {
    const g = el('div', 'ric-cadenze');
    g.setAttribute('role', 'radiogroup');
    g.setAttribute('aria-label', 'Ogni quanto');
    for (const k of c.cadenze) {
      const l = el('label');
      const r = el('input');
      r.type = 'radio';
      r.name = 'cadenza';
      r.checked = k.id === c.cadenza;
      r.addEventListener('change', () => fai('cadenza', { id: c.id, cadenza: k.id }));
      l.append(r, maiuscola(k.nome), el('small', '', k.costo));
      l.title = c.ultimo ? 'La stima viene dai giri già fatti' : 'La stima viene dal prezzo del modello che usi per i compiti ricorrenti';
      g.append(l);
    }
    return g;
  }
  function modificaAParole(quale) { inModifica = quale; disegna(); }
  function testoDi(c) {
    const box = el('div');
    if (inModifica !== c.id) {
      const p = el('div', 'ric-testo', c.testo);
      p.setAttribute('role', 'button');
      p.tabIndex = 0;
      p.title = 'Cambialo a parole';
      const s = () => { const x = window.getSelection(); return x && !x.isCollapsed; };
      p.addEventListener('click', () => { if (!s()) modificaAParole(c.id); });
      p.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); modificaAParole(c.id); } });
      conMenu(p, () => vociDi(c));
      box.append(p);
      if (appenaCambiato === c.id && c.annullabile) box.append(azione('Annulla la modifica', '', async () => { appenaCambiato = null; await fai('annullaModifica', { id: c.id }); }));
      return box;
    }
    const t = el('textarea');
    t.rows = 2;
    t.placeholder = 'Cosa cambio? «Solo concerti gratis», «guarda anche a Milano»';
    t.setAttribute('aria-label', 'Cosa cambiare del compito');
    box.append(el('div', 'ric-testo', c.testo), t);
    bozza(t, `ricorrenti.modifica.${c.id}`);
    conInvio(t, async (detto) => {
      const r = await fai('scrivi', { id: c.id, detto });
      if (r && r.ok && r.bonus) vaiAiBonus(detto);
      else if (r && r.ok) { inModifica = null; appenaCambiato = c.id; disegna(); }
      return r;
    }, () => { inModifica = null; disegna(); });
    requestAnimationFrame(() => t.focus());
    return box;
  }

  function apriFonte(c, r) {
    chiedi('risultato', { id: c.id, risultato: r.id, mossa: 'aperto' });
    send({ type: MSG.OPEN_URL, url: r.fonte });
  }
  // Titolo, sito e data di un risultato: uguali per una novità e per un bonus.
  function capo(c, r) {
    const a = el('a', 'ric-titolo', r.titolo);
    a.href = r.fonte;
    a.title = r.fonte;
    a.addEventListener('click', (e) => { e.preventDefault(); apriFonte(c, r); });
    return [a, el('div', 'ric-dove', [r.ente, host(r.fonte), r.data, r.letto && `letto ${giornoDetto(r.letto)}`].filter(Boolean).join(' · '))];
  }
  function risultato(c, r, corpo) {
    const n = el('article', 'ric-risultato');
    n.append(...capo(c, r), ...corpo);
    const testo = () => [r.testo, r.cambiato && `Cosa è cambiato: ${r.cambiato}`, C.requisitiDi(r).length ? `Requisiti: ${C.requisitiDi(r).join('; ')}` : '', r.importo && `Importo: ${r.importo}`, r.scadenza && `Scadenza: ${r.scadenza}`, r.fonte].filter(Boolean).join('\n');
    conMenu(n, () => [
      { label: 'Apri', onClick: () => apriFonte(c, r) },
      { label: 'Copia', onClick: () => { try { navigator.clipboard.writeText(`${r.titolo}\n${testo()}`); } catch (_) {} } },
      { label: 'Togli', onClick: async () => { const e = await fai('risultato', { id: c.id, risultato: r.id, mossa: 'togli' }); if (e && e.ok) tolto = { id: c.id, r }; disegna(); } },
    ]);
    trascinabile(n, r.titolo, testo);
    return n;
  }
  let tolto = null;
  const rimetti = (c) => (tolto && tolto.id === c.id
    ? [azione(`Rimetti «${tolto.r.titolo}»`, '', async () => { const r = tolto.r.id; tolto = null; await fai('risultato', { id: c.id, risultato: r, mossa: 'rimetti' }); })] : []);
  function novita(c) {
    const box = el('div', 'ric-risultati');
    box.append(...rimetti(c));
    for (const r of [...c.risultati].reverse()) {
      box.append(risultato(c, r, [...(r.testo ? [el('p', '', r.testo)] : []), ...(r.cambiato ? [el('p', '', `Cosa è cambiato: ${r.cambiato}`)] : []), el('p', 'ric-perche', r.perche)]));
    }
    if (!c.risultati.length) box.append(el('p', 'ric-vuoto', !stato.riflessione ? 'Lancialo quando vuoi: quello che trovo lo leggi qui e nella home.' : c.ultimo ? 'Quando trovo qualcosa di nuovo lo leggi qui e nella home.' : 'Il primo giro parte da solo mentre non usi il computer. Quello che trovo lo leggi qui e nella home.'));
    return box;
  }

  function disegna() {
    if (!stato) return;
    if (!stato.compiti.some((c) => c.id === scelto)) scelto = (stato.compiti.find((c) => c.tipo !== C.BONUS) || stato.compiti[0] || {}).id || '';
    $('spenta').hidden = stato.riflessione;
    aggiorna($('compiti'), stato.compiti.map((c) => ({ c, su: c.id === scelto })), (x) => x.c.id, rigaCompito);
    const el2 = $('eliminati');
    el2.hidden = !stato.eliminati.length;
    aggiorna(el2.querySelector('div'), stato.eliminati, (x) => x.id, (x) => {
      const r = el('div');
      r.append(el('span', '', x.titolo), azione('Rimetti', '', () => fai('stato', { id: x.id, stato: 'rimetti' }).then(() => scegli(x.id))));
      return r;
    });
    const c = stato.compiti.find((x) => x.id === scelto);
    if (!c) { $('scheda').replaceChildren(); return; }
    const pezzi = c.tipo === C.BONUS ? window.SN_RICORRENTI_BONUS.pezzi(c) : [
      { k: 'testa', d: [c.titolo, !!c.inCorso, c.stato, c.annullabile], fai: () => testa(c) },
      { k: 'stato', d: rigaDiStato(c), fai: () => statoGrande(c) },
      { k: 'cadenze', d: [c.cadenza, c.cadenze], fai: () => cadenze(c) },
      { k: 'testo', d: inModifica === c.id ? 'scrive' : [c.testo, c.annullabile, appenaCambiato === c.id], fai: () => testoDi(c) },
      { k: 'risultati', d: [c.risultati, !!c.ultimo, tolto, stato.riflessione], fai: () => novita(c) },
    ];
    aggiorna($('scheda'), pezzi.map((p) => ({ ...p, id: c.id })), (p) => `${p.id}.${p.k}`, (p) => p.fai());
  }

  // ── Le caselle ──────────────────────────────────────────────────────────────
  // Una bozza sta nel browser a ogni lettera: chiudendo la scheda a metà frase la si ritrova.
  function bozza(t, chiave) {
    t.setAttribute('data-si-conserva', '');
    try { t.value = localStorage.getItem(chiave) || ''; } catch (_) {}
    t.addEventListener('input', () => { try { if (t.value) localStorage.setItem(chiave, t.value); else localStorage.removeItem(chiave); } catch (_) {} });
    t._svuota = () => { t.value = ''; try { localStorage.removeItem(chiave); } catch (_) {} };
  }
  // Invio manda, Maiusc+Invio va a capo, Esc chiude. Il testo resta nella casella se non è riuscito.
  function conInvio(t, manda, esci) {
    t.addEventListener('keydown', async (e) => {
      if (e.key === 'Escape' && esci) { e.preventDefault(); esci(); return; }
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || t.readOnly) return;
      e.preventDefault();
      const detto = t.value.trim();
      if (!detto) return;
      t.readOnly = true;
      const nota = el('p', 'ric-nota ric-gira', 'Lo scrivo…');
      t.after(nota);
      const r = await manda(detto).catch(() => null);
      nota.remove();
      t.readOnly = false;
      if (r && r.ok && t._svuota) t._svuota();
    });
  }
  bozza($('detto'), 'ricorrenti.nuovo');
  conInvio($('detto'), async (detto) => {
    const r = await fai('scrivi', { detto });
    if (r && r.ok && r.bonus) vaiAiBonus(detto);
    else if (r && r.ok && r.compito) scegli(r.compito.id);
    return r;
  });
  function vaiAiBonus(detto) { scegli(C.BONUS); window.SN_RICORRENTI_BONUS.apriChat(detto); }

  // ── Rileggere ───────────────────────────────────────────────────────────────
  let giro = 0;
  async function rileggi() {
    const n = ++giro;
    const r = await chiedi('elenco');
    // Una risposta vecchia non copre quella nuova.
    if (n !== giro) return;
    if (!r || !r.ok) { errore((r && r.error) || 'Filo non ha risposto. Ricarica la pagina.'); return; }
    // Arrivati da un collegamento della home: anche lì si vede subito il compito chiesto.
    const chiesto = !stato && !!scelto;
    stato = r;
    // Eliminato, qui o dalla chat: la conversazione aveva dentro i dati appena cancellati.
    if (!r.compiti.some((c) => c.tipo === C.BONUS)) window.SN_RICORRENTI_BONUS.dimentica();
    disegna();
    if (chiesto) inVista();
  }
  // Riflessione, giorno e limite cambiano altrove: tornando sulla pagina si rilegge.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) rileggi(); });
  chrome.runtime.onMessage.addListener((m) => { if (m && (m.type === MSG.COMPITI_RICORRENTI_CAMBIATI || m.type === MSG.DATI_IMPORTATI)) rileggi(); });
  window.addEventListener('hashchange', () => { const h = decodeURIComponent(location.hash.slice(1)); if (h && h !== scelto) scegli(h); });

  window.SN_RICORRENTI_BONUS.init({ el, azione, chiedi, fai, testa, statoGrande, rigaDiStato, cadenze, risultato, capo, rimetti, disegna, giornoDetto, tolto: () => tolto });
  rileggi();
})();
