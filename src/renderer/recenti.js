// L'elenco delle schede recenti di Ctrl+Tab (#2376): disegna le righe e la scelta che manda il main, e gli dice la riga
// cliccata. Quando compare e quale scheda viene davanti lo decide tabs.js.

(() => {
  const api = window.recenti;
  const elenco = document.getElementById('elenco');
  const NOME_VAR = /^--[a-z][a-z0-9-]*$/;
  let giro = null;
  let margine = 0;

  function tema(d) {
    const root = document.documentElement;
    root.classList.toggle('scuro', !!d.scuro);
    for (const [k, v] of Object.entries(d.vars || {})) if (NOME_VAR.test(k) && typeof v === 'string') root.style.setProperty(k, v);
  }

  function icona(v) {
    if (typeof v.icona === 'string' && v.icona.startsWith('data:image/')) {
      const img = document.createElement('img');
      img.className = 'icona';
      img.alt = '';
      img.draggable = false;
      img.src = v.icona;
      return img;
    }
    const l = document.createElement('span');
    l.className = 'icona lettera';
    // La prima lettera del sito (di un indirizzo numerico, del titolo).
    const lettera = String(v.indirizzo || '').match(/[a-z]/i) || String(v.titolo || '').match(/[^\s\p{P}]/u);
    l.textContent = (lettera ? lettera[0] : '·').toUpperCase();
    return l;
  }

  function evidenzia(i) {
    const righe = elenco.children;
    for (let k = 0; k < righe.length; k++) {
      righe[k].classList.toggle('scelta', k === i);
      righe[k].setAttribute('aria-selected', String(k === i));
    }
    if (righe[i]) righe[i].scrollIntoView({ block: 'nearest' });
  }

  api.onMostra((d) => {
    if (!d) return;
    giro = d.n;
    tema(d);
    margine = Math.max(0, Number(d.margine) || 0);
    document.body.style.padding = `${margine}px`;
    const righe = (Array.isArray(d.voci) ? d.voci : []).map((v, i) => {
      const riga = document.createElement('div');
      riga.className = 'riga';
      riga.setAttribute('role', 'option');
      const testi = document.createElement('div');
      testi.className = 'testi';
      const titolo = document.createElement('div');
      titolo.className = 'titolo';
      titolo.textContent = String(v.titolo || v.indirizzo || 'Scheda');
      const indirizzo = document.createElement('div');
      indirizzo.className = 'indirizzo';
      indirizzo.textContent = String(v.indirizzo || '');
      testi.append(titolo, indirizzo);
      riga.append(icona(v), testi);
      // Il titolo intero all'hover, anche quando la riga lo accorcia.
      riga.title = String(v.titolo || '');
      riga.addEventListener('click', () => { if (giro === d.n) api.scegli(d.n, i); });
      return riga;
    });
    elenco.replaceChildren(...righe);
    elenco.hidden = false;
    evidenzia(Number(d.scelta));
    requestAnimationFrame(() => api.pronto(d.n));
  });

  api.onScelta((d) => {
    if (d && d.n === giro) evidenzia(Number(d.scelta));
  });

  api.onNascondi((d) => {
    giro = null;
    elenco.hidden = true;
    elenco.replaceChildren();
    // Due fotogrammi perché il vuoto arrivi a schermo prima che la finestra sparisca.
    const n = d && d.n;
    requestAnimationFrame(() => requestAnimationFrame(() => api.vuoto(n)));
  });
})();
