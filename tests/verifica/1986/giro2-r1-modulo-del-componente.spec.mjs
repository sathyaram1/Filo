// #1986 giro 2, rilievo 1: il clic su un link pronto che manda un modulo chiuso in un componente (shadow DOM) lo manda davvero.
// L'evento `formdata` non esce dal componente.
import { test } from '../../fixtures/electron.mjs';
import { caso, clic, LINK } from './aiuto.mjs';

test.use({ envInPiu: { FILO_PAGINA_PRONTA: '1' } });

test('r1 un link che al clic manda il modulo del componente in cui sta: il modulo arriva', caso({
  inizio: `<div id="ospite">${LINK}</div><script>{
    const o = document.getElementById('ospite').attachShadow({ mode: 'open' });
    o.innerHTML = '<slot></slot><form method="post" action="/uno"><input type="hidden" name="p" value="mela"></form>';
    o.addEventListener('click', (e) => { e.preventDefault(); o.querySelector('form').submit(); });
  }</script>`,
  atteso: '/uno POST p=mela', azione: clic,
}));
