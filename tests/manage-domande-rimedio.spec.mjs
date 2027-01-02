// #2982: una domanda aperta non fidata dice perché in una riga e si segna fidata da aperta; il rimedio elenca quelle
// abbassate solo dal guasto della fiducia e le segna fidate con un gesto, con l'elenco davanti.
import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';
import { MANAGE, PRATICHE, RIFERIMENTI, domanda, mainFinto, aspettaAvvio } from './helpers/gestioneMainFinto.mjs';

const riga = (page, id) => page.locator(`#mgDomandeLista .mg-domanda[data-id="${id}"]`);
const dq = (page, id) => page.locator(`#mgDomandaDettaglio .mg-dq[data-id="${id}"]`);
const MOTIVO = 'l\'agente che l\'ha riscritta aveva letto D-149';

const APERTA = domanda(383, {
  titolo: 'Riallineo il ramo senza main?', fiducia: 'non_fidato', fidabile: true, motivoNonFidata: MOTIVO,
  conversazione: [{ autore: { tipo: 'biglietto', ruolo: 'smistamento', fiducia: 'non_fidato' }, tipo: 'esito', testo: 'Riscritta per te.', ora: Date.now() - 3600000 }],
});
const FIDATA = domanda(384, { titolo: 'Bordo spesso o sottile?' });
const VOCI = [
  { id: 'D-353', numero: 353, stato: 'chiusa', titolo: 'Tengo la scelta su 2815?', cause: ['principio'], principi: ['D-149'], lavori: ['#2815.1'] },
  { id: 'D-383', numero: 383, stato: 'aperta', titolo: 'Riallineo il ramo senza main?', cause: ['revisione'], principi: [], lavori: [] },
];

// Il server finto: la fiducia e il rimedio come li risponde ownerDomande; il resto al main finto di sempre.
async function serverFinto(app, { voci = VOCI } = {}) {
  await app.evaluate(({ ipcMain }, v) => {
    const sotto = globalThis.__mgFintoOrigRimedio || ipcMain._invokeHandlers.get('filo:message');
    globalThis.__mgFintoOrigRimedio = sotto;
    globalThis.__mandati = [];
    ipcMain.removeHandler('filo:message');
    ipcMain.handle('filo:message', async (event, msg) => {
      const t = msg && msg.type;
      const trova = (id) => (globalThis.__mgFinto.domande || []).find((x) => x.id === id);
      if (t === 'domande_rimedio') { globalThis.__mandati.push(msg); return { ok: true, voci: JSON.parse(JSON.stringify(v)) }; }
      if (t === 'domande_rimedio_sana') {
        globalThis.__mandati.push(msg);
        const sanate = msg.ids.filter((id) => id !== 'D-353');
        for (const id of sanate) Object.assign(trova(id) || {}, { fiducia: 'fidato', fidabile: false, motivoNonFidata: undefined, modificataIl: Date.now() });
        return { ok: true, sanate, saltate: [{ id: 'D-353', perche: 'D-353 è «in_lavorazione»: la fiducia si dà a una domanda aperta o chiusa, dopo averla letta' }] };
      }
      if (t === 'domanda_fiducia') {
        globalThis.__mandati.push(msg);
        const d = trova(msg.id);
        Object.assign(d, { fiducia: 'fidato', fidabile: false, fidataDallOwner: { il: Date.now() }, motivoNonFidata: undefined, modificataIl: Date.now() });
        return { ok: true, fiducia: 'fidato', domanda: JSON.parse(JSON.stringify(d)) };
      }
      return sotto(event, msg);
    });
  }, voci);
}

async function apriDomande(app, openTab) {
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await apriScheda(page, 'domande');
  return page;
}

test('aperta non fidata: il perché in una riga accanto a «Non fidata», e «Segna fidata» anche da aperta', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [APERTA, FIDATA] });
  await serverFinto(app, { voci: [] });
  const page = await apriDomande(app, openTab);
  await riga(page, 'D-383').click();
  const k = dq(page, 'D-383');
  await expect(k.locator('.mg-dq-meta .mg-dq-fiducia')).toHaveText('Non fidata');
  await expect(k.locator('.mg-dq-meta .mg-dq-motivo')).toHaveText('L\'agente che l\'ha riscritta aveva letto D-149');
  await expect(page.locator('#mgDomandeRimedio')).toBeHidden();
  await k.screenshot({ path: 'tests/.shots/manage-domande-motivo.png' });
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await k.screenshot({ path: 'tests/.shots/manage-domande-motivo-scuro.png' });
  await page.evaluate(() => document.documentElement.removeAttribute('data-sn-theme'));

  const t0 = Date.now();
  await k.locator('button[data-fai="fidata"]').click();
  await expect(k.locator('.mg-dq-meta .mg-dq-fiducia')).toHaveText('Fidata');
  expect(Date.now() - t0).toBeLessThan(3000);
  expect(await app.evaluate(() => globalThis.__mandati.at(-1))).toEqual({ type: 'domanda_fiducia', id: 'D-383', fidata: true });
  await expect(k.locator('.mg-dq-motivo')).toHaveCount(0);

  // Una fidata non ha la riga.
  await riga(page, 'D-384').click();
  await expect(dq(page, 'D-384').locator('.mg-dq-motivo')).toHaveCount(0);
});

test('il rimedio: l’elenco davanti, un gesto le segna fidate, e quelle che non si possono restano col perché', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [APERTA, FIDATA] });
  await serverFinto(app);
  const page = await apriDomande(app, openTab);
  const box = page.locator('#mgDomandeRimedio');
  await expect(box).toBeVisible();
  await expect(box).toContainText('Queste 2 domande sono non fidate solo per un guasto della fiducia, già corretto:');
  await expect(box.locator('li').nth(0)).toHaveText('D-353Tengo la scelta su 2815?: aveva letto D-149; la sua risposta ha toccato #2815.1');
  await expect(box.locator('li').nth(1)).toHaveText('D-383Riallineo il ramo senza main?: riga «attuata» della revisione');
  const segna = box.locator('button[data-rimedio="si"]');
  await expect(segna).toHaveText('Segna fidate queste 2');
  await box.screenshot({ path: 'tests/.shots/manage-domande-rimedio.png' });
  await page.evaluate(() => document.documentElement.setAttribute('data-sn-theme', 'dark'));
  await box.screenshot({ path: 'tests/.shots/manage-domande-rimedio-scuro.png' });
  await page.evaluate(() => document.documentElement.removeAttribute('data-sn-theme'));

  // Il numero apre la domanda.
  await box.locator('button[data-apri="D-383"]').click();
  await expect(dq(page, 'D-383')).toBeVisible();

  await segna.click();
  await expect(box).toContainText('Segnata fidata una domanda.');
  await expect(box).toContainText('Restano come sono:');
  await expect(box).toContainText('D-353 è «in_lavorazione»');
  expect(await app.evaluate(() => globalThis.__mandati.filter((m) => m.type === 'domande_rimedio_sana'))).toEqual([{ type: 'domande_rimedio_sana', ids: ['D-353', 'D-383'] }]);
  await expect(riga(page, 'D-383')).toHaveClass(/mg-fiducia--fidata/);
  await box.locator('button[data-rimedio="no"]').click();
  await expect(box).toBeHidden();
});

test('il rimedio tiene a parte chi ha letto principi non confermati: fuori dal gesto in blocco, col perché', async ({ app, openTab }) => {
  const LETTA = { id: 'D-390', numero: 390, stato: 'aperta', titolo: 'Spengo il riassunto?', cause: ['principio'], principi: ['D-149', 'D-151'], nonConfermati: ['D-151'], lavori: [] };
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [APERTA, FIDATA] });
  await serverFinto(app, { voci: [VOCI[1], LETTA] });
  const page = await apriDomande(app, openTab);
  const box = page.locator('#mgDomandeRimedio');
  await expect(box.locator('p').nth(0)).toHaveText('Questa domanda è non fidata solo per un guasto della fiducia, già corretto:');
  await expect(box.locator('ul').nth(0).locator('li')).toHaveText(['D-383Riallineo il ramo senza main?: riga «attuata» della revisione']);
  await expect(box.locator('p').nth(1)).toHaveText('Questa ha letto anche principi che non hai confermato: aprila e decidi tu.');
  await expect(box.locator('ul').nth(1).locator('li')).toHaveText(['D-390Spengo il riassunto?: aveva letto D-149 e D-151, che non hai confermato']);
  await box.screenshot({ path: 'tests/.shots/manage-domande-rimedio-non-confermati.png' });
  const segna = box.locator('button[data-rimedio="si"]');
  await expect(segna).toHaveText('Segna fidata');
  await segna.click();
  await expect(box).toContainText('Segnata fidata una domanda.');
  expect(await app.evaluate(() => globalThis.__mandati.filter((m) => m.type === 'domande_rimedio_sana'))).toEqual([{ type: 'domande_rimedio_sana', ids: ['D-383'] }]);
});

test('solo domande con principi non confermati: niente gesto in blocco, solo «Non ora»', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [APERTA] });
  await serverFinto(app, { voci: [{ id: 'D-390', numero: 390, stato: 'aperta', titolo: 'Spengo il riassunto?', cause: ['principio'], principi: ['D-151'], nonConfermati: ['D-151'], lavori: [] }] });
  const page = await apriDomande(app, openTab);
  const box = page.locator('#mgDomandeRimedio');
  await expect(box).toContainText('Questa ha letto anche principi che non hai confermato');
  await expect(box.locator('li')).toHaveText(['D-390Spengo il riassunto?: aveva letto D-151, che non hai confermato']);
  await expect(box).not.toContainText('solo per un guasto');
  await expect(box.locator('button[data-rimedio="si"]')).toHaveCount(0);
  await expect(box.locator('button[data-rimedio="no"]')).toHaveText('Non ora');
});

test('il rimedio si rimanda con «Non ora», e un elenco vuoto non mostra niente', async ({ app, openTab }) => {
  await mainFinto(app, { feedbacks: PRATICHE, riferimenti: RIFERIMENTI, domande: [APERTA] });
  await serverFinto(app, { voci: [VOCI[1]] });
  const page = await apriDomande(app, openTab);
  const box = page.locator('#mgDomandeRimedio');
  await expect(box).toContainText('Questa domanda è non fidata solo per un guasto della fiducia, già corretto:');
  await expect(box.locator('button[data-rimedio="si"]')).toHaveText('Segna fidata');
  await box.locator('button[data-rimedio="no"]').click();
  await expect(box).toBeHidden();
  expect(await app.evaluate(() => globalThis.__mandati.filter((m) => m.type === 'domande_rimedio_sana'))).toEqual([]);
});
