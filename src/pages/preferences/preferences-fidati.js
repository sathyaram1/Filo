// Preferenze → le schede aperte, i mittenti e i siti fidati (#534). Togliere abbassa la fiducia e parte subito;
// aggiungere la alza e vuole «conferma» scritta. Gli aiuti (`$`, `persist`, «Salvato») li passa preferences.js.
(function () {
  'use strict';

  let $ = null;
  let MSG = null;
  let flashSaved = null;
  let persist = null;

  const VIA = { inviati: 'dagli Inviati', chat: 'segnato in chat', preferenze: 'aggiunto qui' };
  const manda = async (msg) => { try { return await chrome.runtime.sendMessage(msg); } catch (_) { return null; } };

  async function carica() {
    const r = await manda({ type: MSG.FIDUCIA_VISTA });
    if (!r || !r.ok) return;
    elenco('fidatiMittenti', 'fidatiMittentiConto', (r.mittenti || []).map((m) => ({ testo: m.indirizzo, via: m.via, togli: { mittente: m.indirizzo } })),
      'Nessun mittente fidato, per ora.');
    elenco('fidatiSiti', 'fidatiSitiConto', (r.siti || []).map((x) => ({ testo: x.sito, via: x.via, togli: { sito: x.sito } })),
      'Nessun sito fidato.');
  }

  function elenco(id, idConto, voci, vuoto) {
    const box = $(id);
    box.textContent = '';
    $(idConto).textContent = voci.length ? `(${voci.length})` : '';
    if (!voci.length) {
      const p = document.createElement('p');
      p.className = 'sn-muted';
      p.textContent = vuoto;
      box.appendChild(p);
      return;
    }
    for (const v of voci) {
      const row = document.createElement('div');
      row.className = 'mem-riga';
      const t = document.createElement('span');
      t.className = 'mem-testo';
      t.textContent = v.testo;
      const via = document.createElement('span');
      via.className = 'fid-via';
      via.textContent = VIA[v.via] || '';
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mem-via';
      b.textContent = '×';
      b.title = 'Togli dai fidati';
      b.setAttribute('aria-label', `Togli dai fidati: ${v.testo}`);
      b.addEventListener('click', () => togli(b, v.togli));
      row.append(t, via, b);
      box.appendChild(row);
    }
  }

  function dillo(testo) {
    $('fidatiHint').textContent = testo;
    flashSaved('fidatiHint');
  }

  async function togli(b, voce) {
    b.disabled = true;
    const r = await manda({ type: MSG.FIDUCIA_TOGLI, ...voce });
    dillo(r && r.ok && r.tolto ? 'Tolto dai fidati' : 'Non c\'era più: ecco com\'è adesso');
    carica();
  }

  function errore(tipo, testo) {
    const el = $(tipo === 'sito' ? 'fidatiSitoErrore' : 'fidatiMittenteErrore');
    el.textContent = testo;
    el.hidden = !testo;
  }

  let inCorso = false;
  async function aggiungi(tipo) {
    if (inCorso) return;
    const input = $(tipo === 'sito' ? 'fidatiSitoNuovo' : 'fidatiMittenteNuovo');
    const scritto = input.value.trim();
    if (!scritto) { errore(tipo, tipo === 'sito' ? 'Scrivi il nome del sito.' : 'Scrivi un indirizzo email.'); return; }
    inCorso = true;
    try {
      const p = await manda({ type: MSG.FIDUCIA_PREPARA, [tipo]: scritto });
      if (!p || !p.ok) { errore(tipo, (p && p.error) || 'Non sono riuscito a leggerlo: riprova.'); return; }
      errore(tipo, '');
      if (p.gia) {
        input.value = '';
        dillo(`${p.voce} era già fra i fidati`);
        return;
      }
      const Ui = window.SN_CONFIRM_UI;
      const ok = Ui ? await Ui.confirmTyped({
        title: tipo === 'sito' ? 'Sito fidato' : 'Mittente fidato',
        text: tipo === 'sito'
          ? `Quello che Filo legge su ${p.voce} non conterà più come scritto da uno sconosciuto.${p.sconsiglio ? `\n\n${p.sconsiglio}` : ''}`
          : `Le mail di ${p.voce} non conteranno più come scritte da uno sconosciuto.`,
        avviso: 'Così Filo si fida di più: si toglie quando vuoi da qui.',
        okLabel: 'Segna come fidato',
      }) : false;
      if (!ok) return;
      const r = await manda({ type: MSG.FIDUCIA_AGGIUNGI, [tipo]: p.voce });
      if (!r || !r.ok) { errore(tipo, (r && r.error) || 'Non sono riuscito a salvarlo: riprova.'); return; }
      input.value = '';
      dillo('Segnato come fidato');
      carica();
    } finally {
      inCorso = false;
    }
  }

  function valoreDelCampo(k) {
    switch (k) {
      case 'schedeAperte.leggere': return $('schedeLeggere').checked;
      default: return undefined;
    }
  }

  function valoreSalvato(s, k) {
    return k === 'schedeAperte.leggere' ? !(s.schedeAperte && s.schedeAperte.leggere === false) : undefined;
  }

  window.SN_PREF_FIDATI = {
    init(deps) { ({ $, MSG, flashSaved, persist } = deps); },
    carica,
    valoreDelCampo,
    valoreSalvato,
    riempi(settings, vuole) {
      if (vuole('schedeAperte.leggere')) $('schedeLeggere').checked = valoreSalvato(settings, 'schedeAperte.leggere');
    },
    ascolta() {
      $('schedeLeggere').addEventListener('change', persist);
      $('fidatiMittenteForm').addEventListener('submit', (e) => { e.preventDefault(); aggiungi('mittente'); });
      $('fidatiSitoForm').addEventListener('submit', (e) => { e.preventDefault(); aggiungi('sito'); });
      $('fidatiMittenteNuovo').addEventListener('input', () => errore('mittente', ''));
      $('fidatiSitoNuovo').addEventListener('input', () => errore('sito', ''));
    },
  };
})();
