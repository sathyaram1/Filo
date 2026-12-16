// Gli avvisi di Filo che vanno nella barra della finestra (#1509), visti da dove partono: ogni shell:toast mandato alle
// finestre di Filo, col testo e i nomi dei tasti. Più `finestraDavanti`: il contenitore dei test non dà il fuoco a nessuna.

export async function spiaAvvisiDellaBarra(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__avvisiBarra = [];
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win._filoTabs || win.__spiaAvvisi) continue;
      const wc = win.webContents;
      const vero = wc.send.bind(wc);
      wc.send = (canale, dati, ...resto) => {
        if (canale === 'shell:toast' && dati && dati.text) {
          globalThis.__avvisiBarra.push({ text: String(dati.text), tasti: ((dati.opts && dati.opts.actions) || []).map((a) => a && a.label) });
        }
        return vero(canale, dati, ...resto);
      };
      win.__spiaAvvisi = true;
    }
  });
  return {
    testi: () => app.evaluate(() => globalThis.__avvisiBarra.map((a) => a.text)),
    tutti: () => app.evaluate(() => globalThis.__avvisiBarra.slice()),
  };
}

// La finestra di Filo davanti (o dietro un'altra applicazione); tornarci è come tornare su Filo.
export const finestraDavanti = (app, si = true) => app.evaluate(({ app: a, BrowserWindow }, s) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  win.isFocused = () => s;
  if (s) { win.emit('focus'); a.emit('browser-window-focus', {}, win); }
}, si);
