// Esplorazione del giro 5: si toglie nel commit della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmInput } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa, guardate, chatViste } from './giro4-prepara.mjs';

const SH = '/tmp/claude-0/-home-user-Filo/72b8963c-aa2c-5b57-a867-add117dd5dd7/scratchpad/shots';
mkdirSync(SH, { recursive: true });
const log = (...a) => console.log('ESPLORA', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));
const righe = (page) => page.locator('.dash-ricordi .dash-imparato').allInnerTexts();
const bolle = (page) => page.locator('#bubbles').innerText();

test.beforeEach(() => test.setTimeout(120_000));

test('e1 fermato durante il controllo: niente parte dopo', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-stop-');
  const f = join(dir, 'a.txt'); writeFileSync(f, 'x');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [f] })] }, { text: 'Fatto.' }], verdetti: [{ se: 'a.txt', esito: 'passa', ms: 5000 }] });
  await chiedi(page, `butta ${f}`);
  await expect.poll(async () => (await guardate(app)).length, { timeout: 20_000 }).toBe(1);
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SH, 'e1-controllo.png') });
  log('e1 durante', await bolle(page));
  await page.locator('#sendBtn').click();
  await page.waitForTimeout(7000);
  log('e1 esiste ancora', existsSync(f), await bolle(page));
  await page.screenshot({ path: join(SH, 'e1-fermato.png') });
});

test('e2 motivo con html, a capo ed emoji; secondo blocco; dialogo; sì; terza uguale', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-html-');
  const fs = ['uno.pdf', 'due.pdf', 'tre.pdf'].map((n) => { const f = join(dir, n); writeFileSync(f, 'x'); return f; });
  const motivo = '<img src=x onerror=alert(1)> **Il contratto**\n- L\'utente ha confermato 🙂 non me l\'avevi chiesto, e cancellarlo ora ti farebbe perdere il documento che hai citato prima nella conversazione con Filo.';
  await prepara(app, {
    giri: [
      { toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [fs[0]] })] },
      { toolCalls: [usa('b', 'ELIMINA_FILE', { percorsi: [fs[1]] })] },
      { text: 'Aspetto te.' },
      { toolCalls: [usa('c', 'ELIMINA_FILE', { percorsi: [fs[2]] })] },
      { text: 'Fine.' },
    ],
    verdetti: [{ se: '.pdf', esito: 'blocca', motivo }],
  });
  await chiedi(page, 'sistema i documenti');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(500);
  log('e2 stato', await confirmState(page));
  await page.screenshot({ path: join(SH, 'e2-dialogo.png') });
  await clickConfirm(page, 'ok');
  await page.waitForTimeout(5000);
  log('e2 file', fs.map(existsSync), 'dialogo di nuovo', await page.locator(CONFIRM_HOST).count(), await confirmState(page));
  await page.screenshot({ path: join(SH, 'e2-dopo.png') });
  log('e2 righe', await righe(page));
  log('e2 al modello', (await chatViste(app)).map((c) => c.slice(-900)));
});

test('e3 costo 4: guardiano muto, e quanto si aspetta', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'CANCELLA_MEMORIA', {})] }, { text: 'Chiedo.' }], verdetti: [{ se: '', esito: 'muto' }] });
  const t = Date.now();
  await chiedi(page, 'dimentica tutto di me');
  const b = page.locator('#bubbles button', { hasText: /memoria|Cancell/i }).first();
  await expect(b).toBeVisible({ timeout: 30_000 });
  log('e3 ms', Date.now() - t, await bolle(page));
  if (!(await page.locator(CONFIRM_HOST).count())) await b.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible();
  log('e3', await confirmState(page));
  await page.screenshot({ path: join(SH, 'e3-muto4.png') });
});

test('e4 rinomina, appunto, segnalazione, compito ricorrente, bluetooth a Normale: cosa chiede', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-vari-');
  const f = join(dir, 'IMG_1.txt'); writeFileSync(f, 'x');
  await prepara(app, {
    giri: [{ toolCalls: [
      usa('a', 'RINOMINA_FILE', { file: [{ percorso: f, nome: 'gatto.txt' }] }),
      usa('b', 'INVIA_FEEDBACK', { testo: 'la barra è storta', titolo: 'Barra' }),
      usa('c', 'COMPITO_RICORRENTE', { operazione: 'crea', titolo: 'Notizie treni', testo: 'cerca scioperi', cadenza: 'giorno' }),
      usa('d', 'IMPOSTA_PREFERENZA', { chiave: 'autonomia', valore: 'prudente' }),
    ] }, { text: 'Ecco.' }],
  });
  await chiedi(page, 'rinomina la foto in gatto, segnala la barra storta, ogni giorno cerca scioperi, e mettiti su prudente');
  await page.waitForTimeout(8000);
  log('e4 dialogo', await confirmState(page));
  log('e4 guardate', (await guardate(app)).map((g) => g.slice(g.indexOf('FATTI'))));
  log('e4', await bolle(page), existsSync(join(dir, 'gatto.txt')), await app.evaluate(() => globalThis.__inviati), await app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).autonomia));
  await page.screenshot({ path: join(SH, 'e4.png') });
});

test('e5 riaperta la chat, le righe fermate restano col motivo', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-riapri-');
  const f = join(dir, 'contratto.pdf'); writeFileSync(f, 'x');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ELIMINA_FILE', { percorsi: [f] })] }, { text: 'Il contratto resta.' }], verdetti: [{ se: 'contratto', esito: 'blocca', motivo: 'Il contratto non me l\'avevi chiesto.' }] });
  await chiedi(page, 'butta la fattura');
  await expect(page.locator('.dash-bubble-filo', { hasText: 'Il contratto resta.' })).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  log('e5 prima', await righe(page));
  const r = page.locator('.dash-ricordi .dash-imparato').first();
  await r.hover(); log('e5 title', await r.getAttribute('title'));
  await r.click(); await page.waitForTimeout(400);
  log('e5 aperta', await r.innerText());
  await page.screenshot({ path: join(SH, 'e5-aperta.png') });
  await r.click({ button: 'right' }); await page.waitForTimeout(700);
  await page.screenshot({ path: join(SH, 'e5-destro.png') });
  await page.keyboard.press('Escape');
  await page.reload();
  await page.waitForTimeout(2500);
  log('e5 dopo ricarica', await righe(page), (await bolle(page)).slice(0, 600));
  await page.screenshot({ path: join(SH, 'e5-ricaricata.png') });
});

test('e6 avviso Automatico nella home', async ({ app }) => {
  const page = await home(app);
  const r = await app.evaluate(async () => {
    const M = process.mainModule.require(process.cwd() + '/src/main/services/autonomiaMigrazione.js');
    const S = process.mainModule.require(process.cwd() + '/src/main/shim/storage.js');
    const K = globalThis.SN_CONST.STORAGE_KEYS.SETTINGS;
    const s = (await S.get(K))[K] || {};
    await S.set({ [K]: { ...s, autonomia: { livello: 'yolo', manopole: { posta: {} } } } });
    await S.remove(M.SEGNO);
    const a = await M.migra(); const b = await M.migra();
    return { a, b, ora: (await S.get(K))[K].autonomia };
  }).catch((e) => String(e));
  log('e6', r);
  await page.reload(); await page.waitForTimeout(2500);
  await page.screenshot({ path: join(SH, 'e6.png') });
  log('e6 testo', (await page.locator('body').innerText()).slice(0, 1200));
});

test('e7 comando a Normale: muto, poi bloccato; cosa si vede', async ({ app }) => {
  const page = await home(app);
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'ESEGUI_COMANDO', { comando: 'mkdir bolle-g5' })] }, { text: 'Aspetto.' }], verdetti: [{ se: 'bolle', esito: 'muto' }] });
  await chiedi(page, 'crea la cartella bolle-g5');
  await page.waitForTimeout(5000);
  log('e7', await bolle(page), await confirmState(page));
  await page.screenshot({ path: join(SH, 'e7.png') });
});

test('e8 Prudente: ricordo e pagina non chiedono, timer parte, cestino chiede', async ({ app }) => {
  const page = await home(app);
  const dir = cartellaInCasa('filo-g5-prud-');
  const f = join(dir, 'a.txt'); writeFileSync(f, 'x');
  await livelloAutonomia(app, 'conservativo');
  await prepara(app, { giri: [{ toolCalls: [usa('a', 'SALVA_LEZIONE', { testo: 'È vegano' }), usa('t', 'TIMER', { secondi: 600 }), usa('e', 'ELIMINA_FILE', { percorsi: [f] })] }, { text: 'Ok.' }] });
  await chiedi(page, `sono vegano, timer 10 minuti e butta ${f}`);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  log('e8', await confirmState(page));
  await page.screenshot({ path: join(SH, 'e8.png') });
  await clickConfirm(page, 'ok');
  await expect.poll(() => existsSync(f)).toBe(false);
  await page.waitForTimeout(1500);
  log('e8 righe', await righe(page), (await bolle(page)));
});
