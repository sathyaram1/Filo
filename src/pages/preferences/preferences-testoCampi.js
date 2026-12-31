// Preferenze → «Il testo che scrivi nei siti» (#2378): durata, conto, cancellazione e l'elenco dei testi tenuti, da
// leggere, copiare e togliere uno per uno (#2378.1). Interruttore e durata li salva preferences.js; i testi il main
// (src/main/services/testoDeiCampi.js). Prove: tests/testo-dei-campi.spec.mjs.
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const R = window.SN_TESTO_CAMPI;
  const $ = (id) => document.getElementById(id);
  const sezione = $('sec-testo-campi');
  if (!sezione || !R) return;
  const conto = $('testoCampiStato');
  const box = $('testoCampiElenco');
  const cancella = $('testoCampiCancella');
  const cifre = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });
  const send = (m) => Promise.resolve(chrome.runtime.sendMessage(m)).catch(() => null);
  // Oltre questa lunghezza il testo della riga si legge aprendola, non nel fumetto.
  const FUMETTO_MAX = 3000;

  (function opzioniGiorni() {
    const sel = $('testoCampiGiorni');
    sel.textContent = '';
    for (const g of R.GIORNI) {
      const o = document.createElement('option');
      o.value = String(g);
      o.textContent = g === 1 ? '1 giorno' : `${g} giorni`;
      sel.appendChild(o);
    }
  })();

  // Le righe tolte restano al loro posto, sbiadite, con «Rimetti», finché la pagina non si riapre.
  let voci = [];
  const tolte = new Map();
  const chiaveDi = (v) => `${v.pagina}\n${JSON.stringify(v.firma)}`;

  function scriviConto(r) {
    const n = Number(r && r.campi) || 0;
    const p = Number(r && r.pagine) || 0;
    conto.textContent = !n ? 'Nessun testo conservato'
      : `${n === 1 ? 'Un campo' : `${cifre(n)} campi`} in ${p === 1 ? 'una pagina' : `${cifre(p)} pagine`}`;
    conto.disabled = !n && !tolte.size;
    cancella.disabled = !n;
    if (conto.disabled) apri(false);
  }

  function apri(si) {
    box.hidden = !si;
    conto.setAttribute('aria-expanded', si ? 'true' : 'false');
    if (si) carica();
  }

  function dove(v) {
    let u = null;
    try { u = new URL(v.pagina); } catch (_) {}
    const pagina = u ? `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}${u.search}` : v.pagina;
    const f = v.firma || {};
    const campo = f.etichetta || f.nome || '';
    const quando = Number.isFinite(v.t) ? new Date(v.t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '–';
    return { pagina, campo, quando };
  }

  function riga(v) {
    const tolta = tolte.has(chiaveDi(v));
    const row = document.createElement('div');
    row.className = `mem-riga tc-riga${tolta ? ' doc-tolta' : ''}`;
    row.dataset.chiave = chiaveDi(v);
    const t = document.createElement('span');
    t.className = 'mem-testo';
    const testo = document.createElement('span');
    testo.className = 'tc-testo';
    testo.textContent = v.valore;
    if (v.valore.length <= FUMETTO_MAX) testo.title = v.valore;
    // Un testo lungo si vede tagliato, coi puntini: il clic lo apre intero.
    testo.addEventListener('click', () => { if (!window.getSelection().toString()) row.classList.toggle('tc-aperta'); });
    t.appendChild(testo);
    const d = dove(v);
    const sotto = document.createElement('span');
    sotto.className = 'doc-dove';
    const link = document.createElement('a');
    link.href = v.pagina;
    link.textContent = d.pagina;
    link.title = 'Apri la pagina: il testo torna nel suo campo';
    link.addEventListener('click', (e) => { e.preventDefault(); apriPagina(v); });
    sotto.append(link, document.createTextNode(`${d.campo ? ` · ${d.campo}` : ''} · ${d.quando}${tolta ? ' · tolto' : ''}`));
    t.appendChild(sotto);
    row.appendChild(t);
    const copia = document.createElement('button');
    copia.type = 'button';
    copia.className = 'mem-via tc-copia';
    copia.textContent = '⧉';
    copia.title = 'Copia';
    copia.setAttribute('aria-label', 'Copia il testo');
    copia.addEventListener('click', () => negliAppunti(v, copia));
    row.appendChild(copia);
    const b = document.createElement('button');
    b.type = 'button';
    if (tolta) {
      b.className = 'doc-rimetti';
      b.textContent = 'Rimetti';
      b.title = 'Torna fra i testi conservati';
      b.addEventListener('click', () => rimetti(v));
    } else {
      b.className = 'mem-via tc-togli';
      b.textContent = '×';
      b.title = 'Togli';
      b.setAttribute('aria-label', 'Togli questo testo');
      b.addEventListener('click', () => togli(v));
    }
    row.appendChild(b);
    return row;
  }

  function disegna() {
    box.textContent = '';
    for (const v of voci) box.appendChild(riga(v));
  }

  let giro = 0;
  async function carica() {
    const mio = ++giro;
    const r = await send({ type: MSG.TESTO_CAMPI_ELENCO });
    if (mio !== giro || !r || !r.ok) return;
    const vive = new Set(r.testi.map(chiaveDi));
    // Le tolte restano visibili al loro posto; una rimessa altrove (lo stesso campo riscritto) torna una riga viva.
    const restano = [...tolte.values()].filter((v) => !vive.has(chiaveDi(v)));
    for (const k of [...tolte.keys()]) if (vive.has(k)) tolte.delete(k);
    voci = [...r.testi, ...restano].sort((a, b) => b.t - a.t);
    scriviConto(r);
    disegna();
  }

  async function aggiorna() {
    if (!box.hidden) return carica();
    const r = await send({ type: MSG.TESTO_CAMPI_STATO });
    if (r && r.ok) scriviConto(r);
  }

  async function togli(v) {
    const r = await send({ type: MSG.TESTO_CAMPI_TOGLI, pagina: v.pagina, firma: v.firma });
    if (!r || !r.ok) return;
    tolte.set(chiaveDi(v), v);
    await carica();
  }

  async function rimetti(v) {
    avviso('');
    const r = await send({ type: MSG.TESTO_CAMPI_RIMETTI, pagina: v.pagina, firma: v.firma, valore: v.valore });
    if (!r || !r.ok) {
      avviso('Non si può rimettere: la voce è spenta o questa pagina non conserva più il testo. Copialo, se ti serve.');
      return;
    }
    if (r.motivo) avviso('Non ci sta più: i testi conservati sono già troppi. Copialo, se ti serve.');
    else tolte.delete(chiaveDi(v));
    await carica();
  }

  function avviso(frase) {
    const hint = $('testoCampiAvviso');
    hint.textContent = frase;
    hint.hidden = !frase;
  }

  async function negliAppunti(v, bottone) {
    try { await navigator.clipboard.writeText(v.valore); } catch (_) { return; }
    if (!bottone || !bottone.isConnected) return;
    bottone.textContent = '✓';
    bottone.title = 'Copiato';
    const torna = () => { bottone.textContent = '⧉'; bottone.title = 'Copia'; };
    if (window.SN_AVVISI && window.SN_AVVISI.conferma) window.SN_AVVISI.conferma(bottone, torna);
    else setTimeout(torna, 1500);
  }

  function apriPagina(v) {
    send({ type: MSG.OPEN_URL, url: v.pagina });
  }

  async function cancellaTutti() {
    const Ui = window.SN_CONFIRM_UI;
    const text = 'Il testo scritto nei campi dei siti e non ancora inviato non ricomparirà più. Quello che hai nelle schede aperte resta dov\'è.';
    const ok = Ui
      ? await Ui.confirm({ title: 'Cancella i testi conservati', text, okLabel: 'Cancella' })
      : window.confirm(text);
    if (!ok) return;
    const r = await send({ type: MSG.TESTO_CAMPI_CANCELLA });
    if (!r || !r.ok) return;
    tolte.clear();
    voci = [];
    disegna();
    scriviConto(r);
  }

  conto.addEventListener('click', () => apri(box.hidden));
  conto.addEventListener('contextmenu', (e) => { if (!conto.disabled) { e.preventDefault(); apri(true); } });
  cancella.addEventListener('click', cancellaTutti);
  // Il testo cambia mentre si scrive nei siti: tornando qui l'elenco è quello di adesso.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) aggiorna(); });

  function vociRiga(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const row = el && el.closest ? el.closest('#testoCampiElenco .tc-riga') : null;
    const v = row ? voci.find((x) => chiaveDi(x) === row.dataset.chiave) : null;
    if (!v) return [];
    const out = [
      { type: 'item', label: 'Copia il testo', onClick: () => negliAppunti(v, row.querySelector('.tc-copia')) },
      { type: 'item', label: 'Apri la pagina', onClick: () => apriPagina(v) },
    ];
    out.push(tolte.has(chiaveDi(v))
      ? { type: 'item', label: 'Rimetti', onClick: () => rimetti(v) }
      : { type: 'item', label: 'Togli', onClick: () => togli(v) });
    return out;
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  if (!window.SN_VOCI_PAGINA.includes(vociRiga)) window.SN_VOCI_PAGINA.push(vociRiga);

  window.SN_PREF_TESTO_CAMPI = { aggiorna };
})();
