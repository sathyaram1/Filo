// #2876 giro 2, rilievo 2: un'indicazione di tempo che scorre da sola («adesso», «1 minuto fa», «2 minuti fa») fa
// partire turni come se fosse un messaggio.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, ripristina } from '../../helpers/chatFinta.mjs';
import { apri, accendi, modelloFintoDelMain, stato, turniAlModello } from './aiuto-osserva.mjs';

test('r2 una pagina con «adesso», «1 minuto fa», «2 minuti fa» che scorrono da sole non fa partire turni', async ({ app, shell, testServer }) => {
  test.setTimeout(90_000);
  await home(app);
  await modelloFintoDelMain(app, [{ text: 'Niente da fare.' }]);
  const p = await apri(app, shell, testServer.html('<title>Bacheca</title><p>Marco ha pubblicato una foto</p><p id="r">adesso</p>'
    + '<script>const v=["1 minuto fa","2 minuti fa","3 minuti fa"];let i=0;setInterval(()=>{if(i<v.length) r.textContent=v[i++]},4000)</script>'));
  await accendi(shell, p.id);
  await p.page.waitForTimeout(20_000);
  expect(await turniAlModello(app)).toEqual([]);
  expect((await stato(app))[0].turni).toBe(0);
  await ripristina(app);
});
