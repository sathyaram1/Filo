// Unit test per src/shared/audioState.js — parsing dello stato audio
// dell'evento `audio-state-changed` tra versioni di Electron (#193).
//
// Pre-condizione del bug: da Electron 32 in poi l'evento passa UN solo argomento con
// `audible` come proprietà dell'evento. Leggendo solo il secondo argomento
// l'audible risultava sempre false → l'indicatore audio sulle tab non compariva.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
require(join(__dirname, '..', '..', 'src', 'shared', 'audioState.js'));

const { AVVISO_MS, audibleFromEvent, suonaAdesso, aggiorna, giudicato, ultimoSuono } = globalThis.SN_AUDIO_STATE;

test('Electron 32+: audible è una proprietà del primo argomento (evento)', () => {
  // È esattamente la firma che diventava rossa prima del fix.
  assert.equal(audibleFromEvent({ audible: true }, undefined), true);
  assert.equal(audibleFromEvent({ audible: false }, undefined), false);
});

test('Electron <32 forma a oggetto: (event, { audible })', () => {
  assert.equal(audibleFromEvent({}, { audible: true }), true);
  assert.equal(audibleFromEvent({}, { audible: false }), false);
});

test('Electron più vecchio forma booleana: (event, audible)', () => {
  assert.equal(audibleFromEvent({}, true), true);
  assert.equal(audibleFromEvent({}, false), false);
});

test('senza informazioni → non audible (nessun falso positivo)', () => {
  assert.equal(audibleFromEvent({}, undefined), false);
  assert.equal(audibleFromEvent(undefined, undefined), false);
});

test('#1686.2 — suona adesso: un lettore in corsa e il motore che lo sente, tutti e due', () => {
  assert.equal(suonaAdesso({ audible: true, _mediaInCorso: 1 }), true);
  assert.equal(suonaAdesso({ audible: false, _mediaInCorso: 1 }), false, 'un video muto');
  assert.equal(suonaAdesso({ audible: true, _mediaInCorso: 0 }), false, 'un suono senza lettore');
  assert.equal(suonaAdesso(null), false);
});

test('#1686.2 — un suono lungo è musica; uno breve lo decide la pagina, e nel dubbio vale', () => {
  const suonata = (durata) => {
    const tab = { audible: true, _mediaInCorso: 1 };
    assert.equal(aggiorna(tab, 1000), null);
    tab._mediaInCorso = 0;
    return { tab, breve: aggiorna(tab, 1000 + durata) };
  };
  const lunga = suonata(AVVISO_MS);
  assert.equal(lunga.breve, null);
  assert.equal(ultimoSuono(lunga.tab), 1000 + AVVISO_MS);

  const avviso = suonata(500);
  assert.deepEqual(avviso.breve, { da: 1000, fine: 1500 });
  assert.equal(ultimoSuono(avviso.tab), 1500, 'chiusa prima della risposta, la musica non si perde');
  giudicato(avviso.tab, avviso.breve, true);
  assert.equal(ultimoSuono(avviso.tab), 0);

  const brano = suonata(500);
  giudicato(brano.tab, brano.breve, false);
  assert.equal(ultimoSuono(brano.tab), 1500);
});

test('#1686.2 — un avviso non cancella la musica di prima, e una risposta tardiva non tocca il suono dopo', () => {
  const tab = { audible: true, _mediaInCorso: 1, audioAt: 200 };
  aggiorna(tab, 1000);
  tab._mediaInCorso = 0;
  const primo = aggiorna(tab, 1500);
  tab._mediaInCorso = 1;
  aggiorna(tab, 2000);
  tab._mediaInCorso = 0;
  const secondo = aggiorna(tab, 2500);
  giudicato(tab, primo, true);
  assert.equal(ultimoSuono(tab), 2500);
  giudicato(tab, secondo, true);
  assert.equal(ultimoSuono(tab), 200);
  assert.equal(aggiorna(tab, 9000), null, 'un evento a scheda ferma non sposta niente');
  assert.equal(ultimoSuono(tab), 200);
});

test('#1686.2 — chi suona ancora ha suonato adesso', () => {
  const tab = { audible: true, _mediaInCorso: 1, audioAt: 5 };
  assert.ok(Date.now() - ultimoSuono(tab) < 1000);
});
