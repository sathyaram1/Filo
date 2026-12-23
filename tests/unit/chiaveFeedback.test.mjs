// #1042: la chiave privata dei feedback nella Filo installata. Si carica una volta da file, sta solo cifrata col
// portachiavi di sistema, senza portachiavi si rifiuta; il vecchio campo di storage.json migra e se ne va, e resta
// fuori dalle letture e scritture delle pagine filo:// e dall'esportazione.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chiavi } from '../helpers/busteFinte.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const K = require(join(ROOT, 'src', 'main', 'services', 'chiaveFeedback.js'));
const W = require(join(ROOT, 'src', 'main', 'services', 'impostazioniPerOrigine.js'));
const X = require(join(ROOT, 'src', 'main', 'services', 'exportData.js'));

const { pub, priv } = chiavi();
const altra = chiavi();
const pem = `-----BEGIN PRIVATE KEY-----\n${priv.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;

// Il portachiavi finto cifra davvero (a rovescio), così si vede che sul «disco» il chiaro non c'è.
function deposito({ cifra = true } = {}) {
  const d = { disco: null, scritture: 0 };
  d.cifra = () => cifra;
  d.leggi = () => (d.disco == null ? null : Buffer.from(d.disco, 'base64').toString('utf8').split('').reverse().join(''));
  d.scrivi = (k) => { d.scritture++; d.disco = Buffer.from(k.split('').reverse().join(''), 'utf8').toString('base64'); };
  return d;
}
function storage(valore) {
  const s = { valore, tolte: 0 };
  s.leggi = async () => s.valore;
  s.togli = async () => { s.tolte++; s.valore = undefined; };
  return s;
}
const crea = (o = {}) => K.crea({ deposito: deposito(), storage: storage(undefined), env: {}, sviluppo: () => null, pubblica: () => pub, ...o });

test('la chiave si riconosce sola, in PEM o nella riga di un .env; il resto no', () => {
  assert.equal(K.chiaveDaTesto(priv), priv);
  assert.equal(K.chiaveDaTesto(`  ${priv}\n`), priv);
  assert.equal(K.chiaveDaTesto(pem), priv);
  assert.equal(K.chiaveDaTesto(`ALTRO=1\nFILO_FEEDBACK_PRIVKEY="${priv}"\nX=2\n`), priv);
  assert.equal(K.chiaveDaTesto(`export FILO_FEEDBACK_PRIVKEY=${priv}`), priv);
  for (const no of ['', '   ', 'ciao', pub, 'QUJD', '<script>alert(1)</script>', '😀'.repeat(50), null, undefined]) {
    assert.equal(K.chiaveDaTesto(no), null, String(no));
  }
  assert.equal(K.pubblicaDi(priv), pub);
});

test('caricata da file, la chiave sta nel deposito cifrato e da lì apre i feedback; lo stato non la porta mai', async () => {
  const dep = deposito();
  const k = crea({ deposito: dep });
  assert.deepEqual(await k.stato(), { presente: false, fonte: null, salvabile: true, motivo: '' });
  assert.equal(await k.getPrivateKey(), null);

  assert.deepEqual(k.carica(pem), { ok: true, fonte: 'file' });
  assert.equal(dep.scritture, 1);
  assert.equal(String(dep.disco).includes(priv), false, 'sul disco non c\'è il chiaro');
  assert.equal(await k.getPrivateKey(), priv);
  const st = await k.stato();
  assert.deepEqual(st, { presente: true, fonte: 'file', salvabile: true, motivo: '' });
  assert.equal(JSON.stringify(st).includes(priv.slice(20, 60)), false);

  // Un avvio nuovo la ritrova dal deposito.
  assert.equal(await crea({ deposito: dep }).getPrivateKey(), priv);
});

test('senza portachiavi di sistema si rifiuta con un perché, e niente finisce sul disco', async () => {
  const dep = deposito({ cifra: false });
  const k = crea({ deposito: dep });
  const r = k.carica(priv);
  assert.equal(r.ok, false);
  assert.match(r.error, /portachiavi/);
  assert.equal(dep.scritture, 0);
  const st = await k.stato();
  assert.equal(st.salvabile, false);
  assert.match(st.motivo, /portachiavi/);
  // Il passo da fare si dice solo dove c'è: su Linux un servizio dei segreti; su Windows e Mac il perché e basta.
  const linux = crea({ deposito: deposito({ cifra: false }), platform: 'linux' });
  assert.match(linux.carica(priv).error, /GNOME Keyring o KWallet/);
  for (const platform of ['win32', 'darwin']) {
    const altro = crea({ deposito: deposito({ cifra: false }), platform });
    assert.equal(altro.carica(priv).error, K.ERRORI.portachiavi, platform);
    assert.equal((await altro.stato()).motivo, K.ERRORI.portachiavi, platform);
  }
});

test('un file sbagliato si rifiuta col motivo: vuoto, non una chiave, la chiave di un altro', () => {
  const dep = deposito();
  const k = crea({ deposito: dep });
  assert.match(k.carica('').error, /vuoto/);
  assert.match(k.carica('una lista della spesa').error, /non c’è una chiave/);
  assert.match(k.carica(altra.priv).error, /un’altra chiave/);
  assert.equal(dep.scritture, 0);
});

test('ambiente e .env dello sviluppo restano, e vincono sul file: il carico lo dice', async () => {
  const dep = deposito();
  const k = crea({ deposito: dep, env: { FILO_FEEDBACK_PRIVKEY: ` ${altra.priv} ` } });
  assert.equal(await k.getPrivateKey(), altra.priv);
  assert.equal((await k.stato()).fonte, 'ambiente');
  assert.deepEqual(k.carica(priv), { ok: true, fonte: 'ambiente' });
  const dev = crea({ sviluppo: () => altra.priv });
  assert.equal(await dev.getPrivateKey(), altra.priv);
  assert.equal((await dev.stato()).fonte, 'sviluppo');
});

test('il vecchio campo di storage.json passa nel deposito cifrato e se ne va; senza portachiavi se ne va lo stesso', async () => {
  const dep = deposito();
  const sto = storage(priv);
  const k = crea({ deposito: dep, storage: sto });
  assert.equal(await k.getPrivateKey(), priv);
  assert.equal(sto.valore, undefined);
  assert.equal(sto.tolte, 1);
  assert.equal(dep.scritture, 1);

  const senza = storage(priv);
  const k2 = crea({ deposito: deposito({ cifra: false }), storage: senza });
  assert.equal(await k2.getPrivateKey(), null, 'non si legge più dal chiaro');
  assert.equal(senza.valore, undefined);

  // Una volta per avvio, e nessun campo da togliere quando non c'è.
  const vuoto = storage(undefined);
  const k3 = crea({ storage: vuoto });
  await k3.getPrivateKey(); await k3.stato();
  assert.equal(vuoto.tolte, 0);
});

test('le pagine filo:// non leggono né scrivono il campo, nemmeno con una lettura di tutto', () => {
  const filo = 'filo://manage/manage.html';
  require(join(ROOT, 'src', 'shared', 'constants.js'));
  const C = globalThis.SN_CONST;
  assert.deepEqual(C.CHIAVI_STORAGE_SOLO_MAIN, ['feedbackPrivateKey']);
  assert.deepEqual(W.chiaviStoragePerOrigine('feedbackPrivateKey', filo), []);
  assert.deepEqual(W.chiaviStoragePerOrigine(['settings', 'feedbackPrivateKey'], filo), ['settings']);
  assert.deepEqual(W.chiaviStoragePerOrigine({ feedbackPrivateKey: null, settings: {} }, filo), { settings: {} });
  assert.equal(W.chiaviStoragePerOrigine(null, filo), null);
  assert.deepEqual(W.senzaChiaviSoloMain({ settings: { a: 1 }, feedbackPrivateKey: priv }), { settings: { a: 1 } });
  assert.equal(W.scritturaStorageAmmessa(['feedbackPrivateKey'], filo), false);
  assert.equal(W.scritturaStorageAmmessa('feedbackPrivateKey', filo), false);
  assert.equal(W.scritturaStorageAmmessa(['settings'], filo), true);
  assert.equal(W.scritturaStorageAmmessa(['feedbackPrivateKey'], 'https://sito.example/'), false);
});

test('l’esportazione non porta il campo nemmeno con le chiavi, e un backup vecchio non lo rimette', () => {
  for (const conChiavi of [false, true]) {
    const zip = X.buildExportZip({ settings: {}, savedPages: [], feedbackPrivateKey: priv }, { chiavi: conChiavi });
    const letto = X.readExportZip(zip);
    assert.equal('feedbackPrivateKey' in letto.data, false, `chiavi: ${conChiavi}`);
    assert.equal(JSON.stringify(letto.data).includes(priv.slice(30, 90)), false, `chiavi: ${conChiavi}`);
  }
  assert.equal(X.regolaImport('feedbackPrivateKey'), 'stato');
  const { merged } = X.mergeImportedData({ settings: {} }, { feedbackPrivateKey: priv });
  assert.equal('feedbackPrivateKey' in merged, false);
});
