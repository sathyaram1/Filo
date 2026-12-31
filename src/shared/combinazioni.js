// Le combinazioni di tasti date alle azioni del tasto destro (#2556): tasti insieme («Ctrl+J») o in sequenza («G I»).
// Funzioni pure e stati, senza DOM: le ascolta src/main/combinazioni.js, le scrive applySettingsUpdate.
// Regole: patterns/il-tasto-destro-e-a-icone.md

(function (global) {
  'use strict';

  // Chi carica solo questo (gli unit, uno strumento) trova l'elenco delle azioni lo stesso.
  const D = () => {
    if (!global.SN_DISPOSIZIONE_ICONE && typeof require === 'function') require('./disposizioneIcone.js');
    return global.SN_DISPOSIZIONE_ICONE;
  };
  const T = () => global.SN_TASTI;

  const PASSI_MASSIMI = 3;
  // Quanto si aspetta il tasto dopo: mentre si sceglie la combinazione, e mentre la si usa.
  const ATTESA_SCELTA_MS = 900;
  const ATTESA_USO_MS = 1200;

  const LETTERA = /^[A-Z0-9]$/;
  const haOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ── Le azioni ───────────────────────────────────────────────────────────────────────────────────────────────────────
  // Una combinazione è di un verbo dell'elenco (vale su qualunque elemento lo offra) o di un'icona della barra (`@id`).
  const chiave = ({ id = '', verbo = '' } = {}) => (D().noto(id) ? `@${id}` : haOwn(D().VERBI, verbo) ? verbo : '');
  const valida = (azione) => typeof azione === 'string'
    && (azione.startsWith('@') ? D().noto(azione.slice(1)) : haOwn(D().VERBI, azione));
  // Due verbi con lo stesso nome breve («Annulla») si distinguono con quello che fanno.
  const DISTINTI = { undo: 'l\'ultima azione', cancel: 'un compito in corso' };
  function nome(azione) {
    if (!valida(azione)) return String(azione || '');
    const verbi = D().VERBI;
    const omonimi = (n, meno) => Object.keys(verbi).some((k) => k !== meno && verbi[k].nome === n);
    if (azione.startsWith('@')) {
      const n = D().nome(azione.slice(1));
      return omonimi(n, '') ? `${n} (barra laterale)` : n;
    }
    const v = verbi[azione];
    return omonimi(v.nome, azione) ? `${v.nome} (${DISTINTI[azione] || v.verbo})` : v.nome;
  }
  // L'azione detta a parole nella chat («Traduci», «traduzione» no): il nome, l'id o il verbo; '' se non è una sola.
  function risolvi(detta) {
    const t = String(detta == null ? '' : detta).trim();
    if (valida(t)) return t;
    const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[«»"'’.…]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
    const q = norm(t);
    if (!q) return '';
    const verbi = Object.keys(D().VERBI);
    const icone = Object.keys(D().ICONE).map((id) => `@${id}`);
    for (const [tutte, di] of [[verbi, nome], [icone, nome], [verbi, (k) => D().VERBI[k].nome], [icone, (k) => D().nome(k.slice(1))], [verbi, (k) => D().VERBI[k].verbo]]) {
      const uguali = tutte.filter((k) => norm(di(k)) === q);
      if (uguali.length === 1) return uguali[0];
      if (uguali.length) return '';
    }
    const v = D().verboDellEtichetta(t);
    return v && !v.oggetto ? v.verbo : '';
  }

  // ── Il valore ───────────────────────────────────────────────────────────────────────────────────────────────────────
  // I passi di un valore salvato, o null se non si legge. Un passo è una lettera o una cifra da sola, o una combinazione.
  function passi(valore) {
    const parti = String(valore == null ? '' : valore).trim().split(/\s+/).filter(Boolean);
    if (!parti.length || parti.length > PASSI_MASSIMI) return null;
    const out = parti.map((p) => {
      if (LETTERA.test(p)) return p;
      const s = T().pressioneScritta(p);
      const regge = s && T().tastoRiconosciuto(p) && (s.ctrlKey || s.metaKey || s.altKey || T().tastoFunzione(s));
      return regge ? T().canonica(p) : '';
    });
    return out.every(Boolean) && !(out.length === 1 && LETTERA.test(out[0])) ? out : null;
  }
  const nomePasso = (p, esplicita) => (LETTERA.test(p) ? p : T().etichettaFilo(p, esplicita));
  const nomePassi = (lista, esplicita) => lista.map((p) => nomePasso(p, esplicita)).join(' poi ');
  function etichetta(valore, esplicita) {
    const p = passi(valore);
    return p ? nomePassi(p, esplicita) : String(valore || '');
  }

  // Quelle che valgono: { id, nome, valore, passi, etichetta }, in ordine di nome.
  function lista(mappa, esplicita) {
    return Object.entries(mappa && typeof mappa === 'object' ? mappa : {})
      .map(([id, valore]) => ({ id, valore, passi: valida(id) && typeof valore === 'string' ? passi(valore) : null }))
      .filter((c) => c.passi)
      .map((c) => ({ ...c, valore: c.passi.join(' '), nome: nome(c.id), etichetta: nomePassi(c.passi, esplicita) }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  }
  // Per chi sceglie un'altra scorciatoia di Filo: i tasti da cui parte una combinazione, e chi la usa.
  const presi = (mappa) => lista(mappa).filter((c) => !LETTERA.test(c.passi[0]))
    .map((c) => [c.passi[0], `${c.passi.length > 1 ? 'comincia la combinazione di' : 'fa'} «${c.nome}» dal tasto destro`]);

  const prefisso = (a, b) => a.length <= b.length && a.every((p, i) => p === b[i]);

  // Perché `valore` non può diventare la combinazione di `id`, o null. `mappa`: le altre combinazioni. `aMeta`: i tasti
  // premuti finora, che un tasto dopo può ancora salvare: solo quello che nessun seguito renderebbe valido (#2556.1).
  function rifiuto(id, valore, mappa = {}, esplicita = undefined, { aMeta = false } = {}) {
    if (!valida(id)) return { tipo: 'azione', nome: String(id || '') };
    const parti = String(valore == null ? '' : valore).trim().split(/\s+/).filter(Boolean);
    if (!parti.length) return null;
    if (parti.length > PASSI_MASSIMI) return { tipo: 'lunga' };
    if (parti.length === 1 && LETTERA.test(parti[0])) return aMeta ? null : { tipo: 'unaLettera', nome: parti[0] };
    for (const p of parti) {
      const r = LETTERA.test(p) ? null : T().rifiutoScorciatoiaFilo('', p, esplicita);
      if (r) return r;
    }
    const miei = passi(valore);
    if (!miei) return { tipo: 'tasto', nome: String(valore).slice(0, 20) };
    for (const c of lista(mappa, esplicita)) {
      if (c.id === id) continue;
      if (!prefisso(c.passi, miei) && (aMeta || !prefisso(miei, c.passi))) continue;
      return { tipo: c.passi.length === miei.length ? 'combinazione' : 'prefisso', nome: nomePassi(miei, esplicita), azione: c.nome, altra: c.etichetta };
    }
    return null;
  }

  function testoRifiuto(r, esplicita) {
    if (!r) return '';
    const ctrl = T().etichetta('Ctrl', esplicita);
    switch (r.tipo) {
      case 'azione': return `Non conosco l'azione «${r.nome}» del tasto destro.`;
      case 'lunga': return `Una sequenza ha al massimo ${PASSI_MASSIMI} tasti.`;
      case 'unaLettera': return `«${r.nome}» da sola partirebbe per sbaglio: premi due tasti di seguito, o tieni premuto anche ${ctrl} o Alt.`;
      case 'senzaModificatore': return `Tieni premuto anche ${ctrl} o Alt, oppure premi due lettere di seguito.`;
      case 'combinazione': return `${r.nome} è già la combinazione di «${r.azione}»: scegline un'altra.`;
      case 'prefisso': return `${r.nome} si confonde con ${r.altra}, la combinazione di «${r.azione}»: scegline un'altra.`;
      default: return T().testoRifiutoFilo(r, esplicita);
    }
  }

  // Una richiesta su più azioni (id → valore, '' per togliere), come applicaScorciatoieFilo: entrano insieme quelle che
  // non urtano niente, una rifiutata tiene la sua. Torna { valori: da salvare, rifiutate: [[id, rifiuto]] }.
  function daScrivere(richiesto, attuali = {}, esplicita = undefined) {
    const ora = Object.fromEntries(lista(attuali).map((c) => [c.id, c.valore]));
    const voluto = {};
    const no = {};
    for (const [id, v] of Object.entries(richiesto && typeof richiesto === 'object' ? richiesto : {})) {
      const testo = String(v == null ? '' : v).trim();
      const p = passi(testo);
      voluto[id] = p ? p.join(' ') : testo;
    }
    let dentro = Object.keys(voluto);
    for (;;) {
      const dopo = { ...ora, ...Object.fromEntries(dentro.map((id) => [id, voluto[id]])) };
      const fuori = dentro.filter((id) => voluto[id] !== ora[id] && (no[id] = rifiuto(id, voluto[id], dopo, esplicita)));
      if (!fuori.length) break;
      dentro = dentro.filter((id) => !fuori.includes(id));
    }
    return {
      valori: Object.fromEntries(dentro.map((id) => [id, voluto[id]])),
      rifiutate: Object.keys(voluto).filter((id) => !dentro.includes(id)).map((id) => [id, no[id]]),
    };
  }

  // ── Scegliere: i tasti premuti, o detti a parole ────────────────────────────────────────────────────────────────────
  // Un tasto premuto (evento del DOM) come passo: { passo }, { attesa } coi soli modificatori, { rifiuto }.
  function passoDaEvento(ev, esplicita) {
    const conModificatore = ev.ctrlKey || ev.metaKey || ev.altKey;
    const t = conModificatore || ev.shiftKey ? '' : String(T().tastoDaPressione(ev) || '').toUpperCase();
    if (LETTERA.test(t)) return { passo: t };
    const r = T().scorciatoiaDaEvento(ev, esplicita);
    if (!r || r.attesa) return { attesa: true };
    if (r.rifiuto) return r;
    return conModificatore || T().tastoFunzione(ev) ? { passo: r.accel } : { rifiuto: { tipo: 'senzaModificatore' } };
  }

  // Chi sceglie preme: dopo un tasto coi modificatori si aspetta un attimo se ne arriva un altro; una lettera da sola
  // aspetta la seconda. `cambia(testo)`: quello premuto finora. `fine(valore)`: la scelta. `rifiuta(r)`: si ricomincia.
  // `id` e `mappa()`: di chi è la combinazione e le altre, per dire subito quella già presa.
  function registratore({ id, mappa, cambia, fine, rifiuta, esplicita, attesaMs = ATTESA_SCELTA_MS } = {}) {
    let premuti = [];
    let timer = null;
    const azzera = () => { clearTimeout(timer); timer = null; premuti = []; };
    const chiudi = () => { const v = premuti.join(' '); azzera(); fine(v); };
    return {
      tasto(ev) {
        if (!ev || ev.repeat) return;
        const p = passoDaEvento(ev, esplicita);
        if (p.attesa) return;
        clearTimeout(timer);
        if (p.rifiuto) { azzera(); rifiuta(p.rifiuto); return; }
        premuti.push(p.passo);
        const no = rifiuto(id, premuti.join(' '), mappa(), esplicita, { aMeta: true });
        if (no) { azzera(); rifiuta(no); return; }
        cambia(`${nomePassi(premuti, esplicita)} …`);
        if (premuti.length >= PASSI_MASSIMI) { chiudi(); return; }
        if (premuti.length > 1 || !LETTERA.test(premuti[0])) timer = setTimeout(chiudi, attesaMs);
      },
      // Chi smette di ascoltare prende quello che c'è già scritto: non si aspetta l'attimo per il tasto dopo.
      prendi: () => { const v = premuti.join(' '); azzera(); return v; },
      ferma: azzera,
    };
  }

  // «Ctrl+J», «G poi I», «ctrl k, c» → { valore } o { rifiuto }.
  function daScritta(scritta, esplicita) {
    const testo = String(scritta == null ? '' : scritta).trim();
    if (!testo) return null;
    const frecce = { su: '↑', giu: '↓', 'giù': '↓', sinistra: '←', destra: '→' };
    const parti = testo.slice(0, 200)
      .replace(/freccia\s+(su|giù|giu|sinistra|destra)/gi, (_m, v) => frecce[v.toLowerCase()])
      .replace(/barra\s+spaziatrice/gi, 'Spazio')
      .replace(/\s*\+\s*(?=\S)/g, '+')
      .split(/\s*[,;>]\s*|\s+(?:e\s+)?poi\s+|\s+/i).filter(Boolean);
    const out = [];
    for (let i = 0; i < parti.length; i++) {
      let p = parti[i];
      // «Ctrl J» scritto senza il più.
      while (i + 1 < parti.length && p.split('+').every((m) => T().tipoModificatore(m))) p = `${p}+${parti[++i]}`;
      if (/^[a-z0-9]$/i.test(p)) { out.push(p.toUpperCase()); continue; }
      const r = T().scorciatoiaDaScritta(p, esplicita);
      if (!r || r.rifiuto) return { rifiuto: (r && r.rifiuto) || { tipo: 'tasto', nome: p.slice(0, 20) } };
      out.push(r.accel);
    }
    return { valore: out.join(' ') };
  }

  // ── Usare: i tasti premuti a menu chiuso ────────────────────────────────────────────────────────────────────────────
  const MOD = ['control', 'ctrl', 'alt', 'shift', 'meta'];
  const nudo = (ev) => !MOD.some((m) => ev[m] || ev[`${m}Key`]);
  const SOLO = new Set(['Control', 'Alt', 'AltGraph', 'Shift', 'Meta', 'OS', 'Super', 'Hyper', 'Fn', 'CapsLock']);
  const eIlPasso = (ev, p, esplicita) => (LETTERA.test(p)
    ? nudo(ev) && String(T().tastoDaPressione(ev) || '').toUpperCase() === p
    : T().combaciaFilo(ev, p, esplicita));

  // Una per vista. `tasto(ev, { voci, nelCampo })` → { prendi, azione, attesa, rimetti }: `prendi` il tasto non arriva
  // alla pagina, `azione` da eseguire, `attesa` manca un altro tasto, `rimetti` i tasti da ridare alla pagina, che li
  // aveva persi per una sequenza mai finita.
  function ascolto({ esplicita } = {}) {
    let tenuti = [];
    let passiFatti = 0;
    let candidate = [];
    // Solo una sequenza di lettere torna alla pagina: una combinazione coi modificatori è di Filo comunque.
    const lascia = () => { const r = tenuti.every(nudo) ? tenuti : []; tenuti = []; passiFatti = 0; candidate = []; return r; };
    function tasto(ev, { voci = [], nelCampo = true } = {}) {
      if (SOLO.has(String(ev.key || ''))) return { prendi: false };
      // Tenuto premuto non riparte; quello già preso non arriva nemmeno alla pagina.
      if (ev.isAutoRepeat) {
        const preso = passiFatti > 0 || voci.some((c) => !LETTERA.test(c.passi[0]) && c.passi.length === 1 && eIlPasso(ev, c.passi[0], esplicita));
        return { prendi: preso };
      }
      const buone = (passiFatti ? candidate : voci).filter((c) => !(nelCampo && LETTERA.test(c.passi[0])))
        .filter((c) => c.passi[passiFatti] && eIlPasso(ev, c.passi[passiFatti], esplicita));
      if (!buone.length) {
        if (!passiFatti) return { prendi: false };
        const rimetti = lascia();
        const daCapo = tasto(ev, { voci, nelCampo });
        if (daCapo.prendi) return { ...daCapo, rimetti };
        // Rimessi prima di lui: la pagina li riceve nell'ordine in cui sono stati premuti.
        return rimetti.length && nudo(ev) ? { prendi: true, rimetti: [...rimetti, ev] } : { prendi: false, rimetti };
      }
      const finita = buone.find((c) => c.passi.length === passiFatti + 1);
      if (finita) { lascia(); return { prendi: true, azione: finita.id }; }
      tenuti.push(ev);
      passiFatti += 1;
      candidate = buone;
      return { prendi: true, attesa: true };
    }
    return { tasto, scaduta: lascia, inAttesa: () => passiFatti > 0 };
  }

  global.SN_COMBINAZIONI = {
    PASSI_MASSIMI, ATTESA_SCELTA_MS, ATTESA_USO_MS, chiave, valida, nome, risolvi, passi, etichetta, lista, presi, rifiuto, testoRifiuto,
    daScrivere, passoDaEvento, registratore, daScritta, ascolto,
    inLettere: (c) => LETTERA.test(c.passi[0]),
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
