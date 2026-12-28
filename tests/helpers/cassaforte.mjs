// La cassaforte (#1762) vista dalle prove: riempirla dal main, guardare la proposta sotto il campo, premere un tasto vero.
import { aspettaFinestra, expect } from '../fixtures/electron.mjs';
import { portachiaviFinto } from './portachiaviFinto.mjs';

/** Come dalle impostazioni dell'utente. */
export async function impostazioni(app, parziale) {
  await app.evaluate(async (_e, p) => {
    const M = process.getBuiltinModule('module');
    await M._cache[Object.keys(M._cache).find((x) => /services[\\/]handlers\.js$/.test(x))].exports.applySettingsUpdate(p);
  }, parziale);
}

/**
 * Accende un portachiavi finto e salva le voci date: { accessi, indirizzi, carte }. Il server di prova diventa un sito
 * fidato, come dopo «Continua»: è in http, e l'avviso su un campo password coprirebbe la scheda.
 */
export async function riempi(app, voci = {}) {
  await portachiaviFinto(app);
  await impostazioni(app, { security: { safeBrowse: { trustedSites: ['127.0.0.1', 'localhost'] } } });
  const esiti = await app.evaluate((_e, v) => {
    const M = process.getBuiltinModule('module');
    const c = M._cache[Object.keys(M._cache).find((x) => /services[\\/]cassaforte\.js$/.test(x))].exports.cassaforte();
    return Object.entries(v).flatMap(([tipo, l]) => l.map((x) => c.salva(tipo, x)));
  }, voci);
  const no = esiti.find((r) => !r.ok);
  if (no) throw new Error(`una voce di prova non si è salvata: ${JSON.stringify(no)}`);
  return esiti.map((r) => r.id);
}

/** Quello che c'è salvato adesso, letto dal main. */
export function salvate(app) {
  return app.evaluate(() => {
    const M = process.getBuiltinModule('module');
    const d = M._cache[Object.keys(M._cache).find((x) => /services[\\/]cassaforte\.js$/.test(x))].exports.cassaforte().leggi();
    return JSON.parse(JSON.stringify(d));
  });
}

export function mostrata(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    return !!w._filoTabs.propostaEmail.mostrata;
  });
}

/** Le righe della proposta a schermo, come le legge l'utente, e quale è evidenziata; null se non c'è. */
export function righe(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const p = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.propostaEmail;
    if (!p.mostrata) return null;
    return { testi: p.c.righe.map((r) => r.testo), evidenziata: p.c.evidenziata };
  });
}

/** Aspetta la pausa: prima di mezzo secondo da ferma la proposta lascia la freccia alla pagina e non prende il clic (#1536). */
export async function ferma(app, { incognito = false } = {}) {
  const armata = () => app.evaluate(({ BrowserWindow }, inc) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !!x._filoIncognito === inc)._filoTabs.propostaEmail._armata(), incognito);
  await expect.poll(armata, { timeout: 8000, message: 'la proposta non è mai ferma' }).toBe(true);
}

export const vistaProposta =(app) => aspettaFinestra(app, (w) => w.url() === 'filo://shell/proposta-email.html', 'la vista della proposta non è nata');

/** Un tasto come dalla tastiera vera, alla scheda davanti. */
export async function tasto(app, keyCode) {
  await app.evaluate(({ BrowserWindow }, k) => {
    const tm = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs;
    const wc = tm.tabs.find((x) => x.id === tm.activeId).view.webContents;
    wc.sendInputEvent({ type: 'keyDown', keyCode: k });
    if (k === 'Return') wc.sendInputEvent({ type: 'char', keyCode: k });
    wc.sendInputEvent({ type: 'keyUp', keyCode: k });
  }, keyCode);
}
