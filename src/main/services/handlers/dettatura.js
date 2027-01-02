// Il suono di quando l'ascolto si chiude da solo (silenzio lungo, trascrizione interrotta): chi detta spesso non guarda.
// La frase la mostra la pagina (src/shared/ascolto.js); qui suona la finestra, col volume degli avvisi.

// Una pagina che insiste non deve poter far suonare la finestra di continuo.
const PAUSA_MS = 5000;

module.exports = function register(on, ctx) {
  const { MSG, winOf } = ctx;
  let ultimo = 0;

  on(MSG.DETTATURA_CHIUSA, async (msg, sender) => {
    const s = await globalThis.SN_STORAGE.getSettings();
    if (s.dictation?.suonoFine === false || Date.now() - ultimo < PAUSA_MS) return { ok: true };
    const win = winOf(sender);
    if (!win || win.isDestroyed()) return { ok: false };
    ultimo = Date.now();
    win.webContents.send('shell:suona', { tono: 'gentle', volume: s.notifications?.soundVolume });
    return { ok: true };
  });
};
