// I bottoni di conferma a schermo, e le risposte che la stessa conferma riceve in un'altra home (#1685.2). Non esegue
// niente e non richiama il modello: riprende la home che ha dato l'ultima risposta (dashboard-attivita.js).
// Regole: patterns/la-home-e-la-coda-del-filo.md. Niente DOM al caricamento.
(function (global) {
  'use strict';

  let pezzi = null; // le forme della home: makeActivityRow, conRiquadri, renderActionButton, e il gruppo di una risposta
  const dellAzione = new WeakMap();
  // Deboli: una bolla tolta dalla vista porta via con sé il suo bottone.
  let viste = [];

  function init(deps) { pezzi = deps; }

  // Un bottone di conferma appena disegnato. Il nome resta sull'azione: l'esito cancella `_confirm`.
  function mostrato(a, btn, { chat = '', gruppo = null, activity = null, riga = null } = {}) {
    if (!a || !btn || btn.tagName !== 'BUTTON' || !(a._confirm || a._domanda)) return;
    const id = nome(a);
    const e = { a, btn, chat, gruppo, activity, riga, id, titolo: btn.title };
    dellAzione.set(a, e);
    if (id) viste.push(new WeakRef(e.btn));
    btn._conferma = e;
    // Ridisegnato da una chat riaperta: il sì può essere già partito da una home che adesso non c'è più.
    if (id && !activity && !domandata) domandata = setTimeout(guardaInCorso, 0);
  }
  let domandata = 0;
  async function guardaInCorso() {
    domandata = 0;
    const r = await Promise.resolve(pezzi.send({ type: global.SN_MSG.MSG.FILO_CONFERMA_RIPRENDI })).catch(() => null);
    for (const { alla, lasciata } of (r && Array.isArray(r.inCorso) ? r.inCorso : [])) {
      for (const e of conNome(alla)) ferma(e, true);
      if (lasciata) prendi(alla);
    }
  }
  // Le azioni confermate da una home chiusa (#4313): progresso, «Ferma» ed esito passano a questa, se è davanti.
  const lasciate = new Set();
  async function prendi(alla) {
    lasciate.add(alla);
    const e = conNome(alla).find((x) => x.btn.isConnected && x.btn._riprendi && !x.a._chiusaAltrove);
    if (!e || e.riprende) return;
    e.riprende = true;
    const presa = await e.btn._riprendi();
    e.riprende = false;
    if (!presa) return;
    lasciate.delete(alla);
    e.btn.title = e.titolo;
  }
  const riprendiLasciate = () => { for (const alla of lasciate) prendi(alla); };
  function nome(a) {
    if (!a._confermaId && a._confirm && a._confirm.id) a._confermaId = a._confirm.id;
    return a._confermaId || '';
  }
  // Il nome della conferma a cui si risponde qui: finché il main non annuncia la risposta, il gruppo la aspetta.
  function rispondo(a) {
    const id = nome(a);
    const e = dellAzione.get(a);
    if (id && e && e.gruppo) e.gruppo.daSentire.add(a);
    return id;
  }
  function conNome(id) {
    const vive = viste.map((w) => w.deref()).filter(Boolean);
    if (vive.length !== viste.length) viste = vive.map((b) => new WeakRef(b));
    return vive.map((b) => b._conferma).filter((e) => e.id === id);
  }

  // In una chat riaperta il diario non c'è: la riga di un no o di un guasto sta sopra il suo bottone, e una risposta
  // nuova prende il suo posto. Senza `voce` se ne va: il bottone diventa la ricevuta.
  function rigaAccanto(a, voce) {
    const e = a && dellAzione.get(a);
    if (!e || e.activity) return;
    const r = voce ? global.SN_ESITO.rigaDellaVoce(voce) : null;
    const nuova = r ? pezzi.riga(r.icona, r.parti || r.testo, null, r.title || r.fumetto || '') : null;
    if (e.riga && e.riga.isConnected) {
      if (nuova) e.riga.replaceWith(nuova);
      else e.riga.remove();
    } else if (nuova) e.btn.before(nuova);
    e.riga = nuova;
  }
  function racconta(e, voce) {
    if (!e.activity) { rigaAccanto(e.a, voce); return; }
    const r = global.SN_ESITO.rigaDellaVoce(voce);
    if (r) e.activity.addRow(e.a.type, r.icona, r.testo, r.fallita, null, e.a, r.title || r.fumetto || '', r.parti || null);
  }

  function ferma(e, si) {
    if (e.a._chiusaAltrove) return;
    e.btn.disabled = si;
    e.btn.hidden = false;
    e.btn.title = si ? 'Confermata in un\'altra scheda' : e.titolo;
  }

  // Com'è andata altrove, sulla stessa azione che il diario e la storia di questa scheda leggono.
  function chiudi(e, voce) {
    const E = global.SN_ESITO;
    const { a, btn } = e;
    const riuscita = voce.type !== 'FERMATA' && E.conta(voce.esito);
    a._chiusaAltrove = true;
    a._rispostaDopo = true;
    for (const k of ['_confirm', '_domanda', '_perche', '_rifiutata']) delete a[k];
    a._executed = riuscita;
    if (riuscita) a._confirmed = true;
    else a._output = voce.type === 'FERMATA' ? { blocked: 'segreto', frase: voce.riga || '' } : { error: voce.motivo || '' };
    if (e.activity) racconta(e, voce);
    else rigaAccanto(a, null);
    const r = E.rigaDellaVoce(voce);
    btn.disabled = true;
    btn.hidden = false;
    btn.classList.remove('dash-cmd-btn');
    btn.title = r ? r.title || r.testo : '';
    const segno = riuscita ? '✓ ' : '✗ ';
    if (r && r.parti) pezzi.conRiquadri(btn, [segno, ...r.parti]);
    else btn.textContent = `${segno}${r ? r.testo : 'Fatto'}`;
    // Quello che l'esito lascia da cliccare (rimettere i nomi, scegliere il colore) c'è anche qui.
    const dopo = E.azioneRiaperta(voce);
    const altro = dopo && global.SN_RIGHE_ATTIVITA.bottoneSotto(dopo) ? pezzi.bottone(dopo, { chat: e.chat }) : null;
    if (altro) btn.after(altro);
  }

  function altrove(e, voce) {
    const { alla: _a, proposta: _p, ...v } = voce;
    if (global.SN_ESITO.siRisponde(v)) {
      // Un no, o un guasto da riprovare: il bottone resta da premere, come nella home che ha risposto.
      if (global.SN_ESITO.soloNo(v)) e.a._rifiutata = true;
      else delete e.a._rifiutata;
      racconta(e, v);
      ferma(e, false);
    } else chiudi(e, v);
    // Un segreto fermato non torna al modello, da nessuna home.
    pezzi.rispostaAltrove(e.gruppo, e.a, v.type === 'FERMATA' ? null : v);
  }

  // L'annuncio del main, uguale e nello stesso ordine per tutte le home (MSG.FILO_CONFERMA_RISPOSTA).
  function annuncio(msg, pagina) {
    const mia = msg.pagina === pagina;
    if (msg.alla && msg.lasciata) { prendi(msg.alla); return; }
    for (const v of Array.isArray(msg.voci) ? msg.voci : []) lasciate.delete(v.alla);
    if (msg.alla) {
      if (msg.inCorso !== true) lasciate.delete(msg.alla);
      if (!mia) for (const e of conNome(msg.alla)) ferma(e, msg.inCorso === true);
      return;
    }
    for (const v of Array.isArray(msg.voci) ? msg.voci : []) {
      for (const e of conNome(v.alla)) {
        if (mia) pezzi.rispostaSentita(e.gruppo, e.a, e.chat);
        else altrove(e, v);
      }
    }
  }

  global.SN_DASH_CONFERME = { init, mostrato, nome, rispondo, rigaAccanto, annuncio, riprendiLasciate };
})(typeof globalThis !== 'undefined' ? globalThis : window);
