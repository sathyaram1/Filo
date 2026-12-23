// I lettori audio e video di una scheda: play, pausa, e se l'ultimo suono era solo un avviso (#1397, #1686.2).
// Quelli fuori dal documento o dentro un componente chiuso li conosce solo la sonda (src/preload/media-staccati.js).
// Prove: tests/chat-riprendi-audio.spec.mjs.
'use strict';

const { ipcMain } = require('electron');
const { riquadroArrivato } = require('../services/riquadroArrivato');

// La sonda risponde subito; tace solo in un riquadro bloccato o non ancora pronto.
const ATTESA_MS = 700;
// play() si risolve a file arrivato, su una rete lenta anche dopo secondi.
const ATTESA_PLAY_MS = 10_000;

// Il clic finto sulla finestra libera il blocco dell'autoplay delle schede riaperte (#145, page-preload.js): lì play()
// verrebbe rimesso in pausa subito.
const PREMI_PLAY_JS = `(async () => {
  try { window.dispatchEvent(new Event('pointerdown')); } catch (_) {}
  const media = Array.from(document.querySelectorAll('video, audio')).filter((m) => m.currentSrc || m.src);
  if (!media.length) return 'nessuno';
  if (media.some((m) => !m.paused && !m.ended)) return 'suona';
  const m = media.find((x) => x.currentTime > 0 && !x.ended) || media[0];
  try { await m.play(); return m.paused ? 'bloccato' : 'suona'; } catch (_) { return 'bloccato'; }
})()`;

const PREMI_PAUSA_JS = `(() => {
  let n = 0;
  for (const m of document.querySelectorAll('video, audio')) {
    if (!m.paused && !m.ended) { try { m.pause(); n += 1; } catch (_) {} }
  }
  return n;
})()`;

const inAttesa = new Map();
let numero = 0;
let iscritto = false;
function iscrivi() {
  if (iscritto) return;
  iscritto = true;
  ipcMain.on('filo:lettori-esito', (event, id, esito) => {
    const a = inAttesa.get(id);
    const f = event.senderFrame;
    if (!a || !f || f.frameTreeNodeId !== a.nodo) return;
    a.fine(String(esito).slice(0, 100));
  });
}

// Una domanda alla sonda di un riquadro: la risposta, o null se lì la sonda non c'è o non risponde.
function chiedi(f, cosa, attesa = ATTESA_MS) {
  let url = '';
  try { url = String(f.url || ''); } catch (_) {}
  if (!/^https?:/i.test(url)) return Promise.resolve(null);
  iscrivi();
  numero += 1;
  const id = numero;
  return new Promise((ok) => {
    const fine = (v) => { clearTimeout(timer); inAttesa.delete(id); ok(v); };
    const timer = setTimeout(() => fine(null), attesa);
    try {
      inAttesa.set(id, { nodo: f.frameTreeNodeId, fine });
      f.send('filo:lettori', { id, cosa });
    } catch (_) { fine(null); }
  });
}

function riquadriDi(wc) {
  try { return wc && !wc.isDestroyed() && wc.mainFrame ? wc.mainFrame.framesInSubtree.filter(riquadroArrivato) : []; } catch (_) { return []; }
}

// Per ogni riquadro con la sonda: { f, ripresa, fine, breve }. `ripresa`: quando ha suonato il lettore da rimettere, 0
// se non ne ha; `fine` e `breve`: quando si è fermato l'ultimo suono, e se era più corto di un brano.
async function stati(wc) {
  const lette = await Promise.all(riquadriDi(wc).map(async (f) => ({ f, r: await chiedi(f, 'stato') })));
  return lette.filter((x) => x.r).map(({ f, r }) => {
    const [ripresa, fine, breve] = r.split('|');
    return { f, ripresa: Number(ripresa) || 0, fine: Number(fine) || 0, breve: breve === '1' };
  });
}

// Prima il lettore che ha suonato per ultimo, dovunque stia; senza (una pagina appena riaperta) il primo del documento.
// Senza il gesto dell'utente (#737.1): play() non ne ha bisogno, l'autoplay delle schede è libero.
async function premiPlay(wc) {
  const noto = (await stati(wc)).sort((a, b) => b.ripresa - a.ripresa)[0];
  if (noto && noto.ripresa) {
    const r = await chiedi(noto.f, 'riprendi', ATTESA_PLAY_MS);
    if (r !== 'nessuno') return r === 'suona' ? r : 'bloccato';
  }
  let esito = 'nessuno';
  for (const f of riquadriDi(wc)) {
    let r = 'nessuno';
    try { r = await f.executeJavaScript(PREMI_PLAY_JS, false); } catch (_) {}
    if (r === 'suona') return r;
    if (r === 'bloccato') esito = r;
  }
  return esito;
}

async function premiPausa(wc) {
  const fermati = await Promise.all(riquadriDi(wc).map(async (f) => {
    let n = 0;
    try { n = Number(await f.executeJavaScript(PREMI_PAUSA_JS, false)) || 0; } catch (_) {}
    return n + (Number(await chiedi(f, 'ferma')) || 0);
  }));
  return fermati.reduce((a, b) => a + b, 0);
}

// L'ultimo suono finito da `da` in poi era un avviso? Se la pagina non sa dirlo, no: meglio una musica di troppo che persa.
async function eraUnAvviso(wc, da) {
  const ultimo = (await stati(wc)).filter((s) => s.fine >= da - 1000).sort((a, b) => b.fine - a.fine)[0];
  return !!ultimo && ultimo.breve;
}

module.exports = { premiPlay, premiPausa, eraUnAvviso };
