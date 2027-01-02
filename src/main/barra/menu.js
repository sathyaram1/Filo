// Il tasto destro della barra laterale: su una voce, sul «+», sul lucchetto, sul vuoto e sulla carta del bordo.
// A icone come il resto del tasto destro (#2555.2): i verbi dall'elenco unico, i dati e i perché restano scritti.

const Layout = require('../services/layoutIcone');
const Strade = require('../services/contatoriStrade');

// Le pagine elencate dal tasto destro su Indietro e Avanti; le altre si contano in fondo, non spariscono.
const PAGINE_NEL_MENU = 15;
const VOLUMI_PRONTI = [0, 25, 50, 75, 100];
const PAGINE_DAL_MENU = {
  ai: 'filo://history/history.html',
  preferenze: 'filo://preferences/preferences.html',
  regola: 'filo://preferences/preferences.html#sec-barra',
};

const testo = (v) => (typeof v === 'string' ? v : String(v == null ? '' : v));
const numero = (v, min = -10000, max = 10000) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));
const D = () => globalThis.SN_DISPOSIZIONE_ICONE;

module.exports = {
  async _menu(dati) {
    if (!this.vista || !this.win || this.win.isDestroyed()) return;
    const d = dati && typeof dati === 'object' ? dati : {};
    const sulBordo = d.carta || d.cartellino || d.lucchetto || d.vuoto;
    let m = null;
    let riposo = { oggetto: 'barra' };
    if (sulBordo) m = this._vociDelBordo({ carta: !!d.carta, cartellino: !!d.cartellino });
    else if (d.piu) m = await this._vociDelPiu();
    else {
      const icona = this._trovaIcona(testo(d.id));
      if (!icona) return;
      riposo = icona.id === 'ora' ? { oggetto: 'ora' } : { oggetto: 'icona', di: icona.etichetta };
      m = this._vociDellIcona(icona, d);
    }
    if (!m || !m.voci.length || !this.vista || this.win.isDestroyed()) return;
    if (this.aperta && !sulBordo) { this._esito('tasto_destro'); this._lettura().via(); }
    const b = this.vista.getBounds();
    this._nascondiSuggerimento();
    this._ferma('uscita');
    this.dentro = true;
    this._apriMenu(m.voci, b.x + numero(d.x, 0, 10000), b.y + numero(d.y, 0, 10000), m.scegli, riposo);
  },

  // La stessa voce nella barra e nell'elenco del «+».
  _vociDellIcona(icona, d) {
    const id = icona.id;
    const voci = [];
    const scheda = this._attiva();
    // Indietro e Avanti: le pagine a cui si può andare, dalla più vicina, come in ogni browser.
    const pagine = (id === 'back' || id === 'forward') && scheda && typeof this.tabs.vociCronologia === 'function'
      ? this.tabs.vociCronologia(id === 'back' ? 'indietro' : 'avanti', scheda.id) : [];
    for (const p of pagine.slice(0, PAGINE_NEL_MENU)) {
      voci.push({ label: (p.titolo || p.url).slice(0, 200), action: `barra:voce:${p.indice}`, dato: true });
    }
    if (pagine.length > PAGINE_NEL_MENU) {
      const altre = pagine.length - PAGINE_NEL_MENU;
      voci.push({ label: `…e ${altre === 1 ? 'un\'altra pagina' : `altre ${altre} pagine`} ${id === 'back' ? 'più indietro' : 'più avanti'}`, disabled: true, info: true });
    }
    const ora = new Date();
    const giorno = ora.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    const orario = ora.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    const frase = id === 'ora' ? `${giorno} ${orario}` : this._fraseDiComputer(id);
    if (id === 'ora') {
      voci.push({ label: `${giorno.charAt(0).toUpperCase()}${giorno.slice(1)}, ${orario}`, disabled: true, info: true },
        { label: 'Apri l\'app', verbo: 'openTab', action: 'barra:app' },
        { label: 'Copia data e ora', verbo: 'copy', action: 'barra:copia' });
    } else if (['batteria', 'volume', 'bluetooth', 'rete'].includes(id)) this._vociDiStato(icona, voci, frase);
    else if (!pagine.length && !icona.spenta) {
      // L'icona stessa è la prima cella, col suo disegno; spenta, il perché sta scritto.
      voci.push({ label: icona.etichetta, icon: icona.icona, action: 'barra:esegui', ...D().voceDellIcona(id, icona.etichetta) });
    } else if (!pagine.length && icona.motivo) voci.push({ label: icona.motivo, disabled: true, info: true });
    // Come l'aeroplanino della pagina: solo dove Condividi non copia già (menuIcons.js).
    if (id === 'share' && !icona.spenta && scheda && globalThis.SN_TASTI.suMac()) {
      voci.push({ label: globalThis.SN_I18N.t('menu_copy_link'), verbo: 'copy', oggetto: 'l\'indirizzo', action: 'barra:copia-indirizzo' });
    }
    if (id === 'memorie') voci.push({ label: 'Cronologia AI', verbo: 'history', action: 'barra:pagina:ai' });
    if (id === 'impostazioni') {
      // Un disegno suo: con l'ingranaggio finirebbe dentro l'icona di Impostazioni.
      voci.push({ label: 'Preferenze', verbo: 'settings', icon: 'checklist', action: 'barra:pagina:preferenze' },
        { label: 'Regola la barra laterale…', verbo: 'settings', icon: 'sidebar', action: 'barra:pagina:regola' });
    }
    voci.push(D().IN_VISTA.some((z) => this.layout[z].includes(id))
      ? { label: 'Togli dalla barra', verbo: 'remove', action: 'barra:togli' }
      : { label: 'Metti nella barra', verbo: 'add', action: 'barra:metti' });
    const scegli = (a) => {
      if (a === 'barra:esegui') this.esegui(id, { daAltro: d.elenco === true, y: d.y });
      else if (a === 'barra:app') this._apriInCasa(id);
      else if (a === 'barra:copia-indirizzo') this._copiaIndirizzo(scheda);
      else if (a === 'barra:copia') require('../services/copiaUnica').copia({ testo: frase }, this.win).catch(() => {});
      else if (a === 'barra:togli') this._posa({ id, target: 'secondary', beforeId: null }, { via: 'rimessa_nel_menu' });
      else if (a === 'barra:metti') this._posa({ id, target: 'bar', beforeId: null }, { via: 'rimessa_nel_menu' });
      else if (a === 'barra:muto') this._comando({ cosa: 'volume', muto: !icona.volume.muto });
      else if (a.startsWith('barra:volume:')) this._comando({ cosa: 'volume', livello: Number(a.slice('barra:volume:'.length)) });
      else if (a === 'barra:bluetooth') this._comando({ cosa: 'bluetooth', acceso: !icona.bluetooth.acceso });
      else if (a.startsWith('barra:pagina:')) this._apriPagina(a.slice('barra:pagina:'.length));
      else if (a.startsWith('barra:voce:') && scheda) {
        const indice = Number(a.slice('barra:voce:'.length));
        // Il posto della pagina nell'elenco, dalla più vicina (#1468): dice se le quindici servono.
        const posto = pagine.findIndex((p) => p.indice === indice) + 1;
        Strade.misura('cronologia', id === 'back' ? 'indietro' : 'avanti', 'barra_lista', { posizione: posto, incognito: this._incognito() });
        this.tabs.vaiAllaVoce(scheda.id, indice);
        if (this.motivo === 'tasto') this.chiudi();
      }
    };
    return { voci, scegli };
  },

  _vociDiStato(icona, voci, frase) {
    if (frase) voci.push({ label: frase, disabled: true, info: true });
    voci.push({ label: 'Apri l\'app', verbo: 'openTab', action: 'barra:app' });
    if (icona.volume) {
      voci.push({ label: icona.volume.muto ? 'Togli il muto' : 'Metti muto', verbo: 'mute', action: 'barra:muto' });
      for (const n of VOLUMI_PRONTI) voci.push({ label: `Volume ${n}%`, action: `barra:volume:${n}`, dato: true });
    }
    if (icona.bluetooth) voci.push({ label: icona.bluetooth.acceso ? 'Spegni il Bluetooth' : 'Accendi il Bluetooth', verbo: icona.bluetooth.acceso ? 'switchOff' : 'switchOn', action: 'barra:bluetooth' });
    if (frase) voci.push({ label: 'Copia', verbo: 'copy', action: 'barra:copia' });
  },

  // Il «+»: aprirlo o chiuderlo, e la disposizione di partenza o la propria.
  async _vociDelPiu() {
    const s = await Layout.sceltaBarra({ incognito: this._incognito() }).catch(() => ({ partenza: true, mia: false }));
    const voci = [this.elenco
      ? { label: 'Chiudi l\'elenco', verbo: 'close', action: 'barra:elenco' }
      : { label: 'Tutte le voci', verbo: 'show', icon: 'plus', action: 'barra:elenco' }];
    if (!s.partenza) voci.push({ label: 'Disposizione di partenza', verbo: 'putBack', action: 'barra:partenza' });
    else if (s.mia) voci.push({ label: 'Rimetti la mia', verbo: 'putBack', action: 'barra:mia' });
    return { voci, scegli: (a) => {
      if (a === 'barra:elenco') this.mostraElenco(!this.elenco);
      else if (a === 'barra:partenza') this._ripristina(false);
      else if (a === 'barra:mia') this._ripristina(true);
    } };
  },

  // Della pagina d'errore, l'indirizzo del sito che non si è aperto.
  _copiaIndirizzo(scheda) {
    const C = require('../services/copiaUnica');
    const errore = globalThis.SN_NET_ERROR.parse(scheda.url);
    const url = (errore && errore.target) || scheda.url;
    require('../services/condividi').copiaDicendolo(() => C.copia(C.link(url, errore ? '' : scheda.title), this.win), { win: this.win }).catch(() => {});
  },

  // Tasto destro sulla linguetta nella fila delle schede: le stesse scelte della carta (coordinate della finestra).
  menuDellaManiglia(dati) {
    if (!this.win || this.win.isDestroyed()) return;
    const d = dati && typeof dati === 'object' ? dati : {};
    const { voci, scegli } = this._vociDelBordo();
    this._apriMenu(voci, numero(d.x, 0, 10000), numero(d.y, 0, 10000), scegli, { oggetto: 'barra' });
  },

  // `riposo`: di cosa parla il menu, nella riga del nome ({ oggetto, di }, popup-menu.js).
  _apriMenu(voci, x, y, scegli, riposo) {
    const { showPopupMenu } = require('../popup-menu');
    showPopupMenu(this.win, [{ type: 'griglia', ...riposo }, ...voci], x, y, (scelta) => {
      const s = testo(scelta);
      if (s.startsWith('@action:')) { try { scegli(s.slice(8)); } catch (_) {} }
    });
  },

  _vociDelBordo({ cartellino = false } = {}) {
    const o = this.opzioni;
    const voci = [
      this.aperta
        ? { label: 'Chiudi la barra laterale', verbo: 'close', action: 'barra:chiudi' }
        : { label: 'Apri la barra laterale', verbo: 'openPanel', action: 'barra:apri' },
      o.bloccata
        ? { label: 'Sblocca la barra laterale', verbo: 'lock', icon: 'lockOpen', action: 'barra:lucchetto' }
        : { label: 'Tieni aperta la barra laterale', verbo: 'lock', action: 'barra:lucchetto' },
      ...(cartellino ? [{ label: 'Togli il cartellino', verbo: 'remove', action: 'barra:cartellino' }] : []),
      o.striscia
        ? { label: 'Nascondi la carta sul bordo', verbo: 'hide', action: 'barra:striscia' }
        : { label: 'Mostra la carta sul bordo', verbo: 'show', action: 'barra:striscia' },
      o.spinta
        ? { label: 'Non aprirla spingendo sul bordo', verbo: 'switchOff', action: 'barra:spinta' }
        : { label: 'Aprila spingendo sul bordo', verbo: 'switchOn', action: 'barra:spinta' },
      { label: 'Regola la barra laterale…', verbo: 'settings', icon: 'sidebar', action: 'barra:regola' },
    ];
    const scegli = (a) => {
      if (a === 'barra:apri') this.apri('clic');
      else if (a === 'barra:chiudi') this.chiudi({ forza: true });
      else if (a === 'barra:lucchetto') this.blocca(!this.opzioni.bloccata);
      else if (a === 'barra:cartellino') { require('./cartellino').segnaVisto(); this._fineInvito(); }
      else if (a === 'barra:striscia') this._scriviOpzioni({ striscia: !this.opzioni.striscia });
      else if (a === 'barra:spinta') this._scriviOpzioni({ spinta: !this.opzioni.spinta });
      else if (a === 'barra:regola') this._apriPagina('regola');
    };
    return { voci, scegli };
  },

  _apriPagina(chiave) {
    const url = PAGINE_DAL_MENU[chiave];
    if (!url) return;
    Strade.misura('pagina', url, 'barra', { finestra: this.tabs, incognito: this._incognito() });
    try { this.tabs.openTab(url); } catch (_) {}
  },
};
