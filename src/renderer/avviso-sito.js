// Disegna l'avviso del sito pericoloso o sospetto che il main gli manda (#813.5). Non decide niente: bypass,
// chiusura e ritorno indietro li fa il main per la scheda coperta.
(() => {
  'use strict';
  const api = window.avvisoSito;
  if (!api) return;
  const PAROLA = 'confermo';
  // Il «Continua» del sospetto chiude l'avviso con un tasto solo: comparso mentre l'utente scriveva o cliccava nella
  // pagina, non deve prendersi l'Invio o il clic che erano per lei. patterns/una-conferma-non-e-un-avviso-sopra-un-fatto-gia-compiuto.md
  const ARMA_MS = 1000;
  // Oltre all'attesa più lunga dell'età, che manda il main, il tempo per aprire il link quando arriva.
  const MARGINE_ATTESA_MS = 4000;
  const root = document.documentElement;
  const carta = document.getElementById('carta');
  const titolo = document.getElementById('titolo');
  const corpo = document.getElementById('corpo');
  const conferma = document.getElementById('conferma');
  const parola = document.getElementById('parola');
  const indietro = document.getElementById('indietro');
  const avanti = document.getElementById('avanti');
  let stato = null;
  let timerArma = null;

  const scritta = () => parola.value.trim().toLowerCase() === PAROLA;

  function sincronizza() {
    if (stato && stato.level === 'pericoloso') avanti.disabled = !scritta();
  }

  function disegna(s) {
    stato = s;
    // Durata delle animazioni e intensità delle ombre scelte dall'utente: solo numeri, solo variabili --sn-*.
    for (const [k, v] of Object.entries((s && s.vars) || {})) {
      if (/^--sn-[a-z-]+$/.test(k) && /^[0-9.]+$/.test(String(v))) root.style.setProperty(k, String(v));
    }
    const pericoloso = s.level === 'pericoloso';
    root.dataset.livello = pericoloso ? 'pericoloso' : 'sospetto';
    titolo.textContent = s.title || (pericoloso ? 'Sito pericoloso' : 'Sito potenzialmente sospetto');
    corpo.textContent = s.body || (pericoloso
      ? 'Questo sito potrebbe essere una truffa o tentare di rubare i tuoi dati.'
      : 'Questo sito ha alcune caratteristiche sospette. Fai attenzione ai dati che inserisci.');
    // Il nome scelto da chi serve il file nel suo riquadro, riempito con textContent: nessun carattere lo chiude.
    if (s.parti) {
      corpo.replaceChildren();
      for (const p of s.parti) {
        if (typeof p === 'string') { corpo.append(p); continue; }
        const q = document.createElement('span');
        q.className = 'altrui';
        q.textContent = p.citazione;
        corpo.append(q);
      }
    }
    conferma.hidden = !pericoloso;
    indietro.textContent = s.prima ? 'Non aprire' : 'Torna indietro';
    parola.value = '';
    avanti.textContent = pericoloso ? 'Procedi comunque' : 'Continua';
    clearTimeout(timerArma);
    avanti.classList.remove('in-attesa');
    avanti.removeAttribute('aria-busy');
    avanti.disabled = true;
    if (!pericoloso) timerArma = setTimeout(() => { avanti.disabled = false; }, ARMA_MS);
    carta.hidden = false;
    try { (pericoloso ? parola : carta).focus(); } catch (_) {}
  }

  // Due verdetti a pochi millisecondi (sospetto, poi Google) possono arrivare invertiti: vale l'ultimo mandato.
  let giro = 0;
  api.onStato((s) => {
    if (!s || typeof s !== 'object') return;
    const n = Number(s.giro) || 0;
    if (n && n <= giro) return;
    giro = n || giro;
    disegna({
      scheda: String(s.scheda || ''),
      level: s.level === 'pericoloso' ? 'pericoloso' : 'sospetto',
      title: String(s.title || ''),
      body: String(s.body || ''),
      parti: Array.isArray(s.parti) && s.parti.every((p) => typeof p === 'string' || (p && typeof p.citazione === 'string')) ? s.parti : null,
      prima: Number(s.prima) > 0,
      attesaMs: Math.max(0, Number(s.attesaMs) || 0),
    });
  });

  function scegli(scelta) {
    if (!stato) return;
    api.scelta(stato.scheda, scelta, scelta === 'procedi' ? parola.value : '');
  }

  parola.addEventListener('input', sincronizza);
  parola.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && scritta()) { e.preventDefault(); scegli('procedi'); }
  });
  avanti.addEventListener('click', () => {
    if (avanti.disabled || !stato) return;
    const pericoloso = stato.level === 'pericoloso';
    // «Continua» su un link può aspettare l'età del dominio prima di aprire (#1809 r2): il tasto dice che il clic è arrivato.
    // Se nessuna risposta ridisegna o chiude l'avviso, torna premibile.
    if (!pericoloso) {
      avanti.disabled = true;
      avanti.classList.add('in-attesa');
      avanti.setAttribute('aria-busy', 'true');
      clearTimeout(timerArma);
      timerArma = setTimeout(() => { avanti.classList.remove('in-attesa'); avanti.removeAttribute('aria-busy'); avanti.disabled = false; }, stato.attesaMs + MARGINE_ATTESA_MS);
    }
    scegli(pericoloso ? 'procedi' : 'continua');
  });
  indietro.addEventListener('click', () => scegli('indietro'));

  document.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (stato) api.menu(stato.scheda, e.clientX, e.clientY);
  });
})();
