// I file aperti nel lettore di testo e codice (#3493), in ordine di scheda: ciò che prima arrivava al programma del
// sistema, e che le prove leggevano da shell.openPath.
export const fileNelLettore = (app) => app.evaluate(async ({ BrowserWindow }) => {
  const rq = process.mainModule.require;
  const F = rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js'));
  const ids = BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs?.tabs || []).map((t) => /codice\.html\?f=([^&]+)/.exec(t.url || '')?.[1]).filter(Boolean));
  return Promise.all(ids.map((id) => F.percorsoDi(decodeURIComponent(id))));
});
