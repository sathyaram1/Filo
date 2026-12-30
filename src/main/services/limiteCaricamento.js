// Il limite di peso scritto nella pagina dove la foto sta per andare (#3489): la scheda da cui è partito «Modifica la foto»,
// poi quelle della stessa finestra guardate da poco. Dalla pagina escono solo un numero, dei formati noti e l'host.
'use strict';

const { riquadroArrivato } = require('./riquadroArrivato');
require('../../shared/limiteFile.js');

const MONDO = 9417;
const MAX_SCHEDE = 12;
// Oltre, la scheda col campo non c'entra più con la foto appena aperta: il suo limite sarebbe una proposta a caso.
const DA_POCO_MS = 15 * 60 * 1000;
const MAX_RIQUADRI = 30;
const LEGGI_JS = `(function(){try{
var out=[];
function giro(root,n){if(n>8||out.length>=40)return;
var ii=root.querySelectorAll('input[type=file]');
for(var i=0;i<ii.length&&out.length<40;i++){var c=ii[i],v=[],e=c;
if(c.labels)for(var k=0;k<c.labels.length;k++)v.push(String(c.labels[k].innerText||'').slice(0,2000));
var d=c.getAttribute('aria-describedby');if(d)d.split(/\\s+/).forEach(function(x){var y=document.getElementById(x);if(y)v.push(String(y.innerText||'').slice(0,2000));});
for(var s=0;s<6&&e.parentElement&&e.parentElement!==document.body;s++){e=e.parentElement;var t=String(e.innerText||'').trim();if(t)v.push(t.slice(0,3000));}
var m=c.form&&c.form.querySelector('input[name=MAX_FILE_SIZE]');
out.push({accept:String(c.getAttribute('accept')||'').slice(0,1000),vicini:v,massimo:m?Number(m.value)||0:0});}
var tt=root.querySelectorAll('*');for(var j=0;j<tt.length&&j<60000;j++)if(tt[j].shadowRoot)giro(tt[j].shadowRoot,n+1);}
giro(document,0);
return out.length?{campi:out,pagina:String((document.body&&document.body.innerText)||'').slice(0,400000)}:null;}catch(e){return null;}})()`;

const conTempo = (avvia) => {
  let p;
  try { p = Promise.resolve(avvia()); } catch (_) { return Promise.resolve(null); }
  return Promise.race([p.catch(() => null), new Promise((res) => { const t = setTimeout(() => res(null), 3000); t.unref?.(); })]);
};

async function dellaScheda(wc) {
  if (!wc || wc.isDestroyed?.()) return null;
  let host = '';
  try { const u = new URL(wc.getURL()); if (!/^https?:$/.test(u.protocol)) return null; host = u.hostname.replace(/^www\./, ''); } catch (_) { return null; }
  require('./segretiLetti').primaDiLeggere(wc);
  const letture = [conTempo(() => wc.executeJavaScriptInIsolatedWorld(MONDO, [{ code: LEGGI_JS }]))];
  let riquadri = [];
  try { riquadri = (wc.mainFrame && wc.mainFrame.framesInSubtree) || []; } catch (_) {}
  for (const f of riquadri) {
    if (letture.length > MAX_RIQUADRI) break;
    if (f !== wc.mainFrame && riquadroArrivato(f)) letture.push(conTempo(() => f.executeJavaScript(LEGGI_JS)));
  }
  let meglio = null;
  for (const r of await Promise.all(letture)) {
    const l = r && globalThis.SN_LIMITE_FILE.daCampi(r.campi, r.pagina);
    if (l && (l.maxByte || l.formati.length) && (!meglio || (!meglio.maxByte && l.maxByte))) meglio = { ...l, host };
  }
  return meglio;
}

// `prima`: la scheda da cui arriva la foto, se si sa. Una scheda col limite vince su una che dice solo i formati.
async function leggi(win, prima = null) {
  const schede = (win && win._filoTabs && win._filoTabs.tabs) || [];
  const wcDi = (t) => (t.view && t.view.webContents) || t.webContents || null;
  const ora = Date.now();
  const dopo = schede.filter((t) => t.lastActiveAt && ora - t.lastActiveAt < DA_POCO_MS).sort((a, b) => b.lastActiveAt - a.lastActiveAt).map(wcDi).filter((w) => w && w !== prima);
  let soloFormati = null;
  for (const wc of [prima, ...dopo].filter(Boolean).slice(0, MAX_SCHEDE)) {
    const l = await dellaScheda(wc);
    if (l && l.maxByte) return l;
    if (l && !soloFormati) soloFormati = l;
  }
  return soloFormati;
}

module.exports = { leggi };
