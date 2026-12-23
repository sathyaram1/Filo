// Quello che solo la pagina sa, prima di spegnerla e dopo averla ricaricata (tabs/riposo.js).

const { riquadroArrivato } = require('../services/riquadroArrivato');

// Qualcosa che suona anche muto, un riquadro fuori dalla finestra, un campo scritto, il video lasciato a metà.
const STATO_JS = `(()=>{try{
  const d=document;const media=[...d.querySelectorAll('video,audio')];const suona=media.some((m)=>!m.paused&&!m.ended);
  const aMeta=media.filter((m)=>m.paused&&!m.ended&&m.currentTime>5&&Number.isFinite(m.duration)).sort((a,b)=>b.duration-a.duration)[0];
  const scritto=[...d.querySelectorAll('input,textarea')].some((c)=>!/^(hidden|submit|button|checkbox|radio|image|reset)$/.test(c.type)&&c.value!==c.defaultValue);
  const max=(d.documentElement.scrollHeight||0)-innerHeight;
  return {suona,fuori:!!d.pictureInPictureElement||!!(window.documentPictureInPicture&&documentPictureInPicture.window),scritto,
    video:aMeta?{a:aMeta.currentTime,dura:aMeta.duration}:null,pct:max>0?Math.max(0,Math.min(100,scrollY/max*100)):0};
}catch(_){return null}})()`;

// La domanda del browser prima di lasciare una pagina: chi sta caricando un file o ha modifiche non salvate risponde
// che c'è da perdere. L'evento si costruisce a mano, così nessun riquadro si apre davanti all'utente; una pagina mai toccata,
// come nel browser, non ha voce.
const LASCIA_JS = `(()=>{try{if(!navigator.userActivation.hasBeenActive)return true;const e=document.createEvent('BeforeUnloadEvent');e.initEvent('beforeunload',false,true);
  window.dispatchEvent(e);return !e.defaultPrevented&&!e.returnValue}catch(_){return true}})()`;

// Una pagina svegliata era ferma e in silenzio: i suoi media non partono finché l'utente non la tocca, come nelle schede
// riaperte (page-preload.js), e il video a metà torna al suo punto.
const risveglioJs = (video) => `(()=>{try{
  const video=${JSON.stringify(video && Number.isFinite(video.a) && Number.isFinite(video.dura) ? { a: video.a, dura: video.dura } : null)};
  const gesti=['pointerdown','keydown','click','touchstart'];
  const ferma=(e)=>{const m=e.target;if(m&&typeof m.pause==='function')try{m.pause()}catch(_){}};
  const lascia=()=>{document.removeEventListener('play',ferma,true);for(const g of gesti)removeEventListener(g,lascia,true)};
  document.addEventListener('play',ferma,true);for(const g of gesti)addEventListener(g,lascia,true);
  for(const m of document.querySelectorAll('video,audio'))if(!m.paused)m.pause();
  if(!video)return;
  const metti=(m)=>{if(!m||!(Math.abs(m.duration-video.dura)<1)||m.currentTime>=video.a)return;m.currentTime=video.a;fine()};
  const guarda=(e)=>metti(e.target);
  const fine=()=>{clearTimeout(tetto);for(const n of ['loadedmetadata','durationchange'])document.removeEventListener(n,guarda,true)};
  const tetto=setTimeout(fine,60000);
  for(const n of ['loadedmetadata','durationchange'])document.addEventListener(n,guarda,true);
  document.querySelectorAll('video,audio').forEach(metti);
}catch(_){}})()`;

const conTetto = (p, ms) => Promise.race([
  Promise.resolve(p).catch(() => null),
  new Promise((r) => { setTimeout(() => r(null), ms).unref?.(); }),
]);

/** Lo stato della pagina coi suoi riquadri, o null se non risponde. In un riquadro un video a metà non si saprebbe rimettere. */
async function statoDi(wc, ms) {
  const principale = conTetto(wc.executeJavaScript(STATO_JS, false), ms);
  let altri = [];
  try { altri = wc.mainFrame.framesInSubtree.filter((f) => f !== wc.mainFrame && riquadroArrivato(f) && /^(https?|blob|about):/i.test(f.url || '')); } catch (_) {}
  const [stato, ...riquadri] = await Promise.all([principale, ...altri.map((f) => { try { return conTetto(f.executeJavaScript(STATO_JS, false), ms); } catch (_) { return null; } })]);
  if (!stato) return null;
  for (const r of riquadri) if (r && (r.suona || r.fuori || r.scritto || r.video)) return { ...stato, fuori: true };
  return stato;
}

const sipuoLasciare = async (wc, ms) => (await conTetto(wc.executeJavaScript(LASCIA_JS, false), ms)) === true;

module.exports = { STATO_JS, LASCIA_JS, risveglioJs, statoDi, sipuoLasciare };
