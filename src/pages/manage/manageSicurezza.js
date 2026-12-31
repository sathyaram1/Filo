// Il segno «Problema di sicurezza» nella pagina Gestione (#3790): il tasto, la voce del menu e il lucchetto sulla riga.
// Il testo lo tiene fuori dalla bacheca il server. Tocca il DOM solo dentro init(pagina). Prove: tests/manage-sicurezza.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { mgList, FB, sendToMain, renderList, toast, feedbackConId } = pagina;

    const mgSicurezzaBtn = document.getElementById('mgSicurezzaBtn');
    const METTI = { testo: 'Problema di sicurezza', titolo: 'In bacheca va solo un titolo senza dettagli. Il testo non esce.' };
    const TOGLI = { testo: 'Non è un problema di sicurezza', titolo: 'Alla chiusura titolo e testo ripulito vanno in bacheca.' };
    const SEGNO = 'Problema di sicurezza: il testo non va in bacheca';

    const segnata = (fb) => !!fb && fb.sicurezza === true;
    const gesto = (fb) => (segnata(fb) ? TOGLI : METTI);

    function sicurezzaSegnoHtml(fb) {
      if (!segnata(fb)) return '';
      return `<span class="mg-sicurezza-segno" title="${SEGNO}" aria-label="${SEGNO}" role="img">${window.SN_ICONS.lock(13)}</span>`;
    }
    // Per le righe che non si riscrivono intere (i risultati della ricerca).
    function segnoSullaRiga(riga, fb) {
      const c = riga.querySelector('.mg-sicurezza-segno');
      if (!!c === segnata(fb)) return;
      if (c) c.remove();
      else riga.querySelector('.mg-item-title')?.insertAdjacentHTML('beforebegin', sicurezzaSegnoHtml(fb));
    }

    function voceSicurezza(fb) {
      const g = gesto(fb);
      const valore = !segnata(fb);
      return { ...g, verbo: 'lock', icona: valore ? 'lock' : 'lockOpen', azione: () => impostaSicurezza(fb._id, valore) };
    }

    function reflectSicurezza(fb) {
      const g = gesto(fb);
      mgSicurezzaBtn.innerHTML = window.SN_ICONS[segnata(fb) ? 'lock' : 'lockOpen'](15);
      mgSicurezzaBtn.setAttribute('aria-label', g.testo);
      mgSicurezzaBtn.title = `${g.testo}. ${g.titolo}`;
      const testata = document.getElementById('mgSicurezzaTestata');
      if (testata) testata.innerHTML = sicurezzaSegnoHtml(fb);
    }

    function mostra(id, valore) {
      const fb = feedbackConId(id);
      if (!fb) return;
      fb.sicurezza = valore;
      if (!pagina.searchMode) renderList();
      else for (const riga of mgList.children) if (riga.dataset.id === id) segnoSullaRiga(riga, fb);
      if (pagina.selectedId === id) reflectSicurezza(fb);
    }

    // Un secondo gesto mentre il primo viaggia non si perde: vale l'ultimo voluto.
    const voluti = new Map();
    async function impostaSicurezza(id, valore) {
      const fb = feedbackConId(id);
      if (!fb || !pagina.isAdmin) return;
      let scritto = segnata(fb);
      const inViaggio = voluti.has(id);
      voluti.set(id, valore);
      mostra(id, valore);
      if (inViaggio) return;
      try {
        while (scritto !== voluti.get(id)) {
          const v = voluti.get(id);
          const r = await sendToMain({ type: 'feedback_update', id, sicurezza: v });
          if (!r || r.ok === false) throw new Error((r && r.error) || 'il server non ha risposto.');
          scritto = v;
        }
      } catch (e) {
        const voluto = voluti.get(id);
        if (voluto === scritto) return;
        const chi = FB.formatNum(fb.seq, fb.subSeq);
        toast(`${chi ? `#${chi}` : 'La segnalazione'} ${scritto ? 'resta' : 'non è'} segnata come problema di sicurezza: ${e.message || 'il server non ha risposto.'}`,
          'err', 12000, { testo: 'Riprova', fai: () => impostaSicurezza(id, voluto) });
      } finally {
        voluti.delete(id);
        // Anche riuscito: una rilettura arrivata nel mezzo può aver riportato il segno di prima.
        mostra(id, scritto);
      }
    }

    mgSicurezzaBtn.addEventListener('click', () => {
      const fb = feedbackConId(pagina.selectedId);
      if (fb) impostaSicurezza(fb._id, !segnata(fb));
    });

    return { sicurezzaSegnoHtml, segnoSullaRiga, voceSicurezza, reflectSicurezza };
  }

  window.SN_MANAGE_SICUREZZA = { init };
})();
