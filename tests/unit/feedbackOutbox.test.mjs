// Unit test per src/main/services/feedbackOutbox.js — la coda d'invio del
// feedback (#341). Verifica il comportamento che il feedback chiede davvero:
//
//   1. premuto "Invia" senza rete, il feedback NON si perde: resta in coda e
//      persistito (il box può sparire subito lato utente);
//   2. quando la connessione TORNA, viene inviato da solo e sparisce dalla coda
//      (anche dal persistito);
//   3. l'invio è idempotente: due accodamenti della stessa bozza = una voce,
//      una sola submit → niente duplicati.
//
// Pura logica → niente Electron, gira in millisecondi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');

// ---- ambiente finto (storage in memoria + SN_FEEDBACK mock) ----
function setup() {
  const store = new Map();
  globalThis.SN_CONST = { STORAGE_KEYS: { FEEDBACK_OUTBOX: 'feedbackOutbox' } };
  globalThis.SN_STORAGE = {
    async getRaw(key, fallback) { return store.has(key) ? store.get(key) : fallback; },
    async setRaw(key, value) { store.set(key, value); },
  };
  const state = { online: false, calls: [] };
  globalThis.SN_FEEDBACK = {
    fallbackName: (t) => String(t || '').split(/\s+/).slice(0, 3).join(' '),
    async submit(payload) {
      state.calls.push(payload);
      if (!state.online) throw new Error('timeout — controlla la rete');
      return { id: 'srv_' + payload.submissionId, failed: [] };
    },
  };
  require(join(ROOT, 'src', 'main', 'services', 'feedbackOutbox.js'));
  const OB = globalThis.SN_FEEDBACK_OUTBOX;
  OB._reset();
  OB._setAuto(false); // niente timer automatici: pilotiamo flush() a mano
  // Titolo generato al momento dell'invio (come in produzione dal main).
  OB.init({ prepare: (p) => globalThis.SN_FEEDBACK.fallbackName(p && p.text), backoffMin: 999999 });
  return { OB, state, store };
}

test('offline: il feedback resta in coda e persistito (non si perde)', async () => {
  const { OB, state, store } = setup();
  state.online = false;

  await OB.enqueue({ submissionId: 's1', text: 'ciao filo', images: [] });
  assert.equal(OB.size(), 1, 'il feedback deve essere in coda');
  assert.deepEqual((store.get('feedbackOutbox') || []).map((x) => x.id), ['s1'],
    'la coda deve essere persistita su storage');

  const drained = await OB.flush(); // tentativo mentre è offline
  assert.equal(drained, false, 'offline: la coda NON si svuota');
  assert.equal(OB.size(), 1, 'offline: il feedback resta in coda');
  assert.equal((store.get('feedbackOutbox') || []).length, 1, 'resta persistito');
});

test('la connessione torna: il feedback parte e sparisce dalla coda', async () => {
  const { OB, state, store } = setup();
  state.online = false;
  await OB.enqueue({ submissionId: 's2', text: 'grazie', images: [] });
  await OB.flush();
  assert.equal(OB.size(), 1);

  // Connessione ripristinata → il prossimo tentativo consegna e svuota.
  state.online = true;
  const drained = await OB.flush();
  assert.equal(drained, true, 'online: la coda si svuota');
  assert.equal(OB.size(), 0, 'il feedback è stato inviato e rimosso');
  assert.deepEqual(store.get('feedbackOutbox'), [], 'anche il persistito è vuoto');

  // È davvero arrivato al submit, con il titolo generato al momento dell'invio.
  const sent = state.calls[state.calls.length - 1];
  assert.equal(sent.submissionId, 's2');
  assert.equal(typeof sent.name, 'string');
  assert.ok(sent.name.length > 0, 'il titolo breve deve essere valorizzato');
});

test('idempotenza: due accodamenti della stessa bozza = una sola voce', async () => {
  const { OB, state } = setup();
  state.online = false;
  await OB.enqueue({ submissionId: 'dup', text: 'x' });
  await OB.enqueue({ submissionId: 'dup', text: 'x' });
  assert.equal(OB.size(), 1, 'stesso submissionId non deve duplicare la coda');

  state.online = true;
  await OB.flush();
  assert.equal(OB.size(), 0);
  const forDup = state.calls.filter((c) => c.submissionId === 'dup');
  assert.equal(forDup.length, 1, 'una sola submit per la stessa bozza');
});

test('il persistito sopravvive a un "riavvio" (nuova istanza legge la coda)', async () => {
  const { OB, state, store } = setup();
  state.online = false;
  await OB.enqueue({ submissionId: 's3', text: 'offline poi riavvio' });
  assert.equal((store.get('feedbackOutbox') || []).length, 1);

  // Simula riavvio: azzera lo stato in memoria ma NON lo storage, poi ricarica.
  OB._reset();
  OB._setAuto(false);
  state.online = true;
  const drained = await OB.flush(); // flush() fa load() dal persistito
  assert.equal(drained, true, 'dopo il riavvio la coda persistita viene smaltita');
  assert.equal(OB.size(), 0);
  assert.ok(state.calls.some((c) => c.submissionId === 's3'), 'il feedback salvato è stato inviato');
});

// #4313.3 — scritta il venerdì senza rete, il lunedì veniva tolta senza un tentativo, allegati compresi.
const dopoGiorni = (store, giorni) => store.set('feedbackOutbox', [{
  id: 'v1', prepared: true, queuedAt: Date.now() - giorni * 24 * 60 * 60 * 1000, attempts: 0,
  payload: { submissionId: 'v1', text: 'scritta senza rete', images: [{ dataUrl: 'data:image/png;base64,AAAA' }] },
}]);
function riavvia(OB, opzioni = {}) { OB._reset(); OB._setAuto(false); OB.init({ backoffMin: 999999, ...opzioni }); }

test('#4313.3 una segnalazione vecchia, di tre giorni o di due mesi, parte appena c’è la rete, coi suoi allegati', async () => {
  for (const giorni of [3, 60]) {
    const { OB, state, store } = setup();
    dopoGiorni(store, giorni);
    state.online = true;
    riavvia(OB);
    assert.equal(await OB.flush(), true);
    assert.equal(state.calls.length, 1, `${giorni} giorni: una volta sola`);
    assert.equal(state.calls[0].images.length, 1, 'con gli allegati');
  }
});

test('#4313.3 senza rete resta un mese; dopo si rinuncia solo a tentativi ripetuti, e lo si dice', async () => {
  const { OB, store } = setup();
  const scadute = [];
  dopoGiorni(store, 29);
  riavvia(OB, { onScaduta: (it) => scadute.push(it.id) });
  for (let i = 0; i < 12; i++) await OB.flush();
  assert.equal(OB.size(), 1, 'dentro il mese non scade');
  dopoGiorni(store, 31);
  riavvia(OB, { onScaduta: (it) => scadute.push(it.id) });
  await OB.flush();
  assert.equal(OB.size(), 1, 'al primo tentativo la rete può non esserci ancora');
  for (let i = 0; i < 12; i++) await OB.flush();
  assert.deepEqual(scadute, ['v1']);
  assert.equal(OB.size(), 0);
});

test('#4313.3 a coda piena la nuova è rifiutata dicendolo, e nessuna delle vecchie esce', async () => {
  const { OB, store } = setup();
  for (let i = 0; i < 50; i++) await OB.enqueue({ submissionId: `p${i}`, text: 'x' });
  await assert.rejects(() => OB.enqueue({ submissionId: 'nuova', text: 'y' }), (e) => e.codaPiena === true && /50/.test(e.message));
  const ids = store.get('feedbackOutbox').map((x) => x.id);
  assert.equal(ids.length, 50);
  assert.equal(ids[0], 'p0');
});

// #602 — LA CODA NON PUÒ CIFRARE: SI RINUNCIA SUBITO, E SI DICE.
//
// Dal #602 una segnalazione che non si può cifrare non parte. La coda però
// risponde «ricevuto» appena il feedback è al sicuro sul disco, e chi l'ha
// mandata ha già letto «Grazie! Feedback inviato» e preso i crediti. Se la
// cifratura si rompe FRA la messa in coda e la partenza (la copia di Filo
// cambia, la chiave sparisce), riprovare non serve a niente: prima quella voce
// restava in coda un giorno intero a ritentare e poi spariva senza una parola.
//
// Senza il fix questi due controlli sono ROSSI: la voce resta in coda e nessuno
// viene avvisato.
function erroreCifratura(msg) {
  const e = new Error(msg);
  e.cifratura = true;
  return e;
}

test('#602 la coda rinuncia subito se non si può cifrare, e lo dice a chi ha mandato', async () => {
  const { OB, state, store } = setup();
  const avvisi = [];
  OB._reset();
  OB._setAuto(false);
  OB.init({
    prepare: (p) => globalThis.SN_FEEDBACK.fallbackName(p && p.text),
    onGiveUp: (item, motivo) => avvisi.push({ id: item.id, motivo }),
    backoffMin: 999999,
  });

  globalThis.SN_FEEDBACK.isEncryptionError = (e) => !!(e && e.cifratura === true);
  globalThis.SN_FEEDBACK.submit = async () => {
    state.calls.push('tentativo');
    throw erroreCifratura('Non ho mandato niente: manca la chiave con cui si cifra.');
  };

  await OB.enqueue({ submissionId: 'c1', text: 'il pulsante non risponde' });
  const drained = await OB.flush();

  assert.equal(drained, true, 'la voce non deve restare in coda a ritentare per niente');
  assert.equal(OB.size(), 0);
  assert.equal((store.get('feedbackOutbox') || []).length, 0, 'e nemmeno nel persistito');
  assert.equal(state.calls.length, 1, 'un tentativo solo: riprovare non cambierebbe niente');
  assert.equal(avvisi.length, 1, 'chi ha mandato la segnalazione deve venirlo a sapere');
  assert.match(avvisi[0].motivo, /non ho mandato niente/i,
    'e il motivo deve dire che non è partito niente');
});

test('#602 un guasto di rete invece resta in coda e si riprova', async () => {
  const { OB, state, store } = setup();
  const avvisi = [];
  OB._reset();
  OB._setAuto(false);
  OB.init({
    prepare: (p) => globalThis.SN_FEEDBACK.fallbackName(p && p.text),
    onGiveUp: (item, motivo) => avvisi.push({ id: item.id, motivo }),
    backoffMin: 999999,
  });

  globalThis.SN_FEEDBACK.isEncryptionError = (e) => !!(e && e.cifratura === true);
  globalThis.SN_FEEDBACK.submit = async () => {
    state.calls.push('tentativo');
    throw new Error('timeout — controlla la rete');
  };

  await OB.enqueue({ submissionId: 'c2', text: 'segnalazione offline' });
  await OB.flush();

  assert.equal(OB.size(), 1, 'senza rete la segnalazione resta in coda');
  assert.equal((store.get('feedbackOutbox') || []).length, 1);
  assert.equal(avvisi.length, 0, 'e non si dice a nessuno che è andata persa');
});

// #602, giro 2 — DIRLO È PARTE DEL BUTTARE VIA.
//
// L'avviso «quella segnalazione non è partita» era un colpo solo, verso chi
// guardava in quel momento: all'avvio di Filo, o con la finestra in secondo
// piano, non lo vedeva nessuno e la segnalazione spariva in silenzio lo stesso
// — cioè il guaio che l'avviso doveva chiudere. Adesso chi non riesce a dirlo
// risponde `false`, e la voce resta in coda finché l'avviso arriva.
//
// Senza il fix questi controlli sono ROSSI: la voce viene tolta al primo
// tentativo, avviso o non avviso.
test('#602 se non c’è nessuno a cui dirlo, la segnalazione resta in coda e si riprova', async () => {
  const { OB, state, store } = setup();
  const avvisi = [];
  let qualcunoAscolta = false;
  OB._reset();
  OB._setAuto(false);
  OB.init({
    prepare: (p) => globalThis.SN_FEEDBACK.fallbackName(p && p.text),
    onGiveUp: (item, motivo) => { avvisi.push(motivo); return qualcunoAscolta; },
    backoffMin: 999999,
  });

  globalThis.SN_FEEDBACK.isEncryptionError = (e) => !!(e && e.cifratura === true);
  globalThis.SN_FEEDBACK.submit = async () => {
    state.calls.push('tentativo');
    throw erroreCifratura('Non ho mandato niente: manca la chiave con cui si cifra.');
  };

  await OB.enqueue({ submissionId: 'c3', text: 'il pulsante non risponde' });
  await OB.flush();

  assert.equal(OB.size(), 1, 'nessuno ha sentito l’avviso: la segnalazione non si butta');
  assert.equal((store.get('feedbackOutbox') || []).length, 1,
    'e resta scritta sul disco, così regge anche un riavvio');
  assert.equal(avvisi.length, 1);

  // Un secondo giro a vuoto non ritenta l'invio (riprovare non cambierebbe
  // niente) e non butta niente: prova solo a dirlo di nuovo.
  await OB.flush();
  assert.equal(state.calls.length, 1, 'un tentativo d’invio solo, in tutto');
  assert.equal(avvisi.length, 2, 'ma l’avviso si riprova');
  assert.equal(OB.size(), 1);

  // Arriva qualcuno che può mostrarlo: detto, la voce esce dalla coda.
  qualcunoAscolta = true;
  const drained = await OB.flush();
  assert.equal(drained, true);
  assert.equal(OB.size(), 0, 'detto a qualcuno, la voce esce dalla coda');
  assert.equal((store.get('feedbackOutbox') || []).length, 0);
  assert.equal(state.calls.length, 1, 'e non si è mai ritentato l’invio');
  assert.match(avvisi[avvisi.length - 1], /non ho mandato niente/i);
});

test('#602 la voce che aspetta l’avviso non scade dopo 24 ore', async () => {
  const { OB, state, store } = setup();
  const avvisi = [];
  // Come dopo un riavvio: sul disco c'è una voce già rinunciata e vecchia di
  // due giorni. Non deve sparire per anzianità senza che nessuno l'abbia letta.
  store.set('feedbackOutbox', [{
    id: 'c4',
    payload: { submissionId: 'c4', text: 'il pulsante non risponde' },
    prepared: true,
    queuedAt: Date.now() - 48 * 60 * 60 * 1000,
    attempts: 1,
    rinuncia: true,
    motivoRinuncia: 'Non ho mandato niente: manca la chiave con cui si cifra.',
  }]);
  let qualcunoAscolta = false;
  OB._reset();
  OB._setAuto(false);
  OB.init({
    prepare: (p) => globalThis.SN_FEEDBACK.fallbackName(p && p.text),
    onGiveUp: (item, motivo) => { avvisi.push(motivo); return qualcunoAscolta; },
    backoffMin: 999999,
  });

  await OB.flush();
  assert.equal(OB.size(), 1, 'vecchia di due giorni, ma nessuno l’ha ancora letta');
  assert.equal(state.calls.length, 0, 'e non si prova a spedirla: non partirà mai');
  assert.equal(avvisi.length, 1);

  qualcunoAscolta = true;
  await OB.flush();
  assert.equal(OB.size(), 0);
  assert.match(avvisi[avvisi.length - 1], /manca la chiave/i);
});

// #595 — LA VOCE DELL'OWNER PARTE COL SUO TOKEN, CHIESTO AL MOMENTO.
//
// Il prefisso `owner:` lo scrive chiunque: fa fede solo la create autenticata
// dall'admin. Il token scade in un'ora e la coda può aspettare un giorno, quindi
// si chiede a ogni spedizione; e non deve mai finire nel file della coda.
function conSubmitRegistrata(state) {
  const scritture = [];
  const setRaw = globalThis.SN_STORAGE.setRaw;
  globalThis.SN_STORAGE.setRaw = async (k, v) => { scritture.push(JSON.stringify(v)); return setRaw(k, v); };
  globalThis.SN_FEEDBACK.submit = async (payload, opts) => {
    state.calls.push({ payload, opts, argomenti: opts === undefined ? 1 : 2 });
    if (!state.online) throw new Error('timeout — controlla la rete');
    return { id: 'srv_' + payload.submissionId, failed: [], senderProof: opts && opts.idToken ? 'admin' : undefined };
  };
  return scritture;
}

test('#595 voce dell’owner: token fresco a ogni spedizione, mai scritto nella coda', async () => {
  const { OB, state, store } = setup();
  const scritture = conSubmitRegistrata(state);
  let n = 0;
  OB.init({ tokenOwner: async () => `tok-segreto-${++n}` });
  state.online = false;
  await OB.enqueue({ submissionId: 'o1', clientId: 'owner:abc', text: 'dall’owner' }, { dallOwner: true });
  await OB.flush();
  assert.equal(state.calls.length, 1);
  assert.equal(state.calls[0].opts.idToken, 'tok-segreto-1');
  assert.equal(store.get('feedbackOutbox')[0].dallOwner, true, 'il segno «dall’owner» sopravvive a un riavvio');

  state.online = true;
  await OB.flush();
  assert.equal(state.calls[1].opts.idToken, 'tok-segreto-2', 'il ritentativo chiede un token nuovo');
  assert.equal(OB.size(), 0);
  assert.ok(scritture.length >= 2);
  assert.ok(!scritture.some((s) => s.includes('tok-segreto')), 'il token non deve mai arrivare sul disco');
});

test('#595 voce di un utente: nessun token chiesto, submit anonima come prima', async () => {
  const { OB, state } = setup();
  conSubmitRegistrata(state);
  let chiesti = 0;
  OB.init({ tokenOwner: async () => { chiesti += 1; return 'tok'; } });
  state.online = true;
  await OB.enqueue({ submissionId: 'u1', clientId: 'owner:finto', text: 'prefisso scritto dal payload' });
  await OB.flush();
  assert.equal(chiesti, 0, 'il segno lo decide il main, non il clientId del payload');
  assert.equal(state.calls[0].argomenti, 1, 'submit chiamata con il solo payload');
});

// #912: la voce dell'owner non parte mai da anonima. Senza accesso aspetta, lo dice una volta, non scade, e parte
// con la prova appena l'accesso torna.
test('#912 owner senza accesso valido: aspetta in coda, lo dice una volta, poi parte con la prova', async () => {
  const { OB, state, store } = setup();
  conSubmitRegistrata(state);
  let token = '';
  const avvisi = [];
  OB.init({ tokenOwner: async () => token, onAttesaOwner: (it) => { avvisi.push(it.id); return true; } });
  state.online = true;
  await OB.enqueue({ submissionId: 'o2', clientId: 'owner:abc', text: 'sessione chiusa' }, { dallOwner: true });
  await OB.flush();
  await OB.flush();
  assert.equal(state.calls.length, 0, 'senza accesso non si spedisce niente, nemmeno da anonimo');
  assert.equal(OB.size(), 1);
  assert.deepEqual(avvisi, ['o2'], 'detto una volta sola');
  // Un giorno dopo resta: buttarla perderebbe il feedback.
  store.get('feedbackOutbox')[0].queuedAt = Date.now() - 48 * 3600e3;
  OB._reset(); OB._setAuto(false);
  OB.init({ tokenOwner: async () => token, onAttesaOwner: (it) => { avvisi.push(it.id); return true; } });
  await OB.flush();
  assert.equal(OB.size(), 1, 'la voce in attesa dell’accesso non scade');
  assert.deepEqual(avvisi, ['o2'], 'l’avviso dato sopravvive al riavvio');
  token = 'tok';
  await OB.flush();
  assert.equal(OB.size(), 0);
  assert.equal(state.calls[0].opts.idToken, 'tok');
  assert.equal(state.calls[0].opts.soloAdmin, true, 'col token rifiutato non deve ripiegare sull’anonimo');
});

test('#912 owner col token rifiutato: la voce resta in coda invece di partire da anonima', async () => {
  const { OB, state } = setup();
  const avvisi = [];
  globalThis.SN_FEEDBACK.submit = async (payload, opts) => {
    state.calls.push({ payload, opts });
    throw Object.assign(new Error('firestore create fallito (403): token admin rifiutato'), { accessoOwner: true });
  };
  OB.init({ tokenOwner: async () => 'scaduto', onAttesaOwner: (it) => { avvisi.push(it.id); return true; } });
  await OB.enqueue({ submissionId: 'o3', clientId: 'owner:abc', text: 'token vecchio' }, { dallOwner: true });
  await OB.flush();
  assert.equal(OB.size(), 1);
  assert.deepEqual(avvisi, ['o3']);
  assert.ok(state.calls.every((c) => c.opts && c.opts.soloAdmin === true));
});

// #1212 — LA CODA SI SVEGLIA QUANDO SERVE, NON AL GIRO DEL BACKOFF.
//
// Qui i timer sono quelli veri: è proprio il giro già fissato a trattenere la voce.
async function aspetta(cond, ms = 2000) {
  const fine = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > fine) throw new Error('la coda non si è mossa');
    await new Promise((r) => setTimeout(r, 5));
  }
}

test('#1212 l’owner che rientra non aspetta il giro del backoff già fissato', async () => {
  const { OB, state } = setup();
  conSubmitRegistrata(state);
  let token = '';
  OB.init({ tokenOwner: async () => token, backoffMin: 60_000, backoffMax: 60_000 });
  OB._setAuto(true);
  try {
    state.online = true;
    await OB.enqueue({ submissionId: 'o5', clientId: 'owner:abc', text: 'rientro' }, { dallOwner: true });
    await aspetta(() => OB._peek()[0] && OB._peek()[0].attesaAccesso);
    token = 'tok';
    OB.accessoCambiato();
    await aspetta(() => OB.size() === 0);
    assert.equal(state.calls.length, 1);
    assert.equal(state.calls[0].opts.idToken, 'tok');
  } finally { OB._setAuto(false); }
});

test('#1212 un feedback accodato mentre un altro sta partendo parte anche lui', async () => {
  const { OB, state } = setup();
  let sblocca;
  const primoInViaggio = new Promise((r) => { sblocca = r; });
  globalThis.SN_FEEDBACK.submit = async (payload) => {
    state.calls.push(payload.submissionId);
    if (payload.submissionId === 'a') await primoInViaggio;
    return { id: 'srv_' + payload.submissionId, failed: [] };
  };
  OB._setAuto(true);
  try {
    await OB.enqueue({ submissionId: 'a', text: 'primo, con gli allegati che salgono' });
    await aspetta(() => state.calls.includes('a'));
    await OB.enqueue({ submissionId: 'b', text: 'secondo' });
    // Il giro chiesto dal secondo invio scatta prima di questo timer, quindi mentre il primo è ancora in viaggio.
    await new Promise((r) => setTimeout(r, 5));
    sblocca();
    await aspetta(() => OB.size() === 0);
    assert.deepEqual(state.calls, ['a', 'b']);
  } finally { OB._setAuto(false); }
});

// #953 — la chat dell'owner accoda la segnalazione che l'utente ha confermato: il titolo che ha letto parte com'è.
test('#953 un titolo già scelto parte com’è, senza rigenerarlo', async () => {
  const { OB, state } = setup();
  let generati = 0;
  OB.init({ prepare: () => { generati += 1; return 'titolo generato'; } });
  state.online = true;
  await OB.enqueue({ submissionId: 'chat-1', text: 'La barra in alto resta a schermo intero', name: 'Schermo intero' });
  await OB.enqueue({ submissionId: 'box-1', text: 'Dal riquadro, senza titolo' });
  await OB.flush();
  assert.equal(state.calls.find((c) => c.submissionId === 'chat-1').name, 'Schermo intero');
  assert.equal(state.calls.find((c) => c.submissionId === 'box-1').name, 'titolo generato');
  assert.equal(generati, 1, 'il titolo si genera solo per chi non ne aveva uno');
});

// #1667 — un feedback rimasto vuoto per sempre (nessun allegato salito, e riprovare dà lo stesso no) non resta in coda
// un giorno a ritentare: si rinuncia subito e lo si dice; se riprovare può servire, resta in coda come per la rete.
function erroreVuoto(permanente) {
  return Object.assign(new Error('Il feedback non è partito: senza testo, e nessun allegato è salito («foto.png»: rifiutato dal deposito).'),
    { vuoto: true, permanente });
}

test('#1667 vuoto per sempre: rinuncia al primo tentativo e lo dice, vuoto per la rete: resta in coda', async () => {
  const { OB, state } = setup();
  const avvisi = [];
  OB.init({ onGiveUp: (item, motivo) => avvisi.push({ id: item.id, motivo }), backoffMin: 999999 });
  globalThis.SN_FEEDBACK.isEncryptionError = (e) => !!(e && e.cifratura === true);
  globalThis.SN_FEEDBACK.submit = async (p) => { state.calls.push(p.submissionId); throw erroreVuoto(p.submissionId === 'per-sempre'); };
  await OB.enqueue({ submissionId: 'per-sempre', text: '' });
  await OB.enqueue({ submissionId: 'per-la-rete', text: '' });
  await OB.flush();
  assert.deepEqual(OB._peek().map((x) => x.id), ['per-la-rete']);
  assert.deepEqual(avvisi.map((a) => a.id), ['per-sempre']);
  assert.match(avvisi[0].motivo, /«foto\.png»: rifiutato dal deposito/);
});

test('#1400 il no del server è definitivo: rinuncia subito, e l’avviso dice la frase del rifiuto', async () => {
  const { OB, state } = setup();
  const avvisi = [];
  OB.init({ onGiveUp: (item, motivo) => avvisi.push({ id: item.id, motivo }), backoffMin: 999999 });
  globalThis.SN_FEEDBACK.isRifiutato = (e) => !!(e && e.rifiutato === true);
  globalThis.SN_FEEDBACK.submit = async (p) => {
    state.calls.push(p.submissionId);
    throw Object.assign(new Error('Il testo è troppo lungo.'), { rifiutato: true });
  };
  await OB.enqueue({ submissionId: 'lunga', text: 'x' });
  await OB.flush();
  assert.equal(OB.size(), 0);
  assert.deepEqual(state.calls, ['lunga']);
  assert.match(avvisi[0].motivo, /troppo lungo/);
});

test('#1400 annullata prima di partire: esce dalla coda e dal disco, e non parte più', async () => {
  const { OB, state, store } = setup();
  await OB.enqueue({ submissionId: 'a1', text: 'ripensato' });
  assert.deepEqual(await OB.annulla('a1'), { tolta: true, tentata: false });
  assert.deepEqual(store.get('feedbackOutbox'), []);
  await OB.enqueue({ submissionId: 'a2', text: 'ripensato' });
  await OB.flush();
  assert.deepEqual(await OB.annulla('a2'), { tolta: true, tentata: true }, 'un tentativo c’è stato: va ritirata anche dal server');
  state.online = true;
  await OB.flush();
  assert.deepEqual(state.calls.map((p) => p.submissionId), ['a2']);
  assert.deepEqual(await OB.annulla('mai-vista'), { tolta: false, tentata: false });
});

test('#1400 annullata mentre parte: si aspetta il tentativo, e se è arrivata lo dice', async () => {
  const { OB, store } = setup();
  let sblocca;
  globalThis.SN_FEEDBACK.submit = () => new Promise((ok) => { sblocca = () => ok({ id: 'srv', failed: [] }); });
  await OB.enqueue({ submissionId: 'v1', text: 'in volo' });
  await OB.enqueue({ submissionId: 'v2', text: 'dopo' });
  const giro = OB.flush();
  while (!sblocca) await new Promise((ok) => setImmediate(ok));
  // v2 si annulla mentre il giro è su v1: non deve partire.
  assert.deepEqual(await OB.annulla('v2'), { tolta: true, tentata: false });
  const annullo = OB.annulla('v1');
  sblocca();
  assert.deepEqual(await annullo, { tolta: false, tentata: true });
  await giro;
  assert.equal(OB.size(), 0);
  assert.deepEqual(store.get('feedbackOutbox'), []);
});

test('#1742 un ritiro che il server non ha sentito si riprova finché risponde, anche dopo un riavvio', async () => {
  const { OB, state, store } = setup();
  state.online = true;
  const chiesti = [];
  let risponde = async () => { throw new Error('rete'); };
  globalThis.SN_FEEDBACK_INGRESSO = { ritira: async (id) => { chiesti.push(id); return risponde(); } };
  try {
    await OB.ritiraAppenaPuo('doc-1');
    await OB.ritiraAppenaPuo('doc-1');
    assert.equal(await OB.flush(), false);
    const [salvata] = store.get('feedbackOutbox');
    assert.equal(store.get('feedbackOutbox').length, 1);
    assert.equal(salvata.ritiro, 'doc-1');
    assert.equal(salvata.payload, undefined, 'una versione vecchia che rilegge la coda non trova niente da mandare');

    OB._reset();
    OB._setAuto(false);
    // Un invio dopo il ritiro parte lo stesso, e il ritiro non viaggia mai come una segnalazione.
    await OB.enqueue({ submissionId: 'nuova', text: 'ciao' });
    await OB.flush();
    assert.deepEqual(state.calls.map((p) => p.submissionId), ['nuova']);
    risponde = async () => ({ ok: false, reason: 'non_tuo' });
    assert.equal(await OB.flush(), true, 'ogni risposta chiude il ritiro');
    assert.deepEqual(chiesti, ['doc-1', 'doc-1', 'doc-1']);
    assert.deepEqual(store.get('feedbackOutbox'), []);
    risponde = async () => { throw Object.assign(new Error('x'), { rifiutato: true }); };
    await OB.ritiraAppenaPuo('doc-2');
    assert.equal(await OB.flush(), true, 'e un no definitivo pure');
  } finally { delete globalThis.SN_FEEDBACK_INGRESSO; }
});

// #1667 — chi preme «Invia» aspetta il primo tentativo della sua voce: «inviato» solo a consegna avvenuta.
test('#1667 il primo tentativo dice com’è andata: consegnato, in coda, rinuncia; e allo scadere dell’attesa in coda', async () => {
  const { OB, state } = setup();
  OB.init({ onGiveUp: () => true, backoffMin: 999999 });
  globalThis.SN_FEEDBACK.isEncryptionError = (e) => !!(e && e.cifratura === true);
  let lento = null;
  globalThis.SN_FEEDBACK.submit = async (p) => {
    state.calls.push(p.submissionId);
    if (p.submissionId === 'lento') await new Promise((r) => { lento = r; });
    if (p.submissionId === 'offline') throw new Error('fetch failed');
    if (p.submissionId === 'vuoto') throw erroreVuoto(true);
    return { id: 'srv_' + p.submissionId, failed: [] };
  };
  OB._setAuto(true);
  // I timer della coda non tengono vivo il processo (in Filo ci pensa Electron): qui lo tiene vivo la prova.
  const vivo = setInterval(() => {}, 1000);
  try {
    const ok = await OB.enqueue({ submissionId: 'ok', text: 'a' }, { attendiMs: 5000 });
    assert.deepEqual(await ok.tentativo, { esito: 'consegnato', id: 'srv_ok' });
    const off = await OB.enqueue({ submissionId: 'offline', text: 'b' }, { attendiMs: 5000 });
    assert.deepEqual(await off.tentativo, { esito: 'in_coda' });
    const vu = await OB.enqueue({ submissionId: 'vuoto', text: '' }, { attendiMs: 5000 });
    assert.equal((await vu.tentativo).esito, 'rinuncia');
    const le = await OB.enqueue({ submissionId: 'lento', text: 'c' }, { attendiMs: 30 });
    assert.deepEqual(await le.tentativo, { esito: 'in_coda' }, 'oltre l’attesa il riquadro non aspetta più');
    lento();
  } finally { OB._setAuto(false); clearInterval(vivo); }
  // Senza giri automatici nessun tentativo è in arrivo: non si aspetta niente.
  const fermo = await OB.enqueue({ submissionId: 'fermo', text: 'd' }, { attendiMs: 5000 });
  assert.deepEqual(await fermo.tentativo, { esito: 'in_coda' });
});

// #1681 — la rinuncia al primo tentativo la dice il riquadro che aspetta: la coda non la ripete nella cornice. Senza
// nessuno che aspetta (attesa scaduta, invio da un'altra strada) l'avviso della coda resta.
test('#1681 rinuncia con qualcuno che aspetta: niente secondo avviso; senza nessuno: avviso', async () => {
  const { OB } = setup();
  const avvisi = [];
  OB.init({ onGiveUp: (item) => { avvisi.push(item.id); return true; }, backoffMin: 999999 });
  globalThis.SN_FEEDBACK.isEncryptionError = (e) => !!(e && e.cifratura === true);
  globalThis.SN_FEEDBACK.submit = async () => { throw erroreVuoto(true); };
  OB._setAuto(true);
  const vivo = setInterval(() => {}, 1000);
  try {
    const atteso = await OB.enqueue({ submissionId: 'atteso', text: '' }, { attendiMs: 5000 });
    assert.equal((await atteso.tentativo).esito, 'rinuncia');
  } finally { OB._setAuto(false); clearInterval(vivo); }
  assert.deepEqual(avvisi, [], 'chi aspettava lo dice lui');
  assert.equal(OB.size(), 0, 'e la voce non resta in coda');
  await OB.enqueue({ submissionId: 'da-solo', text: '' });
  await OB.flush();
  assert.deepEqual(avvisi, ['da-solo']);
});

// #1403 — durante la rilettura L0 la voce è salvata ma non parte; rilasciata parte, ritirata esce senza partire, e
// un riavvio con la voce ancora trattenuta la spedisce (il segno non si salva).
test('#1403 voce trattenuta: salvata, ferma finché la si rilascia o ritira, e un riavvio la spedisce', async () => {
  const { OB, state, store } = setup();
  state.online = true;
  const r = await OB.enqueue({ submissionId: 't1', text: 'ciao' }, { trattieni: true, attendiMs: 5000 });
  assert.equal(r.trattenuta, true);
  assert.equal(r.tentativo, undefined, 'nessun tentativo da aspettare finché è trattenuta');
  assert.deepEqual((store.get('feedbackOutbox') || []).map((x) => x.id), ['t1'], 'salvata su disco');
  assert.ok(!('trattenuta' in store.get('feedbackOutbox')[0]), 'il segno non si salva');
  await OB.flush();
  assert.equal(state.calls.length, 0, 'trattenuta non parte');
  OB.rilascia('t1');
  await OB.flush();
  assert.equal(state.calls.length, 1, 'rilasciata parte');

  await OB.enqueue({ submissionId: 't2', text: 'password' }, { trattieni: true });
  assert.equal(await OB.ritira('t2'), true);
  assert.equal(OB.size(), 0);
  assert.deepEqual(store.get('feedbackOutbox'), []);
  assert.equal(await OB.ritira('t1'), false, 'una voce non trattenuta non si ritira');

  // Filo chiuso durante la rilettura: alla riapertura la voce si carica senza segno e parte.
  await OB.enqueue({ submissionId: 't3', text: 'chiuso a metà' }, { trattieni: true });
  OB._reset();
  OB._setAuto(false);
  OB.init({ backoffMin: 999999 });
  await OB.flush();
  assert.deepEqual(state.calls.map((p) => p.submissionId), ['t1', 't3']);
});
