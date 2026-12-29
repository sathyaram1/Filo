// #1986 giro 2: la pagina pronta si prende col clic sul suo link, da ogni strada, e un modulo allo stesso indirizzo parte.
import { test } from '../../fixtures/electron.mjs';
import { caso, clic, LINK, MODULO } from './aiuto.mjs';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });
const invioSu = (id) => async (page) => { await page.evaluate((x) => document.getElementById(x).focus(), id); page.keyboard.press('Enter').catch(() => {}); };

test('il modulo premuto da tastiera, col link pronto, arriva al sito', caso({ inizio: LINK + MODULO, atteso: '/uno POST p=mela', azione: invioSu('metti') }));
test('Invio sul link pronto prende la pagina pronta', caso({ inizio: LINK, atteso: '/uno GET ', davantiGet: 0, azione: invioSu('uno') }));
test('il clic su un elemento dentro al link prende la pagina pronta', caso({
  inizio: '<a id="uno" href="/uno"><b><i style="display:block;height:30px">uno</i></b></a>', atteso: '/uno GET ', davantiGet: 0, azione: clic,
}));
test('doppio clic su un link che aspetta la sua pagina: una richiesta sola', caso({
  inizio: LINK, atteso: '/uno GET ', davantiGet: 0, lento: 3000,
  azione: async (page) => { await clic(page); await page.waitForTimeout(150); await clic(page); },
}));
test('un sito occupato al clic: la pagina pronta si prende lo stesso', caso({
  inizio: `${LINK}<script>document.addEventListener('click', () => { const t = Date.now(); while (Date.now() - t < 500); }, true)</script>`,
  atteso: '/uno GET ', davantiGet: 0, azione: clic,
}));
test('il clic sul link fermato dal sito, poi subito il modulo: il modulo parte', caso({
  inizio: `${LINK}${MODULO}<script>document.getElementById('uno').addEventListener('click', (e) => e.preventDefault())</script>`,
  atteso: '/uno POST p=mela',
  azione: async (page) => { await clic(page); await page.mouse.move(20, 40); await clic(page); },
}));
test('un modulo dentro un componente, col link pronto fuori, arriva al sito', caso({
  inizio: `${LINK}<div id="ospite"></div><script>document.getElementById('ospite').attachShadow({ mode: 'open' }).innerHTML = '${MODULO}'</script>`,
  atteso: '/uno POST p=mela',
  azione: async (page) => { await page.mouse.move(20, 40); await clic(page); },
}));
