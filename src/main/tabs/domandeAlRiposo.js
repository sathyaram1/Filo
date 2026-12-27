// Quello che solo la pagina sa, prima di spegnerla e dopo averla ricaricata (tabs/riposo.js).

const { riquadroArrivato } = require('../services/riquadroArrivato');

// Quanti riquadri che scorrono da sé (la posta, le chat, i documenti) si riportano al loro punto, dal più grande.
const RIQUADRI = 5;

// Qualcosa che suona anche muto, un riquadro fuori dalla finestra, un campo scritto, il video lasciato a metà, il punto in
// cui si era. Guarda anche dentro i componenti aperti; il video no: dopo il risveglio lì dentro non si saprebbe rimettere.
const STATO_JS = `(()=>{try{
  const d=document;const pagina=d.scrollingElement;const radici=[d];const mossi=[];
  for(let i=0;i<radici.length;i++)for(const el of radici[i].querySelectorAll('*')){
    if(el.shadowRoot)radici.push(el.shadowRoot);
    if(el!==pagina&&Math.abs(el.scrollTop)>1&&el.tagName!=='TEXTAREA')mossi.push(el)}
  const tutti=(s)=>radici.flatMap((r)=>[...r.querySelectorAll(s)]);
  // La strada fino a un elemento: un id, i posti fra i figli, '/' per entrare in un componente.
  const strada=(el)=>{const s=[];for(let n=el;n&&n!==d;){const r=n.getRootNode();
    if(n.id&&r.getElementById(n.id)===n){s.unshift('#'+n.id);n=r}else{const p=n.parentNode;s.unshift([...p.children].indexOf(n));n=p}
    if(n.host){s.unshift('/');n=n.host}}return s};
  const riquadri=mossi.sort((a,b)=>b.clientWidth*b.clientHeight-a.clientWidth*a.clientHeight).slice(0,${RIQUADRI}).map((el)=>({strada:strada(el),y:el.scrollTop}));
  const media=[...d.querySelectorAll('video,audio')];const suona=tutti('video,audio').some((m)=>!m.paused&&!m.ended);
  const aMeta=media.filter((m)=>m.paused&&!m.ended&&m.currentTime>5&&Number.isFinite(m.duration)).sort((a,b)=>b.duration-a.duration)[0];
  const scritto=tutti('input,textarea').some((c)=>!/^(hidden|submit|button|checkbox|radio|image|reset)$/.test(c.type)&&c.value!==c.defaultValue);
  // Le scelte si seguono dal gesto (content/scelteModulo.js): qui solo quelle senza, rimesse dal browser tornando
  // indietro o fatte in un riquadro prima che Filo ci arrivasse. Altrove un sito che sceglie da sé terrebbe sveglia la scheda.
  const cerca=(window!==top&&navigator.userActivation.hasBeenActive)||(performance.getEntriesByType('navigation')[0]||{}).type==='back_forward';
  const diverso=(s)=>{const o=[...s.options];const p=o.filter((x)=>x.defaultSelected);
    if(s.multiple||p.length)return s.multiple?o.some((x)=>x.selected!==x.defaultSelected):!p[p.length-1].selected;
    return s.selectedIndex>0&&s.selectedIndex!==o.findIndex((x)=>!x.disabled)};
  const scelto=cerca&&(tutti('input[type=checkbox i],input[type=radio i]').some((c)=>c.checked!==c.defaultChecked)||tutti('select').some(diverso));
  const max=(d.documentElement.scrollHeight||0)-innerHeight;
  return {suona,fuori:!!d.pictureInPictureElement||!!(window.documentPictureInPicture&&documentPictureInPicture.window),scritto:scritto||scelto,
    video:aMeta?{a:aMeta.currentTime,dura:aMeta.duration}:null,pct:max>0?Math.max(0,Math.min(100,scrollY/max*100)):0,punto:{y:scrollY,larga:innerWidth,riquadri}};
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

// La pagina svegliata torna al punto in cui era, anche se il testo arriva dopo il caricamento: finché non ci sta si riprova,
// e il primo gesto dell'utente, o la pagina che scorre da sé, chiude la partita. Passata l'attesa vale la percentuale.
const PUNTO_MS = 15_000;
const puntoJs = ({ y, pct, larga, riquadri }) => `(()=>{try{
  const p=${JSON.stringify({ y, pct, larga, riquadri })};
  const gesti=['wheel','touchstart','pointerdown','keydown'];const nato=Date.now();let caricata=0;
  const trova=(s)=>{let n=document;for(const x of s){n=x==='/'?n.shadowRoot:typeof x==='number'?n.children[x]:n.getElementById(x.slice(1));if(!n)return null}return n};
  const mete=p.riquadri.map((r)=>({y:r.y,el:()=>trova(r.strada),max:(el)=>el.scrollHeight-el.clientHeight,messa:null}));
  const larghezzaSua=()=>Math.abs(innerWidth-p.larga)<=p.larga*0.05;
  if(p.y>1)mete.push({y:p.y,pagina:true,el:()=>document.scrollingElement,max:()=>document.documentElement.scrollHeight-innerHeight,messa:null});
  const giro=()=>{
    if(!caricata&&document.readyState==='complete')caricata=Date.now();
    const pronta=caricata&&Date.now()-caricata>1500;
    for(const m of mete){if(m.fine)continue;const el=m.el();if(!el)continue;const max=m.max(el);const ora=el.scrollTop;
      if(m.messa!==null&&Math.abs(ora-m.messa)<=2&&!m.quasi)continue;
      const ciSta=Math.abs(m.y)<=max+2;
      // Rimandata in cima dal sito che finisce di montarsi si rimette, poche volte; altrove l'ha portata qualcuno.
      if(m.messa!==null&&Math.abs(ora-m.messa)>2&&max>=Math.abs(m.messa)&&(Math.abs(ora)>1||(m.volte=(m.volte||0)+1)>3)){m.fine=true;continue}
      let y=null;m.quasi=false;
      if(m.pagina&&!larghezzaSua()){if(pronta)y=max*p.pct/100}
      else if(ciSta)y=m.y;
      else if(pronta){y=m.pagina?max*p.pct/100:Math.sign(m.y)*max;m.quasi=true}
      if(y===null||(m.quasi&&m.messa!==null&&Math.abs(y-ora)<=2))continue;
      el.scrollTo({top:y,behavior:'instant'});m.messa=el.scrollTop}
    if(Date.now()-nato>${PUNTO_MS}||mete.every((m)=>m.fine))fine()};
  const fine=()=>{clearInterval(giri);for(const g of gesti)removeEventListener(g,fine,true)};
  const giri=setInterval(giro,150);
  for(const g of gesti)addEventListener(g,fine,{capture:true,passive:true});
  addEventListener('load',giro,{once:true});giro();return true;
}catch(_){return false}})()`;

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

module.exports = { STATO_JS, LASCIA_JS, risveglioJs, puntoJs, statoDi, sipuoLasciare };
