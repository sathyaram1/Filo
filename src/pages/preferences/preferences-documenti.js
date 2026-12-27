// Preferenze → «Documenti Word e LibreOffice» (#3494): ciò che resta sul computer dopo averli aperti (modifiche, dati dei
// moduli, firme) e le proposte rifiutate, da togliere e rimettere voce per voce (le tiene il main,
// src/main/services/documentiAperti.js), e gli interruttori, che salva preferences.js (`$`, `persist`).
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const conto = document.getElementById('documentiWordStato');
  const box = document.getElementById('documentiWordElenco');
  if (!conto || !box) return;
  const send = (m) => Promise.resolve(chrome.runtime.sendMessage(m)).catch(() => null);
  const PROPOSTE = { compila: 'Compila i campi coi tuoi dati', firma: 'Firma qui', manda: 'Manda la copia' };

  // Le righe tolte restano al loro posto, sbiadite, con «Rimetti», finché la pagina non si riapre.
  let righe = [];
  let no = [];

  function daStato(r) {
    const out = [];
    for (const f of r.documenti) {
      out.push({ cosa: 'documento', id: f.id, testo: f.nome, sotto: `${f.percorso}${f.modificato ? ' · con le tue modifiche' : ''}${f.aperto ? ' · aperto adesso' : ''}`, url: f.url, fermo: f.aperto });
    }
    for (const d of r.dati) out.push({ cosa: 'dato', id: d.chiave, testo: d.valore, sotto: `Dato dei moduli · ${d.nome}`, voce: d });
    for (const f of r.firme) out.push({ cosa: 'firma', id: f.id, png: f.png, testo: '', sotto: 'Firma', voce: f });
    for (const p of no) out.push({ cosa: 'proposta', id: p, testo: PROPOSTE[p] || p, sotto: 'Proposta che non vuoi più' });
    return out;
  }
  const chiave = (v) => `${v.cosa}:${v.id}`;

  function scriviConto() {
    const n = righe.filter((v) => !v.tolta).length;
    conto.textContent = !n ? 'Niente conservato' : n === 1 ? 'Una cosa conservata' : `${n.toLocaleString('it-IT', { useGrouping: true })} cose conservate`;
    conto.disabled = !righe.length;
    if (conto.disabled) apri(false);
  }
  function apri(si) {
    box.hidden = !si;
    conto.setAttribute('aria-expanded', si ? 'true' : 'false');
  }

  function riga(v) {
    const row = document.createElement('div');
    row.className = `mem-riga tc-riga${v.tolta ? ' doc-tolta' : ''}`;
    row.dataset.chiave = chiave(v);
    const t = document.createElement('span');
    t.className = 'mem-testo';
    if (v.png) { const im = document.createElement('img'); im.src = v.png; im.alt = 'La tua firma'; im.className = 'dw-firma'; t.append(im); }
    else if (v.url && !v.tolta) {
      const a = document.createElement('a');
      a.href = v.url;
      a.textContent = v.testo;
      a.title = 'Apri il documento';
      a.addEventListener('click', (e) => { e.preventDefault(); send({ type: MSG.OPEN_URL, url: v.url }); });
      t.append(a);
    } else { const s = document.createElement('span'); s.textContent = v.testo; t.append(s); }
    const sotto = document.createElement('span');
    sotto.className = 'doc-dove';
    sotto.textContent = `${v.sotto}${v.tolta ? ' · tolto' : ''}`;
    t.append(sotto);
    row.append(t);
    if (v.fermo) return row;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = v.tolta ? 'doc-rimetti' : 'mem-via tc-togli';
    b.textContent = v.tolta ? 'Rimetti' : '×';
    b.title = v.tolta ? 'Torna com\'era' : v.cosa === 'documento' ? 'Togli: il file resta dov\'è' : 'Togli';
    if (!v.tolta) b.setAttribute('aria-label', `Togli ${v.testo || 'la firma'}`);
    b.addEventListener('click', () => cambia(v));
    row.append(b);
    return row;
  }
  const disegna = () => box.replaceChildren(...righe.map(riga));

  let giro = 0;
  async function carica(msg = {}) {
    const mio = ++giro;
    const r = await send({ type: MSG.DOCUMENTI_APERTI_STATO, ...msg });
    if (mio !== giro || !r || !r.ok) return;
    const nuove = daStato(r);
    const vive = new Set(nuove.map(chiave));
    righe.forEach((v, i) => { if (v.tolta && !vive.has(chiave(v))) nuove.splice(Math.min(i, nuove.length), 0, v); });
    righe = nuove;
    scriviConto();
    disegna();
  }

  async function cambia(v) {
    const rimetti = !!v.tolta;
    v.tolta = !rimetti;
    if (v.cosa === 'proposta') {
      no = rimetti ? [...no, v.id] : no.filter((p) => p !== v.id);
      await window.SN_STORAGE.updateSettings({ documenti: { proposteNo: no } });
      return carica();
    }
    return carica({ cosa: v.cosa, id: v.id, rimetti: rimetti ? (v.voce || true) : undefined });
  }

  function aggiorna(settings) {
    if (settings) no = [...((settings.documenti && settings.documenti.proposteNo) || [])];
    carica();
  }
  conto.addEventListener('click', () => { apri(box.hidden); carica(); });
  // Il tasto destro fa le stesse cose della riga, coi loro nomi.
  function vociRiga(target) {
    const el = target && target.nodeType === 1 ? target : (target && target.parentElement) || null;
    const row = el && el.closest ? el.closest('#documentiWordElenco .tc-riga') : null;
    const v = row ? righe.find((x) => chiave(x) === row.dataset.chiave) : null;
    if (!v) return [];
    const out = [];
    if (v.url && !v.tolta) out.push({ type: 'item', label: 'Apri il documento', onClick: () => send({ type: MSG.OPEN_URL, url: v.url }) });
    if (!v.fermo) out.push({ type: 'item', label: v.tolta ? 'Rimetti' : 'Togli', onClick: () => cambia(v) });
    return out;
  }
  window.SN_VOCI_PAGINA = Array.isArray(window.SN_VOCI_PAGINA) ? window.SN_VOCI_PAGINA : [];
  window.SN_VOCI_PAGINA.push(vociRiga);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) carica(); });

  let $ = null;
  let persist = null;

  function valoreDelCampo(k) {
    switch (k) {
      case 'documenti.apriQui': return $('documentiApriQui').checked;
      case 'documenti.apriScaricati': return $('documentiApriScaricati').checked;
      case 'documenti.ricordaDati': return $('documentiRicordaDati').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    switch (k) {
      case 'documenti.apriQui': return !(s.documenti && s.documenti.apriQui === false);
      case 'documenti.apriScaricati': return !(s.documenti && s.documenti.apriScaricati === false);
      case 'documenti.ricordaDati': return !(s.documenti && s.documenti.ricordaDati === false);
      default: return undefined;
    }
  }

  function riempi(settings, vuole) {
    if (vuole('documenti.apriQui')) $('documentiApriQui').checked = valoreSalvato(settings, 'documenti.apriQui');
    if (vuole('documenti.apriScaricati')) $('documentiApriScaricati').checked = valoreSalvato(settings, 'documenti.apriScaricati');
    if (vuole('documenti.ricordaDati')) $('documentiRicordaDati').checked = valoreSalvato(settings, 'documenti.ricordaDati');
    $('documentiApriScaricati').disabled = !$('documentiApriQui').checked;
    aggiorna(settings);
  }

  function ascolta() {
    for (const id of ['documentiApriQui', 'documentiApriScaricati', 'documentiRicordaDati']) {
      $(id).addEventListener('change', () => { $('documentiApriScaricati').disabled = !$('documentiApriQui').checked; persist(); });
    }
  }

  window.SN_PREF_DOCUMENTI = {
    init(deps) { ({ $, persist } = deps); },
    valoreDelCampo, valoreSalvato, riempi, ascolta,
  };
})();
