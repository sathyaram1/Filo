// L'elenco delle versioni di Filo ritirate, dal lato di chi lo scrive: l'owner, da Gestione (#2120).
// Chi lo legge per aggiornarsi è ancoraRilascio.js. Prove: tests/unit/versioniRitirate.test.mjs, tests/versioni-ritirate.spec.mjs.
'use strict';

const auth = require('../auth/google-auth');
const R = require('../aggiornamentoRegole');
const { FIRESTORE_BASE, API_KEY } = require('./firestoreDoc');

const TETTO_SCRITTURA_MS = 20000;
const letture = () => require('../ancoraRilascio');

/** { ritirate, pubblicate }; `pubblicate` null se non si legge (i suggerimenti mancano, il ritiro no). */
async function leggi() {
  const [ritirate, pubblicate] = await Promise.all([letture().leggiRitirate(), letture().leggiPubblicate()]);
  if (!ritirate) throw new Error('Adesso non riesco a leggere l’elenco delle versioni ritirate: forse manca la rete.');
  return { ritirate, pubblicate };
}

// Aggiunge o toglie una voce sola: due installazioni dell'owner insieme non si cancellano a vicenda.
async function scriviVoce(versione, ritirata) {
  const idToken = await auth.getIdToken();
  if (!idToken) throw new Error('Il tuo accesso è scaduto: rientra e riprova.');
  const nome = `${FIRESTORE_BASE.replace(/^.*?\/(?=projects\/)/, '')}/${R.DOC_RITIRATE}`;
  const voce = { values: [{ stringValue: versione }] };
  let res;
  try {
    res = await fetch(`${FIRESTORE_BASE}:commit?key=${API_KEY}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}`, 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(TETTO_SCRITTURA_MS),
      body: JSON.stringify({
        writes: [{
          update: { name: nome, fields: {} },
          updateMask: { fieldPaths: [] },
          updateTransforms: [
            { fieldPath: 'versioni', ...(ritirata ? { appendMissingElements: voce } : { removeAllFromArray: voce }) },
            { fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' },
          ],
        }],
      }),
    });
  } catch (e) {
    console.error('[versioniRitirate] scrittura non arrivata:', e?.message || e);
    throw new Error('Non sono riuscito a salvarlo: forse manca la rete.');
  }
  if (res.ok) return;
  console.error('[versioniRitirate] scrittura rifiutata:', res.status, (await res.text().catch(() => '')).slice(0, 300));
  throw new Error(res.status === 401 || res.status === 403
    ? 'Il server non ti riconosce come owner: rientra e riprova.' : 'Il server non l’ha salvato: riprova fra poco.');
}

/** Ritira una versione pubblicata, o la rimette. → { versione, ritirate, ultima }. */
async function imposta(testo, ritirata) {
  const versione = R.versionePulita(testo);
  if (!versione) throw new Error('Scrivi il numero intero della versione, per esempio 0.3.12.');
  const { ritirate: prima, pubblicate } = await leggi();
  if (ritirata && pubblicate && pubblicate.length && !pubblicate.includes(versione)) {
    throw new Error(`La ${versione} non risulta pubblicata: controlla il numero.`);
  }
  if (R.eRitirata(versione, prima) !== ritirata) await scriviVoce(versione, ritirata);
  const dopo = await letture().leggiRitirate();
  const ritirate = dopo || (ritirata ? R.ordinate([...prima, versione]) : prima.filter((v) => v !== versione));
  // Questa installazione lo applica subito: le altre al loro prossimo controllo.
  try {
    const U = require('../updater');
    if ((await U.statoAggiornamento()).attivo) await U.aggiornaRitirate();
  } catch (_) {}
  return { versione, ritirate, ultima: !!pubblicate && pubblicate[0] === versione };
}

module.exports = { leggi, imposta };
