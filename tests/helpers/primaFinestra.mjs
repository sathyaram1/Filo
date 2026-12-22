// La barra delle schede di Filo, col suo documento già lì: da Electron 44 Playwright annuncia una finestra appena nasce,
// ancora vuota, e all'avvio la barra laterale o la home possono nascere prima di lei: la prima annunciata non è la barra.
// Ogni lancio sotto tests/ passa di qui, non da `app.firstWindow()`: sentinella in tests/unit/primaFinestra.test.mjs.

const indirizzo = (w) => { try { return w.url(); } catch (_) { return ''; } };

export async function primaFinestra(app, { timeout = 30_000, inizio = 'filo://shell/shell.html' } = {}) {
  await app.firstWindow({ timeout });
  const scadenza = Date.now() + timeout;
  let barra = null;
  while (!(barra = app.windows().find((w) => indirizzo(w).startsWith(inizio)))) {
    if (Date.now() > scadenza) throw new Error(`primaFinestra: nessuna barra delle schede dopo ${timeout} ms (${app.windows().map(indirizzo).join(', ') || 'nessuna finestra'})`);
    await new Promise((r) => setTimeout(r, 25));
  }
  await barra.waitForLoadState('domcontentloaded', { timeout: Math.max(1, scadenza - Date.now()) });
  return barra;
}
