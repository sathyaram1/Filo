// Password, indirizzi e carte salvati, proposti sotto il campo di un sito (#1762): il valore arriva solo alla scelta, solo
// nel campo scelto e solo sull'origine per cui è stato salvato.
import { test, expect } from './fixtures/electron.mjs';
import { ferma, riempi, righe, mostrata, tasto, vistaProposta } from './helpers/cassaforte.mjs';

const SEGRETO = 'Gatto-Blu-47!';
const accesso = `<!doctype html><title>Accedi</title><body style="margin:0;padding:40px;font-family:sans-serif">
  <form id="f" onsubmit="window.inviato=(window.inviato||0)+1;return false">
    <p><input id="u" name="username" style="width:320px;height:32px"></p>
    <p><input id="p" name="password" type="password" style="width:320px;height:32px"></p>
    <button>Entra</button>
  </form>
  <script>window.eventi=[];for(const id of ['u','p'])document.getElementById(id).addEventListener('input',(e)=>window.eventi.push([id,e.isTrusted]));</script>`;

const valori = (page, ids) => page.evaluate((l) => Object.fromEntries(l.map((i) => [i, document.getElementById(i).value])), ids);

test('la scelta scrive il nome utente nel suo campo, poi Invio conferma la password già evidenziata, e un altro Invio entra', async ({ app, openTab, testServer }) => {
  const o = testServer.origin;
  await riempi(app, { accessi: [{ origine: o, utente: 'anna', password: SEGRETO }, { origine: o, utente: 'bruno', password: 'Altra-Cosa-9' }, { origine: 'https://altro.example', utente: 'carla', password: 'zzz' }] });
  const page = await testServer.openReady(openTab, accesso);
  // Prima di un gesto non parte niente.
  expect(await valori(page, ['u', 'p'])).toEqual({ u: '', p: '' });
  await page.click('#u');
  await expect.poll(async () => (await righe(app))?.testi.sort(), { timeout: 8000 }).toEqual(['anna', 'bruno']);
  const vista = await vistaProposta(app);
  await vista.waitForTimeout(700);
  await vista.screenshot({ path: 'tests/.shots/password-proposta.png' });
  expect(await vista.locator('body').innerHTML()).not.toContain(SEGRETO);
  await vista.locator('.voce', { hasText: 'anna' }).click();

  await expect.poll(() => valori(page, ['u', 'p'])).toEqual({ u: 'anna', p: '' });
  await expect.poll(() => page.evaluate(() => document.activeElement.id)).toBe('p');
  await expect.poll(async () => { const r = await righe(app); return r && r.testi[r.evidenziata]; }, { timeout: 8000 }).toBe('anna');
  expect(await vista.locator('body').innerHTML()).not.toContain(SEGRETO);
  await tasto(app, 'Return');
  await expect.poll(() => valori(page, ['u', 'p'])).toEqual({ u: 'anna', p: SEGRETO });
  expect(await page.evaluate(() => window.eventi.every(([, vero]) => vero) && window.eventi.length)).toBeGreaterThan(1);
  expect(await page.evaluate(() => window.inviato || 0), 'scegliere non manda il modulo').toBe(0);
  await expect.poll(() => mostrata(app)).toBe(false);
  await page.waitForTimeout(400);
  await tasto(app, 'Return');
  await expect.poll(() => page.evaluate(() => window.inviato || 0)).toBe(1);
});

// Dopo una scelta il clic nel campo seguente manca: se la pagina lo nasconde, un Invio in più le darebbe un altro dato.
test('nel campo dopo, nascosto o coperto dalla pagina, la proposta non c\'è e Invio non scrive niente', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: SEGRETO }] });
  const sopra = (stile) => `const d=document.createElement('div');const r=p.getBoundingClientRect();d.style.cssText='position:fixed;left:'+r.left+'px;top:'+r.top+'px;width:'+r.width+'px;height:'+r.height+'px;${stile}';document.body.append(d);`;
  const casi = [
    ['in vista', '', true],
    ['sotto un riquadro pieno', sopra('background:#fff'), false],
    ['sotto un riquadro trasparente, che prende i clic', sopra(''), false],
    ['sotto un velo che lascia passare i clic', sopra('background:#fff;pointer-events:none'), false],
    ['quasi trasparente', "p.style.opacity='0.02';", false],
    ['fuori dallo schermo', "p.style.cssText+=';position:fixed;left:-3000px;top:80px';", false],
  ];
  for (const [come, js, siVede] of casi) {
    const page = await testServer.openReady(openTab, `${accesso}<script>${js}</script>`);
    // Senza un gestore di finestre la scheda appena aperta può perdere il fuoco, e la proposta con lui: si riclicca.
    await expect(async () => {
      await page.click('#u');
      await expect.poll(async () => (await righe(app))?.testi, { timeout: 3000, message: come }).toEqual(['anna']);
      await ferma(app);
    }).toPass({ timeout: 30_000 });
    await tasto(app, 'Down');
    await expect.poll(async () => (await righe(app))?.evidenziata, { message: come }).toBe(0);
    await tasto(app, 'Return');
    await expect.poll(() => valori(page, ['u', 'p']), { message: come }).toEqual({ u: 'anna', p: '' });
    if (siVede) await expect.poll(async () => (await righe(app))?.evidenziata, { timeout: 8000, message: come }).toBe(0);
    else {
      await page.waitForTimeout(1500);
      expect(await righe(app), come).toBe(null);
    }
    await tasto(app, 'Return');
    if (siVede) await expect.poll(() => valori(page, ['p']), { message: come }).toEqual({ p: SEGRETO });
    else {
      await page.waitForTimeout(700);
      expect(await valori(page, ['p']), come).toEqual({ p: '' });
    }
  }
});

test('una password salvata su un\'altra porta o in un riquadro di un altro sito non si propone', async ({ app, openTab, testServer }) => {
  await riempi(app, { accessi: [{ origine: testServer.origin, utente: 'anna', password: SEGRETO }] });
  // Lo stesso server chiamato con l'altro nome del loopback è un'altra origine.
  const url = testServer.html(accesso).replace('127.0.0.1', 'localhost');
  const altra = await openTab(url);
  await altra.waitForSelector('#p');
  await altra.click('#p');
  await altra.waitForTimeout(1500);
  expect(await mostrata(app)).toBe(false);
  // Con una password sua, lì la proposta c'è: a fermarla era l'origine.
  await riempi(app, { accessi: [{ origine: new URL(url).origin, utente: 'dora', password: 'Altra-Cosa-9' }] });
  await altra.click('#u');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['dora']);

  // Il sito giusto, ma dentro la pagina di un altro.
  const dentro = testServer.html(accesso);
  const fuori = testServer.html(`<!doctype html><title>Fuori</title><iframe id="r" src="${dentro}" style="width:600px;height:300px"></iframe>`).replace('127.0.0.1', 'localhost');
  const page = await openTab(fuori);
  await page.frameLocator('#r').locator('#p').click();
  await page.waitForTimeout(2000);
  expect(await mostrata(app)).toBe(false);
});

test('un indirizzo riempie campo per campo, tendina del paese compresa, e la carta entra coi gruppi del sito', async ({ app, openTab, testServer }) => {
  await riempi(app, {
    indirizzi: [{ nome: 'Anna', cognome: 'Rossi', via: 'Via Roma 1', citta: 'Forlì', cap: '47121', paese: 'Italia', telefono: '', email: '' }],
    carte: [{ nome: 'Anna Rossi', numero: '4111111111111111', mese: 7, anno: 2031 }],
  });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Cassa</title><body style="padding:20px"><form id="a">
    <p><input id="n" autocomplete="given-name"></p><p><input id="c" autocomplete="family-name"></p>
    <p><input id="v" name="street"></p><p><input id="z" name="zip"></p><p><input id="t" name="city"></p>
    <p><select id="s" name="country"><option value="">—</option><option value="FR">France</option><option value="IT">Italy</option></select></p></form>
    <form id="b"><p><input id="k" autocomplete="cc-number"></p><p><input id="e" name="exp" placeholder="MM/AA" autocomplete="cc-exp" maxlength="5"></p><p><input id="cv" name="cvc" placeholder="CVC"></p></form>
    <script>k.addEventListener('input',()=>{k.value=k.value.replace(/\\D/g,'').replace(/(.{4})(?=.)/g,'$1 ');});</script>`);
  await page.click('#n');
  await expect.poll(() => righe(app), { timeout: 8000 }).toMatchObject({ testi: ['Anna'] });
  await ferma(app);
  await tasto(app, 'Down');
  await expect.poll(async () => (await righe(app))?.evidenziata).toBe(0);
  await tasto(app, 'Return');
  for (const id of ['c', 'v', 'z', 't', 's']) {
    await expect.poll(async () => ({ f: await page.evaluate(() => document.activeElement.id), e: (await righe(app))?.evidenziata }), { timeout: 8000, message: id }).toEqual({ f: id, e: 0 });
    await page.waitForTimeout(150);
    await tasto(app, 'Return');
  }
  await expect.poll(() => valori(page, ['n', 'c', 'v', 'z', 't', 's'])).toEqual({ n: 'Anna', c: 'Rossi', v: 'Via Roma 1', z: '47121', t: 'Forlì', s: 'IT' });

  await page.click('#k');
  await expect.poll(async () => (await righe(app))?.testi, { timeout: 8000 }).toEqual(['Visa •••• 1111']);
  await ferma(app);
  await tasto(app, 'Down');
  await tasto(app, 'Return');
  await expect.poll(async () => ({ f: await page.evaluate(() => document.activeElement.id), e: (await righe(app))?.evidenziata }), { timeout: 8000 }).toEqual({ f: 'e', e: 0 });
  await tasto(app, 'Return');
  await expect.poll(() => valori(page, ['k', 'e', 'cv'])).toEqual({ k: '4111 1111 1111 1111', e: '07/31', cv: '' });
});
