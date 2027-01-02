// Quale app di Gestione è aperta, e il numero di ognuna (#4302): chi le apre, chi conta e chi le disegna si incontrano qui.
// Gli ultimi numeri restano sul PC, così ci sono già alla prima immagine della pagina. Nessun DOM.
// Prove: tests/manage-griglia.spec.mjs.

(function () {
  'use strict';

  const CHIAVE = 'filo_manage_app';
  const CHIAVE_CONTI = 'filo_manage_conti';
  // Com'era ricordata prima di #4302: una sezione con la sua scheda.
  const CHIAVE_PRIMA = 'filo_manage_sezione';

  const leggi = (k) => { try { return localStorage.getItem(k) || ''; } catch (_) { return ''; } };
  const scrivi = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch (_) {} };

  let attiva = '';
  let apre = null;
  let conti = new Map();
  let avvisa = () => {};
  let daSalvare = false;

  function ricordati() {
    try { return new Map(Object.entries(JSON.parse(leggi(CHIAVE_CONTI)) || {})); } catch (_) { return new Map(); }
  }

  window.SN_MANAGE_SCHEDA = {
    attiva: () => attiva,
    imposta(id) { attiva = String(id || ''); },
    ricorda: (id) => scrivi(CHIAVE, String(id || '')),
    /** L'app con cui riaprire: l'ultima usata, o null la prima volta. */
    ultima() {
      const sua = leggi(CHIAVE);
      if (sua) return sua;
      const prima = window.SN_MANAGE_REVIEW.leggiSceltaSezione(leggi(CHIAVE_PRIMA));
      return prima ? prima.schede[prima.sezione] : null;
    },
    /** Apre un'app da una parte che non riceve `pagina`. */
    apri: (id) => !!apre && apre(id),
    collega(x) { if (x.apre) apre = x.apre; if (x.avvisa) avvisa = x.avvisa; },

    /** { testo, titolo?, urgente?, arrivi? } o null se non si sa. */
    conto: (id) => conti.get(id) || null,
    scriviConto(id, v) {
      const prima = JSON.stringify(conti.get(id) || null);
      if (v) conti.set(id, v); else conti.delete(id);
      if (prima === JSON.stringify(v || null)) return;
      if (daSalvare) return;
      daSalvare = true;
      queueMicrotask(() => { daSalvare = false; avvisa(); });
    },
    /** I numeri di chi gestisce Filo: all'apertura quelli dell'ultima volta, e nessuno per chiunque altro. */
    riprendiConti() { for (const [id, v] of ricordati()) if (!conti.has(id)) conti.set(id, v); },
    tieniConti() { scrivi(CHIAVE_CONTI, JSON.stringify(Object.fromEntries([...conti].map(([id, v]) => [id, { ...v, arrivi: undefined }])))); },
    dimenticaConti() { conti = new Map(); scrivi(CHIAVE_CONTI, ''); avvisa(); },
  };
})();
