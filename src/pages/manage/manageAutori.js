// Chi ha scritto una segnalazione, nella pagina Gestione: icona, etichetta, chiave del mittente e indice per mittente.
// Tocca il DOM solo dentro init(pagina), che manage.js chiama. Prove: tests/manage-autore-segnalazione.spec.mjs.

(function () {
  'use strict';

  function init(pagina) {
    const { TH, MR, esc } = pagina;

    // Icona d'autore: qui solo la resa visiva, la classificazione sta in TH.authorKind. Le tre
    // automazioni restano separate: conta se un ritrovamento nasce esplorando o verificando.
    const AUTHOR_META = {
      owner:    { icon: '👑', label: 'Owner' },
      user:     { icon: '👤', label: 'Utente' },
      filo:     { icon: '🧵', label: 'Filo (per conto di un utente)' },
      prober:   { icon: '🔍', label: 'Claude (esplorazione)' },
      worker:   { icon: '🔧', label: 'Claude (sviluppo)' },
      verifier: { icon: '🧪', label: 'Claude (verifica)' },
      // I rilievi rimasti fuori dal giro di correzione (feedback #561:
      // esterni al lavoro, o interni messi da parte dal bilancio), aperti dal
      // server uno per rilievo, figli #N.k, a priorità 1 (#2269): categoria
      // propria, così leggendo la coda si vede che nasce da una verifica, non da
      // un'esplorazione.
      residuo:  { icon: '🧹', label: 'Claude (rilievi derivati da una verifica)' },
      // Sessione locale: Claude in chat con l'owner, sulla sua macchina. Icona
      // "computer" perché è l'unica delle istanze che lavora DAVANTI a lui: le
      // altre girano da sole, questa nasce da una conversazione.
      local:    { icon: '💻', label: 'Claude (sessione locale)' },
      // Lo apre il server quando una versione non si costruisce (#1002): non è Claude, ed è lavoro che ferma le uscite.
      costruzione: { icon: '🏗️', label: 'Allarme della pubblicazione' },
      claude:   { icon: '🤖', label: 'Claude (ruolo non indicato)' },
    };
    // Dal feedback, non dal clientId: un nome riservato senza prova è un utente come gli altri (#912).
    function authorKindOf(fb) {
      return (TH && TH.authorKind) ? TH.authorKind(fb || {}) : 'user';
    }
    // Quello che Filo manda dalla copia dell'owner porta la sua prova (#953): l'etichetta lo dice, la categoria no.
    const PER_CONTO_OWNER = {
      owner: { icon: AUTHOR_META.owner.icon, label: 'Owner (scritto da Filo)' },
      filo:  { icon: AUTHOR_META.filo.icon, label: 'Filo (per conto dell\'owner)' },
    };
    function authorMetaOf(fb) {
      const kind = authorKindOf(fb);
      if (PER_CONTO_OWNER[kind] && TH && TH.filoPerConto && TH.filoPerConto(fb || {}) === 'owner') return PER_CONTO_OWNER[kind];
      return AUTHOR_META[kind] || AUTHOR_META.user;
    }
    function authorIconHtml(fb) {
      const m = authorMetaOf(fb);
      return `<span class="mg-item-author" title="Scritto da: ${esc(m.label)}" aria-label="Scritto da ${esc(m.label)}">${m.icon}</span>`;
    }
    // Etichetta del mittente. Solo per gli utenti si mostra un pezzo di identificativo: è l'unica
    // cosa che li distingue; altrove sarebbe rumore.
    function senderLabel(fb) {
      const kind = authorKindOf(fb);
      const m = authorMetaOf(fb);
      if (kind !== 'user') return `${m.icon} ${m.label}`;
      // Senza il nome riservato che si era dato: ne mostrerebbe la firma.
      const id = String((fb && fb.clientId) || '').trim().replace(/^(non-provato:)?(owner|routine|agent|local):/i, '');
      const short = id.slice(0, 8);
      return short ? `${m.icon} ${m.label} · ${short}…` : `${m.icon} ${m.label}`;
    }

    // Rango di categoria per l'ordinamento "per creatore" (raggruppa gli autori
    // dello stesso tipo, poi per clientId così lo stesso mittente resta unito).
    // Le automazioni restano raggruppate fra loro (e fra owner/utente e Filo, come
    // prima); dentro il gruppo l'ordine va dal lavoro sul codice all'esplorazione.
    // Ordine "per creatore": prima le persone (owner, utenti), poi le istanze di
    // Claude — la sessione locale in testa, perché è quella che lavora insieme
    // all'owner — e in fondo Filo che scrive per conto di un utente.
    const AUTHOR_RANK = { owner: 0, user: 1, local: 2, worker: 3, verifier: 4, residuo: 5, prober: 6, costruzione: 7, claude: 8, filo: 9 };

    // Indice per mittente (il pannello laterale lo usa). Si rifà a ogni
    // caricamento e a ogni giro di aggiornamento.
    // Chiave del mittente = la stessa del server: chi copia il clientId dell'owner senza prova sta in un gruppo suo.
    function chiaveServerMittente(fb) {
      return (MR.effectiveClientId ? MR.effectiveClientId(fb) : String((fb && fb.clientId) || '')) || '__anon__';
    }
    // Il pannello tiene a parte anche ciò che Filo manda con la prova dell'owner, non con gli estranei dello stesso
    // nome (#953). Il prefisso è su ogni chiave: nessun clientId scelto apposta entra in quel gruppo.
    function senderKeyOf(fb) {
      const perOwner = authorKindOf(fb) === 'filo' && !!(TH && TH.filoPerConto) && TH.filoPerConto(fb || {}) === 'owner';
      return (perOwner ? 'owner|' : 'm|') + chiaveServerMittente(fb);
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
      AUTHOR_META, AUTHOR_RANK, authorKindOf, authorMetaOf, authorIconHtml, senderLabel, senderKeyOf,
      chiaveServerMittente, mittenteDaChiave, reindexByClient,
    };
  }

  window.SN_MANAGE_AUTORI = { init };
})();
