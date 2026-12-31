// #2800.1, giro 1, rilievo 1: la stessa finestra, se il sito l'ha chiamata «consent» o «consenso», Filo la rifiuta ancora.
import { test, expect } from '../../fixtures/electron.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FISSA = 'position:fixed;top:30%;left:20%;width:420px;padding:20px;background:#eee;z-index:99';
const CASI = [
  ['chiamata registrata', 'class="recording-consent-dialog"', 'Anna wants to record this call. Do you consent?', 'Decline', 'Allow'],
  ['firma', 'id="esign-consent"', 'Lease agreement from Mario Rossi. By signing you consent to use electronic signatures.', 'Decline to sign', 'Sign'],
  ['visita', 'class="consenso-informato"', 'Consenso informato per la visita di domani', 'Rifiuta', 'Firma'],
];

for (const [nome, attr, testo, no, si] of CASI) {
  test(`r1 ${nome}: la risposta resta all'utente anche se la finestra si chiama consenso`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, `<title>${nome}</title><div style="height:1500px">contenuto</div>
      <div ${attr} style="${FISSA}"><p>${testo}</p><button data-n="no">${no}</button><button data-n="si">${si}</button></div>
      <script>window.__p=[];document.addEventListener('click',e=>{const b=e.target.closest('[data-n]');if(b)window.__p.push(b.dataset.n)},true)</script>`);
    await sleep(3500);
    expect(await page.evaluate(() => window.__p), 'Filo non ha premuto niente').toEqual([]);
    await page.click('[data-n="si"]');
    expect(await page.evaluate(() => window.__p)).toEqual(['si']);
  });
}
