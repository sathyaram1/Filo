// La riga della riflessione nel filo della home (#3450): cosa Filo ha fatto e preparato mentre l'utente non c'era. Il testo
// e lo stato delle voci li dà il main (src/shared/filoCoda.js); qui il disegno e le risposte. Non tocca il DOM al caricamento.
// Regole: patterns/la-riflessione-ha-argomenti-di-testo-e-promesse-nel-codice.md.
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const URL_CREDITI = 'filo://credits/credits.html';
  let d = { send: async () => null, impostazioni: () => null };

  const icona = (nome, size = 13) => { const I = global.SN_ICONS; return I && typeof I[nome] === 'function' ? I[nome](size) : ''; };
  function el(tag, cls, testo) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (testo != null) n.textContent = testo;
    return n;
  }
  const ora = (iso) => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  const soloCrediti = (v) => !v.voci.length;
  const inAttesa = (x) => x.k === 'proposta' && x.stato === 'attesa';
  const annullata = (x) => x.daRifare.length > 0 && !x.daAnnullare.length;

  function bottone(testo, titolo, fai) {
    const b = el('button', 'dash-riflessione-btn', testo);
    b.type = 'button';
    b.title = titolo;
    b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const altri = [...b.parentElement.querySelectorAll('button')];
      for (const x of altri) x.disabled = true;
      const r = await fai().catch(() => null);
      for (const x of altri) x.disabled = false;
      if (r && (r.ok || r.rinuncia)) return;
      b.textContent = 'non riuscito';
      b.title = r && r.error ? `Non riuscito: ${r.error}` : 'Non riuscito';
    });
    return b;
  }

  async function tutti(ids) {
    let r = { ok: true };
    for (const id of ids) {
      r = await global.SN_DASH_CAMBI.annulla(id);
      if (!r || !r.ok) break;
    }
    return r;
  }
  const annulla = (x) => tutti([...x.daAnnullare].reverse());
  const rifai = (x) => tutti(x.daRifare);

  async function rispondi(giorno, x, cosa) {
    const msg = { type: MSG.FILO_RIFLESSIONE, cosa, giorno, voce: x.id };
    let r = await d.send(msg);
    if (r && r.error === 'conferma' && r.digita) {
      const C = global.SN_CONFIRM_UI;
      const si = C ? await C.confirmTyped({ title: 'Lo faccio adesso?', text: r.digita.testo, avviso: r.digita.avviso, guardiano: r.digita.guardiano }).catch(() => false) : false;
      if (!si) return { ok: false, rinuncia: true };
      r = await d.send({ ...msg, confermato: true });
    }
    return r;
  }

  // ── Ciò che ha trovato un compito ricorrente (#3452) ───────────────────────
  // Del cerca bonus la riga sa solo quanti sono: quali lo dice la sua pagina, dove stanno cifrati.
  const RICORRENTI = 'filo://ricorrenti/ricorrenti.html';
  const trovato = (x) => x.k === 'trovato';
  const compito = (cosa, altro) => d.send({ type: MSG.COMPITI_RICORRENTI, cosa, ...altro });
  const nellaPagina = (x) => d.send({ type: MSG.OPEN_URL, url: `${RICORRENTI}#${encodeURIComponent(x.compito)}` });
  const sito = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (_) { return ''; } };
  function apriTrovato(x) {
    if (!x.risultato) return nellaPagina(x);
    compito('risultato', { id: x.compito, risultato: x.risultato, mossa: 'aperto' }).catch(() => {});
    return d.send({ type: MSG.OPEN_URL, url: x.fonte });
  }
  function voceTrovata(n, x) {
    const a = el('a', 'dash-riflessione-testo', x.testo);
    a.href = x.risultato ? x.fonte : `${RICORRENTI}#${encodeURIComponent(x.compito)}`;
    a.addEventListener('click', (e) => { e.preventDefault(); apriTrovato(x); });
    n.title = x.risultato ? [x.perche, x.fonte].filter(Boolean).join('\n') : 'Aprili nella pagina Ricorrenti';
    n.append(a);
    if (x.risultato) n.append(el('span', 'dash-riflessione-stato', [sito(x.fonte), x.data].filter(Boolean).join(' · ')));
    return n;
  }

  function nuovaVoce(giorno, x) {
    const n = el('div', 'dash-riflessione-voce');
    n.dataset.voce = x.id;
    n._firma = JSON.stringify(x);
    n._voce = x;
    if (trovato(x)) return voceTrovata(n, x);
    if (x.fonte) n.title = x.fonte;
    const testo = el('span', 'dash-riflessione-testo');
    const parti = global.SN_ESITO.partiDellaRiga(x.parti, x.testo);
    if (parti) global.SN_FILO_ATTESA.scriviAPezzi(testo, parti); else testo.textContent = x.testo;
    n.append(testo);
    if (inAttesa(x)) {
      n.append(bottone('Approva', 'Fallo adesso', () => rispondi(giorno, x, 'fallo')), bottone('Scarta', 'Lascia stare', () => rispondi(giorno, x, 'no')));
    } else if (x.stato === 'no') {
      n.classList.add('dash-cambi-annullato');
      n.append(el('span', 'dash-riflessione-stato', 'scartata'));
    } else if (x.daRifare.length) {
      n.classList.add('dash-cambi-annullato');
      n.append(bottone('Rifai', 'Rimetti questo cambio', () => rifai(x)));
    } else if (x.daAnnullare.length) {
      n.append(bottone('Annulla', 'Rimetti com’era prima', () => annulla(x)));
    }
    return n;
  }

  // Una voce che non è cambiata resta lo stesso nodo: un aggiornamento non toglie il fuoco né il passaggio del mouse.
  function disegna(r, v) {
    r._vista = v;
    r.toggleAttribute('data-crediti', !!v.crediti);
    r.classList.toggle('dash-riflessione-attesa', v.voci.some(inAttesa));
    r.classList.toggle('dash-cambi-annullato', v.voci.some(annullata) && v.voci.every((x) => annullata(x) || x.stato === 'no'));
    r.querySelector('.dash-pagine-ora').textContent = ora(v.ts);
    r.querySelector('.dash-pagine-testo').textContent = v.titolo;
    const elenco = r.querySelector('.dash-riflessione-elenco');
    const vecchie = new Map([...elenco.children].map((n) => [n.dataset.voce, n]));
    v.voci.forEach((x, i) => {
      const c = vecchie.get(x.id);
      const n = c && c._firma === JSON.stringify(x) ? c : nuovaVoce(v.giorno, x);
      if (c && c !== n) c.replaceWith(n);
      else if (elenco.children[i] !== n) elenco.insertBefore(n, elenco.children[i] || null);
      vecchie.delete(x.id);
    });
    for (const n of vecchie.values()) n.remove();
    apri(r, r.classList.contains('dash-pagine-aperte') && !soloCrediti(v));
  }
  function apri(r, aperta) {
    const testa = r.querySelector('.dash-pagine-testa');
    r.classList.toggle('dash-pagine-aperte', aperta);
    r.querySelector('.dash-riflessione-elenco').hidden = !aperta;
    if (soloCrediti(r._vista)) { testa.removeAttribute('aria-expanded'); testa.title = 'Apri Uso di Filo'; return; }
    testa.setAttribute('aria-expanded', aperta ? 'true' : 'false');
    testa.title = aperta ? 'Chiudi' : 'Mostra cosa ha fatto';
  }

  function riga(v) {
    const r = el('div', 'dash-riflessione');
    const testa = el('button', 'dash-pagine-testa');
    testa.type = 'button';
    const ic = el('span', 'dash-pagine-ico');
    ic.innerHTML = icona('reasoning');
    testa.append(el('span', 'dash-pagine-ora'), ic, el('span', 'dash-pagine-testo'));
    const elenco = el('div', 'dash-riflessione-elenco');
    elenco.hidden = true;
    r.append(testa, elenco);
    testa.addEventListener('click', () => {
      if (soloCrediti(r._vista)) d.send({ type: MSG.OPEN_URL, url: URL_CREDITI });
      else apri(r, !r.classList.contains('dash-pagine-aperte'));
    });
    disegna(r, v);
    return r;
  }

  // ── Tasto destro ──────────────────────────────────────────────────────────
  function perche(voci) {
    const testo = voci.length
      ? voci.map((x) => [x.testo, x.fonte && `Da dove: ${x.fonte}.`, x.perche && `${trovato(x) ? 'Perché ti riguarda' : 'Come ha deciso'}: ${x.perche}`, x.letto && `Ha letto: ${x.letto}.`].filter(Boolean).join('\n')).join('\n\n')
      : 'La riflessione conta nel limite della settimana, e l’hai raggiunto; se usi una tua chiave OpenRouter, è finito il credito del tuo conto. Appena si può riparte da sola, senza un altro avviso.';
    global.SN_CONFIRM_UI.notify({ title: 'Perché', text: testo, okLabel: 'Chiudi' }).catch(() => {});
  }
  const cfg = () => global.SN_RIFLESSIONE.normalizza((d.impostazioni() || {}).riflessione);
  const spegni = (riflessione) => d.send({ type: MSG.UPDATE_SETTINGS, settings: { riflessione } });

  // «Non farlo più» spegne l'argomento, uno per voce se la riga ne porta più d'uno; già spento, non compare.
  function vociSpegni(voci) {
    const c = cfg();
    const fatta = (label, fai) => ({ type: 'item', icon: icona('stop', 16), label, onClick: () => { fai().catch(() => {}); } });
    if (!voci.length) return c.acceso ? [fatta('Non farlo più', () => spegni({ acceso: false }))] : [];
    const argomenti = new Map(voci.map((x) => [x.argomento, x]));
    return [...argomenti].filter(([id, x]) => trovato(x) || (c.acceso && global.SN_RIFLESSIONE.argomentoAcceso(c, id)))
      .map(([id, x]) => fatta(argomenti.size > 1 ? `Non farlo più · ${x.titolo}` : 'Non farlo più',
        // Un compito dell'utente non si perde: si sospende, e in Ricorrenti si riprende.
        () => (trovato(x) ? compito('stato', { id: x.compito, stato: 'sospendi' }) : spegni({ argomenti: { [id]: false } }))));
  }
  function vociMenu(target) {
    const r = target && target.closest ? target.closest('.dash-riflessione') : null;
    if (!r || !r._vista) return null;
    const v = r._vista;
    const n = target.closest('.dash-riflessione-voce');
    const x = n && n._voce;
    const out = [];
    const voce = (ic, label, onClick) => out.push({ type: 'item', icon: icona(ic, 16), label, onClick });
    if (x && trovato(x)) {
      if (x.risultato) voce('openTab', 'Apri', () => apriTrovato(x));
      voce('repeat', 'Vedi in Ricorrenti', () => nellaPagina(x));
      if (x.risultato) voce('close', 'Togli', () => { compito('risultato', { id: x.compito, risultato: x.risultato, mossa: 'togli' }).catch(() => {}); });
    } else if (x) {
      if (inAttesa(x)) {
        voce('check', 'Approva', () => { n.querySelectorAll('button')[0].click(); });
        voce('close', 'Scarta', () => { n.querySelectorAll('button')[1].click(); });
      } else if (x.daRifare.length) voce('redo', 'Rifai', () => { n.querySelector('button').click(); });
      else if (x.daAnnullare.length) voce('undo', 'Annulla', () => { n.querySelector('button').click(); });
    } else {
      const da = v.voci.flatMap((y) => y.daAnnullare).reverse();
      // Non riuscito: la riga si apre, e si vede quali voci sono rimaste.
      if (da.length) voce('undo', 'Annulla tutto', async () => { const e = await tutti(da).catch(() => null); if (!e || !(e.ok || e.rinuncia)) apri(r, true); });
    }
    if (x ? inAttesa(x) : v.voci.some(inAttesa)) out.push(global.SN_SOSPESI.voceVediTutte(n || r));
    voce('question', 'Perché', () => perche(x ? [x] : v.voci));
    return [...out, ...vociSpegni(x ? [x] : v.voci)];
  }

  global.SN_DASH_RIFLESSIONE = { init: (deps) => { d = { ...d, ...deps }; }, riga, aggiorna: disegna, vociMenu };
})(typeof globalThis !== 'undefined' ? globalThis : window);
