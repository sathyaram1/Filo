// Aiuti delle prove di verifica di #3254: il modello finto, le schede di Filo e la pagina col pulsante.
export const RETE = 'rete-pubblicitaria.test';
export const NEGOZIO = 'negozio-finto.test';
export const su = (url, host) => url.replace(/\/\/[^/:]+/, `//${host}`);

export const modello = (app, risposta, ritardo = 0) => app.evaluate((_e, o) => {
  globalThis.__domande = [];
  globalThis.SN_SCHEDE_GIUDIZIO._perProve.usaModelloFinto(async (m) => {
    globalThis.__domande.push(m[1].content);
    if (o.ritardo) await new Promise((ok) => setTimeout(ok, o.ritardo));
    return o.risposta;
  });
}, { risposta, ritardo });

export const domande = (app) => app.evaluate(() => globalThis.__domande.length);

export const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => { try { return t.view.webContents.getURL(); } catch (_) { return ''; } });
});

export const BOTTONE = (js, titolo = 'Film') => `<title>${titolo}</title><button id="b" style="width:200px;height:60px">Play</button><script>document.getElementById('b').onclick=function(){${js}}</script>`;
