// Il cerca bonus nella pagina Ricorrenti (#3452): la chat di avvio, i dati raccolti, i bonus con quanto è sicuro che spettino.
// Ciò che viene dal profilo sta sotto `data-riservato`: le foto della pagina lo coprono (fotoDellaPagina.js). La
// conversazione vive solo qui, e chiudendo la pagina sparisce.
(function () {
  'use strict';

  const C = window.SN_COMPITI_RICORRENTI;
  let p = null;
  const turni = [];
  let aperta = null;
  let aspetta = false;
  let sbaglio = '';
  // L'ultimo dato tolto, per rimetterlo.
  let toltoDato = null;
  // Ciò che sta nella casella e non è ancora partito: solo in memoria, e resta anche se la casella si chiude.
  let scritto = '';
  let inVolo = null;
  // Cambia quando i dati si cancellano: una risposta partita prima non riporta indietro niente.
  let conversazione = 0;

  function dimentica() {
    conversazione += 1;
    turni.length = 0;
    scrivi('');
    aperta = toltoDato = inVolo = null;
    aspetta = false;
    sbaglio = '';
  }
  function scrivi(t) {
    scritto = t;
    const n = document.getElementById('bonusDetto');
    if (n && n.value !== t) n.value = t;
  }
  // Manda ciò che sta nella casella. → true se Filo l'ha letto. Se non riesce il testo torna nella casella.
  function manda() {
    const detto = scritto.trim();
    if (!detto) return true;
    const mia = conversazione;
    turni.push({ role: 'user', content: detto });
    scrivi('');
    aspetta = true;
    sbaglio = '';
    p.disegna();
    inVolo = (async () => {
      const r = await p.chiedi('avvio', { turni });
      if (mia !== conversazione) return false;
      inVolo = null;
      aspetta = false;
      const letto = !!(r && r.ok);
      if (letto) turni.push({ role: 'assistant', content: r.testo });
      else {
        turni.pop();
        scrivi([detto, scritto].filter((x) => x.trim()).join('\n'));
        sbaglio = `Non riuscito: ${(r && r.error) || 'Filo non ha risposto'}. Premi Invio per riprovare.`;
      }
      p.disegna();
      document.getElementById('bonusDetto')?.scrollIntoView({ block: 'nearest' });
      return letto;
    })();
    return inVolo;
  }

  const inChat = (c) => (aperta == null ? c.stato === 'spento' : aperta);
  function apriChat() { aperta = true; p.disegna(); }

  function riservato(n) { n.dataset.riservato = ''; return n; }

  function chat() {
    const box = riservato(p.el('div', 'ric-chat'));
    for (const t of C.AVVIO) box.append(p.el('p', 'ric-detto', t));
    for (const t of turni) { const n = p.el('p', 'ric-detto', t.content); n.dataset.di = t.role; box.append(n); }
    if (aspetta) box.append(p.el('p', 'ric-nota ric-gira', 'Leggo…'));
    if (sbaglio) box.append(p.el('p', 'ric-errore', sbaglio));
    return box;
  }
  // La casella resta lo stesso nodo mentre la conversazione cresce. Niente bozza e niente correttore: il testo non deve
  // restare su disco né partire verso un altro modello.
  function casella() {
    const box = riservato(p.el('div'));
    const t = p.el('textarea');
    t.id = 'bonusDetto';
    t.rows = 2;
    t.spellcheck = false;
    t.autocomplete = 'off';
    t.setAttribute('aria-label', 'Rispondi a Filo');
    t.placeholder = 'Vivo a Torino, siamo in quattro con due bambini piccoli…';
    t.addEventListener('keydown', async (e) => {
      if (e.key !== 'Enter' || e.shiftKey || e.isComposing || aspetta) return;
      e.preventDefault();
      const detto = t.value.trim();
      if (!detto) return;
      turni.push({ role: 'user', content: detto });
      t.value = '';
      aspetta = true;
      sbaglio = '';
      p.disegna();
      const r = await p.chiedi('avvio', { turni });
      aspetta = false;
      if (r && r.ok) turni.push({ role: 'assistant', content: r.testo });
      else {
        // Il messaggio torna nella casella: per riprovare basta Invio.
        turni.pop();
        if (!t.value) t.value = detto;
        sbaglio = `Non riuscito: ${(r && r.error) || 'Filo non ha risposto'}. Premi Invio per riprovare.`;
      }
      p.disegna();
      box.scrollIntoView({ block: 'nearest' });
    });
    box.append(t);
    requestAnimationFrame(() => t.focus({ preventScroll: true }));
    return box;
  }

  function dati(c) {
    const box = riservato(p.el('div', 'ric-dati'));
    for (const campo of C.CAMPI_PROFILO) {
      const v = c.profilo[campo.id];
      if (!v) continue;
      const n = p.el('span', 'ric-dato');
      n.title = `Serve perché ${campo.perche}`;
      const x = p.azione('×', `Togli ${campo.nome.toLowerCase()}`, async () => { toltoDato = { id: campo.id, nome: campo.nome, v }; await p.fai('campo', { campo: campo.id, valore: '' }); }, '');
      x.setAttribute('aria-label', x.title);
      n.append(p.el('b', '', `${campo.nome}: `), v, x);
      box.append(n);
    }
    if (toltoDato && !c.profilo[toltoDato.id]) {
      box.append(p.azione(`Rimetti ${toltoDato.nome.toLowerCase()}`, '', async () => { const d = toltoDato; toltoDato = null; await p.fai('campo', { campo: d.id, valore: d.v }); }));
    }
    if (!inChat(c)) box.append(p.azione(Object.keys(c.profilo).length ? 'Cambia i dati' : 'Aggiungi i tuoi dati', '', apriChat));
    if (Object.keys(c.profilo).length || c.risultati.length || c.stato !== 'spento') box.append(p.azione('Cancella i miei dati', 'Cancella i dati, i bonus trovati e spegne la ricerca', () => cancella()));
    return box;
  }
  async function cancella() {
    const ok = await window.SN_CONFIRM_UI.confirm({ title: 'Cancella i miei dati', text: 'Cancella per sempre i dati che mi hai dato, i bonus trovati e questa conversazione, e spegne la ricerca.', okLabel: 'Cancella' });
    if (!ok) return;
    const r = await p.fai('cancellaDati');
    if (!r || !r.ok) return;
    turni.length = 0;
    toltoDato = null;
    aperta = null;
    p.disegna();
  }

  function comincia(c) {
    const box = p.el('div', 'ric-dati');
    box.append(p.azione(c.stato === 'spento' ? 'Comincia a cercare' : 'Cerca con questi dati', 'Ogni dato è facoltativo: puoi cominciare anche senza', async () => {
      const r = await p.fai('comincia');
      if (r && r.ok) { aperta = false; p.disegna(); }
    }, 'sn-btn'));
    return box;
  }

  function bonus(c, r) {
    const riga = (t) => (t ? [p.el('p', '', t)] : []);
    const corpo = [riservato(p.el('p', r.certezza === 'spetta' ? 'ric-spetta' : 'ric-forse', r.frase)), ...riga(r.testo)];
    if (r.requisiti.length || r.iseeMax) {
      const ul = p.el('ul');
      for (const q of [...r.requisiti, ...(r.iseeMax ? [`ISEE fino a ${window.SN_NUMERI.euro(r.iseeMax, 0)}`] : [])]) ul.append(p.el('li', '', q));
      corpo.push(p.el('p', '', 'Requisiti:'), ul);
    }
    // Un dato che la pagina non scrive è un trattino, non un silenzio: l'utente deve sapere di andarlo a cercare.
    corpo.push(...riga(`Importo: ${r.importo || '—'}. Scadenza: ${r.scadenza || '—'}.`.replace(/\.\./g, '.')), ...riga(r.serve && `Per chiederlo serve: ${r.serve}`));
    return p.risultato(c, r, corpo);
  }
  function trovati(c) {
    const box = p.el('div', 'ric-risultati');
    box.append(...p.rimetti(c));
    const per = (x) => c.risultati.filter((r) => r.certezza === x);
    for (const r of [...per('spetta'), ...per('forse')]) box.append(bonus(c, r));
    const no = per('no');
    if (no.length) {
      const d = riservato(p.el('details', 'ric-esclusi'));
      d.append(p.el('summary', '', no.length === 1 ? 'Uno escluso dai tuoi dati' : `${no.length} esclusi dai tuoi dati`));
      for (const r of no) d.append(p.risultato(c, r, []));
      box.append(d);
    }
    if (!c.risultati.length) box.append(p.el('p', 'ric-vuoto', c.inCorso ? 'Il primo giro dura qualche minuto. Puoi chiudere la pagina: quello che trovo lo leggi qui e nella home.' : 'Finora nessun bonus aperto.'));
    return box;
  }

  function pezzi(c) {
    const parla = inChat(c);
    const out = [
      { k: 'testa', d: [!!c.inCorso, c.stato, c.annullabile], fai: () => p.testa(c) },
      ...(c.stato === 'spento' ? [] : [{ k: 'stato', d: p.rigaDiStato(c), fai: () => p.statoGrande(c) }]),
    ];
    if (parla) out.push({ k: 'chat', d: [turni, aspetta, sbaglio], fai: chat }, { k: 'casella', d: 0, fai: casella });
    out.push({ k: 'dati', d: [c.profilo, toltoDato, parla, c.stato, c.risultati.length], fai: () => dati(c) });
    if (!c.custodito) out.push({ k: 'custodito', d: 0, fai: () => p.el('p', 'ric-nota', 'Questo computer non ha un posto sicuro per la chiave che cifra i dati: restano solo finché Filo è aperto.') });
    out.push({ k: 'cadenze', d: [c.cadenza, c.cadenze], fai: () => p.cadenze(c) });
    if (parla) out.push({ k: 'comincia', d: c.stato, fai: () => comincia(c) });
    if (c.stato !== 'spento') out.push({ k: 'risultati', d: [c.risultati, !!c.inCorso, p.tolto()], fai: () => trovati(c) });
    return out;
  }

  window.SN_RICORRENTI_BONUS = { init: (deps) => { p = deps; }, pezzi, apriChat };
})();
