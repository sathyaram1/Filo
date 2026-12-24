// #2776.5 — un'uscita fermata per la password del proxy: l'utente legge la causa vera e come riprovare, il modello la
// frase generica (una pagina ostile che gli detta ricerche ci troverebbe la conferma della password).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const m of ['constants', 'guardianoStatico', 'urlExfil', 'contenutoEsterno','esitoAzione', 'righeAttivita']) require(join(ROOT, 'src', 'shared', `${m}.js`));
const { custoditi } = require(join(ROOT, 'src', 'main', 'services', 'segretiCustoditi.js'));
const X = globalThis.SN_URL_EXFIL;
const E = globalThis.SN_ESITO;

const GENERICA = 'non ho fatto la ricerca: conteneva una chiave di un servizio che custodisco';
const PRECISA = 'non ho fatto la ricerca: conteneva la password del tuo proxy. Cambiando quella password puoi riprovare';
const segretiDi = (impostazioni) => custoditi({ impostazioni: [impostazioni], env: {} });
const conProxy = (password) => segretiDi({ proxy: { datacenter: `http://mario:${password}@gate.example.net:7000` } });
const cerca = (query, segreti) => X.valutaUscita({ type: 'CERCA_WEB', query }, { segreti });

test('la ricerca con la parola del proxy si ferma con due frasi: precisa per l\'utente, generica per il modello', () => {
  const u = cerca('walking on sunshine', conProxy('sunshine'));
  assert.equal(u.blocca, true);
  assert.equal(u.frase, GENERICA);
  assert.equal(u.fraseUtente, PRECISA);
  assert.equal(cerca('walking on sunshine', conProxy('Nuova7Password')).blocca, false, 'cambiata la password, la ricerca riparte');
});

test('la causa del proxy vale per ogni uscita, e una chiave di un servizio non la prende', () => {
  const segreti = conProxy('sunshine');
  const apre = X.valutaUscita({ type: 'NAVIGA', url: 'https://musica.example/?q=sunshine' }, { segreti });
  assert.match(apre.fraseUtente, /^non ho aperto l'indirizzo: conteneva la password del tuo proxy\./);
  assert.doesNotMatch(apre.frase, /proxy/);
  const chiave = 'FINTA-chiave-opzioni-7f3a9c2e5b8d';
  const c = cerca(`cos'è ${chiave}`, segretiDi({ apiKeys: { openrouter: chiave } }));
  assert.equal(c.blocca, true);
  assert.equal(c.fraseUtente, undefined);
});

const FERMATA = { type: 'CERCA_WEB', query: 'walking on sunshine', _executed: false, _output: { blocked: 'segreto', frase: GENERICA, fraseUtente: PRECISA } };

test('la riga della chat, in diretta e riaperta, dice la causa del proxy', () => {
  const inDiretta = globalThis.SN_RIGHE_ATTIVITA.riga(FERMATA).text;
  assert.equal(inDiretta, PRECISA.charAt(0).toUpperCase() + PRECISA.slice(1));
  // La voce passa dal disco e viene ricompattata: la causa resta intera.
  const [voce] = E.vociArchivio(JSON.parse(JSON.stringify(E.vociArchivio([FERMATA]))));
  assert.match(E.rigaDellaVoce(voce).testo, /password del tuo proxy\. Cambiando quella password puoi riprovare$/);
});

test('la causa del proxy non torna al modello con la conversazione', () => {
  const voci = E.vociArchivio([FERMATA]);
  for (const t of [E.perModello(voci), E.perTrascrizione(voci)]) {
    assert.match(t, /chiave di un servizio/);
    assert.doesNotMatch(t, /proxy/);
  }
});
