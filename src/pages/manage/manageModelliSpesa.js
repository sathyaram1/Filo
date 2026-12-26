// Gestione → Modelli di supporto: quanto ha speso il server con ogni slot, ieri e nelle ultime due settimane (#3431).
// Un numero che non si sa è un trattino, mai zero; la riga c'è da subito, così l'arrivo dei numeri non sposta la pagina.
// Prove: tests/manage-modelli-spesa.spec.mjs.

(function () {
  'use strict';

  const TIPO = (window.SN_MSG && window.SN_MSG.MSG && window.SN_MSG.MSG.COSTI_MODELLI_GET) || 'costi_modelli_get';
  const PERIODI = [['ieri', 'ieri'], ['settimana', 'questa settimana'], ['prima', 'la scorsa']];
  const VUOTO = { chiamate: 0, spesa: 0, senzaCosto: 0 };

  function soldi(v) {
    if (v === null || v === undefined || !Number.isFinite(Number(v))) return '–';
    const n = Number(v);
    // Lo spazio che non va a capo: nella colonna stretta il dollaro finiva da solo sulla riga dopo.
    if (n > 0 && n < 0.01) return 'meno di 0,01\u00a0$';
    return `${n.toLocaleString('it-IT', { useGrouping: true, minimumFractionDigits: n ? 2 : 0, maximumFractionDigits: 2 })}\u00a0$`;
  }

  const frase = (r) => PERIODI.map(([k, nome]) => `${nome} ${soldi(r ? r[k].spesa : null)}`).join(', ');

  function spiega(r) {
    const chiamate = `Chiamate: ${PERIODI.map(([k, nome]) => `${nome} ${r[k].chiamate.toLocaleString('it-IT', { useGrouping: true })}`).join(', ')}.`;
    const mute = r.settimana.senzaCosto + r.prima.senzaCosto;
    return [chiamate,
      mute ? `Di ${mute === 1 ? 'una chiamata' : `${mute} chiamate`} il costo non è arrivato: la spesa vera è più alta.` : '',
      r.modelli.length ? `Modelli: ${r.modelli.join(', ')}.` : ''].filter(Boolean).join('\n');
  }

  function init({ sendToMain }) {
    const slots = document.getElementById('mgSmSlots');
    if (!slots) return { carica: async () => {} };
    const righe = new Map();
    for (const el of slots.querySelectorAll('.mg-sm-slot[data-slot]')) {
      const s = document.createElement('span');
      s.className = 'mg-sm-slot-desc mg-sm-slot-spesa';
      s.textContent = `Spesa: ${frase(null)}`;
      el.appendChild(s);
      righe.set(el.dataset.slot, s);
    }
    // Le chiamate del server che non hanno uno slot (la misura di un giudice, il menu di filo.red), o il guasto.
    const sotto = document.createElement('div');
    sotto.className = 'mg-sm-spesa-altro';
    sotto.setAttribute('role', 'status');
    sotto.hidden = true;
    slots.appendChild(sotto);

    function guasto(errore) {
      sotto.textContent = '';
      const testo = document.createElement('span');
      testo.textContent = `Non riesco a leggere la spesa. ${errore || ''}`.trim();
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'sn-btn sn-btn-secondary';
      b.textContent = 'Riprova';
      b.title = 'Rilegge la spesa dal server';
      b.addEventListener('click', () => { b.disabled = true; carica(); });
      sotto.append(testo, b);
      sotto.hidden = false;
    }

    function mostra(lette) {
      const perSlot = new Map(lette.map((r) => [r.slot, r]));
      for (const [slot, el] of righe) {
        // Uno slot senza riga non ha chiamato nessun modello nelle due settimane: lì zero è il numero vero.
        const r = perSlot.get(slot) || { ieri: VUOTO, settimana: VUOTO, prima: VUOTO, modelli: [] };
        el.textContent = `Spesa: ${frase(r)}`;
        el.title = spiega(r);
      }
      const altre = lette.filter((r) => !righe.has(r.slot));
      sotto.textContent = '';
      for (const r of altre) {
        const riga = document.createElement('div');
        riga.textContent = `Anche ${r.nome}: ${frase(r)}`;
        riga.title = spiega(r);
        sotto.appendChild(riga);
      }
      sotto.hidden = !altre.length;
    }

    let inVolo = null;
    function carica() {
      if (!inVolo) {
        inVolo = Promise.resolve().then(() => sendToMain({ type: TIPO }))
          .then((r) => { if (r && r.ok && Array.isArray(r.righe)) mostra(r.righe); else guasto(r && r.error); })
          .catch(() => guasto(''))
          .finally(() => { inVolo = null; });
      }
      return inVolo;
    }
    return { carica };
  }

  window.SN_MANAGE_MODELLI_SPESA = { init };
})();
