// La sezione delle altre applicazioni sotto il suo interruttore: a che punto è il componente (#779) e cosa può fare Filo in
// ogni applicazione (#1007). Non decide niente: la regola del confine sta in src/shared/appPermesse.js, il resto nel main.
// Al caricamento registra e basta: il DOM lo tocca init().
(function (global) {
  'use strict';

  let MSG = null;
  let $ = null;
  let ultimo = null;

  // ── Il confine per applicazione (#1007): le scelte salvate più le applicazioni aperte adesso, ognuna con la sua tendina.
  let impostazioni = null;
  let aperte = [];
  // Una riga rimessa a «chiede» qui resta in vista finché la pagina è aperta: sparire sotto il puntatore sarebbe un salto.
  const toccate = new Set();
  let disegnate = '';

  function righe() {
    const P = global.SN_APP_PERMESSE;
    const out = [];
    const viste = [];
    const metti = (nome) => {
      const k = P.chiave(nome);
      if (!k || viste.some((v) => P.nomina(v, k))) return;
      viste.push(k);
      out.push({ nome, stato: P.statoDi(impostazioni, nome) });
    };
    for (const s of P.scelte(impostazioni)) metti(s.nome);
    for (const n of toccate) metti(n);
    for (const n of aperte) metti(n);
    return out.sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
  }

  function disegnaApplicazioni({ forza = false } = {}) {
    const box = $ && $('altreAppElenco');
    if (!box || !impostazioni || !global.SN_APP_PERMESSE) return;
    const P = global.SN_APP_PERMESSE;
    const elenco = righe();
    box.hidden = !$('altreAppEnabled').checked || !elenco.length;
    const firma = JSON.stringify(elenco);
    // Una lista cambia sotto gli occhi solo quando cambia il dato, e le righe che restano sono gli stessi nodi.
    if (!forza && firma === disegnate) return;
    disegnate = firma;
    const vive = new Set(elenco.map((r) => r.nome));
    for (const [nome, n] of nodi) if (!vive.has(nome)) { n.riga.remove(); nodi.delete(nome); }
    for (const r of elenco) {
      const n = nodi.get(r.nome) || nuovaRiga(r.nome, P);
      // La tendina che l'utente ha in mano non cambia sotto di lui.
      if (!n.riga.contains(document.activeElement) && n.sel.value !== r.stato) n.sel.value = r.stato;
      n.riga.classList.toggle('aa-mai', r.stato === 'mai');
      box.appendChild(n.riga);
    }
  }
  const nodi = new Map();
  function nuovaRiga(nome, P) {
    const riga = document.createElement('div');
    riga.className = 'mem-riga';
    const t = document.createElement('span');
    t.className = 'mem-testo';
    t.textContent = nome;
    riga.appendChild(t);
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', `Cosa può fare Filo in ${nome}`);
    for (const s of ['usa', 'guarda', 'mai', 'chiede']) {
      const o = document.createElement('option');
      o.value = s;
      o.textContent = P.ETICHETTE[s];
      sel.appendChild(o);
    }
    sel.addEventListener('change', async () => {
      toccate.add(nome);
      riga.classList.toggle('aa-mai', sel.value === 'mai');
      const pezzo = P.partialDi([{ nome, stato: sel.value }], impostazioni);
      impostazioni = { ...impostazioni, altreApp: { ...(impostazioni.altreApp || {}), applicazioni: { ...((impostazioni.altreApp || {}).applicazioni || {}), ...pezzo.altreApp.applicazioni } } };
      disegnate = JSON.stringify(righe());
      try { await chrome.runtime.sendMessage({ type: MSG.UPDATE_SETTINGS, settings: pezzo }); } catch (_) {}
    });
    riga.appendChild(sel);
    // Una riga per applicazione: il ritorno è di quella sola, e la partenza è chiedere.
    global.SN_MENU_IMPOSTAZIONI.segna(riga, `altreApp.applicazioni.${nome}`, () => {
      if (sel.value === 'chiede') return;
      sel.value = 'chiede';
      sel.dispatchEvent(new Event('change'));
    }, `Cosa può fare Filo in ${nome}`);
    const n = { riga, sel };
    nodi.set(nome, n);
    return n;
  }

  async function caricaAperte() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.ALTRE_APP_APERTE }); } catch (_) { r = null; }
    aperte = r && r.ok && Array.isArray(r.aperte) ? r.aperte.filter((n) => typeof n === 'string' && n.trim()) : [];
    disegnaApplicazioni();
  }

  /** Le impostazioni di adesso, al caricamento e a ogni cambio arrivato da altrove (la chat, il primo OK). */
  function applicazioni(settings) {
    impostazioni = settings || {};
    disegnaApplicazioni();
  }

  const mb = (b) => (Number(b) / 1048576).toLocaleString('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: true });
  const senzaNumeri = { verifica: 'Controllo l\'impronta del file scaricato…', estrae: 'Installo il componente…', prova: 'Controllo che il componente parta…' };

  function bottone(el, testo, visibile) {
    el.hidden = !visibile;
    if (testo) el.textContent = testo;
  }

  function disegnaPermessi(box, permessi) {
    box.textContent = '';
    for (const p of Array.isArray(permessi) ? permessi : []) {
      const riga = document.createElement('div');
      riga.className = 'aa-permesso';
      const t = document.createElement('span');
      t.textContent = p.frase || `Manca il permesso «${p.nome}».`;
      riga.appendChild(t);
      if (p.apribile) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'sn-btn sn-btn-secondary';
        b.textContent = 'Apri le impostazioni del sistema';
        b.addEventListener('click', async () => {
          b.disabled = true;
          try { await chrome.runtime.sendMessage({ type: MSG.ALTRE_APP_PERMESSO, permesso: p.id }); } catch (_) {}
          b.disabled = false;
        });
        riga.appendChild(b);
      }
      box.appendChild(riga);
    }
  }

  function disegna(s) {
    if (!$ || !s) return;
    ultimo = s;
    // Finché nessuna azione di Filo usa il componente, la sezione resta nascosta (#779).
    if (typeof s.offerta === 'boolean' && $('sec-altre-app')) $('sec-altre-app').hidden = !s.offerta;
    const box = $('altreAppStato');
    const frase = $('altreAppFrase');
    const numeri = $('altreAppNumeri');
    const barra = $('altreAppBarra');
    const riempi = barra.firstElementChild;
    const acceso = $('altreAppEnabled').checked;
    // Da spenta non resta niente da mostrare: il componente si toglie con lei.
    box.hidden = !(acceso || s.attiva) || s.fase === 'assente';
    box.classList.toggle('aa-errore', s.fase === 'errore');
    numeri.textContent = '';
    barra.hidden = true;
    barra.classList.remove('aa-senza-numeri');
    barra.removeAttribute('aria-valuenow');
    disegnaPermessi($('altreAppPermessi'), s.fase === 'pronto' ? s.permessi : []);
    bottone($('altreAppAnnulla'), null, s.fase === 'scarica' || s.fase in senzaNumeri);
    bottone($('altreAppRiprova'), null, false);

    if (s.fase === 'scarica') {
      const tot = Number(s.totali) || 0;
      const fatti = Math.min(Number(s.ricevuti) || 0, tot || Infinity);
      const pc = tot ? Math.floor((fatti / tot) * 100) : 0;
      frase.textContent = 'Scarico il componente…';
      numeri.textContent = tot ? `${mb(fatti)} MB di ${mb(tot)} MB · ${pc}%` : `${mb(fatti)} MB`;
      barra.hidden = false;
      if (tot) { riempi.style.width = `${pc}%`; barra.setAttribute('aria-valuenow', String(pc)); }
      else barra.classList.add('aa-senza-numeri');
    } else if (s.fase in senzaNumeri) {
      frase.textContent = senzaNumeri[s.fase];
      barra.hidden = false;
      barra.classList.add('aa-senza-numeri');
      riempi.style.width = '';
    } else if (s.fase === 'pronto') {
      frase.textContent = s.permessi && s.permessi.length ? 'Il componente è installato, ma il sistema non gli dà ancora tutto quello che serve:' : 'Il componente è installato e pronto.';
      numeri.textContent = `Cua Driver ${s.versione}${s.byte ? ` · ${mb(s.byte)} MB` : ''}`;
    } else if (s.fase === 'errore') {
      const e = s.errore || {};
      frase.textContent = e.frase || 'L\'installazione del componente non è riuscita.';
      if (e.codice === 'non-parte') bottone($('altreAppRiprova'), 'Reinstalla', true);
      else if (e.codice !== 'non-supportato') bottone($('altreAppRiprova'), 'Riprova', true);
    }
    // Col componente pronto si sa quali applicazioni sono aperte: una lettura a ogni ritorno sulla pagina.
    if (s.fase === 'pronto' && !aperteLette) { aperteLette = true; caricaAperte(); }
    disegnaApplicazioni();
  }
  let aperteLette = false;

  async function carica() {
    let r = null;
    try { r = await chrome.runtime.sendMessage({ type: MSG.ALTRE_APP_STATO }); } catch (_) { r = null; }
    if (r && r.ok && r.stato) disegna(r.stato);
  }

  function init(deps) {
    MSG = deps.MSG;
    $ = deps.$;
    if (!$('altreAppStato')) return;
    $('altreAppAnnulla').addEventListener('click', () => {
      const t = $('altreAppEnabled');
      if (!t.checked) return;
      t.checked = false;
      t.dispatchEvent(new Event('change'));
    });
    $('altreAppRiprova').addEventListener('click', async () => {
      const b = $('altreAppRiprova');
      b.disabled = true;
      let r = null;
      try { r = await chrome.runtime.sendMessage({ type: MSG.ALTRE_APP_REINSTALLA }); } catch (_) { r = null; }
      b.disabled = false;
      if (r && r.ok && r.stato) disegna(r.stato);
    });
    // Accesa qui, la barra deve comparire subito, prima che il main risponda col primo pezzo scaricato.
    $('altreAppEnabled').addEventListener('change', () => {
      if ($('altreAppEnabled').checked) disegna({ ...(ultimo || {}), attiva: true, fase: 'scarica', ricevuti: 0, totali: 0 });
      else disegna({ ...(ultimo || {}), attiva: false, fase: 'assente' });
    });
    try {
      chrome.runtime.onMessage.addListener((msg) => {
        if (msg && msg.type === MSG.ALTRE_APP_CAMBIATO && msg.stato) disegna(msg.stato);
      });
    } catch (_) {}
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { aperteLette = false; carica(); } });
    carica();
    disegnaApplicazioni({ forza: true });
  }

  global.SN_PREF_ALTRE_APP = { init, disegna, applicazioni };
})(globalThis);
