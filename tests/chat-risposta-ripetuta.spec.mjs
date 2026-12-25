// La risposta scritta in più giri, com'è nella bolla e nella chat salvata: una ripetizione del giro dopo non si vede,
// nemmeno mentre arriva (#1167.2); una nota al sistema fra quadre non si legge, una nota di lavoro lunga resta nel
// blocco e la risposta ripescata dalle note non resta anche lì (#1921.4). Le regole: tests/unit/rispostaAPezzi.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { join } from 'node:path';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { quadratoPronto } from './helpers/copione.mjs';

const TARI = 'Hai pagato 305,40 € di TARI per il 2026, in due rate.';
const lettura = { id: 'c0', name: 'CAPACITA_DETTAGLIO', arguments: '{"ids":["save-for-later"]}' };
const impostazioni = (id) => ({ id, name: 'LEGGI_IMPOSTAZIONI', arguments: '{}' });
const timer = (id, etichetta) => ({ id, name: 'TIMER', arguments: JSON.stringify({ secondi: 300, etichetta }) });
const primaUnaLettura = { text: '', toolCalls: [lettura] };
const PROTEZIONI = 'Ho già acceso le **protezioni** che servono: le password non arrivano ai modelli.';
const RITORNO = 'Torniamo a noi: cosa ci fai col computer, di solito? Lavoro, studio, svago?';
const RISPOSTA = `Le tue chat le leggi **solo tu**: stanno sul tuo computer, e nessuno di Filo le può aprire.\n\n${PROTEZIONI}`;

const testoDi = (bolla) => bolla.evaluate((el) => el.textContent);
const volte = (t, x) => t.split(x).length - 1;
const salvata = (app) => app.evaluate(() => globalThis.SN_FILO_CHATS.list().then((l) => ((l[0] || {}).messages || []).map((m) => m.text)));
const inArchivio = async (app, n = 2) => {
  await expect.poll(async () => (await salvata(app)).length, { timeout: 5_000 }).toBe(n);
  return (await salvata(app))[n - 1];
};
// Ogni testo che la bolla ha mostrato, anche per un attimo.
const spia = (page) => page.evaluate(() => {
  window.__visti = [];
  new MutationObserver(() => {
    window.__visti.push([...document.querySelectorAll('.dash-bubble-filo')].map((b) => b.textContent).join('\n'));
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
});
const visti = (page) => page.evaluate(() => window.__visti);

async function conLaTari(app, corpo) {
  const dir = join(await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR), 'Tasse');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, 'tari-2026.pdf');
  writeFileSync(file, '%PDF-1.4');
  try {
    await corpo({ id: 'f1', name: 'APRI_FILE', arguments: JSON.stringify({ percorso: file }) });
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
}

test('il giro dopo il bottone ripete la risposta e aggiunge una frase: la cifra si legge una volta, in diretta e nella chat salvata', async ({ app }) => {
  test.setTimeout(60_000);
  await conLaTari(app, async (apri) => {
    const DOPO = `${TARI} Ti ho messo il bottone per aprirlo.`;
    await modelloFinto(app, [primaUnaLettura, { text: TARI, toolCalls: [apri] }, { text: DOPO, parolaMs: 40 }]);
    const page = await home(app);
    await spia(page);
    await chiedi(page, 'quanto ho pagato di tari?');
    const bolla = page.locator('.dash-bubble-filo');
    await expect(bolla.locator('.dash-file-btn')).toHaveCount(1, { timeout: 15_000 });
    await expect(bolla).toHaveCount(1);
    expect(volte(await testoDi(bolla), '305,40')).toBe(1);
    await expect(bolla).toContainText('Ti ho messo il bottone per aprirlo.');
    const tutti = await visti(page);
    expect(tutti.length).toBeGreaterThan(5);
    expect(Math.max(...tutti.map((t) => volte(t, 'Hai pagato')))).toBe(1);
    expect(await inArchivio(app)).toBe(DOPO);
    await page.screenshot({ path: 'tests/.shots/chat-risposta-ripetuta.png' });
  });
});

test('fermato mentre la ripete: la risposta resta una, nella bolla e nell\'archivio', async ({ app }) => {
  test.setTimeout(60_000);
  await conLaTari(app, async (apri) => {
    await modelloFinto(app, [primaUnaLettura, { text: TARI, toolCalls: [apri] }, { text: `${TARI} ${TARI} ${TARI}`, parolaMs: 1000 }]);
    // Il modello finto non sente lo stop: qui il giro si chiude come uno vero, con l'interruzione.
    await app.evaluate(() => {
      const primo = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
      globalThis.SN_PROVIDERS.streamCompleteWithFallback = (opts) => Promise.race([primo(opts), new Promise((_ok, ko) => {
        opts.signal?.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; ko(e); }, { once: true });
      })]);
    });
    const page = await home(app);
    await chiedi(page, 'quanto ho pagato di tari?');
    await expect.poll(() => app.evaluate(() => globalThis.__chatFinta_calls.length), { timeout: 10_000 }).toBe(3);
    await page.waitForTimeout(3_500);
    await quadratoPronto(page);
    await page.locator('#stopBtn').click();
    await expect(page.locator('.dash-bubble-fermato')).toBeVisible({ timeout: 5_000 });
    const bolla = page.locator('.dash-bubble-filo');
    expect(volte(await testoDi(bolla), 'Hai pagato')).toBe(1);
    expect(await inArchivio(app)).toBe(TARI);
  });
});

test('la risposta torna dalle note e il giro dopo ne riscrive la coda: gli ultimi paragrafi si leggono una volta', async ({ app }) => {
  test.setTimeout(60_000);
  try {
    await modelloFinto(app, [
      { text: `${RISPOSTA}\n\n${RITORNO}`, toolCalls: [lettura, timer('t1', 'privacy')] },
      { text: RITORNO },
    ]);
    const page = await home(app);
    await chiedi(page, 'chi legge le mie chat?');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'le leggi solo tu' });
    await expect(bolla).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator('.dash-bubble-filo')).toHaveCount(1);
    expect(volte(await testoDi(bolla), 'Torniamo a noi')).toBe(1);
    expect(await inArchivio(app)).toBe(`${RISPOSTA}\n\n${RITORNO}`);
  } finally {
    await ripristina(app);
  }
});

test('la nota al sistema fra quadre non si legge, nemmeno mentre arriva: resta la risposta', async ({ app }) => {
  test.setTimeout(60_000);
  try {
    await modelloFinto(app, [
      { text: RISPOSTA, toolCalls: [lettura, timer('t1', 'privacy')] },
      { text: '[La risposta sopra resta quella: niente vendite di dati, e chi non vuole i contatori numerici li spegne.]', parolaMs: 40 },
    ]);
    const page = await home(app);
    await spia(page);
    await chiedi(page, 'ma i miei dati li vendete?');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'le leggi solo tu' });
    await expect(bolla).toHaveCount(1, { timeout: 15_000 });
    expect(await inArchivio(app)).toBe(RISPOSTA);
    expect((await visti(page)).filter((t) => t.includes('La risposta sopra'))).toEqual([]);
    await expect(page.locator('body')).not.toContainText('Mi sono fermato');
  } finally {
    await ripristina(app);
  }
});

test('una nota di lavoro lunga prima di una risposta corta resta nel blocco, e la bolla dice solo la risposta', async ({ app }) => {
  test.setTimeout(60_000);
  const NOTA = 'Ho trovato la pagina dei prezzi: il piano base costa 5 € e la consegna è compresa, ma mancano i tempi di spedizione. '
    + 'Per dirti la data giusta leggo anche le condizioni di vendita del negozio…';
  try {
    await modelloFinto(app, [
      { text: '', toolCalls: [lettura] },
      { text: NOTA, toolCalls: [impostazioni('i1')] },
      { text: 'Costa 5 €, arriva in 3 giorni.' },
    ]);
    const page = await home(app);
    await chiedi(page, 'quanto costa e quando arriva?');
    const bolla = page.locator('.dash-bubble-filo');
    await expect(bolla).toContainText('arriva in 3 giorni', { timeout: 15_000 });
    await expect.poll(() => inArchivio(app)).toBe('Costa 5 €, arriva in 3 giorni.');
    expect((await testoDi(bolla)).trim()).toBe('Costa 5 €, arriva in 3 giorni.');
    await page.locator('.dash-activity-head').click();
    await expect(page.locator('.dash-activity-note')).toHaveText([NOTA]);
  } finally {
    await ripristina(app);
  }
});

async function conUnaNotaCortaDopo(app, finale) {
  try {
    await modelloFinto(app, [
      { text: `${RISPOSTA}\n\nNiente di tutto questo parte senza che tu lo sappia.`, toolCalls: [lettura, timer('t1', 'privacy')] },
      { text: 'Spunto la voce.', toolCalls: [timer('t2', 'spunta')] },
      { text: finale },
    ]);
    const page = await home(app);
    await chiedi(page, 'chi legge le mie chat?');
    const bolla = page.locator('.dash-bubble-filo', { hasText: 'le leggi solo tu' });
    await expect(bolla).toHaveCount(1, { timeout: 15_000 });
    if (finale) await expect(bolla).toContainText('Torniamo a noi');
    await expect(bolla).not.toContainText('Spunto la voce');
    await page.locator('.dash-activity-head').click();
    await expect(page.locator('.dash-activity-note')).toHaveText(['Spunto la voce.']);
  } finally {
    await ripristina(app);
  }
}

test('dopo la risposta finita fra le note una nota corta, poi la battuta: la risposta sta nella bolla e non nel blocco', async ({ app }) => {
  test.setTimeout(60_000);
  await conUnaNotaCortaDopo(app, RITORNO);
});

test('dopo la risposta finita fra le note una nota corta, poi silenzio: la risposta sta nella bolla e non nel blocco', async ({ app }) => {
  test.setTimeout(60_000);
  await conUnaNotaCortaDopo(app, '');
});
