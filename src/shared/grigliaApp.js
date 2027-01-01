// La griglia di app di Filo, come conti: tre colonne, app da una cella o più (widget), e dove va a finire ognuna quando se
// ne muove una. La usano la home (carteHome.js) e la barra destra (pannelliApp.js); chi disegna non decide niente.

(function (global) {
  'use strict';

  const COLONNE = 3;
  // Un verso nella griglia: una riga su o giù, un posto prima o dopo.
  const PASSI = Object.freeze({ su: -COLONNE, giu: COLONNE, prima: -1, dopo: 1, sinistra: -1, destra: 1 });
  // Oltre, un salvato rovinato farebbe disegnare migliaia di righe vuote.
  const RIGHE_MASSIME = 200;

  const riga = (c) => Math.floor(c / COLONNE);
  const colonna = (c) => c % COLONNE;
  const intero = (n, min, max) => (Number.isInteger(n) && n >= min && n <= max ? n : null);
  // I posti sono { id, c, w, h }: `c` è la cella in alto a sinistra, contata da 0 riga per riga.
  function celle(p) {
    const out = [];
    for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) out.push(p.c + y * COLONNE + x);
    return out;
  }
  const occupate = (posti) => { const m = new Map(); for (const p of posti) for (const c of celle(p)) m.set(c, p.id); return m; };
  const inOrdine = (posti) => posti.slice().sort((a, b) => a.c - b.c);
  // Un widget largo non esce a destra: la sua cella si sposta quanto basta.
  const dentro = (c, w) => riga(c) * COLONNE + Math.min(colonna(c), COLONNE - w);
  const siToccano = (a, b) => riga(a.c) < riga(b.c) + b.h && riga(b.c) < riga(a.c) + a.h && colonna(a.c) < colonna(b.c) + b.w && colonna(b.c) < colonna(a.c) + a.w;

  // La prima cella dove un'app di w×h ci sta, dall'alto. `celleMax`: quante ne ha la griglia (la home); -1 se è piena.
  function libera(posti, w = 1, h = 1, celleMax = Infinity) {
    const piene = occupate(posti);
    for (let c = 0; c < Math.min(celleMax, COLONNE * (RIGHE_MASSIME + 20)); c++) {
      if (colonna(c) + w > COLONNE) continue;
      const mie = celle({ c, w, h });
      if (mie[mie.length - 1] < celleMax && mie.every((x) => !piene.has(x))) return c;
    }
    return -1;
  }

  // Una riga rimasta tutta vuota si chiude; un buco dentro una riga resta, e nient'altro si muove.
  function senzaRigheVuote(posti) {
    const righe = new Set();
    for (const p of posti) for (let y = 0; y < p.h; y++) righe.add(riga(p.c) + y);
    const su = (r) => { let n = 0; for (let i = 0; i < r; i++) if (!righe.has(i)) n++; return n; };
    return posti.map((p) => ({ ...p, c: p.c - su(riga(p.c)) * COLONNE }));
  }

  // Le altre scendono quanto serve a fare posto a chi è già `messo`.
  function scendono(altri, messo) {
    const fatti = [messo];
    for (const p of inOrdine(altri)) {
      let q = p;
      while (fatti.some((f) => siToccano(f, q))) q = { ...q, c: q.c + COLONNE };
      fatti.push(q);
    }
    return fatti;
  }

  // `id` nella cella `c`. Chi ci stava prende il posto lasciato libero, così nient'altro si muove; se lì non ci sta, le app
  // sotto scendono. Chi arriva da fuori manda l'app che trova nel primo posto libero, o fuori se la griglia è piena.
  // opts: { w, h, celleMax } → { posti, fuori }
  function posa(posti, id, c, opts = {}) {
    const prima = posti.find((p) => p.id === id) || null;
    const w = opts.w || (prima ? prima.w : 1);
    const h = opts.h || (prima ? prima.h : 1);
    const mio = { id, c: dentro(c, w), w, h };
    const altri = posti.filter((p) => p.id !== id);
    const sotto = inOrdine(altri.filter((p) => siToccano(p, mio)));
    const fermi = altri.filter((p) => !sotto.includes(p));
    if (!sotto.length) return { posti: [...fermi, mio], fuori: [] };
    if (!prima) {
      if (w * h > 1 || sotto.some((p) => p.w * p.h > 1)) return { posti: scendono(altri, mio), fuori: [] };
      const messi = [...fermi, mio];
      const posto = libera(messi, 1, 1, opts.celleMax);
      return posto < 0 ? { posti: messi, fuori: [sotto[0].id] } : { posti: [...messi, { ...sotto[0], c: posto }], fuori: [] };
    }
    const messi = [...fermi, mio];
    const lasciate = new Set(celle(prima));
    for (const p of sotto) {
      const ciSta = (x) => x >= 0 && colonna(x) + p.w <= COLONNE && celle({ ...p, c: x }).every((y) => lasciate.has(y)) && !messi.some((m) => siToccano(m, { ...p, c: x }));
      // Prima lo stesso posto dentro il blocco che si scambia, poi la stessa colonna, poi dove capita.
      const dove = [p.c - mio.c + prima.c, ...[...lasciate].filter((x) => colonna(x) === colonna(p.c)), ...lasciate].find(ciSta);
      if (dove === undefined) return { posti: scendono(altri, mio), fuori: [] };
      messi.push({ ...p, c: dove });
    }
    return { posti: messi, fuori: [] };
  }

  // `id` prende il posto di `con`, che gli resta accanto: le icone in mezzo scorrono di uno fino al primo buco (quello
  // lasciato da `id`, se c'era), saltando i widget. Dove uno dei due è un widget scendono le righe.
  function accanto(posti, id, con, w = 1, h = 1) {
    const rif = posti.find((p) => p.id === con);
    const prima = posti.find((p) => p.id === id);
    const altri = togli(posti, id);
    if (w * h > 1 || rif.w * rif.h > 1) return scendono(altri, { id, c: dentro(rif.c, w), w, h });
    const larghi = altri.filter((p) => p.w * p.h > 1);
    const larghe = occupate(larghi);
    const icone = new Map(altri.filter((p) => p.w * p.h === 1).map((p) => [p.c, p]));
    const passo = prima && prima.w * prima.h === 1 && prima.c < rif.c ? -1 : 1;
    const avanti = (c) => { do c += passo; while (larghe.has(c)); return c; };
    let inMano = { id, w, h };
    for (let c = passo < 0 ? avanti(rif.c) : rif.c; inMano; c = avanti(c)) {
      const trovata = icone.get(c);
      icone.set(c, { ...inMano, c });
      inMano = trovata;
    }
    return [...larghi, ...icone.values()];
  }

  const togli = (posti, id) => posti.filter((p) => p.id !== id);

  function ridimensiona(posti, id, w, h) {
    const p = posti.find((x) => x.id === id);
    if (!p || (p.w === w && p.h === h)) return posti;
    return scendono(togli(posti, id), { id, c: dentro(p.c, w), w, h });
  }

  // La cella un passo più in là nel `verso`, saltando i widget: un'icona che ci entrasse sopra li farebbe scendere. null
  // al bordo. Un'app larga quanto la griglia si muove di una riga.
  function cellaNelVerso(posti, id, verso) {
    const p = posti.find((x) => x.id === id);
    if (!p) return null;
    const ultima = Math.max(...posti.map((x) => x.c + (x.h - 1) * COLONNE + x.w - 1));
    if (verso === 'cima') return p.c === 0 ? null : 0;
    if (verso === 'fondo') {
      const coda = inOrdine(posti).pop();
      if (coda.id === id) return null;
      return p.w > 1 || coda.w > 1 ? (riga(coda.c) + coda.h) * COLONNE : ultima + 1;
    }
    if (!Object.prototype.hasOwnProperty.call(PASSI, verso)) return null;
    const passo = p.w > 1 ? Math.sign(PASSI[verso]) * COLONNE : PASSI[verso];
    const larghe = occupate(posti.filter((x) => x.w * x.h > 1));
    for (let c = p.c + passo; c >= 0 && c <= ultima; c += passo) {
      if (p.w > 1) { if (riga(c) + p.h - 1 <= riga(ultima)) return c; } else if (!larghe.has(c)) return c;
    }
    return null;
  }

  // Un salvato qualunque diventa una griglia che si può disegnare. `misureDi(id)` → le misure che l'app può avere, la prima
  // è la sua; niente se l'app non esiste più.
  function normalizza(raw, misureDi) {
    const visti = new Set();
    let out = [];
    for (const v of Array.isArray(raw) ? raw : []) {
      const misure = v && typeof v.id === 'string' && !visti.has(v.id) ? misureDi(v.id) : null;
      if (!misure) continue;
      visti.add(v.id);
      const [w, h] = misure.find((m) => m[0] === v.w && m[1] === v.h) || misure[0];
      out.push({ id: v.id, c: intero(v.c, 0, COLONNE * RIGHE_MASSIME), w, h });
    }
    const messi = [];
    for (const p of [...inOrdine(out.filter((x) => x.c !== null)), ...out.filter((x) => x.c === null)]) {
      let c = p.c === null ? libera(messi, p.w, p.h) : dentro(p.c, p.w);
      while (messi.some((m) => siToccano(m, { ...p, c }))) c += COLONNE;
      messi.push({ ...p, c });
    }
    out = senzaRigheVuote(messi);
    return inOrdine(out);
  }

  global.SN_GRIGLIA_APP = Object.freeze({
    COLONNE, PASSI, riga, colonna, celle, dentro, occupate, inOrdine, libera, posa, accanto, togli, ridimensiona, cellaNelVerso, senzaRigheVuote, normalizza,
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
