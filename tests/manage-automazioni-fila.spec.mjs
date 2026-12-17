// Gestione → Automazioni: due scelte a poca distanza arrivano al server e restano
// sullo schermo come fatte, qualunque sia l'ordine delle risposte (#675).
// Il finto server copia il main: legge, scrive, rilegge, e ogni passo può tardare.

import { test, expect } from './fixtures/electron.mjs';
import { apriScheda } from './helpers/gestione.mjs';

const URL = 'filo://manage/manage.html';

async function apri(openTab) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo && window.SN_ROUTINE_SESSIONI);
  await apriScheda(page, 'automation');
  await page.evaluate(() => {
    const attesa = (ms) => new Promise((r) => setTimeout(r, ms || 0));
    window.__auto = {
      enabled: false, routinesEnabled: true,
      autoApprove: { fidato: true, non_fidato: true },
    };
    window.__doc = { maxSessions: 4, priorityAccount: '', accountAOff: false, accountBOff: false };
    window.__passi = [];
    window.__arrivate = 0;
    const RS = window.SN_ROUTINE_SESSIONI;
    const foto = () => JSON.parse(JSON.stringify(window.__auto));
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      if (msg && msg.type === 'automation_get') return Object.assign({ ok: true }, foto());
      if (msg && msg.type === 'automation_set') {
        const p = window.__passi.shift() || {};
        await attesa(p.prima);
        const a = window.__auto;
        if (typeof msg.enabled === 'boolean') a.enabled = msg.enabled;
        let istantanea = foto();
        if (msg.autoApprove) {
          // Come il main: rilegge la mappa intera e la riscrive intera.
          const letta = Object.assign({}, a.autoApprove);
          await attesa(p.rmw);
          a.autoApprove = Object.assign(letta, msg.autoApprove);
          istantanea = foto();
        }
        if (typeof msg.routinesEnabled === 'boolean') { a.routinesEnabled = msg.routinesEnabled; istantanea = foto(); }
        await attesa(p.dopo);
        window.__arrivate += 1;
        return Object.assign({ ok: true }, istantanea);
      }
      if (msg && msg.type === 'automation_sessions_get') return Object.assign({ ok: true }, RS.leggiDoc(window.__doc));
      if (msg && msg.type === 'automation_sessions_set') {
        const p = window.__passi.shift() || {};
        await attesa(p.prima);
        Object.assign(window.__doc, RS.valida(msg).valori);
        const istantanea = Object.assign({ ok: true }, RS.leggiDoc(window.__doc));
        await attesa(p.dopo);
        window.__arrivate += 1;
        return istantanea;
      }
      return orig(msg);
    };
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => Promise.all([window.__mgTest.loadAutoMode(), window.__mgTest.loadSessions()]));
  return page;
}

const cambia = (page, id, checked) => page.evaluate(([i, c]) => {
  const el = document.getElementById(i);
  el.checked = c;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, [id, checked]);

const arrivate = (page, n) => expect.poll(() => page.evaluate(() => window.__arrivate)).toBe(n);

test('due interruttori dell\'auto-approvazione spenti di fila restano spenti tutti e due', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate(() => { window.__passi = [{ rmw: 600 }, {}]; });

  await cambia(page, 'mgAutoApproveFidato', false);
  await cambia(page, 'mgAutoApproveNonFidato', false);

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__auto.autoApprove)).toMatchObject({ fidato: false, non_fidato: false });
  await expect(page.locator('#mgAutoApproveFidato')).not.toBeChecked();
  await expect(page.locator('#mgAutoApproveNonFidato')).not.toBeChecked();
});

test('la risposta dell\'interruttore generale non riaccende una fiducia spenta nel frattempo', async ({ openTab }) => {
  const page = await apri(openTab);
  // L'interruttore generale fotografa la mappa subito e risponde tardi; lo
  // spegnimento di «Non fidati» parte dopo e arriva prima.
  await page.evaluate(() => { window.__passi = [{ dopo: 800 }, {}]; });

  await cambia(page, 'mgAutoToggle', true);
  await cambia(page, 'mgAutoApproveNonFidato', false);

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__auto)).toMatchObject({ enabled: true, autoApprove: { non_fidato: false } });
  await expect(page.locator('#mgAutoApproveNonFidato')).not.toBeChecked();
  await expect(page.locator('#mgAutoToggle')).toBeChecked();
});

test('due clic in fretta sulle routine autonome: vince l\'ultimo, sul server e sullo schermo', async ({ openTab }) => {
  const page = await apri(openTab);
  await page.evaluate(() => { window.__passi = [{ prima: 600 }, {}]; });

  await cambia(page, 'mgRoutinesToggle', false);
  await cambia(page, 'mgRoutinesToggle', true);

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__auto.routinesEnabled)).toBe(true);
  await expect(page.locator('#mgRoutinesToggle')).toBeChecked();
  await expect(page.locator('#mgRoutinesMsg')).toHaveText('Salvato.');
});

test('sessioni: una risposta che ha letto prima di una scrittura non la cancella arrivando dopo', async ({ openTab }) => {
  const page = await apri(openTab);
  // Il numero si scrive tardi ma risponde subito dopo; l'account si scrive
  // subito, fotografa il documento col numero vecchio e risponde per ultimo.
  await page.evaluate(() => { window.__passi = [{ prima: 300 }, { dopo: 700 }]; });

  await page.locator('#mgMaxSessions').fill('7');
  await page.locator('#mgMaxSessionsSave').click();
  await cambia(page, 'mgAccountA', false);

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__doc)).toMatchObject({ maxSessions: 7, accountAOff: true });
  await expect(page.locator('#mgMaxSessions')).toHaveValue('7');
  await expect(page.locator('#mgAccountA')).not.toBeChecked();
  await expect(page.locator('#mgMaxSessionsMsg')).toHaveText('Salvato.');
});

// #675.1: bilanci, istruzioni per chi corregge e cosa parte per classe (al posto del vecchio «Giro stretto»).
// Il finto main scrive config/routines come il vero: un campo per volta, e risponde col documento riletto.
async function apriBilanci(openTab) {
  const page = await openTab(URL);
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.SN_CONST && window.filo && window.SN_CONSEGNA);
  await page.evaluate(() => window.__mgTest.whenReady());
  await apriScheda(page, 'automation');
  await page.evaluate(() => {
    const attesa = (ms) => new Promise((r) => setTimeout(r, ms || 0));
    const CN = window.SN_CONSEGNA;
    window.__caps = { cap3: 2, cap2: 1, cap1: 0, tettoVerifiche: 8, fixInstructions: 'di partenza' };
    window.__classi = JSON.parse(JSON.stringify(CN.PARTENZA_CLASSI));
    window.__passi = [];
    window.__letture = [];
    window.__arrivate = 0;
    window.__viste = [];
    const copia = (o) => JSON.parse(JSON.stringify(o));
    const orig = window.filo.message.bind(window.filo);
    window.filo.message = async (msg) => {
      const t = msg && msg.type;
      if (t === 'automation_caps_get' || t === 'automation_classi_get') {
        // La lettura fotografa il documento subito e risponde quando dice il suo passo.
        const foto = t === 'automation_caps_get' ? Object.assign({ ok: true }, copia(window.__caps)) : { ok: true, classi: copia(window.__classi) };
        await attesa((window.__letture.shift() || {}).dopo);
        return foto;
      }
      if (t === 'automation_caps_set' || t === 'automation_classi_set') {
        const p = window.__passi.shift() || {};
        window.__viste.push({
          parte: document.querySelector('select[data-classe="visibile"][data-campo="parte"]').value,
          classiMsg: document.getElementById('mgClassiMsg').textContent,
        });
        await attesa(p.prima);
        let risposta;
        if (t === 'automation_caps_set') {
          for (const k of ['cap3', 'cap2', 'cap1', 'tettoVerifiche', 'fixInstructions']) if (msg[k] !== undefined) window.__caps[k] = msg[k];
          risposta = Object.assign({ ok: true }, copia(window.__caps));
        } else {
          window.__classi[msg.classe] = Object.assign({}, window.__classi[msg.classe], { [msg.campo]: msg.valore });
          risposta = { ok: true, letto: true, classi: copia(window.__classi) };
        }
        await attesa(p.dopo);
        window.__arrivate += 1;
        return risposta;
      }
      return orig(msg);
    };
  });
  await page.evaluate(() => window.__mgTest.setAdmin(true));
  await page.evaluate(() => Promise.all([window.__mgTest.loadCaps(), window.__mgTest.loadClassi()]));
  await expect(page.locator('#mgCap3')).toHaveValue('2');
  return page;
}

const parteVisibile = 'select[data-classe="visibile"][data-campo="parte"]';
const scegliParte = (page, valore) => page.evaluate(([s, v]) => {
  const el = document.querySelector(s);
  el.value = v;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}, [parteVisibile, valore]);

test('un bilancio salvato a 5 e poi a 6 in fretta resta 6, sul server e nel campo', async ({ openTab }) => {
  const page = await apriBilanci(openTab);
  // Il primo salvataggio scrive tardi: senza fila il 5 arriverebbe sopra il 6.
  await page.evaluate(() => { window.__passi = [{ prima: 600 }, {}]; });

  await page.locator('#mgCap3').fill('5');
  await page.locator('#mgCap3Save').click();
  await page.locator('#mgCap3').fill('6');
  await page.locator('#mgCap3Save').click();

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__caps.cap3)).toBe(6);
  await expect(page.locator('#mgCap3')).toHaveValue('6');
  await expect(page.locator('#mgCap3Msg')).toHaveText('Salvato.');
});

test('le istruzioni per chi corregge salvate due volte in fretta restano le seconde', async ({ openTab }) => {
  const page = await apriBilanci(openTab);
  await page.evaluate(() => { window.__passi = [{ prima: 600 }, {}]; });

  await page.locator('#mgFixInstructions').fill('prima stesura');
  await page.locator('#mgFixInstructionsSave').click();
  await page.locator('#mgFixInstructions').fill('seconda stesura');
  await page.locator('#mgFixInstructionsSave').click();

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__caps.fixInstructions)).toBe('seconda stesura');
  await expect(page.locator('#mgFixInstructions')).toHaveValue('seconda stesura');
  await expect(page.locator('#mgFixInstructionsMsg')).toHaveText('Salvato.');
});

test('cosa parte cambiato e rimesso in fretta: la risposta della prima scelta non la rimette a schermo', async ({ openTab }) => {
  const page = await apriBilanci(openTab);
  // La prima risponde tardi; la seconda parte dopo di lei e si guarda lo schermo nel mezzo.
  await page.evaluate(() => { window.__passi = [{ dopo: 600 }, { prima: 300 }]; });

  await scegliParte(page, 'catena');
  await scegliParte(page, 'verifica');

  await arrivate(page, 2);
  expect(await page.evaluate(() => window.__classi.visibile.parte)).toBe('verifica');
  // Fra le due risposte lo schermo diceva già l'ultima scelta, e nessun «salvato» della prima.
  expect((await page.evaluate(() => window.__viste))[1]).toEqual({ parte: 'verifica', classiMsg: 'Salvo…' });
  await expect(page.locator(parteVisibile)).toHaveValue('verifica');
  await expect(page.locator('#mgClassiMsg')).toHaveText('Visibile: salvato.');
});

test('una rilettura partita prima di un salvataggio non riscrive il campo salvato nel frattempo', async ({ openTab }) => {
  const page = await apriBilanci(openTab);
  // Le letture fotografano il documento prima della scrittura e rispondono dopo di lei.
  await page.evaluate(() => { window.__letture = [{ dopo: 700 }, { dopo: 700 }]; });
  const lettura = page.evaluate(() => Promise.all([window.__mgTest.loadCaps(), window.__mgTest.loadClassi()]));

  await page.locator('#mgCap3').fill('7');
  await page.locator('#mgCap3Save').click();
  await scegliParte(page, 'catena');
  await arrivate(page, 2);
  await lettura;

  expect(await page.evaluate(() => [window.__caps.cap3, window.__classi.visibile.parte])).toEqual([7, 'catena']);
  await expect(page.locator('#mgCap3')).toHaveValue('7');
  await expect(page.locator('#mgCap3Msg')).toHaveText('Salvato.');
  await expect(page.locator(parteVisibile)).toHaveValue('catena');
});
