// Chi ha aperto una segnalazione, nella pagina Gestione: la parola dell'origine, chiave del mittente e indice per
// mittente. L'origine e l'autore li calcola shared/mittenti.js. Prove: tests/manage-origine.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { MR, esc } = pagina;
    const M = window.SN_MITTENTI;

    const autoreTesto = (fb) => `Scritto da: ${M.autoreDi(fb)}`;
    const origineTesto = (fb) => M.etichettaOrigine(M.origineDi(fb));

    // Nella riga della lista. Il clic è quello della riga: qui solo la parola e, passandoci sopra, l'autore.
    function parolaOrigineHtml(fb) {
      const parola = origineTesto(fb);
      return `<span class="mg-item-author" data-origine="${esc(M.origineDi(fb))}" title="${esc(autoreTesto(fb))}"`
        + ` aria-label="${esc(`${parola}. ${autoreTesto(fb)}`)}">${esc(parola)}</span>`;
    }

    // «Per origine»: le tre nel loro ordine, dentro ognuna gli autori vicini, e lo stesso mittente unito.
    function rangoOrigine(fb) {
      const autori = M.ORIGINI.flatMap((o) => M.autoriDi(o.key));
      const i = autori.findIndex((a) => M.autoreDi(fb).startsWith(a));
      return M.ORIGINI.findIndex((o) => o.key === M.origineDi(fb)) * 100 + (i < 0 ? 99 : i);
    }

    // Indice per mittente (il pannello laterale lo usa). Si rifà a ogni
    // caricamento e a ogni giro di aggiornamento.
    // Chiave del mittente = la stessa del server: chi copia il clientId dell'owner senza prova sta in un gruppo suo.
    function chiaveServerMittente(fb) {
      return (MR.effectiveClientId ? MR.effectiveClientId(fb) : String((fb && fb.clientId) || '')) || '__anon__';
    }
    // Il pannello tiene a parte anche ciò che Filo manda con la prova dell'owner, non con gli estranei dello stesso
    // nome (#953). Il prefisso è su ogni chiave: nessun clientId scelto apposta entra in quel gruppo.
    function senderKeyOf(fb) {
      return (M.filoDellOwner(fb) ? 'owner|' : 'm|') + chiaveServerMittente(fb);
    }
    function mittenteDaChiave(key) {
      const s = String(key || '');
      return s.slice(s.indexOf('|') + 1);
    }
    function reindexByClient() {
      pagina.allByClient = {};
      for (const fb of pagina.allFeedbacks) {
        const c = senderKeyOf(fb);
        if (!pagina.allByClient[c]) pagina.allByClient[c] = [];
        pagina.allByClient[c].push(fb);
      }
    }

    return {
      autoreTesto, origineTesto, parolaOrigineHtml, rangoOrigine, senderKeyOf,
      chiaveServerMittente, mittenteDaChiave, reindexByClient,
    };
  }

  window.SN_MANAGE_AUTORI = { init };
})();
