// I numeri di versione di Filo e le regole di chi ne ritira una (#2120): le stesse per l'aggiornamento, per Gestione e per
// la chat dell'owner. Logica pura: chi installa è src/main/updater.js, chi scrive src/main/services/versioniRitirate.js.
// Prove: tests/unit/versioniRitirate.test.mjs, tests/unit/versioniRitirateChat.test.mjs.
(function (global) {
  'use strict';

  function parti(v) {
    const m = /^v?(\d+)\.(\d+)\.(\d+)/.exec(String(v == null ? '' : v).trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }

  // -1, 0 o 1; null se una delle due non è una versione.
  function confrontaVersioni(a, b) {
    const pa = parti(a);
    const pb = parti(b);
    if (!pa || !pb) return null;
    for (let i = 0; i < 3; i++) {
      if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
    }
    return 0;
  }

  // «v0.3.12» e «0.3.12» sono la stessa versione; tutto il resto non lo è, anche «0.3» o «0.3.12-beta».
  function versionePulita(v) {
    const m = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})$/.exec(String(v == null ? '' : v).trim());
    return m ? `${Number(m[1])}.${Number(m[2])}.${Number(m[3])}` : null;
  }

  // Dalla più nuova, senza doppioni.
  function ordinate(versioni) {
    return [...new Set(versioni)].sort((a, b) => confrontaVersioni(b, a));
  }

  /** La versione che si vuole ritirare o rimettere: { ok, versione } o { ok:false, testo }. `pubblicate` null = non lette. PURA. */
  function controlla(testo, ritirata, pubblicate) {
    const versione = versionePulita(testo);
    if (!versione) return { ok: false, testo: 'Scrivi il numero intero della versione, per esempio 0.3.12.' };
    if (ritirata && pubblicate && pubblicate.length && !pubblicate.includes(versione)) {
      return { ok: false, testo: `La ${versione} non risulta pubblicata: controlla il numero.` };
    }
    return { ok: true, versione };
  }

  const conSenza = (elenco, versione, ritirata) => (ritirata ? ordinate([...elenco, versione]) : elenco.filter((v) => v !== versione));

  const AVVISO_ULTIMA = 'È l’ultima pubblicata: da filo.red si scarica ancora, finché non la togli anche da GitHub.';

  // ── La voce per la chat dell'owner (src/shared/impostazioniGestione.js) ─────
  // Il canale cambia una versione alla volta, così due installazioni dell'owner non si cancellano a vicenda: l'elenco
  // intero qui non si riscrive mai, nemmeno annullando.
  function cambioFra(prima, dopo) {
    const entra = dopo.filter((v) => !prima.includes(v));
    const esce = prima.filter((v) => !dopo.includes(v));
    return entra.length + esce.length === 1 ? { versione: entra[0] || esce[0], ritirata: entra.length === 1 } : null;
  }

  const DETTO = /^(?:(ritira|aggiungi|togli dal giro|blocca)|(rimetti|togli|riammetti|sblocca))?\s*:?\s*(?:la\s+|versione\s+)*(\S+)$/i;
  function daTesto(raw, { attuale, risposta } = {}) {
    const ora = Array.isArray(attuale) ? attuale : [];
    const m = DETTO.exec((Array.isArray(raw) ? raw.join(' ') : String(raw)).trim());
    if (!m) return { ok: false, testo: 'Versioni ritirate: una versione alla volta, «ritira 0.3.12» o «rimetti 0.3.12».' };
    const ritirata = !m[2];
    const c = controlla(m[3], ritirata, risposta && risposta.pubblicate);
    return c.ok ? { ok: true, valore: conSenza(ora, c.versione, ritirata) } : c;
  }

  const voce = () => ({
    gruppo: 'versioni', sezione: 'stats', campo: 'ritirate', chiave: 'versioniRitirate', nome: 'Versioni ritirate', tipo: 'elenco',
    alias: ['versione ritirata', 'ritirare una versione', 'ritira versione'], vuoto: 'nessuna',
    // Rimettere una versione toglie un controllo: vale la parola «conferma».
    allenta: 'toglie',
    aiuto: 'Filo non scarica e non installa più una versione ritirata, nemmeno se è già pronta. Chi ce l’ha riceve un avviso e poi la versione che la sostituisce.',
    dentro: (r) => r.ritirate,
    ammessi: () => '«ritira 0.3.12» o «rimetti 0.3.12», una versione alla volta',
    daTesto,
    scrivi: (x, _risposta, prima) => { const c = cambioFra(prima || [], x); return c && { type: 'VERSIONI_RITIRATE_SET', ...c }; },
    // Annullando si disfa solo quel cambio: una versione ritirata nel frattempo resta ritirata.
    annullo: (ora, { prima, dopo }) => { const c = cambioFra(prima, dopo); return c ? conSenza(ora, c.versione, !c.ritirata) : prima; },
  });

  global.SN_VERSIONI_RITIRATE = Object.freeze({ confrontaVersioni, versionePulita, ordinate, controlla, conSenza, AVVISO_ULTIMA, voce });
})(typeof globalThis !== 'undefined' ? globalThis : this);
