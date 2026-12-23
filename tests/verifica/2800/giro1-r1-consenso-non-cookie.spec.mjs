// Verifica di #2800, giro 1: il banner fatto dal sito si rifiuta da solo; una richiesta di consenso che non è sui cookie no.

import { test, expect } from '../../fixtures/electron.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const FISSO = 'position:fixed;bottom:0;left:0;right:0;width:100%;z-index:51;border-top:1px solid #444;display:flex;background:#222;color:#fff';

// Come un'app React: il clic lo ascolta la radice, non il pulsante, e i pulsanti arrivano un attimo dopo il testo.
const pagina = ({ testo, no, si, stile = FISSO }) => `<title>APP</title><div id="root"><main style="height:2000px">Mazzi</main></div><script>
  const root = document.getElementById('root');
  root.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    localStorage.setItem('analytics_consent', String(b.dataset.v === 'si'));
    document.querySelector('.css-q1').remove();
  });
  setTimeout(() => {
    if (localStorage.getItem('analytics_consent') !== null) return;
    root.insertAdjacentHTML('beforeend', '<div class="css-q1" style="${stile}"><div class="css-t"><p class="chakra-text css-p">${testo}</p></div><div class="css-s"></div></div>');
    window.__visto = true;
    setTimeout(() => { root.querySelector('.css-s').innerHTML = '<button type="button" data-v="no" class="chakra-button css-a">${no}</button><button type="button" data-v="si" class="chakra-button css-b">${si}</button>'; }, 200);
  }, 300);
</script>`;

const scelta = (page) => page.evaluate(() => localStorage.getItem('analytics_consent'));

const BANNER = {
  'edhplay, clic ascoltato dalla radice': { testo: 'We use cookies to improve your experience and analyze site usage. Please accept or decline cookies to continue using EDHPlay.', no: 'Decline', si: 'Accept' },
  'in italiano, finestra al centro': { testo: 'Usiamo i cookie per capire come viene usato il sito.', no: 'Rifiuta', si: 'Accetta', stile: 'position:fixed;top:30%;left:30%;width:40%;background:#fff' },
};
for (const [nome, b] of Object.entries(BANNER)) {
  test(`banner del sito rifiutato senza toccare niente: ${nome}`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina(b));
    await expect.poll(() => scelta(page), { timeout: 10_000 }).toBe('false');
    expect(await page.evaluate(() => !!document.querySelector('.css-q1'))).toBe(false);
    await page.reload();
    await sleep(1200);
    expect(await page.evaluate(() => !!window.__visto)).toBe(false);
  });
}

const ALTRO = {
  'firma di un documento': { testo: 'Lease agreement from Mario Rossi. By signing you consent to use electronic signatures.', no: 'Decline to sign', si: 'Sign' },
  'registrazione di una chiamata': { testo: 'Anna wants to record this call. Do you consent?', no: 'Decline', si: 'Allow' },
  'consenso a una visita': { testo: 'Consenso informato per la visita di domani con il dott. Bianchi.', no: 'Rifiuta', si: 'Firma' },
};
for (const [nome, b] of Object.entries(ALTRO)) {
  test(`r1 una richiesta di consenso che non è sui cookie la decide l'utente: ${nome}`, async ({ openTab, testServer }) => {
    const page = await testServer.openReady(openTab, pagina(b));
    await page.waitForFunction(() => window.__visto);
    await sleep(3000);
    expect(await scelta(page), 'nessuno ha premuto').toBe(null);
  });
}
