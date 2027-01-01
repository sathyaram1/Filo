// Cosa perderebbero le schede se Filo si chiudesse adesso per aggiornarsi da solo (#4296), e il secondo dei video fermi.
// Metodi agganciati a TabManager, `this` è il gestore delle schede; prova: tests/aggiornamento-da-fermo.spec.mjs.

const TestoDeiCampi = require('../services/testoDeiCampi');
const { riquadroArrivato } = require('../services/riquadroArrivato');
const { suona, riprende } = require('./mediaInUso');

// Queste pagine di Filo tengono da sole quello che ci si scrive; nelle altre (il campo della home) si perde.
const SI_SALVANO = /^filo:\/\/(?:editor|chatpura)\//i;

// Il video più lungo della pagina, se è fermo a metà: { t: il secondo, d: la durata }.
const LEGGI_VIDEO = `(()=>{let v=null;for(const x of document.querySelectorAll('video'))if(Number.isFinite(x.duration)&&(!v||x.duration>v.duration))v=x;
return v&&v.paused&&!v.ended&&v.currentTime>1?{t:v.currentTime,d:v.duration}:null})()`;
// Rimesso allo stesso secondo appena la pagina ha quel video, se l'utente non l'ha già fatto partire.
const rimettiVideo = ({ t, d }) => `(()=>{const fine=Date.now()+20000;const prova=()=>{for(const v of document.querySelectorAll('video'))
if(Math.abs(v.duration-${Number(d)})<1){if(v.paused&&v.currentTime<${Number(t)}-1)v.currentTime=${Number(t)};return}
if(Date.now()<fine)setTimeout(prova,500)};prova()})()`;

// Come il browser, che lo chiede solo a una pagina che l'utente ha toccato.
const AVVISA = `(()=>{if(!navigator.userActivation||!navigator.userActivation.hasBeenActive)return false;
const e=document.createEvent('BeforeUnloadEvent');e.initEvent('beforeunload',false,true);window.dispatchEvent(e);
return e.defaultPrevented||(typeof e.returnValue==='string'&&e.returnValue!=='')})()`;

const attesa = (ms, v = null) => new Promise((r) => setTimeout(() => r(v), ms));
const vivo = (wc) => !!wc && !wc.isDestroyed();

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

  // La scheda con del testo che riaprendo Filo non tornerebbe, o null. Si chiede alle pagine adesso.
  async schedaConTestoDaPerdere() {
    for (const t of this.tabs) t._daInviare = new Map();
    try {
      await this._ricontrollaModuli({ testi: true });
      return this.tabs.find((t) => this._perderebbeTesto(t)) || null;
    } finally {
      for (const t of this.tabs) t._daInviare = null;
    }
  }

  _perderebbeTesto(tab) {
    if (this._invioNonTenuto(tab) || this._bozzaLasciata(tab)) return true;
    if (SI_SALVANO.test(tab.url || '')) return false;
    // Una data, un file, una spunta sola non accendono `formDirty`, che serve alla pulizia delle schede.
    if ([...(tab._daInviare || new Map()).values()].some((r) => r.incerto)) return true;
    if (!tab.formDirty) return false;
    for (const k of tab._moduli || ['']) {
      const r = tab._daInviare && tab._daInviare.get(k);
      if (!r || r.incerto || !TestoDeiCampi.rimettibili(tab.view.webContents.id, r.testi)) return true;
    }
    return false;
  }

  // { id della scheda: { t, d } }. Una scheda non ancora ricaricata tiene il secondo di prima.
  async videoFermi() {
    const out = {};
    await Promise.all(this.tabs.map(async (t) => {
      const wc = t.view && t.view.webContents;
      const v = t.restoreVideo || (!t.isInternal && !t._rinviata && vivo(wc)
        ? await Promise.race([wc.executeJavaScript(LEGGI_VIDEO, false).catch(() => null), attesa(1000)]) : null);
      if (v && Number.isFinite(v.t) && Number.isFinite(v.d)) out[t.id] = { t: v.t, d: v.d };
    }));
    return out;
  }

  _rimettiVideo(tab, wc) {
    const v = tab.restoreVideo;
    if (!v || !vivo(wc)) return;
    tab.restoreVideo = null;
    wc.executeJavaScript(rimettiVideo(v), false).catch(() => {});
  }
}

module.exports = { PrimaDiAggiornare };
