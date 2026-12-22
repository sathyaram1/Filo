// Le spiegazioni preparate per una pagina che l'utente sta leggendo: una chiamata sola in cui il modello sceglie le
// parole e le spiega. Qui la domanda, la lettura della risposta e quando non si fa; privacy e tetti stanno in
// handlers/ai.js, il «sta leggendo» in src/content/spiegaPagina.js. Prove: tests/unit/spiegazioniPagina.test.mjs.
'use strict';

const LIMITI = Object.freeze({
  // Circa 4.000 token: un articolo lungo intero. Oltre, le parole in fondo si spiegano alla selezione, come sempre.
  TESTO: 12000,
  TITOLO: 300,
  // Una pagina più corta si legge prima che la risposta arrivi.
  TESTO_MIN: 1500,
  // Quante se ne chiedono, e quante se ne accettano da un modello che esagera.
  CHIESTE: 30,
  VOCI: 60,
  TERMINE: 120,
  SPIEGAZIONE: 400,
});

const ISTRUZIONI = [
  'Un utente italiano sta leggendo la pagina web qui sotto. Prepara le spiegazioni che probabilmente chiederà '
    + 'selezionando una parola o una frase breve.',
  `Scegli tu cosa spiegare, al massimo ${LIMITI.CHIESTE} voci, dalla più probabile: nomi propri poco noti, termini `
    + 'tecnici, sigle, gergo, parole rare. Se la pagina è in un\'altra lingua scegli le parole, i modi di dire e le frasi '
    + 'brevi difficili per un italiano. Salta le parole comuni, quelle che la pagina spiega già, quelle che nella pagina '
    + 'hanno più di un significato, e gli importi o le misure da convertire. Poche voci buone valgono più di tante.',
  'Ogni spiegazione è in italiano, al massimo 100 caratteri, nel senso che la parola ha in questa pagina. Per una parola '
    + 'o una frase in un\'altra lingua è la sua traduzione, senza etichette.',
  'Rispondi con una riga di JSON per voce e nient\'altro, col termine copiato dalla pagina lettera per lettera:\n'
    + '{"t":"termine","s":"spiegazione"}',
].join('\n\n');

const unaRiga = (s) => String(s || '').replace(/\s+/g, ' ').trim();

// Il taglio cade fra due capoversi: mezza frase in fondo farebbe spiegare una parola monca.
function testoDaMandare(testo) {
  const t = String(testo || '').trim();
  if (t.length <= LIMITI.TESTO) return t;
  const capo = t.lastIndexOf('\n', LIMITI.TESTO);
  return t.slice(0, capo > LIMITI.TESTO / 2 ? capo : LIMITI.TESTO);
}

function domanda({ titolo, testo }) {
  return [
    { role: 'system', content: ISTRUZIONI },
    { role: 'user', content: globalThis.SN_ESTERNO.imbustaCampi({
      tipo: 'TESTO_IN_PAGINA', campi: { Titolo: unaRiga(titolo).slice(0, LIMITI.TITOLO) }, corpo: testoDaMandare(testo),
    }) },
  ];
}

// Una riga per voce, così di una risposta tagliata restano quelle intere. Vale solo un termine che sta davvero nella
// pagina: gli altri nessuno li può selezionare. PURA.
function leggi(risposta, testo) {
  const pagina = unaRiga(testo).toLowerCase();
  const voci = [];
  const viste = new Set();
  for (const m of String(risposta || '').matchAll(/\{[^{}]*\}/g)) {
    let v = null;
    try { v = JSON.parse(m[0]); } catch (_) { continue; }
    if (!v || typeof v.t !== 'string' || typeof v.s !== 'string') continue;
    const t = unaRiga(v.t);
    const s = unaRiga(v.s);
    const k = t.toLowerCase();
    if (t.length < 2 || t.length > LIMITI.TERMINE || !s || s.length > LIMITI.SPIEGAZIONE || viste.has(k) || !pagina.includes(k)) continue;
    viste.add(k);
    voci.push({ t, s });
    if (voci.length >= LIMITI.VOCI) break;
  }
  return voci;
}

// Perché questa pagina non si prepara, o ''. `win` è la finestra di chi chiede: solo la pagina che si ha davanti.
function motivoFermo(msg, sender, { settings, win } = {}) {
  if (!settings || !settings.spiegaPagina || settings.spiegaPagina.enabled !== true) return 'SPENTA';
  // Senza un modello la chiamata fallirebbe a ogni pagina, e i contatori la conterebbero come un guasto.
  if (!String((settings.models || {})[globalThis.SN_CONST.ACTIONS.EXPLAIN_PAGE] || '').trim()) return 'SENZA_MODELLO';
  const tm = win && win._filoTabs;
  const davanti = tm && Array.isArray(tm.tabs) ? tm.tabs.find((t) => t && t.id === tm.activeId) : null;
  try {
    if (!davanti || !davanti.view || davanti.view.webContents !== sender.wc || win.isMinimized()) return 'DIETRO';
  } catch (_) { return 'DIETRO'; }
  if (String((msg.payload && msg.payload.testo) || '').trim().length < LIMITI.TESTO_MIN) return 'CORTA';
  return '';
}

module.exports = { LIMITI, ISTRUZIONI, testoDaMandare, domanda, leggi, motivoFermo };
