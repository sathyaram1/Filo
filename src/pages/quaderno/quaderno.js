// Il quaderno delle memorie (#872): cosa Filo ha capito dell'utente, riga per riga, con la data e il salto al punto del
// filo da cui ogni riga è nata. Qui si corregge, si toglie (la riga resta fra le nascoste) e si rimette.
// I dati li tiene src/shared/filoMemory.js.

(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const Storage = window.SN_STORAGE;
  const $ = (id) => document.getElementById(id);

  // Il titolo di una memoria per argomento è quello che Filo le ha dato (SN_MEMORIE.titolo legge i nomi di prima).
  const NOMI = { PROFILO: 'Chi sei', PREFERENZE: 'Cosa preferisci' };
  const nomeGruppo = (nome) => NOMI[nome] || window.SN_MEMORIE.titolo(nome) || 'Altro';

  function icona(nome, size = 15) {
    const I = window.SN_ICONS;
    return I && typeof I[nome] === 'function' ? I[nome](size) : '';
  }

  const send = (m) => Promise.resolve(chrome.runtime.sendMessage(m)).catch(() => null);

  function quando(iso, { lunga = false, conOra = false } = {}) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    if (lunga) return d.toLocaleString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const g = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const oggi = g(new Date());
    if (g(d) === oggi) return `oggi, ${ora}`;
    if (g(d) === oggi - 864e5) return `ieri, ${ora}`;
    const stessoAnno = d.getFullYear() === new Date().getFullYear();
    const giorno = d.toLocaleDateString('it-IT', stessoAnno ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' });
    return conOra ? `${giorno}, ${ora}` : giorno;
  }

  // ── Stato ────────────────────────────────────────────────────────────────

  let dati = null;
  let inModifica = null; // la chiave della riga che l'utente sta correggendo
  let ultimaNascosta = null;

  const chiave = (it) => {
    if (it.tipo === 'nascosta') return `${it.diario ? 'nd' : 'n'}:${it.id}`;
    if (it.tipo === 'diario') return `d:${it.id}`;
    if (it.tipo === 'proposta') return `p:${it.id}`;
    if (it.tipo === 'sito') return `s:${it.host}`;
    return `m:${it.via.modulo}|${it.via.riga}`;
  };

  // Il diario cresce di una riga al giorno: i giorni oltre questi stanno chiusi, e il quaderno resta corto.
  const GIORNI_APERTI = 14;

  function gruppi(d) {
    const out = [];
    // I ricordi che il controllo automatico non ha potuto giudicare (#4500): non valgono finché qualcuno decide, e stanno in cima.
    if (d.inAttesa && d.inAttesa.length) {
      out.push({ id: 'proposte', titolo: 'Da controllare', righe: d.inAttesa.map((p) => ({ ...p, tipo: 'proposta', fonti: Array.isArray(p.fonti) ? p.fonti : [] })) });
    }
    const posto = (n) => (n === 'PROFILO' ? 0 : n === 'PREFERENZE' ? 1 : 2);
    for (const m of [...(d.moduli || [])].sort((a, b) => posto(a.nome) - posto(b.nome))) {
      if (!m.righe || !m.righe.length) continue;
      out.push({ id: `m:${m.nome}`, titolo: nomeGruppo(m.nome), righe: m.righe.map((r) => ({ ...r, tipo: 'riga' })) });
    }
    if (d.sempreAperte && d.sempreAperte.length) {
      out.push({ id: 'siti', titolo: 'Siti sempre aperti', righe: d.sempreAperte.map((s) => ({ tipo: 'sito', host: s.host, testo: `Tieni sempre aperto ${s.host}`, nata: s.ts, fonti: [] })) });
    }
    // Il diario delle conversazioni (#1563.2): dalla riga più recente, le ore e poi i giorni.
    const D = d.diario || {};
    const giorni = [...(D.giorni || [])].reverse();
    const righe = (l) => l.map((r) => ({ ...r, tipo: 'diario' }));
    const recenti = [...(D.ore || [])].reverse().concat(giorni.slice(0, GIORNI_APERTI));
    if (recenti.length) out.push({ id: 'diario', titolo: 'Diario', lungo: true, righe: righe(recenti) });
    if (giorni.length > GIORNI_APERTI) out.push({ id: 'diario-prima', titolo: 'Giorni più vecchi', lungo: true, chiuso: true, righe: righe(giorni.slice(GIORNI_APERTI)) });
    const nascoste = [...(d.nascoste || []), ...(D.nascoste || []).map((n) => ({ ...n, diario: true }))];
    if (nascoste.length) {
      out.push({ id: 'nascoste', titolo: 'Nascoste', chiuso: true, righe: nascoste.map((n) => ({ ...n, tipo: 'nascosta' })) });
    }
    return out;
  }

  // ── Disegno: le righe che restano sono lo stesso nodo (fuoco, menu, campo aperto non si chiudono) ─────────

  const nodi = new Map();
  const gruppiEl = new Map();
  let ridisegno = false;

  // Spostare nel DOM la riga in correzione le toglie il fuoco: non è l'utente che esce, quindi non salva né chiude, e
  // campo e cursore tornano come erano (#872.5: la seconda riga aperta si richiudeva al salvataggio della prima).
  function disegna() {
    const fuoco = inModifica && nodi.get(inModifica) && nodi.get(inModifica).el.contains(document.activeElement) ? document.activeElement : null;
    const sel = fuoco && typeof fuoco.selectionStart === 'number' ? [fuoco.selectionStart, fuoco.selectionEnd, fuoco.selectionDirection] : null;
    ridisegno = true;
    try { ridisegnaGruppi(); } finally { ridisegno = false; }
    if (fuoco && fuoco.isConnected && document.activeElement !== fuoco) {
      fuoco.focus({ preventScroll: true });
      if (sel) fuoco.setSelectionRange(...sel);
    }
  }

  function ridisegnaGruppi() {
    const box = $('gruppi');
    const gs = gruppi(dati || {});
    $('vuoto').hidden = gs.length > 0;
    const vivi = new Set();
    const gruppiVivi = new Set();
    let prima = null;
    for (const g of gs) {
      gruppiVivi.add(g.id);
      let ge = gruppiEl.get(g.id);
      if (!ge) { ge = creaGruppo(g); gruppiEl.set(g.id, ge); }
      ge.titolo.textContent = g.titolo;
      ge.conto.textContent = String(g.righe.length);
      // Due o tre righe spezzate fra due colonne restano senza titolo sopra.
      ge.el.classList.toggle('qd-lungo', !!g.lungo && g.righe.length > 8);
      if (ge.el.previousElementSibling !== prima || ge.el.parentNode !== box) box.insertBefore(ge.el, prima ? prima.nextSibling : box.firstChild);
      prima = ge.el;
      let dopo = null;
      for (const it of g.righe) {
        const k = chiave(it);
        vivi.add(k);
        let r = nodi.get(k);
        if (!r) { r = { el: document.createElement('div') }; nodi.set(k, r); }
        r.it = it;
        if (inModifica !== k) riempiRiga(r);
        if (r.el.parentNode !== ge.lista || r.el.previousElementSibling !== dopo) ge.lista.insertBefore(r.el, dopo ? dopo.nextSibling : ge.lista.firstChild);
        dopo = r.el;
      }
    }
    // Il campo aperto resta anche se il compattatore ha appena riordinato la sua riga: al salvataggio il main ritrova la
    // riga nuova dalle fonti, e quello che l'utente sta scrivendo non si perde.
    const aperta = inModifica ? nodi.get(inModifica) : null;
    for (const [k, r] of nodi) if (!vivi.has(k) && k !== inModifica) { r.el.remove(); nodi.delete(k); }
    for (const [id, ge] of gruppiEl) {
      if (!gruppiVivi.has(id) && !(aperta && ge.lista.contains(aperta.el))) { ge.el.remove(); gruppiEl.delete(id); }
    }
  }

  function creaGruppo(g) {
    const el = document.createElement('section');
    el.className = 'qd-gruppo';
    el.dataset.gruppo = g.id;
    const h = document.createElement('h2');
    const titolo = document.createElement('span');
    const conto = document.createElement('span');
    conto.className = 'qd-conto';
    h.append(titolo, conto);
    const lista = document.createElement('div');
    lista.className = 'qd-lista';
    if (g.chiuso) {
      // Chiuse finché l'utente non le cerca: le nascoste, che non entrano nelle conversazioni, e i giorni lontani.
      const det = document.createElement('details');
      det.className = 'qd-nascoste';
      const sum = document.createElement('summary');
      sum.append(h);
      h.style.display = 'inline-flex';
      det.append(sum, lista);
      el.append(det);
    } else {
      el.append(h, lista);
    }
    return { el, titolo, conto, lista };
  }

  function tasto(nome, titolo, fn, classe = '') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `qd-tasto ${classe}`.trim();
    b.title = titolo;
    b.setAttribute('aria-label', titolo);
    b.innerHTML = icona(nome);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    return b;
  }

  const siCorregge = (it) => it.tipo === 'riga' || it.tipo === 'diario';
  // Un ricordo da controllare si può correggere prima di salvarlo: solo dal tasto destro, dove la voce dice che lo salva.
  const siSalvaCorretta = (it) => it.tipo === 'proposta' && it.mossa !== 'dimentica';
  const nomeSalva = (it) => (it.mossa === 'dimentica' ? 'Dimentica' : 'Salva');
  const nomeTogli = (it) => (it.tipo === 'diario' ? 'Togli dal diario' : 'Togli dalla memoria');
  const nomeRimetti = (it) => (it.diario ? 'Rimetti nel diario' : 'Rimetti in memoria');

  function riempiRiga(r) {
    if (r.smonta) r.smonta();
    const it = r.it;
    const el = r.el;
    el.className = `qd-riga${it.tipo === 'nascosta' ? ' qd-nascosta' : ''}`;
    el.dataset.chiave = chiave(it);
    el.draggable = it.tipo !== 'proposta';
    el.textContent = '';
    const corpo = document.createElement('div');
    corpo.className = 'qd-corpo';
    const t = document.createElement('span');
    t.className = 'qd-testo';
    t.textContent = it.mossa === 'dimentica' ? `Dimenticare: ${it.testo}` : it.mossa === 'correggi' && it.prima ? `${it.testo} (prima: ${it.prima})` : it.testo;
    if (it.tipo === 'proposta') t.title = 'Il controllo automatico non risponde: lo rifaccio appena posso';
    if (siCorregge(it)) {
      t.title = 'Doppio clic per correggere';
      t.addEventListener('dblclick', () => correggi(r));
    }
    corpo.append(t);
    const meta = document.createElement('div');
    meta.className = 'qd-meta';
    const fonti = Array.isArray(it.fonti) ? it.fonti : [];
    if (fonti.length) {
      const origine = nascita(fonti);
      const a = document.createElement('button');
      a.type = 'button';
      a.className = 'qd-salto';
      a.textContent = quando(origine.ts) || 'nel filo';
      a.title = `Vai alla conversazione da cui è nata (${quando(origine.ts, { lunga: true })})`;
      a.addEventListener('click', () => vai(origine));
      meta.append(a);
      if (fonti.length > 1) {
        const n = document.createElement('span');
        n.textContent = `${fonti.length} punti del filo`;
        n.title = fonti.length > FONTI_IN_MENU ? 'Il tasto destro sulla riga elenca i principali' : 'Il tasto destro sulla riga li elenca tutti';
        meta.append(n);
      }
    } else if (it.nata && it.tipo !== 'sito') {
      const n = document.createElement('span');
      n.textContent = quando(it.nata);
      n.title = quando(it.nata, { lunga: true });
      meta.append(n);
    }
    if (it.corretta) {
      const c = document.createElement('span');
      c.textContent = 'corretta da te';
      c.title = quando(it.corretta, { lunga: true });
      meta.append(c);
    }
    if (it.tipo === 'nascosta' && it.tolta) {
      const c = document.createElement('span');
      c.textContent = `tolta ${quando(it.tolta)}`;
      meta.append(c);
    }
    meta.hidden = !meta.childNodes.length;
    corpo.append(meta);
    const errore = document.createElement('div');
    errore.className = 'qd-errore';
    errore.hidden = true;
    corpo.append(errore);
    r.errore = errore;
    el.append(corpo);
    const tasti = document.createElement('div');
    tasti.className = 'qd-tasti';
    if (siCorregge(it)) {
      tasti.append(tasto('pencil', 'Correggi', () => correggi(r)));
      const via = tasto('close', nomeTogli(it), () => togli(it), 'qd-via');
      // Tolta non è cancellata (#872): il fumetto dice dove resta e cosa la toglie del tutto (#1541).
      via.dataset.tip = it.tipo === 'diario'
        ? 'Togli dal diario\nFilo non ne tiene più conto e resta fra le nascoste. La conversazione da cui viene non cambia.'
        : 'Togli dalla memoria\nResta fra le nascoste, così Filo non la reimpara. Per toglierla del tutto: «Cancella per sempre».';
      tasti.append(via);
    } else if (it.tipo === 'proposta') {
      tasti.append(tasto('check', nomeSalva(it), () => decidi(it, true)));
      tasti.append(tasto('close', 'Lascia stare', () => decidi(it, false), 'qd-via'));
    } else if (it.tipo === 'sito') {
      tasti.append(tasto('close', 'Non tenerlo più aperto', () => togli(it), 'qd-via'));
    } else {
      tasti.append(tasto('undo', nomeRimetti(it), () => rimetti(it)));
      tasti.append(tasto('trash', 'Cancella per sempre', () => perSempre(it), 'qd-via'));
    }
    el.append(tasti);
  }

  // ── Azioni ───────────────────────────────────────────────────────────────

  const alDiario = (id, cosa, altro) => send({ type: MSG.FILO_DIARIO_RIGA, id, cosa, ...altro });
  // Un gesto non riuscito non è una riga sparita: la riga c'è ancora, e si riprova.
  const mancata = (r) => (r && r.ok ? 'Non c\'era più: ecco com\'è adesso' : 'Non ci sono riuscito: riprova.');

  function esito(testo, { rimetti: id = null, diario = false } = {}) {
    const e = $('esito');
    e.textContent = testo;
    if (id) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = 'Rimetti';
      b.addEventListener('click', () => (typeof id === 'function' ? id() : rimetti({ id, diario })));
      e.append(' · ', b);
    }
    e.hidden = false;
    window.SN_AVVISI.aTempo(e, id ? undefined : 4000, () => { e.hidden = true; }, { pulsante: !!id });
  }

  async function decidi(it, tieni) {
    const r = await send({ type: MSG.FILO_MEMORIA_PROPOSTA, id: it.id, tieni });
    const perche = r && r.rifiuto ? r.rifiuto : (it.mossa && it.mossa !== 'scrivi' ? 'quella riga non c\'è più' : 'somiglia a una riga che avevi tolto');
    if (r && r.ok) esito(tieni ? (r.scritta ? (it.mossa === 'dimentica' ? 'Dimenticata.' : 'Salvata in memoria.') : `Non l'ho scritta: ${perche}.`) : 'Non la terrò.', tieni ? {} : { rimetti: () => rimettiCom({ proposta: it.id }) });
    else esito('Non ci sono riuscito: riprova.');
    await carica();
  }

  async function togli(it) {
    // Dal tasto destro su una riga in correzione: quello che c'era nel campo non si salva, si toglie la riga.
    const aperta = inModifica === chiave(it) ? nodi.get(inModifica) : null;
    if (aperta && aperta.chiudi) await aperta.chiudi(false);
    const r = it.tipo === 'diario' ? await alDiario(it.id, 'togli')
      : await send(it.tipo === 'sito' ? { type: MSG.FILO_MEMORY_FORGET, sempreAperta: it.host } : { type: MSG.FILO_MEMORY_FORGET, ...it.via });
    if (it.tipo === 'sito' && r && r.ok && r.tolta) {
      esito(`${it.host} non resta più aperto`, { rimetti: () => rimettiCom({ sempreAperta: it.host, ts: it.nata }) });
    } else tolta(r, it.tipo === 'diario');
    await carica();
  }

  function tolta(r, diario = false) {
    if (r && r.ok && r.tolta) {
      ultimaNascosta = r.id || null;
      esito('Tolta: non entra più nelle conversazioni', { rimetti: r.id || null, diario });
    } else {
      esito(mancata(r));
    }
  }

  async function rimetti(it) {
    const r = it.diario ? await alDiario(it.id, 'rimetti') : await send({ type: MSG.FILO_MEMORY_RESTORE, id: it.id });
    esito(r && r.ok && r.rimessa ? (it.diario ? 'Rimessa nel diario' : 'Rimessa in memoria') : mancata(r));
    if (ultimaNascosta === it.id) ultimaNascosta = null;
    await carica();
  }

  // Una proposta scartata e un sito non più tenuto aperto non passano dalle nascoste: tornano al loro posto (#2556).
  async function rimettiCom(cosa) {
    const r = await send({ type: MSG.FILO_MEMORY_RESTORE, ...cosa });
    esito(r && r.ok && r.rimessa ? 'Rimesso com\'era' : 'Non ci sono riuscito: riprova.');
    await carica();
  }

  async function perSempre(it) {
    const C = window.SN_CONFIRM_UI;
    const ok = C ? await C.confirm({
      title: 'Cancellare per sempre?',
      parti: ['La riga', { citazione: it.testo }, 'sparisce anche dal quaderno, e Filo non la riscrive dalla stessa conversazione.'],
      okLabel: 'Cancella',
    }) : false;
    if (!ok) return;
    const r = it.diario ? await alDiario(it.id, 'per_sempre') : await send({ type: MSG.FILO_MEMORY_FOREVER, id: it.id });
    esito(r && r.ok && r.cancellata ? 'Cancellata per sempre' : mancata(r));
    await carica();
  }

  // Dove una riga è nata: il primo messaggio dell'utente fra le sue fonti, se c'è (la risposta di Filo viene dopo).
  const nascita = (fonti) => fonti.find((f) => f.role === 'user') || fonti[0];
  // Tante fonti (un giorno intero del diario): prima una per conversazione, o quella della sera resterebbe fuori; il posto
  // che avanza va all'ultimo punto, dove la riga è stata ripresa, e poi ai primi.
  const FONTI_IN_MENU = 8;
  function fontiDaElencare(fonti) {
    if (fonti.length <= FONTI_IN_MENU) return fonti;
    const perChat = new Map();
    for (const f of fonti) perChat.set(f.chat, [...(perChat.get(f.chat) || []), f]);
    const punti = [...perChat.values()].map(nascita);
    const scelti = new Set(punti.length > FONTI_IN_MENU ? [...punti.slice(0, FONTI_IN_MENU - 1), punti[punti.length - 1]] : punti);
    for (const f of [fonti[fonti.length - 1], ...fonti]) if (scelti.size < FONTI_IN_MENU) scelti.add(f);
    return fonti.filter((f) => scelti.has(f));
  }
  // Con l'ora: i punti di un giorno del diario hanno tutti la stessa data.
  const nomeFonte = (f) => `${f.role === 'user' ? 'Vai al tuo messaggio' : 'Vai alla risposta di Filo'} · ${quando(f.ts, { conOra: true })}`;

  function vai(fonte) {
    if (!fonte || !fonte.id) return;
    try { chrome.tabs.create({ url: `filo://dashboard/dashboard.html?evento=${encodeURIComponent(fonte.id)}` }); } catch (_) {}
  }

  function illumina(testo) {
    const r = [...nodi.values()].find((x) => x.it && x.it.testo === testo);
    if (!r) return null;
    r.el.classList.remove('qd-viva');
    void r.el.offsetWidth;
    r.el.classList.add('qd-viva');
    return r.el;
  }

  // La correzione si scrive sul posto: Invio, ✓ o uscire dalla riga la salvano (vuota, la toglie); Esc o × lasciano
  // com'era. Un clic dentro la riga non porta via il fuoco dal campo, sennò salverebbe prima di fare quello che chiede.
  function correggi(r) {
    const proposta = siSalvaCorretta(r.it);
    if (!siCorregge(r.it) && !proposta) return;
    if (inModifica === chiave(r.it)) { const c = r.el.querySelector('.qd-campo'); if (c) c.focus(); return; }
    if (inModifica) { const altra = nodi.get(inModifica); if (altra && altra.chiudi) altra.chiudi(true); }
    const k = chiave(r.it);
    inModifica = k;
    const t = r.el.querySelector('.qd-testo');
    const campo = document.createElement('textarea');
    campo.className = 'qd-campo';
    campo.rows = 1;
    campo.value = r.it.testo;
    campo.setAttribute('aria-label', 'Correggi la riga');
    const adatta = () => { campo.style.height = 'auto'; campo.style.height = `${campo.scrollHeight}px`; };
    t.replaceWith(campo);
    r.el.draggable = false;
    const tasti = r.el.querySelector('.qd-tasti');
    tasti.replaceChildren(
      tasto('check', 'Salva la correzione', () => chiudi(true)),
      tasto('close', 'Annulla la correzione', () => chiudi(false)),
    );
    adatta();
    campo.focus();
    campo.setSelectionRange(campo.value.length, campo.value.length);
    let finito = false;
    const tieni = (e) => { if (e.target !== campo) e.preventDefault(); };
    // Il fuoco che va nel menu del tasto destro di Filo non esce dalla riga: le sue voci agiscono sul campo o sulla
    // riga. Dopo, il fuoco non torna da sé, e uscire è il primo clic fuori dalla riga.
    const nostra = (el) => { try { return !!(el && window.SN_FILO_UI && window.SN_FILO_UI.inside(el)); } catch (_) { return false; } };
    const fuori = (e) => {
      const verso = e.relatedTarget;
      // Uscire da un ricordo da controllare non lo salva: lì salvare è anche dire di sì.
      if (!finito && !ridisegno && !(verso && (r.el.contains(verso) || nostra(verso)))) chiudi(!proposta);
    };
    const clicFuori = (e) => {
      if (finito || r.el.contains(document.activeElement)) return;
      const t = e.composedPath()[0];
      if (!r.el.contains(t) && !nostra(t)) chiudi(!proposta);
    };
    const smonta = () => {
      r.el.removeEventListener('mousedown', tieni);
      r.el.removeEventListener('focusout', fuori);
      document.removeEventListener('mousedown', clicFuori, true);
      r.smonta = null;
    };
    const chiudi = async (salva) => {
      if (finito) return;
      finito = true;
      r.chiudi = null;
      const nuovo = campo.value.replace(/\s+/g, ' ').trim();
      if (salva && (proposta ? nuovo : nuovo !== r.it.testo)) {
        const fonti = (Array.isArray(r.it.fonti) ? r.it.fonti : []).map((f) => f && f.id).filter(Boolean);
        const diario = r.it.tipo === 'diario';
        const res = diario ? await alDiario(r.it.id, 'correggi', { testo: nuovo })
          : proposta ? await send({ type: MSG.FILO_MEMORIA_PROPOSTA, id: r.it.id, tieni: true, testo: nuovo })
          : await send({ type: MSG.FILO_MEMORY_EDIT, via: r.it.via, testo: nuovo, fonti });
        if (!res || !res.ok) {
          const errore = res && res.rifiuto && res.error ? String(res.error) : 'Non sono riuscito a salvarla: riprova.';
          if (!campo.isConnected) { smonta(); esito(errore); return; }
          // Resta lei la riga in correzione, anche se intanto si era aperto il campo di un'altra.
          finito = false;
          r.chiudi = chiudi;
          inModifica = k;
          r.errore.textContent = errore;
          r.errore.hidden = false;
          campo.focus();
          return;
        }
        smonta();
        if (inModifica === k) inModifica = null;
        if (proposta) esito(res.scritta ? 'Salvata in memoria.' : `Non l'ho scritta: ${res.rifiuto || 'quella riga non c\'è più'}.`);
        else if ('tolta' in res) tolta(res, diario);
        else esito(res.corretta ? 'Corretta: vale dal prossimo messaggio' : 'Non c\'era più: ecco com\'è adesso');
        await carica();
        if (res.testo) illumina(res.testo);
        return;
      }
      smonta();
      if (inModifica === k) inModifica = null;
      riempiRiga(r);
      disegna();
    };
    r.chiudi = chiudi;
    r.smonta = smonta;
    r.el.addEventListener('mousedown', tieni);
    r.el.addEventListener('focusout', fuori);
    document.addEventListener('mousedown', clicFuori, true);
    campo.addEventListener('input', () => { adatta(); r.errore.hidden = true; });
    campo.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); chiudi(true); }
      else if (e.key === 'Escape') { e.preventDefault(); chiudi(false); }
    });
  }

  // ── Tasto destro: le voci della riga nel menu di Filo ────────────────────

  function rigaDi(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const box = el && el.closest ? el.closest('.qd-riga') : null;
    return box ? nodi.get(box.dataset.chiave) || null : null;
  }

  function vociMenu(target) {
    const r = rigaDi(target);
    if (!r) return [];
    const it = r.it;
    const voci = [];
    if (it.tipo === 'proposta') {
      voci.push({ type: 'item', icon: icona('check', 16), label: nomeSalva(it), onClick: () => { decidi(it, true).catch(() => {}); } });
      if (siSalvaCorretta(it)) voci.push({ type: 'item', icon: icona('pencil', 16), label: 'Correggi e salva', onClick: () => correggi(r) });
      voci.push({ type: 'item', icon: icona('close', 16), label: 'Lascia stare', onClick: () => { decidi(it, false).catch(() => {}); } });
    } else if (siCorregge(it)) {
      voci.push({ type: 'item', icon: icona('pencil', 16), label: 'Correggi', onClick: () => correggi(r) });
      voci.push({ type: 'item', icon: icona('close', 16), label: nomeTogli(it), onClick: () => { togli(it).catch(() => {}); } });
    } else if (it.tipo === 'sito') {
      voci.push({ type: 'item', icon: icona('close', 16), label: 'Non tenerlo più aperto', onClick: () => { togli(it).catch(() => {}); } });
    } else {
      voci.push({ type: 'item', icon: icona('undo', 16), label: nomeRimetti(it), onClick: () => { rimetti(it).catch(() => {}); } });
      voci.push({ type: 'item', icon: icona('trash', 16), label: 'Cancella per sempre', onClick: () => { perSempre(it).catch(() => {}); } });
    }
    const fonti = Array.isArray(it.fonti) ? it.fonti : [];
    for (const f of fontiDaElencare(fonti)) {
      voci.push({ type: 'item', icon: icona('filoLogo', 16), label: fonti.length === 1 ? 'Vai al punto del filo' : nomeFonte(f), onClick: () => vai(f) });
    }
    voci.push({ type: 'item', icon: icona('copy', 16), label: 'Copia il testo', onClick: () => { navigator.clipboard.writeText(it.testo).catch(() => {}); } });
    return voci;
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  if (!window.SN_VOCI_PAGINA.includes(vociMenu)) window.SN_VOCI_PAGINA.push(vociMenu);

  // Una riga si trascina in una chat come il suo testo.
  document.addEventListener('dragstart', (e) => {
    const r = rigaDi(e.target);
    if (!r || !e.dataTransfer) return;
    e.dataTransfer.setData('text/plain', r.it.testo);
    e.dataTransfer.effectAllowed = 'copy';
  });

  // ── Caricamento, e aggiornamenti da fuori (chat, compattatore, un'altra scheda) ─────────

  let giro = 0;
  async function carica() {
    const mio = ++giro;
    const r = await send({ type: MSG.FILO_QUADERNO });
    if (mio !== giro || !r || !r.ok) return;
    dati = r;
    disegna();
    document.body.dataset.pronto = '1';
  }

  let attesa = null;
  const presto = () => { clearTimeout(attesa); attesa = setTimeout(() => { carica().catch(() => {}); }, 120); };

  async function avvia() {
    try {
      const settings = await Storage.getSettings();
      window.SN_PAGE_THEME = settings.theme;
      window.SN_PAGE_BOOTSTRAP.applyTheme(settings.theme);
    } catch (_) {}
    await carica();
    // Dalla riga di un ricordo in chat (#4500): il quaderno si apre lì, anche se è fra le nascoste.
    const el = illumina(new URLSearchParams(location.search).get('riga') || '');
    if (el) {
      const chiuso = el.closest('details');
      if (chiuso) chiuso.open = true;
      el.scrollIntoView({ block: 'center' });
    }
    try {
      chrome.runtime.onMessage.addListener((m) => {
        if (m && (m.type === MSG.FILO_MEMORY_CHANGED || m.type === MSG.FILO_DIARIO_CAMBIATO || m.type === MSG.FILO_CHATS_UPDATED)) presto();
      });
    } catch (_) {}
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') presto(); });
  }

  avvia().catch((e) => console.warn('[Filo] quaderno', e));
})();
