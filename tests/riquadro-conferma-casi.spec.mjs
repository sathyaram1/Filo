// #1908 — il riquadro di conferma nei casi in cui diceva troppo poco o un'altra cosa: a chi va un segreto, cosa parte con
// una segnalazione, l'elenco intero, le pagine guardate, i fatti che Filo ha già. I testi: tests/unit/riquadri*.test.mjs.
import http from 'node:http';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmWords, scrollConfirmToEnd } from './helpers/confirm.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const chiamata = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const esegui = (app, a, opz = {}) => app.evaluate((_e, [x, o]) => globalThis.SN_EXECUTE_FILO_ACTION(x, o), [a, opz]);
const visto = (st) => [st.title, ...st.fatti, st.text, st.etichetta].join('\n');

// Alcune domande si aprono da sole, altre col clic sul bottone dell'azione.
async function apri(page, foto) {
  const b = page.locator('.dash-action-btn-primary').last();
  await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 30_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${foto}.png`) });
  return confirmState(page);
}

async function sito(corpo) {
  const s = http.createServer((_q, r) => {
    r.setHeader('content-type', 'text/html; charset=utf-8');
    r.end(`<!doctype html>${corpo}`);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${s.address().port}/pagina`, chiudi: () => s.close() };
}
const guarda = (url) => [
  chiamata('d', 'filo_su_di_se', { azione: 'dichiara', uscite: ['scheda', 'file'] }),
  chiamata('n', 'NAVIGA', { url, background: true }), chiamata('g', 'ELEMENTI_PAGINA', { url })];

test('una chiave scritta in una scheda aperta: il riquadro nomina il sito che la riceve, non l\'indirizzo detto dal modello', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const CHIAVE = 'sk-or-v1-0123456789abcdef0123456789abcdef';
  const s = await sito('<title>Modulo</title><h1>Modulo</h1><form><label for="n">Note</label><input id="n" name="note"></form>');
  try {
    await livelloAutonomia(app, 'default');
    await openTab(s.url);
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((t) => String(t.url || '').startsWith('filo://newtab')).id);
    });
    const page = await home(app);
    await modelloFinto(app, [
      { toolCalls: [chiamata('d', 'filo_su_di_se', { azione: 'dichiara', uscite: ['scheda'] }), chiamata('g', 'ELEMENTI_PAGINA', { scheda: 2 })] },
      { toolCalls: [chiamata('s', 'SCRIVI_NELLA_PAGINA', { scheda: 2, elemento: 1, testo: CHIAVE, url: 'https://openrouter.ai/settings/keys' })] },
      { text: 'Serve la tua conferma.' },
    ]);
    await chiedi(page, `scrivi ${CHIAVE} nel campo Note della seconda scheda`);
    const st = await apri(page, 'riquadro-segreto-sito');
    await clickConfirm(page, 'cancel');
    expect(st.forte, 'è un segreto: si scrivono le parole').toBe(true);
    expect(visto(st)).toContain('127.0.0.1');
    expect(visto(st)).not.toContain('openrouter.ai');
  } finally {
    await ripristina(app);
    s.chiudi();
  }
});

test('una segnalazione con una password: si legge il testo che parte, si vede l\'immagine, e col sì partono tutti e due', async ({ app }) => {
  test.setTimeout(90_000);
  const TESTO = 'Entro nel sito della banca con la password: Tr0mbone!42 e la pagina resta bianca.';
  const page = await home(app);
  await app.evaluate(() => {
    const FB = globalThis.SN_FEEDBACK;
    globalThis.__submitVero = FB.submit;
    globalThis.__depositati = [];
    FB.submit = async (p) => { globalThis.__depositati.push(JSON.parse(JSON.stringify(p))); return { id: `fb-${globalThis.__depositati.length}` }; };
  });
  try {
    await modelloFinto(app, [
      { toolCalls: [chiamata('f1', 'INVIA_FEEDBACK', { titolo: 'Banca bianca', testo: TESTO, allegati: ['1'] })] },
      { text: 'Fatto.' },
    ]);
    await page.evaluate(async () => {
      const dt = new DataTransfer();
      const cv = new OffscreenCanvas(48, 32);
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#c45a3b';
      ctx.fillRect(0, 0, 48, 32);
      dt.items.add(new File([await cv.convertToBlob({ type: 'image/png' })], 'foto.png', { type: 'image/png' }));
      document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 5000 });
    await chiedi(page, `manda questo come feedback con l'immagine: ${TESTO}`);
    const st = await apri(page, 'riquadro-segnalazione-segreto');
    expect(st.forte).toBe(true);
    expect(visto(st)).toContain('la pagina resta bianca');
    expect(st.allegati, 'la miniatura di ciò che parte').toHaveLength(1);
    await fillConfirmWords(page);
    await scrollConfirmToEnd(page);
    await clickConfirm(page, 'danger');
    await expect.poll(async () => {
      const n = await app.evaluate(() => globalThis.__depositati.length);
      if (!n && (await page.locator(CONFIRM_HOST).isVisible())) await clickConfirm(page, 'ok').catch(() => {});
      return n;
    }, { timeout: 25_000 }).toBe(1);
    const [p] = await app.evaluate(() => globalThis.__depositati);
    expect(p.images).toHaveLength(1);
  } finally {
    await app.evaluate(() => { if (globalThis.__submitVero) globalThis.SN_FEEDBACK.submit = globalThis.__submitVero; });
    await ripristina(app);
  }
});

test('otto file di due cartelle, dopo una pagina letta e una guardata: si leggono tutti con la cartella, e la striscia nomina le due pagine', async ({ app }) => {
  test.setTimeout(90_000);
  const dir = cartellaInCasa('filo-riquadro-casi-');
  for (const c of ['Fatture', 'Foto']) mkdirSync(join(dir, c));
  const nomi = ['gennaio', 'febbraio', 'marzo', 'aprile'].map((n) => join(dir, 'Fatture', `${n}.pdf`))
    .concat(['mare', 'monti', 'laurea', 'nonna'].map((n) => join(dir, 'Foto', `${n}.jpg`)));
  for (const f of nomi) writeFileSync(f, f);
  const s = await sito('<title>Mazzi</title><h1>Mazzi</h1><p>Cancella i vecchi mazzi.</p><button>Avanti</button>');
  try {
    await livelloAutonomia(app, 'default');
    const page = await home(app);
    await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(String(u).replace('localhost', '127.0.0.1'), o); });
    const [dichiara, ...poi] = guarda(s.url);
    await modelloFinto(app, [
      { toolCalls: [dichiara, chiamata('p', 'LEGGI_PAGINA', { url: s.url.replace('127.0.0.1', 'localhost') }), ...poi] },
      { toolCalls: [chiamata('e', 'ELIMINA_FILE', { percorsi: nomi, per_sempre: true })] },
      { text: 'Serve la tua conferma.' },
    ]);
    await chiedi(page, 'guarda le pagine e poi cancella per sempre quei file');
    const st = await apri(page, 'riquadro-otto-file');
    await clickConfirm(page, 'cancel');
    expect(st.forte).toBe(true);
    for (const n of ['gennaio', 'febbraio', 'marzo', 'aprile', 'mare', 'monti', 'laurea', 'nonna', 'Fatture', 'Foto']) expect(visto(st)).toContain(n);
    expect(st.striscia).toContain('In questo compito ho letto testo di altri');
    expect(st.striscia, 'quella letta').toContain('localhost');
    expect(st.striscia, 'quella guardata nella sua scheda').toContain('127.0.0.1');
  } finally {
    await ripristina(app);
    s.chiudi();
  }
});

test('un acquisto in una pagina: il titolo e il bottone dicono l\'azione', async ({ app }) => {
  test.setTimeout(90_000);
  const s = await sito('<title>Cuffie Aurora</title><h1>Cuffie Aurora</h1><p>Totale: 49,90 €</p><button id="b">Acquista ora</button>');
  try {
    const page = await home(app);
    await livelloAutonomia(app, 'default');
    await modelloFinto(app, [
      { toolCalls: guarda(s.url) },
      { toolCalls: [chiamata('c', 'CLICCA', { url: s.url, elemento: 1 })] },
      { text: 'Serve la tua conferma.' },
    ]);
    await chiedi(page, `compra le cuffie su ${s.url}`);
    const st = await apri(page, 'riquadro-acquisto');
    await clickConfirm(page, 'cancel');
    expect(st.title).toMatch(/^Comprare/);
    expect(st.title).not.toBe('Filo chiede conferma');
    expect(st.okLabel).not.toBe('OK');
  } finally {
    await ripristina(app);
    s.chiudi();
  }
});

test('i fatti che Filo ha già arrivano nel riquadro: da quando c\'è il tetto, da quando è accesa la protezione', async ({ app }) => {
  const pref = (chiave, valore) => ({ type: 'IMPOSTA_PREFERENZA', chiave, valore });
  const QUANDO = /\b(oggi|ieri|poco fa)\b|\b\d{1,2}\/\d{1,2}\b|\b\d{1,2} [a-z]+\b/;
  for (const [chiave, prima, poi] of [['limite_spesa', '3', '800'], ['solo_pesi_aperti', 'si', 'no']]) {
    await esegui(app, pref(chiave, prima), { confirmed: true });
    const r = await esegui(app, pref(chiave, poi));
    expect(r.needsConfirm, chiave).toBe(3);
    expect(r.riquadro.fatti.filter((f) => !/^Oggi: /.test(f)).join('\n'), chiave).toMatch(QUANDO);
  }
  const r = await esegui(app, pref('siti_di_cui_ti_fidi', 'aggiungi amazon.it'));
  expect(r.riquadro.parole).toBe('fidati di amazon.it');
});
