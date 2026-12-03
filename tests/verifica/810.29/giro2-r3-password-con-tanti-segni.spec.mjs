// #810.29 giro 2, rilievo 3 — la password con molti segni, scritta attaccata a un'etichetta dall'utente, resta sua quando
// un sito gliela rimostra con «Password:», come quella con pochi segni.
import { test, expect } from '../../fixtures/electron.mjs';

const PASSWORD = 'a!b@c#d$e%f^g&h*i(j';

test('r3 una password con nove segni scritta come «wifi:…» non diventa un segreto letto quando il sito la mostra', async ({ app, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Nota</title></head><body><label for="n">Nota</label><input id="n"></body></html>');
  await page.locator('#n').pressSequentially(`wifi:${PASSWORD}`);
  await page.waitForTimeout(500);
  const letti = await app.evaluate((_e, { password }) => {
    const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
    globalThis.SN_SEGRETI_LETTI.ricorda(`Password: ${password}`, fonte);
    globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', fonte);
    return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
  }, { password: PASSWORD });
  expect(letti, 'la prova non legge un valore che l’utente non ha scritto').toContain('Kd8%vB31nXw');
  expect(letti, 'la password scritta dall’utente è fra i segreti letti').not.toContain(PASSWORD);
});
