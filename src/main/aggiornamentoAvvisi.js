// Gli avvisi degli aggiornamenti di Filo: i tipi, i testi, e la voce nella cornice. Quando si danno lo decide updater.js.
'use strict';

// La carta della versione nuova che aspetta «Installa», con «Installa gli aggiornamenti da solo» spento (#786).
const TIPO_DISPONIBILE = 'aggiornamento-disponibile';
// La carta della home con «Riavvia e aggiorna».
const PRONTO = { tipo: 'aggiornamento-pronto', kind: 'info' };
// Quella che l'utente sta usando è stata ritirata (#2120): fuori da TIPI_AVVISO, che parla solo di versioni da prendere.
const TIPO_RITIRATA = 'versione-ritirata';

// Il marcatore resta diverso per sistema: unificarlo farebbe ricomparire un avviso già scartato.
const AGGIORNAMENTO_BLOCCATO = {
  darwin: {
    tipo: 'aggiornamento-mac',
    scarica: true,
    testo: (v, dove) => `C'è la versione ${v} di Filo, ma su Mac non riesce a installarsi da sola.\n`
      + `Scaricala da ${dove} e sostituisci l'app. Ci vuole un minuto.`,
  },
  linux: {
    tipo: 'aggiornamento-linux',
    scarica: true,
    // Il file nuovo arriva senza il permesso di esecuzione, come il primo: se l'avviso non lo dice, il doppio clic non parte.
    testo: (v, dove) => `C'è la versione ${v} di Filo, ma su Linux non riesce a installarsi da sola.\n`
      + `Scaricala da ${dove}, sostituisci il file di Filo con quello nuovo e ridagli il permesso `
      + 'di esecuzione (tasto destro, Proprietà, «Consenti l\'esecuzione»). Ci vuole un minuto.',
  },
};
const INSTALLAZIONE_FALLITA = {
  tipo: 'aggiornamento-windows',
  scarica: true,
  testo: (v, dove) => `La versione ${v} di Filo non è riuscita a installarsi, per due volte.\n`
    + `Scaricala da ${dove} e aprila: si installa sopra quella che hai, e le tue cose restano.`,
};
const TIPI_AVVISO = [AGGIORNAMENTO_BLOCCATO.darwin.tipo, AGGIORNAMENTO_BLOCCATO.linux.tipo, INSTALLAZIONE_FALLITA.tipo, PRONTO.tipo, TIPO_DISPONIBILE];

// In basso a destra, in ogni finestra aperta; finché non ce n'è una pronta si riprova.
function mandaAvviso(testo, { tentativi = 10, errore = '' } = {}) {
  let dette = 0;
  try {
    const { BrowserWindow } = require('electron');
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win || win.isDestroyed?.() || !win._filoTabs) continue;
      const wc = win.webContents;
      if (!wc || wc.isDestroyed?.() || wc.isLoading?.()) continue;
      try {
        wc.send('shell:toast', { text: testo, opts: { tipo: errore || 'aggiornamento' } });
        dette++;
      } catch (_) {}
    }
  } catch (_) {}
  if (dette && errore) { try { globalThis.SN_CONTATORI_MAIN?.erroreVisto(`avviso:${errore}`); } catch (_) {} }
  if (!dette && tentativi > 0) setTimeout(() => mandaAvviso(testo, { tentativi: tentativi - 1, errore }), 3000);
}

module.exports = { TIPO_DISPONIBILE, PRONTO, TIPO_RITIRATA, AGGIORNAMENTO_BLOCCATO, INSTALLAZIONE_FALLITA, TIPI_AVVISO, mandaAvviso };
