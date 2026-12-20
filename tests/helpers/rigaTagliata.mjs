// Quanto si legge davvero di una riga a una linea a pezzi (le parole prima del primo riquadro, il suo valore, quello che
// segue) e dove la riga taglia senza puntini. Lo usano le prove di #2662.3.

// `loc`: il contenitore della riga (`.dash-cambio-testo`, `.dash-activity-seg-label`).
export const letto = (loc) => loc.evaluate((t) => {
  // Al pixel frazionario: a Chromium basta un centesimo di troppo per mettere i puntini, e scrollWidth arrotonda.
  // Un contenitore flessibile guarda i suoi pezzi, non il testo dentro di loro, che li taglia già coi puntini loro.
  const destra = (n) => {
    const r = document.createRange();
    if (n.nodeType === 3) r.selectNodeContents(n); else if (/flex/.test(getComputedStyle(n.parentElement).display)) return n.getBoundingClientRect().right;
    else r.selectNodeContents(n);
    return r.getBoundingClientRect().right;
  };
  const taglia = (a) => {
    const cs = getComputedStyle(a);
    if (cs.overflowX === 'visible') return false;
    const fine = a.getBoundingClientRect().right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth);
    const pezzi = /flex/.test(cs.display) ? [...a.childNodes] : [a];
    return pezzi.some((n) => (n === a ? (() => { const r = document.createRange(); r.selectNodeContents(a); return r.getBoundingClientRect().right; })() : destra(n)) > fine + 0.01);
  };
  const primo = t.querySelector('.dash-altrui');
  const conta = { prima: 0, valore: 0, dopo: 0, primaTot: 0, valoreTot: 0, dopoTot: 0 };
  const nodi = [];
  const giro = (n) => { for (const c of n.childNodes) if (c.nodeType === 3) nodi.push(c); else giro(c); };
  giro(t);
  for (const n of nodi) {
    const dove = primo && primo.contains(n) ? 'valore'
      : (primo && (primo.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) ? 'dopo' : 'prima');
    // Chi taglia la lettera: i suoi antenati con l'overflow chiuso, fino alla riga intera.
    const chiusi = [];
    for (let a = n.parentElement; a && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).overflowX !== 'visible') chiusi.push(a);
    }
    let viste = 0;
    for (let i = 0; i < n.textContent.length; i++) {
      if (!n.textContent[i].trim()) continue;
      conta[`${dove}Tot`]++;
      const range = document.createRange();
      range.setStart(n, i); range.setEnd(n, i + 1);
      const b = range.getBoundingClientRect();
      if (b.width && chiusi.every((a) => b.right <= a.getBoundingClientRect().right + 0.5)) viste++;
    }
    // L'ultima lettera di un pezzo tagliato coi puntini la copre il «…».
    if (viste && chiusi.some(taglia)) viste--;
    conta[dove] += viste;
  }
  const silenziosi = [t, ...t.querySelectorAll('*')]
    .filter((a) => taglia(a) && (getComputedStyle(a).textOverflow !== 'ellipsis' || /flex|grid/.test(getComputedStyle(a).display)))
    .map((a) => a.className || a.tagName);
  return { ...conta, valoreTagliato: !!primo && taglia(primo), silenziosi };
});
