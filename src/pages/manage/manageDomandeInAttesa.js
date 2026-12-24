// Le risposte a una domanda che aspettano la fine della manutenzione del server (#2825): si rileggono e si ritirano fra i
// turni della domanda, e quelle che il server poi rifiuta tornano nel campo. La coda sta nel main (services/codeManutenzione.js).

(function () {
  'use strict';

  const MSG = (window.SN_MSG && window.SN_MSG.MSG) || {};
  const T = {
    inAttesa: MSG.DOMANDE_IN_ATTESA || 'domande_in_attesa',
    finita: MSG.DOMANDA_ATTESA_FINITA || 'domanda_attesa_finita',
  };
  const ASPETTA = 'Il server è in manutenzione: la risposta parte da sola appena torna.';

  function el(tag, cls, testo) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (testo !== undefined) e.textContent = String(testo);
    return e;
  }

  /** `bozza(id)` e `scriviBozza(id, testo)` sono il campo della domanda; `partita(id)` rilegge l'elenco. */
  function crea({ chiedi, avvisi, allegati, bozza, scriviBozza, partita, ridisegna }) {
    // A parte dagli altri avvisi, che se ne vanno aprendo un'altra domanda: questi valgono finché la risposta aspetta.
    const attese = new Map();
    let voci = new Map();

    function rimetti(id, testo) {
      const parole = allegati.rimetti(id, testo || '').trim();
      const ora = bozza(id);
      // Quello che l'owner sta scrivendo adesso non si tocca: il testo tornato si aggiunge sotto.
      if (parole && !ora.includes(parole)) scriviBozza(id, [ora.trimEnd(), parole].filter(Boolean).join('\n'));
    }

    function rifiutata({ id, testo, errore }) {
      rimetti(id, testo);
      voci.delete(id);
      attese.set(id, { testo: `Non riuscito: ${errore || 'il server l’ha rifiutata'}`, tipo: 'err' });
      chiedi({ type: T.inAttesa, ripresa: id });
    }

    // Cosa aspetta lo dice il main: una scelta può essersi portata dietro parole scritte prima.
    async function leggi() {
      const r = await chiedi({ type: T.inAttesa });
      if (!r.ok || !Array.isArray(r.voci)) return false;
      voci = new Map(r.voci.filter((v) => !v.errore).map((v) => [v.id, v]));
      for (const v of r.voci) { if (v.errore) rifiutata(v); else attese.set(v.id, { testo: ASPETTA, tipo: '' }); }
      return r.voci.length > 0;
    }

    async function ritira(id) {
      const voce = voci.get(id);
      const r = await chiedi({ type: T.inAttesa, ritira: id });
      if (!r.ok) avvisi.set(id, { testo: `Non riuscito: ${r.error || 'nessuna risposta'}`, tipo: 'err' });
      else if (r.ritirata) {
        if (voce) rimetti(id, voce.testo);
        voci.delete(id);
        attese.delete(id);
        avvisi.set(id, { testo: 'Ritirata.', tipo: 'ok' });
      } else if (!avvisi.has(id)) avvisi.set(id, { testo: 'Era già partita.', tipo: '' });
      ridisegna();
    }

    /** La risposta che aspetta, come turno della conversazione; null se non ce n'è. */
    function turno(id, testoConAllegati) {
      const v = voci.get(id);
      if (!v) return null;
      const li = el('li', 'mg-dq-turno mg-dq-turno--attesa');
      li.dataset.autore = 'owner';
      const testa = el('div', 'mg-dq-turno-testa');
      testa.appendChild(el('span', 'mg-dq-turno-chi', 'Tu'));
      if (Number.isInteger(v.scelta)) testa.appendChild(el('span', 'mg-dq-turno-scelta', `opzione ${v.scelta + 1}`));
      if (v.consiglio) testa.appendChild(el('span', 'mg-dq-turno-scelta', 'il consiglio'));
      testa.appendChild(el('span', '', 'non ancora mandata'));
      const b = el('button', 'mg-dq-legame', 'Ritira');
      b.type = 'button';
      b.dataset.fai = 'ritira';
      b.title = v.testo ? 'Non la manda più, e quello che avevi scritto torna nel campo' : 'Non la manda più';
      testa.appendChild(b);
      li.appendChild(testa);
      if (v.testo) li.appendChild(testoConAllegati(v.testo));
      return li;
    }

    if (window.chrome && chrome.runtime && chrome.runtime.onMessage) {
      chrome.runtime.onMessage.addListener((m) => {
        if (!m || m.type !== T.finita || !m.id) return;
        if (m.ok || m.ritirata) { attese.delete(m.id); voci.delete(m.id); }
        if (m.ok) { avvisi.set(m.id, { testo: 'Mandata.', tipo: 'ok' }); partita(m.id); } else if (!m.ritirata) rifiutata(m);
        ridisegna();
      });
    }
    leggi().then((qualcuna) => { if (qualcuna) ridisegna(); });
    return {
      async aspetta(...ids) {
        for (const id of ids) { avvisi.delete(id); attese.set(id, { testo: ASPETTA, tipo: '' }); }
        await leggi();
      },
      ritira,
      turno,
      avviso: (id) => attese.get(id) || null,
      voce: (id) => voci.get(id) || null,
      /** Chi riscrive toglie l'errore; una risposta arrivata per un'altra strada toglie anche l'attesa. */
      togli(id, { soloErrore = false } = {}) {
        if (soloErrore && (attese.get(id) || {}).tipo !== 'err') return;
        attese.delete(id);
        voci.delete(id);
      },
    };
  }

  window.SN_MG_DOMANDE_IN_ATTESA = { crea };
})();
