// Cosa perderebbero le schede se Filo si chiudesse adesso per aggiornarsi da solo (#4296), e il secondo dei video fermi.
// Metodi agganciati a TabManager, `this` è il gestore delle schede; prova: tests/aggiornamento-da-fermo.spec.mjs.

const { riquadroArrivato } = require('../services/riquadroArrivato');
const { suona, riprende } = require('./mediaInUso');
const { CHIAVE_PAGINA_JS, chiavePagina, sullaPaginaNata } = require('./comuni');
const Cookies = require('../services/cookies');
const Giudizio = require('../services/giudizioRiapertura');
const Invii = require('../services/inviiDellaPagina');
const LettorePdf = require('../services/lettorePdf');

// Il modello non ha risposto: glielo si richiede, ma non a ogni giro.
const RICHIEDI_MS = 15 * 60 * 1000;

// Queste pagine di Filo tengono da sole quello che ci si scrive; nelle altre (il campo della home) si perde.
const SI_SALVANO = /^filo:\/\/(?:editor|chatpura)\//i;

// Il video più lungo della pagina, se è fermo a metà: { t: il secondo, d: la durata }.
const LEGGI_VIDEO = `(()=>{let v=null;for(const x of document.querySelectorAll('video'))if(Number.isFinite(x.duration)&&(!v||x.duration>v.duration))v=x;
return v&&v.paused&&!v.ended&&v.currentTime>1?{t:v.currentTime,d:v.duration}:null})()`;
// Rimesso allo stesso secondo appena la pagina ha quel video, se l'utente non l'ha già fatto partire.
const rimettiVideo = ({ t, d }) => `(()=>{const fine=Date.now()+20000;const prova=()=>{for(const v of document.querySelectorAll('video'))
if(Math.abs(v.duration-${Number(d)})<1){if(v.paused&&v.currentTime<${Number(t)}-1)v.currentTime=${Number(t)};return}
if(Date.now()<fine)setTimeout(prova,500)};prova()})()`;

// Dove si sta leggendo: la pagina, e i riquadri interni che l'utente ha fatto scorrere (posta, chat, documenti). Ogni
// riquadro si ritrova dal suo posto nella pagina, a partire dal primo antenato con un id.
const LEGGI_PUNTO = `(()=>{const posto=(n)=>{const p=[];for(;n&&n!==document.body&&n.parentElement;n=n.parentElement){
if(n.id&&document.querySelectorAll('#'+CSS.escape(n.id)).length===1){p.unshift('#'+CSS.escape(n.id));return p.join('>')}
p.unshift(n.tagName.toLowerCase()+':nth-child('+([...n.parentElement.children].indexOf(n)+1)+')')}return ['body',...p].join('>')};
const r=[...document.querySelectorAll('body *')].filter((n)=>n.scrollTop>0&&n.clientHeight>50&&!/^(textarea|select)$/i.test(n.tagName))
.sort((a,b)=>b.clientHeight*b.clientWidth-a.clientHeight*a.clientWidth).slice(0,10).map((n)=>({s:posto(n),y:n.scrollTop}));
const d=document.documentElement;return {y:scrollY,m:Math.max(1,d.scrollHeight-innerHeight),in:r}})()`;
// Il contenuto può arrivare dopo il caricamento: si riprova finché il punto c'è, e si smette appena l'utente tocca la pagina.
const rimettiPunto = (p, url) => `(()=>{${CHIAVE_PAGINA_JS}
const qui=()=>chiavePagina(location.href)===${JSON.stringify(chiavePagina(url))};if(!qui())return;
const p=${JSON.stringify(p)};const fine=Date.now()+15000;let suo=false;
for(const e of ['wheel','pointerdown','keydown'])addEventListener(e,(x)=>{if(x.isTrusted)suo=true},{once:true,capture:true,passive:true});
const metti=(n,y)=>{if(n.scrollHeight-n.clientHeight<y-1)return false;n.scrollTop=y;return Math.abs(n.scrollTop-y)<2};
const pagina=document.scrollingElement||document.documentElement;
const prova=()=>{if(suo||!qui())return;const tardi=Date.now()>fine;
if(p.y>0&&metti(pagina,p.y))p.y=0;else if(p.y>0){const max=pagina.scrollHeight-pagina.clientHeight;if(max>0)pagina.scrollTop=max*Math.min(1,p.y/p.m)}
p.in=p.in.filter((r)=>{const n=document.querySelector(r.s);return !(n&&metti(n,r.y))});
if(!tardi&&(p.y>0||p.in.length))setTimeout(prova,500)};prova()})()`;

// La scheda vuota in cui un sito ha scritto una pagina sua, per esempio un riepilogo da stampare.
const SCRITTA_DAL_SITO = '!!document.body&&(!!document.body.innerText.trim()||!!document.body.querySelector("img,canvas,svg,iframe,embed,object"))';

// Come il browser, che lo chiede solo a una pagina che l'utente ha toccato.
const AVVISA = `(()=>{if(!navigator.userActivation||!navigator.userActivation.hasBeenActive)return false;
const e=document.createEvent('BeforeUnloadEvent');e.initEvent('beforeunload',false,true);window.dispatchEvent(e);
return e.defaultPrevented||(typeof e.returnValue==='string'&&e.returnValue!=='')})()`;

// Una casella della chat con Filo in cui è rimasto qualcosa: lo dice la home (dashboard.casella.js), anche per gli allegati.
const MESSAGGIO_A_META = '!!self.SN_MESSAGGIO_A_META&&self.SN_MESSAGGIO_A_META()';

const attesa = (ms, v = null) => new Promise((r) => setTimeout(() => r(v), ms));
const vivo = (wc) => !!wc && !wc.isDestroyed();

// Ogni domanda dà le schede una per una: all'aggiornamento basta la prima e si ferma lì, il riavvio del computer (#4308) le
// vuole tutte.
class PrimaDiAggiornare {
  schedeCheSuonano() {
    return this.tabs.filter(suona);
  }

  schedeInRipresa() {
    return this.tabs.filter(riprende);
  }

  // Le schede con una domanda a metà o una conversazione nell'Aiuto: chiuso Filo, non torna nessuna delle due.
  schedeConAiutoAperto() {
    return this.tabs.filter((t) => t.aiuto && t.aiuto.daPerdere);
  }

  // Le schede con un messaggio a Filo non ancora mandato, tranne la frase della home che torna con la sessione
  // (sessione.js); `true` è la chat accanto alla pagina, che non è una scheda.
  async* schedeConMessaggioAMeta() {
    const piena = (wc) => vivo(wc) && !wc.isCrashed() && Promise.race([wc.executeJavaScript(MESSAGGIO_A_META, false).catch(() => true), attesa(2000, true)]);
    const siPerde = async (t) => this.casellaPersa(t) || (await piena(t.view && t.view.webContents) && !this.casellaDaConservare(t));
    for (const [t, perde] of this.tabs.filter((x) => x.isInternal && !x._rinviata).map((x) => [x, siPerde(x)])) if (await perde) yield t;
    if (await piena(this.chatAccanto && this.chatAccanto.webContents())) yield true;
  }

  // Le schede che, chiudendole, chiederebbero «vuoi lasciare la pagina?»: un disegno, un editor senza campi. La domanda è
  // finta, e certe pagine alla chiusura mostrano un «sto caricando»: si chiede una per volta, prima a chi ha già detto sì.
  async* schedeCheAvvisano() {
    const avvisava = this._avvisava;
    this._avvisava = null;
    for (const t of [...this.tabs].sort((a, b) => (b.id === avvisava) - (a.id === avvisava))) {
      const wc = t.view && t.view.webContents;
      if (t.isInternal || t._rinviata || !vivo(wc) || wc.isCrashed()) continue;
      const risposte = await Promise.all(wc.mainFrame.framesInSubtree.filter(riquadroArrivato).map((f) => Promise.race([
        f.executeJavaScript(AVVISA, false).catch(() => false), attesa(2000, f === wc.mainFrame ? 'muta' : false),
      ])));
      if (risposte.includes(true)) { this._avvisava = this._avvisava || t.id; yield t; } else if (risposte.includes('muta')) throw new Error(`la scheda ${t.id.slice(0, 6)} non risponde`);
    }
  }

  // Le schede che dal loro indirizzo non tornano: la risposta a un invio, o una pagina che esiste solo nella memoria di Filo.
  async* schedeCheNonSiRiaprono() {
    for (const t of this.tabs) {
      const wc = t.view && t.view.webContents;
      if (t.isInternal || t._rinviata || !vivo(wc)) continue;
      const url = wc.getURL();
      if (Invii.natoDaUnInvio(wc.id, url) || /^(blob|data):/i.test(url)
        || (url === 'about:blank' && await Promise.race([wc.executeJavaScript(SCRITTA_DAL_SITO, false).catch(() => false), attesa(2000, false)]))) yield t;
    }
  }

  // In «Privacy massima» un sito non fidato dimentica l'accesso appena Filo si chiude.
  schedeCheEscono() {
    return this.tabs.filter((t) => {
      const sito = !t.isInternal && !t._rinviata && Cookies.registrableOf(t.url);
      return !!sito && !Cookies.keepsSiteData(sito);
    });
  }

  // Le schede in cui si perderebbe del testo o una cosa fatta a mano. Si chiede alle pagine adesso. `tornano`: il testo
  // che Filo sa rimettere al suo posto non conta. `svelto`: senza chiedere niente al modello.
  async* schedeConTestoDaPerdere({ tornano = false, svelto = false } = {}) {
    const restano = [];
    for (const [t, risposte] of await this._testiDaInviare()) if (this._perderebbeTesto(t, risposte, tornano)) yield t; else restano.push([t, risposte]);
    const altro = async (t, risposte) => (!t._rinviata && vivo(t.view && t.view.webContents) && await LettorePdf.compilato(t.view.webContents))
      || this._perderebbeUnGesto(t, risposte, svelto);
    // Insieme, perché ognuna può aspettare il modello. Chi si ferma alla prima non legge le altre, nemmeno se falliscono.
    const chieste = restano.map(([t, risposte]) => [t, altro(t, risposte).then((perde) => ({ perde }), (e) => ({ e }))]);
    for (const [t, chiesta] of chieste) {
      const { perde, e } = await chiesta;
      if (e) throw e;
      if (perde) yield t;
    }
  }

  // Scheda → ciò che dicono le sue pagine, frame per frame. Una domanda per volta: l'aggiornamento e il riavvio che
  // chiedono insieme si ruberebbero le risposte.
  _testiDaInviare() {
    const chiedi = async () => {
      const schede = [...this.tabs];
      for (const t of schede) t._daInviare = new Map();
      try {
        await this._ricontrollaModuli({ testi: true });
        return new Map(schede.filter((t) => this.tabs.includes(t)).map((t) => [t, t._daInviare]));
      } finally {
        for (const t of schede) t._daInviare = null;
      }
    };
    const mia = (this._domandaAiTesti || Promise.resolve()).then(chiedi);
    this._domandaAiTesti = mia.catch(() => {});
    return mia;
  }

  // Ciò che l'utente ha fatto in una pagina, testo a parte. Senza il modello Filo aspetta: che la pagina abbia mandato
  // qualcosa non dice cosa. Passano solo il testo che il sito ha ricevuto e ciò che è finito nell'indirizzo. A parità di
  // gesti la risposta resta quella: molte pagine mandano dati da sole, e a richiedere per ore basta un «no» sbagliato.
  async _perderebbeUnGesto(tab, risposte, svelto) {
    const pagine = [...risposte.values()].filter((r) => r.gesti.length);
    const gesti = pagine.flatMap((r) => r.gesti);
    if (!gesti.length) return false;
    const wc = tab.view.webContents;
    const firma = JSON.stringify([tab.url, gesti]);
    let g = tab._giudizioRiapertura;
    if (!g || g.firma !== firma || g.scade < Date.now()) {
      if (svelto) return false;
      const invii = Invii.dopo(wc.id, tab.url, Math.min(...gesti.map((x) => x.t)));
      const perde = await Giudizio.perderebbe({ url: tab.url, titolo: tab.title, gesti, invii, pagine });
      g = { firma, perde, scade: perde === null ? Date.now() + RICHIEDI_MS : Infinity };
      tab._giudizioRiapertura = g;
    }
    if (g.perde !== null) return g.perde;
    return gesti.some((x) => !x.mandato && !x.nellIndirizzo);
  }

  _perderebbeTesto(tab) {
    if (this._invioNonTenuto(tab) || this._bozzaLasciata(tab)) return true;
    if (SI_SALVANO.test(tab.url || '')) return false;
    const risposte = tab._daInviare || new Map();
    if ([...risposte.values()].some((r) => r.daPerdere)) return true;
    // Un riquadro con qualcosa da inviare che adesso non risponde vale come uno che lo perderebbe.
    return !!tab.formDirty && [...(tab._moduli || [''])].some((k) => !risposte.has(k));
  }

  // Il valore di ogni scheda, per id. Una scheda non ancora ricaricata tiene quello di prima.
  async _dalleSchede(script, diPrima, pulisci) {
    const out = {};
    await Promise.all(this.tabs.map(async (t) => {
      const wc = t.view && t.view.webContents;
      const v = t[diPrima] || (!t.isInternal && !t._rinviata && vivo(wc)
        ? await Promise.race([wc.executeJavaScript(script, false).catch(() => null), attesa(1000)]) : null);
      const p = v && pulisci(v);
      if (p) out[t.id] = p;
    }));
    return out;
  }

  // { id della scheda: { t, d } }
  videoFermi() {
    return this._dalleSchede(LEGGI_VIDEO, 'restoreVideo', (v) => (Number.isFinite(v.t) && Number.isFinite(v.d) ? { t: v.t, d: v.d } : null));
  }

  // { id della scheda: { y, m, in: [{ s, y }], pdf } }, in pixel: la percentuale della sessione su una pagina lunga sbaglia
  // di schermate. `pdf`: il punto di ogni PDF aperto lì dentro.
  async puntiDiLettura() {
    const out = await this._dalleSchede(LEGGI_PUNTO, 'restorePunto', (p) => (Number.isFinite(p.y) && Number.isFinite(p.m) && Array.isArray(p.in)
      ? { y: p.y, m: p.m, in: p.in.filter((r) => r && typeof r.s === 'string' && Number.isFinite(r.y)).map((r) => ({ s: r.s, y: r.y })),
        ...(Array.isArray(p.pdf) ? { pdf: p.pdf.map(LettorePdf.valido) } : {}) } : null));
    await Promise.all(this.tabs.map(async (t) => {
      if (!out[t.id] || t.restorePunto || !vivo(t.view && t.view.webContents)) return;
      const pdf = await LettorePdf.punti(t.view.webContents);
      if (pdf.length) out[t.id].pdf = pdf;
    }));
    return out;
  }

  // Falso se non c'è un punto da rimettere: vale la percentuale.
  _rimettiPunto(tab, wc) {
    const p = tab.restorePunto;
    if (!p || !vivo(wc)) return false;
    tab.restorePunto = null;
    tab.restoreScrollPct = null;
    if (!sullaPaginaNata(tab)) return true;
    wc.executeJavaScript(rimettiPunto(p, wc.getURL()), false).catch(() => {});
    if (p.pdf) LettorePdf.rimetti(wc, p.pdf).catch(() => {});
    return true;
  }

  _rimettiVideo(tab, wc) {
    const v = tab.restoreVideo;
    if (!v || !vivo(wc)) return;
    tab.restoreVideo = null;
    wc.executeJavaScript(rimettiVideo(v), false).catch(() => {});
  }
}

module.exports = { PrimaDiAggiornare };
