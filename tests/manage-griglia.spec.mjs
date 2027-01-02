// Gestione a griglia (#4302): ogni vista è un'app col suo numero, l'owner ne chiede una a parole, e da lì in poi si aggiorna
// da sola e resta dov'è anche dopo un riavvio, senza richiamare il modello. Firestore, accesso e modello sono finti.

import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { chiudiApp } from './fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande } from './helpers/gestioneGrande.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const N = 360;
const CODICE = `function calcola(feedback, aiuti) {
  return { grafico: { tipo: 'barre', voci: aiuti.ultimiGiorni(7).map((g) => {
    const ids = feedback.filter((f) => aiuti.giorno(f.fuso) === g).map((f) => f.id);
    return { nome: aiuti.data(g), valore: ids.length, ids };
  }) } };
}`;
const PARTI = `function calcola(feedback) {
  const n = {};
  for (const f of feedback) (n[f.categoria] = n[f.categoria] || []).push(f.id);
  return { grafico: { tipo: 'quote', voci: Object.keys(n).map((nome) => ({ nome, valore: n[nome].length, ids: n[nome] })) } };
}`;

// Il modello finto: dice che un grafico delle fusioni c'è già, lo scrive se gliene chiedono uno nuovo, e conta le chiamate.
async function prepara(app) {
  await app.evaluate((_e, { codice, parti }) => {
    globalThis.__chiamate = { scritte: 0, giudizi: 0 };
    const adesso = new Date().toISOString();
    globalThis.__docs.slice(0, 3).forEach((d, i) => Object.assign(d, { fusoIl: adesso, resolvedAt: adesso, fusioneSha: String(i).repeat(40), updatedAt: adesso, _updateTime: adesso }));
    const M = process.mainModule.require(`${process.cwd()}/src/main/services/appGestione.js`);
    M.imposta({
      scrive: { stima: async () => 0.001, chiama: async ({ messages }) => {
        globalThis.__chiamate.scritte += 1;
        const t = JSON.stringify(messages);
        const r = t.includes('di cosa parlano i feedback') ? { nome: 'Di cosa parlano', capito: 'Quanti feedback per argomento.', codice: parti, giudizio: { domanda: 'Di cosa parla?', categorie: [{ nome: 'interfaccia', definizione: 'Ciò che si vede.' }, { nome: 'altro', definizione: 'Il resto.' }] } }
          : globalThis.__chiamate.scritte === 1 ? { gia: 'fusioni' } : { nome: 'Fusioni per giorno', capito: 'Le fusioni di ogni giorno, negli ultimi sette.', codice };
        return { text: JSON.stringify(r), usd: 0 };
      } },
      classifica: { stima: async () => 0.0002, chiama: async ({ messages }) => {
        globalThis.__chiamate.giudizi += 1;
        if (globalThis.__guasto) throw new Error('servizio fermo');
        return { text: /numero \d*[02468]:/.test(JSON.stringify(messages)) ? 'interfaccia' : 'altro', usd: 0.0002 };
      } },
    });
  }, { codice: CODICE, parti: PARTI });
}
const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);

async function apri(app) {
  const shell = await primaFinestra(app);
  await shell.evaluate(() => window.filoShell.tabs.open('filo://manage/manage.html'));
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://manage')) || null; return !!page; }, { timeout: 20_000 }).toBe(true);
  await expect(page.locator('.gp-app[data-id="inbox"]')).toBeVisible({ timeout: 20_000 });
  return page;
}
const cella = (page, id) => page.locator(`.gp-app[data-id="${id}"]`);
const numero = (page, id) => cella(page, id).locator('.ga-numero').first();
// La casella, e non i px: la cella ci arriva con un'animazione.
const posto = (page, id) => page.evaluate((x) => window.__mgTest.barra.stato().griglia.find((p) => p.id === x).c, id);

test('ogni vista è un’app, e una chiesta a parole resta dov’è e si aggiorna senza modello', async () => {
  test.setTimeout(180_000);
  const userData = cartellaTemporanea('filo-griglia-');
  const dati = gestioneGrande(N, join(userData, 'documenti-finti.json'));
  let app = await avviaGrande(userData, dati);
  try {
    await prepara(app);
    let page = await apri(app);

    // Il numero dell'app è quello della lista che apre.
    await expect(numero(page, 'inbox')).toHaveText('120', { timeout: 20_000 });
    for (const id of ['inbox', 'queue', 'waiting', 'resolved', 'archived']) {
      await cella(page, id).click({ position: { x: 20, y: 12 } });
      await expect(cella(page, id), id).toHaveClass(/gp-accesa/);
      const n = Number(await numero(page, id).innerText());
      expect(n, id).toBeGreaterThan(0);
      await expect(page.locator('#mgList .mg-item'), id).toHaveCount(n);
    }
    const perCoda = await cella(page, 'priorita').locator('.ga-coda-numero').allInnerTexts();
    expect(perCoda.reduce((s, x) => s + Number(x), 0)).toBe(Number(await numero(page, 'queue').innerText()));
    // Le code si aprono anche fuori dai loro numeri e dal «+»: sono la Fila.
    for (const clic of [() => cella(page, 'priorita').click({ position: { x: 4, y: 4 } }), async () => { await page.locator('.gp-piu').click(); await page.locator('.gp-voce[data-id="priorita"]').click(); }]) {
      await cella(page, 'archived').click({ position: { x: 20, y: 12 } });
      await clic();
      await expect(page.locator('#mgList .mg-item')).toHaveCount(Number(await numero(page, 'queue').innerText()));
    }

    // Nessuna scheda di prima si è persa: stanno tutte nell'elenco, e ognuna apre il suo pannello.
    await page.locator('.gp-piu').click();
    const tutte = await page.evaluate(() => window.SN_MANAGE_REVIEW.SEZIONI.flatMap((s) => s.schede));
    for (const id of tutte) await expect(page.locator(`.gp-voce[data-id="${id}"]`), id).toHaveCount(1);
    await page.locator('.gp-voce[data-id="log"]').click();
    await expect(page.locator('#panel-log')).toBeVisible();

    // A parole: quella che c'è già si propone, «Fanne una nuova» la scrive.
    await page.locator('.gp-piu').click();
    await page.getByPlaceholder('Cosa vuoi sapere?').fill('un grafico delle fusioni per giorno');
    await page.keyboard.press('Enter');
    await expect(page.locator('.ga-esito')).toContainText('C’è già: Fusioni');
    await page.getByRole('button', { name: 'Fanne una nuova' }).click();
    await expect(page.locator('#panel-app .ga-titolo')).toHaveText('Fusioni per giorno', { timeout: 20_000 });
    const mia = await page.evaluate(() => window.__mgTest.scritte()[0].id);
    await expect(cella(page, mia)).toBeVisible();
    await expect(page.locator('#panel-app .ga-barra')).toHaveCount(7);
    await expect(page.locator('#panel-app .ga-tetto')).toHaveText('3');
    await page.locator('#panel-app .ga-barra').last().click();
    await expect(page.locator('#mgList .mg-item')).toHaveCount(3);

    // Si sposta, e Ctrl+Z la rimette.
    await page.locator('.gp-lucchetto').click();
    const prima = await posto(page, mia);
    const a = await cella(page, mia).boundingBox();
    const b = await cella(page, 'oggi').boundingBox();
    await page.mouse.move(a.x + 30, a.y + 30);
    await page.mouse.down();
    await page.mouse.move(b.x + 40, b.y + 40, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => posto(page, mia)).not.toEqual(prima);
    const spostata = await posto(page, mia);
    await page.keyboard.press('Control+z');
    await expect.poll(() => posto(page, mia)).toEqual(prima);
    await expect.poll(async () => (await cella(page, mia).boundingBox()).y).toBe(a.y);
    await page.mouse.move(a.x + 30, a.y + 30);
    await page.mouse.down();
    await page.mouse.move(b.x + 40, b.y + 40, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => posto(page, mia)).toEqual(spostata);
    await page.locator('.gp-lucchetto').click();

    // Un feedback nuovo e una fusione nuova: i numeri cambiano da soli.
    await app.evaluate((_e, nome) => {
      const ora = new Date().toISOString();
      const nuovo = { ...globalThis.__docs[globalThis.__docs.length - 1], _id: 'nuovo', seq: 5000, name: nome, createdAt: ora, updatedAt: ora, _updateTime: ora };
      globalThis.__docs.push(nuovo);
      Object.assign(globalThis.__docs[3], { fusoIl: ora, fusioneSha: '9'.repeat(40), updatedAt: ora, _updateTime: ora });
    }, dati.cifra('Arrivato adesso'));
    await page.evaluate(() => window.__mgTest.pollNow());
    await expect(numero(page, 'inbox')).toHaveText('121', { timeout: 20_000 });
    await cella(page, mia).click({ position: { x: 20, y: 12 } });
    await expect(page.locator('#panel-app .ga-tetto')).toHaveText('4', { timeout: 20_000 });
    expect((await chiamate(app)).scritte).toBe(2);

    // Un giudizio per feedback: uno per uno, una volta sola.
    await page.locator('.gp-piu').click();
    await page.getByPlaceholder('Cosa vuoi sapere?').fill('di cosa parlano i feedback');
    await page.keyboard.press('Enter');
    await expect(page.locator('#panel-app .ga-titolo')).toHaveText('Di cosa parlano', { timeout: 20_000 });
    await expect(page.locator('#panel-app .ga-conta', { hasText: `su ${N + 1} di ${N + 1}` })).toBeVisible({ timeout: 60_000 });
    expect((await chiamate(app)).giudizi).toBe(N + 1);
    await page.locator('#panel-app .ga-quota', { hasText: 'interfaccia' }).click();
    await expect(page.locator('#mgList .mg-item-motivo').first()).toHaveText('interfaccia');

    // Un feedback che non si riesce a classificare non toglie la risposta dalla griglia, e l'app aperta lo dice.
    const parlano = await page.evaluate(() => window.__mgTest.scritte().find((a) => a.nome === 'Di cosa parlano').id);
    await app.evaluate((_e, nome) => {
      const ora = new Date().toISOString();
      globalThis.__guasto = true;
      globalThis.__docs.push({ ...globalThis.__docs[globalThis.__docs.length - 1], _id: 'nuovo2', seq: 5001, name: nome, createdAt: ora, updatedAt: ora, _updateTime: ora });
    }, dati.cifra('Arrivato dopo'));
    await page.evaluate(() => window.__mgTest.pollNow());
    await cella(page, parlano).click({ position: { x: 20, y: 12 } });
    await expect(page.locator('#panel-app .ga-stato')).toContainText('servizio fermo', { timeout: 20_000 });
    await expect(page.locator('#panel-app .ga-stato').getByRole('button', { name: 'Riprendi' })).toBeVisible();
    await expect(cella(page, parlano)).toContainText('interfaccia');

    await page.screenshot({ path: 'tests/.shots/manage-griglia.png' });
    await app.evaluate(() => globalThis.__filoChiaroGestione.scritto());
    await page.waitForTimeout(1500);
    await chiudiApp(app);

    // Dopo un riavvio è ancora lì, coi suoi numeri, e nessuno ha richiamato il modello.
    app = await avviaGrande(userData, dati);
    await prepara(app);
    page = await apri(app);
    await expect(cella(page, mia)).toBeVisible();
    expect(await posto(page, mia)).toEqual(spostata);
    await expect(cella(page, mia).locator('.ga-barra')).toHaveCount(7);
    await app.evaluate(() => globalThis.__filoAppGestione.motore.fermo());
    expect(await chiamate(app)).toEqual({ scritte: 0, giudizi: 0 });
  } finally {
    await chiudiApp(app).catch(() => {});
    togliCartella(userData);
  }
});
