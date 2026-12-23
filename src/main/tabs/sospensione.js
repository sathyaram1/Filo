// Sospendere una scheda (#2407): la pagina si ferma e libera processore e memoria, la scheda resta al suo posto e si
// ricarica da sé quando ci torni, dallo stesso punto. È lo stesso stato di una scheda riaperta e non ancora caricata.
// Metodi agganciati a TabManager, `this` è il gestore delle schede; prova: tests/home-app-batteria.spec.mjs.

const Permessi = require('../services/permessiPagine');
const { letturaNota } = require('./comuni');

class SospensioneSchede {
  // Perché quella scheda non si può sospendere senza far perdere qualcosa, o null.
  motivoSospensione(tab) {
    if (!tab || !this.tabs.includes(tab)) return 'chiusa';
    if (tab._rinviata) return 'gia-sospesa';
    if (tab.id === this.activeId) return 'davanti';
    if (tab.isInternal || !/^https?:\/\//i.test(tab.url || '')) return 'non-sospendibile';
    if (tab.loading) return 'caricamento';
    if (tab.audible || tab._mediaInCorso) return 'suona';
    if (this._testoNonInviato(tab)) return 'testo';
    // Tenuta sempre aperta dall'utente, o letta da Filo per lui: ferma non farebbe più quello per cui sta aperta.
    if (this._sempreAperta(tab) || tab.osservata || tab.osservataChat) return 'serve-accesa';
    const segni = Permessi.segniDi(tab.view && tab.view.webContents);
    if (segni && segni.usati.some((p) => p === 'audio' || p === 'video' || p === 'schermo')) return 'in-uso';
    return null;
  }

  sospendiScheda(id) {
    const tab = this.tabs.find((t) => t.id === id);
    const errore = this.motivoSospensione(tab);
    if (errore) return { ok: false, errore };
    const lettura = letturaNota(tab);
    const paese = tab.proxy ? { country: tab.proxy.country, tier: tab.proxy.tier || undefined } : null;
    try { tab.restoreZoomLevel = tab.view.webContents.getZoomLevel() || null; } catch (_) {}
    this._recreateView(tab, tab.url, { ferma: true, titolo: tab.title });
    tab._salvataPer = tab.url;
    tab._letturaSalvata = lettura;
    tab.restoreScrollPct = lettura;
    tab._scrollIgnoto = true;
    tab._paeseInAttesa = paese;
    return { ok: true, titolo: tab.title, url: tab.url };
  }
}

module.exports = { SospensioneSchede };
