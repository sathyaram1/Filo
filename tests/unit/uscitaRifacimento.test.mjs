// #2301.1 — un file rifatto («Riprova», «Ri-scarica») esce dallo stesso paese da cui era partito: dalla sessione della
// scheda finché il suo proxy vive, se no da una sessione del paese salvato sulla riga, che va su disco e torna dopo un
// riavvio. Mai la connessione vera al posto di un paese che non si può usare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const U = require('../../src/main/services/uscitaRifacimento.js');
const ProxyTab = require('../../src/main/services/proxyTab.js');
const DL = require('../../src/main/services/downloads.js');

function sessioneFinta() {
  return { proxy: null, async setProxy(c) { this.proxy = c; }, downloadURL() {} };
}
const create = new Map();
const crea = (nome) => { if (!create.has(nome)) create.set(nome, sessioneFinta()); return create.get(nome); };
const impostazioni = async () => ({ proxy: { datacenter: 'http://utente-{country}:segreto@proxy.esempio.test:8080' } });
const scelta = (o) => ProxyTab.sceltaUscita({ ...o, regole: async () => ({}), impostazioni });

const daFrancia = { url: 'https://sito.test/f.pdf', paese: { country: 'fr', tier: 'datacenter' }, scelta, crea };

test('scheda col proxy ancora viva sullo stesso paese: il file rifatto esce dalla sua sessione', async () => {
  const ses = sessioneFinta();
  ProxyTab.registraRete('proxy:t1', ses, { proxyRules: 'http://p.test:1', country: 'fr', tier: 'datacenter' });
  try {
    const u = await U.sessionePerRifare({ ...daFrancia, ses });
    assert.equal(u.ses, ses);
    assert.equal(ses.proxy, null, 'il proxy della scheda non si tocca');
    assert.deepEqual(u.paese, { country: 'fr', tier: 'datacenter' });
  } finally { ProxyTab.clearPartitionAuth('proxy:t1'); }
});

test('scheda passata a un altro paese: vince quello della riga, da una sessione sua coi cookie della scheda, che resta dov\'è', async () => {
  const ses = sessioneFinta();
  ProxyTab.registraRete('proxy:t2', ses, { proxyRules: 'http://p.test:1', country: 'de', tier: 'datacenter' });
  const copie = [];
  try {
    for (const chiusa of [false, true]) {
      if (chiusa) ProxyTab.clearPartitionAuth('proxy:t2');
      const u = await U.sessionePerRifare({ ...daFrancia, ses, copia: async (da, a) => { copie.push([da, a]); } });
      assert.notEqual(u.ses, ses);
      assert.deepEqual(u.paese, { country: 'fr', tier: 'datacenter' });
      assert.deepEqual(ProxyTab.credenzialiDellaSessione(u.ses), { username: 'utente-fr', password: 'segreto' });
      assert.deepEqual(copie.pop(), [ses, u.ses]);
      assert.equal(ses.proxy, null);
    }
    // Un'altra scheda con un altro accesso non finisce nella stessa sessione.
    const altra = sessioneFinta();
    ProxyTab.registraRete('proxy:t3', altra, { proxyRules: 'http://p.test:1', country: 'de', tier: 'datacenter' });
    const a = await U.sessionePerRifare({ ...daFrancia, ses, copia: async () => {} });
    const b = await U.sessionePerRifare({ ...daFrancia, ses: altra, copia: async () => {} });
    assert.notEqual(a.ses, b.ses);
  } finally { ProxyTab.clearPartitionAuth('proxy:t2'); ProxyTab.clearPartitionAuth('proxy:t3'); }
});

test('scheda chiusa con Filo acceso: la sua sessione, che ha ancora l\'accesso al sito, si riusa col paese della riga', async () => {
  const ses = sessioneFinta();
  ProxyTab.registraRete('proxy:t4', ses, { proxyRules: 'http://p.test:1', country: 'fr', tier: 'datacenter' });
  ProxyTab.clearPartitionAuth('proxy:t4');
  const chieste = [];
  try {
    const u = await U.sessionePerRifare({ ...daFrancia, ses, password: async (s) => { chieste.push([s, ProxyTab.credenzialiDellaSessione(s)]); } });
    assert.equal(u.ses, ses);
    assert.equal(ses.proxy.proxyRules, 'http://proxy.esempio.test:8080');
    // Senza una scheda nessuno risponde al fornitore che chiede la password: si dà prima, a credenziali già registrate.
    assert.deepEqual(chieste, [[ses, { username: 'utente-fr', password: 'segreto' }]]);
  } finally { ProxyTab.clearPartitionAuth('proxy:t4'); }
});

test('Filo riavviato: il paese salvato dà una sessione che esce da quel paese, non quella di prima', async () => {
  const diPrima = sessioneFinta();
  const u = await U.sessionePerRifare({ ses: diPrima, url: 'https://sito.test/f.pdf', paese: { country: 'fr', tier: 'datacenter' }, scelta, crea });
  assert.notEqual(u.ses, diPrima);
  assert.equal(u.ses, create.get('proxy:rifai-fr-datacenter'));
  assert.equal(u.ses.proxy.proxyRules, 'http://proxy.esempio.test:8080');
  assert.deepEqual(ProxyTab.credenzialiDellaSessione(u.ses), { username: 'utente-fr', password: 'segreto' });
  assert.deepEqual(ProxyTab.paeseDellaSessione(u.ses), { country: 'fr', tier: 'datacenter' });
  // Dall'incognito la sessione resta sua: un'altra partizione.
  const inc = await U.sessionePerRifare({ ses: null, url: 'https://sito.test/f.pdf', paese: { country: 'fr' }, scope: 'filo-incognito-3', scelta, crea: (n) => crea(n) });
  assert.equal(inc.ses, create.get('proxy:rifai-filo-incognito-3-fr-datacenter'));
});

test('un paese salvato che adesso non si può usare (fornitore tolto): rifiuto, mai la connessione vera', async () => {
  const ses = sessioneFinta();
  const senza = (o) => ProxyTab.sceltaUscita({ ...o, regole: async () => ({}), impostazioni: async () => ({}) });
  const u = await U.sessionePerRifare({ ses, url: 'https://sito.test/f.pdf', paese: { country: 'fr' }, scelta: senza, crea });
  assert.equal(u.rifiuto, true);
  assert.equal(u.ses, undefined);
});

test('nessun paese e nessuna regola: esce come prima, dalla sua sessione', async () => {
  const ses = sessioneFinta();
  const u = await U.sessionePerRifare({ ses, url: 'https://sito.test/f.pdf', paese: null, scelta, crea });
  assert.equal(u.ses, ses);
  assert.equal(u.paese, null);
});

test('una regola del sito vale anche senza paese salvato', async () => {
  const conRegola = (o) => ProxyTab.sceltaUscita({ ...o, regole: async () => ({ 'sito.test': { country: 'jp' } }), impostazioni });
  const u = await U.sessionePerRifare({ ses: sessioneFinta(), url: 'https://sito.test/f.pdf', scelta: conRegola, crea });
  assert.equal(u.ses, create.get('proxy:rifai-jp-datacenter'));
});

test('il paese della riga va su disco e torna dopo un riavvio: «Riprova» del video lo ripassa a chi rifà il salvataggio', () => {
  const viva = {
    id: 'paese-riavvio', filename: 'Dal proxy.mp4', url: 'https://video.esempio.test/guarda', state: 'interrupted',
    startedAt: '2026-12-01T10:00:00.000Z', endedAt: '2026-12-01T10:01:00.000Z', via: 'streaming',
    paese: { country: 'fr', tier: 'datacenter' }, _sessione: sessioneFinta(), _scope: '',
  };
  // Su disco va la forma pubblica; un riavvio la rilegge senza niente di vivo (né sessione né scheda).
  const suDisco = JSON.parse(JSON.stringify(DL._publicRecord(viva)));
  assert.deepEqual(suDisco.paese, { country: 'fr', tier: 'datacenter' });
  DL.importa([suDisco]);
  const chiamate = [];
  DL.quandoRiprovaStreaming((x) => chiamate.push(x));
  try {
    assert.equal(DL.riprova('paese-riavvio').ok, true);
    assert.equal(chiamate.length, 1);
    assert.equal(chiamate[0].sessione, null);
    assert.deepEqual(chiamate[0].paese, { country: 'fr', tier: 'datacenter' });
  } finally {
    DL.quandoRiprovaStreaming(null);
    DL._records.delete('paese-riavvio');
  }
});

test('la riga dei Download e chi sceglie da dove uscire accettano gli stessi paesi', () => {
  for (const paese of [{ country: 'FR' }, { country: ' de ', tier: 'residential' }, { country: 'fr', tier: 'x' }, { country: 'fra' }, { country: '' }, null, 'fr']) {
    DL.importa([{ id: 'paese-regola', filename: 'x.pdf', url: 'https://v.test/x', state: 'interrupted', startedAt: '2026-12-01T10:00:00.000Z', paese }]);
    try {
      assert.deepEqual(DL._records.get('paese-regola').paese || null, ProxyTab.paeseDi(paese), JSON.stringify(paese));
    } finally { DL._records.delete('paese-regola'); }
  }
  assert.deepEqual(ProxyTab.paeseDi({ country: 'FR' }), { country: 'fr', tier: 'datacenter' });
});

test('un paese scritto male nel file (o in un backup) non arriva a chi rifà', () => {
  DL.importa([{ id: 'paese-storto', filename: 'x.mp4', url: 'https://v.test/x', state: 'interrupted', startedAt: '2026-12-01T10:00:00.000Z', via: 'streaming', paese: { country: '../../etc', tier: 'x' } }]);
  try {
    assert.equal(DL._records.get('paese-storto').paese, undefined);
  } finally { DL._records.delete('paese-storto'); }
});
