// Cosa perderebbero le schede se Filo si chiudesse adesso per aggiornarsi da solo (#4296), e il secondo dei video fermi.
// Metodi agganciati a TabManager, `this` è il gestore delle schede; prova: tests/aggiornamento-da-fermo.spec.mjs.

const { riquadroArrivato } = require('../services/riquadroArrivato');
const { suona, riprende } = require('./mediaInUso');
const { CHIAVE_PAGINA_JS, chiavePagina, sullaPaginaNata } = require('./comuni');
const Cookies = require('../services/cookies');
const Giudizio = require('../services/giudizioRiapertura');
const Invii = require('../services/inviiDellaPagina');
const LettorePdf = require('../services/lettorePdf');
const VisoreChromium =require('../services/visorePdfChromium');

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

// Una casella della chat con Filo in cui è rimasto qualcosa: lo dicono la home (dashboard.casella.js), anche per gli allegati, e il lettore PDF.
const MESSAGGIO_A_META = '!!self.SN_MESSAGGIO_A_META&&self.SN_MESSAGGIO_A_META()';

const attesa = (ms, v = null) => new Promise((r) => setTimeout(() => r(v), ms));
const vivo = (wc) => !!wc && !wc.isDestroyed();

// I campi scritti nel lettore PDF di Filo: li sa lui, anche delle pagine che non disegna più.
const compilatoNelLettore = (t) => !!LettorePdf.idDellaScheda(t)
  && Promise.race([t.view.webContents.executeJavaScript('!!self.SN_PDF&&self.SN_PDF.compilato()', false).catch(() => true), attesa(2000, true)]);

class PrimaDiAggiornare {
  schedaCheSuona() {
    return this.tabs.find(suona) || null;
  }

  schedaInRipresa() {
    return this.tabs.find(riprende) || null;
  }

  // La scheda con una domanda a metà o una conversazione nell'Aiuto: chiuso Filo, non torna nessuna delle due.
  schedaConAiutoAperto() {
    return this.tabs.find((t) => t.aiuto && t.aiuto.daPerdere) || null;
  }

  // La scheda con un messaggio a Filo non ancora mandato; `true` se è nella chat accanto alla pagina, che non è una scheda.
  async schedaConMessaggioAMeta() {
    const piena = (wc) => vivo(wc) && !wc.isCrashed() && Promise.race([wc.executeJavaScript(MESSAGGIO_A_META, false).catch(() => true), attesa(2000, true)]);
    for (const t of this.tabs) if (t.isInternal && !t._rinviata && await piena(t.view && t.view.webContents)) return t;
    return !!(await piena(this.chatAccanto && this.chatAccanto.webContents()));
  }

  // La scheda che, chiudendola, chiederebbe «vuoi lasciare la pagina?»: un disegno, un editor senza campi. La domanda è
  // finta, e certe pagine alla chiusura mostrano un «sto caricando»: si chiede una per volta, prima a chi ha già detto sì.
  async schedaCheAvvisa() {
    const avvisava = this._avvisava;
    this._avvisava = null;
    for (const t of [...this.tabs].sort((a, b) => (b.id === avvisava) - (a.id === avvisava))) {
      const wc = t.view && t.view.webContents;
      if (t.isInternal || t._rinviata || !vivo(wc) || wc.isCrashed()) continue;
      const risposte = await Promise.all(wc.mainFrame.framesInSubtree.filter(riquadroArrivato).map((f) => Promise.race([
        f.executeJavaScript(AVVISA, false).catch(() => false), attesa(2000, f === wc.mainFrame ? 'muta' : false),
      ])));
      if (risposte.includes(true)) { this._avvisava = t.id; return t; }
      if (risposte.includes('muta')) throw new Error(`la scheda ${t.id.slice(0, 6)} non risponde`);
    }
    return null;
  }

  // La scheda che dal suo indirizzo non torna: la risposta a un invio, o una pagina che esiste solo nella memoria di Filo.
  async schedaCheNonSiRiapre() {
    for (const t of this.tabs) {
      const wc = t.view && t.view.webContents;
      // Nel lettore di Filo un PDF creato da una pagina si riapre dalla sua copia; quello dato da un modulo si richiederebbe
      // al sito, che non lo ridà.
      const pdf = !t._rinviata && LettorePdf.documento(LettorePdf.idDellaScheda(t));
      if (pdf && pdf.inviato && /^https?:/i.test(pdf.url)) return t;
      if (t.isInternal || t._rinviata || !vivo(wc)) continue;
      const url = wc.getURL();
      if (Invii.natoDaUnInvio(wc.id, url) || /^(blob|data):/i.test(url)) return t;
      if (url === 'about:blank' && await Promise.race([wc.executeJavaScript(SCRITTA_DAL_SITO, false).catch(() => false), attesa(2000, false)])) return t;
    }
    return null;
  }

  // In «Privacy massima» un sito non fidato dimentica l'accesso appena Filo si chiude.
  schedaCheEsce() {
    return this.tabs.find((t) => {
      const sito = !t._rinviata && this._sitoDellaScheda(t);
      return !!sito && !Cookies.keepsSiteData(sito);
    }) || null;
  }

  // La scheda in cui si perderebbe del testo o una cosa fatta a mano, o null. Si chiede alle pagine adesso.
  async schedaConTestoDaPerdere() {
    for (const t of this.tabs) t._daInviare = new Map();
    try {
      await this._ricontrollaModuli({ testi: true });
      const testo = this.tabs.find((t) => this._perderebbeTesto(t));
      if (testo) return testo;
      for (const t of this.tabs) if (!t._rinviata && vivo(t.view && t.view.webContents) && (await VisoreChromium.compilato(t.view.webContents) || await compilatoNelLettore(t))) return t;
      for (const t of this.tabs) if (await this._perderebbeUnGesto(t)) return t;
      return null;
    } finally {
      for (const t of this.tabs) t._daInviare = null;
    }
  }

  // Ciò che l'utente ha fatto in una pagina, testo a parte. Senza il modello Filo aspetta: che la pagina abbia mandato
  // qualcosa non dice cosa. Passano solo il testo che il sito ha ricevuto e ciò che è finito nell'indirizzo. A parità di
  // gesti la risposta resta quella: molte pagine mandano dati da sole, e a richiedere per ore basta un «no» sbagliato.
  async _perderebbeUnGesto(tab) {
    const pagine = [...(tab._daInviare || new Map()).values()].filter((r) => r.gesti.length);
    const gesti = pagine.flatMap((r) => r.gesti);
    if (!gesti.length) return false;
    const wc = tab.view.webContents;
    const firma = JSON.stringify([tab.url, gesti]);
    let g = tab._giudizioRiapertura;
    if (!g || g.firma !== firma || g.scade < Date.now()) {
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
        ...(Array.isArray(p.pdf) ? { pdf: p.pdf.map(VisoreChromium.valido) } : {}) } : null));
    await Promise.all(this.tabs.map(async (t) => {
      if (!out[t.id] || t.restorePunto || !vivo(t.view && t.view.webContents)) return;
      const pdf = await VisoreChromium.punti(t.view.webContents);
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
    if (p.pdf) VisoreChromium.rimetti(wc, p.pdf).catch(() => {});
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
