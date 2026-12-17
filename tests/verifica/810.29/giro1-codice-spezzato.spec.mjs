// #810.29 giro 1, porta chiusa e ri-provata nel giro 2 — quello che l'utente ha scritto spezzato a modo suo resta suo nella sessione quando un sito
// glielo rimostra intero, come prima della regola unica per la sessione e il riavvio.
import { test, expect } from '../../fixtures/electron.mjs';

for (const [cosa, scritto, pagina, valore] of [
  ['un codice spezzato in quattro più due', 'il codice è 4829 13', 'Il tuo codice monouso è 482913', '482913'],
  ['un codice a coppie', 'il codice è 48 29 13', 'Il tuo codice monouso è 482913', '482913'],
  ['una password spezzata da due spazi', 'Zq7#m R42k Lp', 'Password: Zq7#mR42kLp', 'Zq7#mR42kLp'],
]) {
  test(`${cosa}, scritto dall’utente in una nota, non diventa un segreto letto quando il sito lo mostra intero`, async ({ app, openTab, testServer }) => {
    test.setTimeout(60_000);
    const page = await testServer.openReady(openTab, '<!doctype html><html><head><title>Nota</title></head><body><label for="n">Nota</label><input id="n"></body></html>');
    await page.locator('#n').pressSequentially(scritto);
    await page.waitForTimeout(500);
    const letti = await app.evaluate((_e, { pagina }) => {
      const fonte = globalThis.SN_URL_EXFIL.fonteDallaPagina('router.example');
      globalThis.SN_SEGRETI_LETTI.ricorda(pagina, fonte);
      globalThis.SN_SEGRETI_LETTI.ricorda('Password: Kd8%vB31nXw', fonte);
      return globalThis.SN_SEGRETI_LETTI.tutti().map((x) => x.valore);
    }, { pagina });
    expect(letti, 'la prova non legge un valore che l’utente non ha scritto').toContain('Kd8%vB31nXw');
    expect(letti, `${cosa} scritto dall’utente è fra i segreti letti`).not.toContain(valore);
  });
}
