// #2800.1, giro 1, rilievo 2: un banner senza nome che chiede il consenso al tracciamento senza dire «cookie» resta a schermo.
import { test, expect } from '../../fixtures/electron.mjs';

const CASI = [
  ['italiano', 'Con il tuo consenso usiamo strumenti di tracciamento per statistiche e pubblicità.', 'Rifiuta', 'Accetta'],
  ['inglese', 'We and our partners use tracking technologies for analytics and advertising. Do you consent?', 'Reject all', 'Accept all'],
  ['francese', 'Avec votre consentement, nos partenaires et nous utilisons des traceurs pour mesurer l’audience.', 'Tout refuser', 'Tout accepter'],
];

for (const [nome, testo, no, si] of CASI) {
  test(`r2 ${nome}: il banner del tracciamento si rifiuta da solo`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<title>${nome}</title><div style="height:1500px">contenuto</div>
      <div class="css-1" style="position:fixed;bottom:0;left:0;right:0;background:#eee"><p>${testo}</p><button data-n="no">${no}</button><button data-n="si">${si}</button></div>
      <script>window.__p=[];document.addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(b)window.__p.push(b.dataset.n)},true)</script>`);
    await expect.poll(() => page.evaluate(() => window.__p), { timeout: 8_000 }).toEqual(['no']);
  });
}
