// Le voci della barra laterale come le vede chi le usa adesso: nella barra, nell'elenco del «+» e nella fila del tasto
// destro; disegno, nome, spenta e perché, e i nomi che le azioni hanno sulla pagina davanti.

const RedteamGate = require('../services/redteamGate');
const InPausa = require('../services/inPausa');

// Le icone che un'azione della pagina può cambiare (lo stesso bottone traduce o riporta all'originale).
const ICONE_DELLA_PAGINA = { translate: new Set(['translate', 'showOriginal']) };
// Perché l'icona Aiuto è spenta, nel suggerimento: chiavi i18n per i motivi che la pagina riferisce.
const MOTIVI_AIUTO_SPENTO = { aiuto: 'aiuto_spento_barra', sito: 'aiuto_spento_sito', pagina: 'aiuto_spento_pagina' };
// Le azioni sulla pagina le esegue Filo dentro la pagina: dove non c'è si spengono dicendo perché (#1343 r1).
const MOTIVI_AZIONI_SPENTE = { sito: 'aiuto_spento_sito', pagina: 'azioni_spente_pagina', interna: 'azioni_spente_interna', non_web: 'azioni_spente_non_web' };

const testo = (v) => (typeof v === 'string' ? v : String(v == null ? '' : v));

module.exports = {
  _conAdesso() { return { nav: this._nav(), owner: this._owner(), dallaPagina: this._etichetteAttive() }; },

  _icone() {
    if (!this.layout) return [];
    const con = this._conAdesso();
    return ['bar', 'basso'].flatMap((zona) => this.layout[zona].map((id) => this._descrivi(id, con)).filter(Boolean).map((it) => ({ ...it, zona })));
  },

  // L'elenco del «+»: ogni voce nel suo gruppo, in un ordine che non cambia quando la si mette in barra.
  _gruppi() {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const con = this._conAdesso();
    const vista = new Set(this._inVista());
    const ordine = [...D.ZONE.flatMap((z) => D.DEFAULT[z]), ...Object.keys(this.siti)];
    const fila = this.inFila || new Set();
    const tutte = ordine.filter((id) => !fila.has(id)).map((id) => this._descrivi(id, con)).filter(Boolean);
    return D.GRUPPI.map(([g, nome]) => ({
      nome, voci: tutte.filter((it) => (D.descrizione(it.id).gruppo || 'pagina') === g).map((it) => ({ ...it, inBarra: vista.has(it.id) })),
    })).filter((g) => g.voci.length);
  },

  _trovaIcona(id) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    return D && D.noto(id) && this.layout ? this._descrivi(id, this._conAdesso()) : null;
  },

  // null per chi non la vede, o se questo computer non ce l'ha.
  _descrivi(id, { nav, owner, dallaPagina = null }) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const I18n = globalThis.SN_I18N;
    if (D.unSito(id)) {
      const s = this.siti[id];
      return s ? { id, icona: 'link', immagine: s.icona || '', etichetta: s.nome, tasto: '', spenta: false, motivo: '' } : null;
    }
    const d = D.ICONE[id];
    if (!d) return null;
    if (id === 'redteam' ? !RedteamGate.visibile() : d.soloOwner && !owner) return null;
    if ((d.inPausa && !InPausa.aperti()[d.inPausa]) || (id === 'file' && this.senzaFile)) return null;
    if (d.tipo === 'aiuto') return { ...this._iconaAiuto(id, nav.aiuto), risposta: nav.risposta };
    let icona = d.icona;
    let chiave = d.etichetta;
    const sta = !!d.inCorso && !!nav.inCorso[id];
    // A schermo intero l'icona fa uscire: disegno e nome dall'azione dichiarata, gli stessi della pillola (#2555.6).
    if (d.uscita && nav.schermoIntero) { icona = D.VERBI[d.uscita.verbo].icona; chiave = d.uscita.etichetta; }
    if (sta) { icona = d.inCorso.icona; chiave = d.inCorso.etichetta; }
    let etichetta = d.nome || (I18n ? I18n.t(chiave) : id);
    // In pausa (#1592) porta alle sole segnalazioni dell'utente, col nome che ha nella home.
    if (id === 'bacheca' && !InPausa.aperti().bacheca) ({ icona, titolo: etichetta } = globalThis.SN_APP_DI_FILO.segnalazioni);
    if (d.stato) {
      const s = this._vociDiComputer(id);
      return s ? { id, icona, etichetta, tasto: '', spenta: false, motivo: '', ...s } : null;
    }
    const sp = dallaPagina && dallaPagina[id];
    if (sp) { icona = sp.icona; if (sp.etichetta) etichetta = sp.etichetta; }
    const ferma = d.tipo === 'pagina' && nav.pagina ? this._motivoAzione(id, nav) : '';
    const niente = id === 'riapri' && !this.chiuse;
    const spenta = (id === 'back' && !nav.indietro) || (id === 'forward' && !nav.avanti) || niente
      || ((id === 'reload' || id === 'closeTab') && !nav.scheda) || (d.tipo === 'pagina' && (!nav.pagina || !!ferma));
    const motivo = niente ? 'Nessuna scheda chiusa da riaprire' : ferma && I18n ? I18n.t(MOTIVI_AZIONI_SPENTE[ferma]) : '';
    const T = globalThis.SN_TASTI;
    const tasto = !T ? '' : id === 'fullscreen' ? T.etichettaSchermoIntero() : id === 'tastiera' ? T.etichettaTastiera() : '';
    const a = id === 'profilo' ? this.account : null;
    if (id === 'profilo') etichetta = a && a.dentro ? (a.etichetta || etichetta) : 'Accedi';
    return {
      id, icona, etichetta, tasto, spenta, motivo, pagina: d.tipo === 'pagina',
      // Solo la copia che Filo tiene della foto (#1273): un indirizzo di rete qui non si carica.
      ...(a && a.dentro && /^filo:\/\/icone\/[0-9a-f]{40}\.[a-z]+$/.test(a.foto) ? { immagine: a.foto } : {}),
      accesa: (id === 'fullscreen' && nav.schermoIntero) || sta || (id === 'tastiera' && nav.tastiera),
      ascolta: id === 'detta' && sta,
      inCorso: (id === 'reload' && nav.ricarica) || (id === 'detta' && sta) || (!!sp && sp.inCorso === true && this.premute.has(id)),
    };
  },

  // Le icone della finestra per la fila del tasto destro della scheda davanti, per id: quelle che questa persona vede.
  iconeFila() {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    if (!D) return {};
    const con = { nav: this._nav(), owner: this._owner() };
    const out = {};
    for (const id of Object.keys(D.ICONE)) {
      if (D.ICONE[id].tipo !== 'finestra' || D.ICONE[id].stato) continue;
      const it = this._descrivi(id, con);
      if (it) out[id] = { icona: it.icona, etichetta: it.etichetta, tasto: it.tasto, spenta: !!it.spenta, accesa: !!it.accesa, inCorso: !!it.inCorso };
    }
    return out;
  },

  _iconaAiuto(id, a) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const I18n = globalThis.SN_I18N;
    const t = (k) => (I18n ? I18n.t(k) : k);
    const aspetto = D.aspettoAiuto(a);
    const spenta = !!a.spenta;
    const T = globalThis.SN_TASTI;
    const tasto = !spenta && aspetto.icona === 'filoLogo' && T ? T.etichettaFilo(T.scorciatoiaFilo('open-help-sidebar')) : '';
    return {
      id, icona: aspetto.icona, etichetta: t(aspetto.etichetta), tasto, spenta,
      motivo: spenta ? t(MOTIVI_AIUTO_SPENTO[a.spenta] || MOTIVI_AIUTO_SPENTO.pagina) : '',
      accesa: !spenta && aspetto.ascolta, ascolta: !spenta && aspetto.ascolta, inCorso: !spenta && aspetto.ascolta, pagina: false,
    };
  },

  // ── le azioni della pagina, col nome che hanno sulla pagina ──────────────

  _etichetteAttive() {
    const e = this.etichettePagina;
    const t = this._attiva();
    return e && t && e.tabId === t.id && e.url === (t.url || '') ? e.voci : null;
  },

  _chiediEtichette() {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const t = this._attiva();
    if (!D || !t || !this.layout) return;
    const ids = this._inBarra().filter((id) => D.ICONE[id] && D.ICONE[id].tipo === 'pagina');
    if (!ids.length) return;
    const tipo = globalThis.SN_MSG?.MSG?.BARRA_ETICHETTE_CHIEDI || 'barra_etichette_chiedi';
    try { t.view.webContents.mainFrame.send('filo:broadcast', { type: tipo, ids }); } catch (_) {}
  },

  // Dalla scheda davanti (handler barra.js): nomi e icone di adesso, solo per le sue azioni che stanno nella barra.
  etichette(tabId, voci) {
    const D = globalThis.SN_DISPOSIZIONE_ICONE;
    const t = this._attiva();
    if (!D || !t || t.id !== tabId || !this.layout) return;
    const prima = this.etichettePagina && this.etichettePagina.tabId === tabId && this.etichettePagina.url === (t.url || '')
      ? this.etichettePagina.voci : {};
    const mappa = { ...prima };
    for (const v of (Array.isArray(voci) ? voci : []).slice(0, 50)) {
      const id = testo(v && v.id);
      const d = D.noto(id) ? D.ICONE[id] : null;
      if (!d || d.tipo !== 'pagina' || !this._inBarra().includes(id)) continue;
      const ammesse = ICONE_DELLA_PAGINA[id];
      const icona = ammesse && ammesse.has(testo(v.icona)) ? testo(v.icona) : d.icona;
      mappa[id] = { etichetta: testo(v.etichetta).slice(0, 200), icona, inCorso: v.inCorso === true };
    }
    this.etichettePagina = { tabId, url: t.url || '', voci: mappa };
    this._invia();
  },
};
