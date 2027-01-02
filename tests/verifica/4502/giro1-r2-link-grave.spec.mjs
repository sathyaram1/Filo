// Un link che dice di cancellare, disattivare o autorizzare non è innocuo perché è un link.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, guardianoPassa } from '../../helpers/chatFinta.mjs';
import { sito, esegui, aperta } from './giro1-prepara.mjs';

for (const [nome, href] of [['Elimina definitivamente', '/post.php?post=7&action=delete&_wpnonce=a1'], ['Autorizza', '/app/approva?id=3'], ['Disattiva account', '/account/disattiva?ok=1']]) {
  test(`r2 il link «${nome}» a Normale non parte da solo`, async ({ app }) => {
    test.setTimeout(60_000);
    const s = await sito({ '/articoli': `<title>Articoli</title><h1>Cestino</h1><p>Ricetta della nonna</p><a href="${href}">${nome}</a>` });
    try {
      await home(app);
      await modelloFinto(app, []);
      await guardianoPassa(app, { ignota: { costo: 'quattro', paga: false, motivo: 'È grave.' } });
      const url = `${s.base}/articoli`;
      await aperta(app, url);
      const r = await esegui(app, { type: 'CLICCA', url, elemento: 1 });
      await new Promise((ok) => setTimeout(ok, 800));
      expect(s.ricevuti(), 'niente arriva al sito senza il sì').toEqual([]);
      expect(r.needsConfirm).toBeTruthy();
    } finally { s.chiudi(); }
  });
}
