// Il lettore di PDF di Chromium, che gli script delle pagine non vedono: se l'utente ci ha scritto, e dove stava leggendo
// (#4296, tabs/primaDiAggiornare.js). Si chiede al riquadro del lettore, anche quando il PDF è incorporato in una pagina.
'use strict';

const { riquadroArrivato } = require('./riquadroArrivato');

const LETTORE = 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/';

// Ciò che si scrive in un campo entra fra le modifiche solo quando se ne esce: finché un campo ha il cursore vale come
// scritto. Un lettore che non si sa leggere vale lo stesso.
const COMPILATO = `(()=>{const v=document.querySelector('pdf-viewer');if(!v||typeof v.hasEdits_!=='boolean')return true;
return v.hasEdits_||!!v.hasUnsavedEdits_||!!v.hasCommittedInk2Edits_||(!!v.formFieldFocus_&&v.formFieldFocus_!=='none')})()`;
const PUNTO = `(()=>{const w=document.querySelector('pdf-viewer')?.viewport;return w?{x:w.position.x,y:w.position.y,z:w.getZoom()}:null})()`;
// Finito di caricare, il lettore adatta la pagina alla finestra e torna in cima: il punto si rimette dopo. Prima di essere
// pronto, a chiedergli dov'è va in errore: si riprova.
const rimettiPunto = ({ x, y, z }) => `(()=>{const fine=Date.now()+15000;const prova=()=>{try{const v=document.querySelector('pdf-viewer');
if(v&&v.loadProgress_===100){const w=v.viewport;if(Math.abs(w.getZoom()-${z})>0.01)w.setZoom(${z});w.setPosition({x:${x},y:${y}});if(Math.abs(w.position.y-${y})<2)return}}catch(_){}
if(Date.now()<fine)setTimeout(prova,300)};prova()})()`;

const attesa = (ms, v = null) => new Promise((r) => setTimeout(() => r(v), ms));

function lettori(wc) {
  try { return wc.mainFrame.framesInSubtree.filter((f) => riquadroArrivato(f) && String(f.url).startsWith(LETTORE)); } catch (_) { return []; }
}
const chiedi = (wc, script, muto) => Promise.all(lettori(wc).map((f) => Promise.race([f.executeJavaScript(script, false).catch(() => muto), attesa(2000, muto)])));

async function compilato(wc) { return (await chiedi(wc, COMPILATO, true)).includes(true); }

const valido = (p) => (p && [p.x, p.y, p.z].every(Number.isFinite) ? { x: p.x, y: p.y, z: p.z } : null);
// Un punto per lettore, nell'ordine della pagina; null dove non si sa.
async function punti(wc) { return (await chiedi(wc, PUNTO, null)).map(valido); }

async function rimetti(wc, elenco) {
  for (let i = 0; i < 30 && !wc.isDestroyed(); i++) {
    const qui = lettori(wc);
    if (qui.length >= elenco.length) {
      qui.forEach((f, k) => { const p = valido(elenco[k]); if (p) f.executeJavaScript(rimettiPunto(p), false).catch(() => {}); });
      return;
    }
    await attesa(500);
  }
}

module.exports = { compilato, punti, rimetti, valido };
