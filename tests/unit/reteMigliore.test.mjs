// Il cambio automatico della rete (#4309) con letture finte e il tempo finto: la regia vera (services/reteMigliore.js) su
// un computer inventato, che dice come vanno le sue reti e conta i collegamenti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/reteMigliore.js');
const R = globalThis.SN_RETE_MIGLIORE;
const { creaRegia } = require('../../src/main/services/reteMigliore.js');

const BUONA = { router: 5, internet: 20 };
const LENTA = { router: 5, internet: 900 };
const MORTA = { router: null, internet: null };
const LINEA = { router: 5, internet: null };

const voce = (nome, segnale, o = {}) => ({ nome, mostrato: nome, segnale, sicurezza: 'personale', icona: 'altro', gruppo: 'primi', ...o });

// `reti`: nome → come va adesso. `vista`: l'elenco delle reti, com'è in retiWifi.js.
function computer({ attuale = 'Casa', reti, vista, mic = false, scarico = false, cfg = {}, escluse = {}, consumo = [], senzaPassword = [], routerDi = {}, cavo = false }) {
  const c = { attuale, reti, vista, mic, scarico, cavo, cfg: R.normalizza(cfg), escluse, portale: false, cambi: [], ora: Date.parse('2027-01-04T10:00:00'), salvato: null, notizie: [], sonde: 0, presente: true };
  const adesso = () => (Object.hasOwn(c.reti, c.attuale) ? c.reti[c.attuale] : MORTA);
  const dopo = (ms) => ({ ok: ms !== null, ms });
  c.pc = {
    ora: () => c.ora,
    presente: () => c.presente,
    rete: () => (c.cavo ? { tipo: 'cavo', nome: null } : c.attuale ? { tipo: 'wifi', nome: c.attuale } : { online: false }),
    schede: () => ({ firma: c.attuale, vpn: false }),
    router: async () => { c.sonde += 1; return dopo(adesso().router); },
    trovaRouter: async () => ({ ip: '192.168.1.1', fisico: routerDi[c.attuale] || c.attuale, ...(c.reti[c.attuale] || {}).gateway }),
    internet: async (n) => { c.sonde += n; return Array.from({ length: n }, () => dopo(adesso().internet)); },
    nomi: async () => adesso().nomi !== false,
    traffico: async () => adesso().traffico ?? 0,
    microfono: async () => c.mic,
    scaricoDaCapo: () => c.scarico,
    elenco: async () => c.vista.map((v) => ({ ...v, attiva: v.nome === c.attuale })),
    profili: async () => ({ consumo, protette: Object.keys(c.reti).filter((n) => !senzaPassword.includes(n)) }),
    portale: async () => c.portale,
    collega: async (nome) => { c.cambi.push(nome); if (c.reti[nome] && c.reti[nome].rifiuta) return { ok: false }; c.attuale = nome; return { ok: true }; },
    impostazioni: async () => ({ cfg: c.cfg, escluse: c.escluse }),
    carica: async () => c.salvato,
    salva: async (d) => { c.salvato = JSON.parse(JSON.stringify(d)); },
    cambiato: (q) => c.notizie.push(q),
  };
  c.regia = creaRegia(c.pc);
  c.passa = async (s) => { for (let i = 0; i < s; i++) { await c.regia.passo(); c.ora += 1000; } };
  return c;
}
const casa = (o) => computer({ reti: { Casa: BUONA, Ufficio: BUONA }, vista: [voce('Casa', 60), voce('Ufficio', 80)], ...o });

test('una rete lenta per 20 secondi non fa cambiare, per 40 con una migliore fa cambiare una volta', async () => {
  const c = casa();
  await c.passa(60);
  c.reti.Casa = LENTA;
  await c.passa(20);
  c.reti.Casa = BUONA;
  await c.passa(67);
  assert.deepEqual(c.cambi, []);
  c.reti.Casa = LENTA;
  await c.passa(41);
  assert.deepEqual(c.cambi, ['Ufficio']);
  await c.passa(600);
  assert.deepEqual(c.cambi, ['Ufficio'], 'la nuova va bene: ci resta');
  assert.match(c.regia.perLaHome('Ufficio').torna.perche, /Casa era lenta da \d+ secondi/);
});

test('la nuova va peggio: torna indietro una volta e non rimbalza', async () => {
  const c = casa({ reti: { Casa: LENTA, Ufficio: { router: 5, internet: 2500 } } });
  while (c.cambi.length < 2) await c.passa(1);
  // Il ritorno entro la prova non è una seconda notizia.
  assert.equal(c.regia.taciSimbolo(), true);
  await c.passa(600);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
  assert.equal(c.attuale, 'Casa');
  assert.match(c.regia.comeVa('Ufficio').cambi[0].testo, /andava peggio, sono tornato indietro/);
});

test('una conosciuta che non si collega, o che chiede una pagina d\'accesso, conta come peggio', async () => {
  const c = casa({ reti: { Casa: LENTA, Ufficio: { ...BUONA, rifiuta: true } } });
  await c.passa(120);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
  const p = casa({ reti: { Casa: LENTA, Ufficio: BUONA } });
  p.portale = true;
  await p.passa(120);
  assert.deepEqual(p.cambi, ['Ufficio', 'Casa']);
});

test('col microfono in uso una rete lenta resta; se per 6 secondi tace tutto si cambia subito', async () => {
  const c = casa({ mic: true });
  await c.passa(70);
  c.reti.Casa = LENTA;
  await c.passa(180);
  assert.deepEqual(c.cambi, []);
  assert.match(c.regia.perLaHome('Casa').frase, /Non cambio mentre usi il microfono/);
  c.reti.Casa = MORTA;
  const prima = c.ora;
  while (!c.cambi.length && c.ora - prima < 30_000) await c.passa(1);
  assert.deepEqual(c.cambi, ['Ufficio']);
  assert.ok(c.ora - prima >= 6000 && c.ora - prima <= 13_000, `dopo ${(c.ora - prima) / 1000} s`);
});

test('in chiamata i dati che arrivano dicono che la rete risponde, anche se le sonde tacciono', async () => {
  const c = casa({ mic: true });
  await c.passa(70);
  c.reti.Casa = { ...MORTA, traffico: 30_000 };
  await c.passa(120);
  assert.deepEqual(c.cambi, []);
});

test('router vivo e Internet morto: non l\'altra banda dello stesso router; router muto: sì', async () => {
  const vista = [voce('Casa', 60), voce('Casa 5GHz', 85), voce('Vicino', 55)];
  const reti = { Casa: LINEA, 'Casa 5GHz': BUONA, Vicino: BUONA };
  const c = computer({ reti, vista });
  await c.passa(90);
  assert.deepEqual(c.cambi, ['Vicino']);
  const solo = computer({ reti, vista: vista.slice(0, 2) });
  await solo.passa(90);
  assert.deepEqual(solo.cambi, []);
  assert.match(solo.regia.perLaHome('Casa').frase, /è ferma la linea/);
  const muto = computer({ reti: { ...reti, Casa: MORTA }, vista: vista.slice(0, 2) });
  await muto.passa(90);
  assert.deepEqual(muto.cambi, ['Casa 5GHz']);
});

test('mai verso un hotspot, una rete a consumo, aperta, esclusa o nuova', async () => {
  const vista = [voce('Casa', 20), voce('iPhone di Ada', 90, { icona: 'hotspot' }), voce('Bar', 90, { sicurezza: 'aperta' }), voce('Sim', 90), voce('Mai', 90), voce('Nuova', 95, { nuova: true })];
  const c = computer({ reti: Object.fromEntries(vista.map((v) => [v.nome, v.nome === 'Casa' ? MORTA : BUONA])), vista, consumo: ['Sim'], escluse: { Mai: 'Mai' } });
  await c.passa(300);
  assert.deepEqual(c.cambi, []);
});

test('una rete salvata senza password non si prende nemmeno quando qualcuno ne trasmette il nome con una password', async () => {
  const c = computer({ reti: { Casa: MORTA, Bar: BUONA, Ufficio: BUONA }, vista: [voce('Casa', 20), voce('Bar', 95), voce('Ufficio', 60)], senzaPassword: ['Bar'] });
  await c.passa(300);
  assert.deepEqual(c.cambi, ['Ufficio'], 'passa all\'altra, che è protetta davvero');
  const sola = computer({ reti: { Casa: MORTA, Bar: BUONA }, vista: [voce('Casa', 20), voce('Bar', 95)], senzaPassword: ['Bar'] });
  await sola.passa(300);
  assert.deepEqual(sola.cambi, []);
});

test('un telefono scoperto dopo il cambio si lascia subito',async () => {
  const c = casa({ reti: { Casa: LENTA, Ufficio: { ...BUONA, gateway: { ip: '172.20.10.1' } } } });
  await c.passa(600);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
});

test('una rete scelta a mano resta finché risponde, anche dopo un riavvio; quella lasciata a mano non torna da sola', async () => {
  const c = casa();
  await c.passa(30);
  await c.regia.sceltaAMano('Ufficio', 'Casa');
  c.attuale = 'Ufficio';
  c.reti.Ufficio = LENTA;
  await c.passa(200);
  assert.deepEqual(c.cambi, []);
  await c.regia.salvaAdesso();
  const d = casa({ attuale: 'Ufficio', reti: { Casa: BUONA, Ufficio: LENTA, Studio: BUONA } });
  d.salvato = c.salvato;
  d.ora = c.ora;
  await d.passa(200);
  assert.deepEqual(d.cambi, []);
  d.reti.Ufficio = MORTA;
  await d.passa(90);
  assert.deepEqual(d.cambi, [], 'Casa l\'ha appena lasciata l\'utente');
  d.vista.push(voce('Studio', 70));
  d.reti.Studio = BUONA;
  await d.passa(150);
  assert.deepEqual(d.cambi, ['Studio']);
});

test('un download che ricomincerebbe da zero tiene la rete; senza, si cambia', async () => {
  const c = casa({ scarico: true, reti: { Casa: LENTA, Ufficio: BUONA } });
  await c.passa(120);
  assert.deepEqual(c.cambi, []);
  c.scarico = false;
  await c.passa(20);
  assert.deepEqual(c.cambi, ['Ufficio']);
});

test('una rete rallentata da chi la sta riempiendo non fa cambiare', async () => {
  const c = casa({ reti: { Casa: { ...LENTA, traffico: 5_000_000 }, Ufficio: BUONA } });
  await c.passa(180);
  assert.deepEqual(c.cambi, []);
});

test('spento, col cavo o con l\'utente via non fa niente, e a riposo misura poco', async () => {
  const spento = casa({ cfg: { attivo: false }, reti: { Casa: LENTA, Ufficio: BUONA } });
  await spento.passa(120);
  const cavo = casa({ cavo: true, reti: { Casa: MORTA, Ufficio: BUONA } });
  await cavo.passa(120);
  const via = casa({ reti: { Casa: MORTA, Ufficio: BUONA } });
  via.presente = false;
  await via.passa(120);
  assert.deepEqual([spento.cambi, cavo.cambi, via.cambi], [[], [], []]);
  assert.equal(via.sonde, 0);
  const calmo = casa();
  await calmo.passa(3600);
  // 400 byte a sonda: meno di 250 KB in un'ora.
  assert.ok(calmo.sonde * 400 < 250_000, `${calmo.sonde} sonde in un'ora`);
});

test('una rete che va e viene fa cambiare, un inciampo ogni tanto no', async () => {
  for (const [giu, su] of [[22, 8], [28, 10], [14, 16]]) {
    const c = casa();
    await c.passa(60);
    for (let i = 0; i < 20 && !c.cambi.length; i += 1) { c.reti.Casa = MORTA; await c.passa(giu); c.reti.Casa = BUONA; await c.passa(su); }
    assert.deepEqual(c.cambi, ['Ufficio'], `${giu} secondi ferma, ${su} buona`);
    assert.match(c.regia.perLaHome('Ufficio').torna.perche, /andava e veniva|non rispondeva/);
  }
  const c = casa();
  await c.passa(60);
  for (let i = 0; i < 20; i += 1) { c.reti.Casa = MORTA; await c.passa(6); c.reti.Casa = BUONA; await c.passa(54); }
  assert.deepEqual(c.cambi, []);
});

test('in chiamata, da una rete morta a una lentissima: non torna su quella morta', async () => {
  const c = casa({ mic: true });
  await c.passa(600);
  c.reti = { Casa: MORTA, Ufficio: LENTA };
  await c.passa(120);
  assert.deepEqual(c.cambi, ['Ufficio']);
});

test('il segnale troppo debole basta, anche dove lo dice solo l\'elenco delle reti', async () => {
  const c = computer({ reti: { Casa: BUONA, Garage: BUONA }, vista: [voce('Casa', 12), voce('Garage', 85)] });
  await c.passa(300);
  assert.deepEqual(c.cambi, ['Garage']);
});

test('quando il router non trova i siti si passa a un\'altra rete; dove non si sono mai trovati non se ne sa niente', async () => {
  const c = casa();
  await c.passa(60);
  c.reti.Casa = { ...BUONA, nomi: false };
  await c.passa(25);
  assert.match(c.regia.perLaHome('Casa').frase, /I siti non si aprono/);
  await c.passa(40);
  assert.deepEqual(c.cambi, ['Ufficio']);
  const mai = casa({ reti: { Casa: { ...BUONA, nomi: false }, Ufficio: BUONA } });
  await mai.passa(300);
  assert.deepEqual(mai.cambi, []);
});

test('una linea lenta lo resta anche mentre la si usa, e fra le altre conta la velocità già vista', async () => {
  const c = casa({ reti: { Casa: { ...LENTA, traffico: 150_000 }, Ufficio: BUONA } });
  await c.passa(120);
  assert.deepEqual(c.cambi, ['Ufficio']);
  const v = computer({ reti: { Casa: LENTA, Piano: BUONA, Salotto: BUONA }, vista: [voce('Casa', 50), voce('Piano', 75), voce('Salotto', 70)] });
  const sto = R.vuoto();
  for (const [n, vel] of [['Casa', 1_000_000], ['Piano', 250_000], ['Salotto', 10_000_000]]) R.registraVelocita(sto, n, vel, v.ora - 86_400_000);
  v.salvato = { sto };
  await v.passa(120);
  assert.deepEqual(v.cambi, ['Salotto']);
});

test('i nomi delle reti sono solo nomi, e la durata di un guasto si dice in minuti', async () => {
  const c = computer({ attuale: 'constructor', mic: true, reti: { constructor: LENTA, toString: MORTA, Ufficio: BUONA }, vista: [voce('constructor', 60), voce('toString', 20), voce('Ufficio', 80)] });
  await c.passa(2400);
  c.mic = false;
  await c.passa(40);
  assert.deepEqual(c.cambi, ['Ufficio']);
  assert.match(c.regia.perLaHome('Ufficio').torna.perche, /^Constructor era lenta da 4\d minuti$/);
});

test('se la rete cade e il sistema ne prende un\'altra, non conta come scelta dall\'utente', async () => {
  const c = computer({ reti: { Casa: BUONA, Bar: LENTA, Ufficio: BUONA }, vista: [voce('Casa', 60), voce('Bar', 50), voce('Ufficio', 80)] });
  await c.passa(60);
  c.attuale = null;
  await c.passa(12);
  c.attuale = 'Bar';
  await c.passa(90);
  assert.deepEqual(c.cambi, ['Ufficio']);
});

test('il router di un telefono si riconosce dall\'indirizzo inventato, e ci si torna via una volta sola anche a storico spento', async () => {
  const telefono = { ...BUONA, gateway: { ip: '10.45.3.1', fisico: '7a:11:22:33:44:55' } };
  const c = casa({ cfg: { storico: false }, reti: { Casa: LENTA, Ufficio: telefono } });
  await c.passa(3600);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
  assert.deepEqual(c.salvato.sto.cambi, [], 'i cambi non si salvano');
  assert.deepEqual(Object.values(c.salvato.sto.reti).map((r) => [r.ore, r.cadute]), [[{}, []], [{}, []]], 'e nemmeno le misure');
  assert.equal(c.regia.perLaChat([]).cambi.length, 1, 'ma il perché si può chiedere');
});

test('le letture vere: ciò che Windows, macOS e Linux scrivono davvero', () => {
  const S = require('../../src/main/services/reteSonde.js');
  const riga = (...r) => r.join('\r\n');
  assert.equal(S.daRoutePrint(riga('IPv4 Tabella route', '===', 'Route attive:', '     Indirizzo rete             Mask          Gateway     Interfaccia Metrica',
    '          0.0.0.0          0.0.0.0      192.168.1.1     192.168.1.57     35', '          0.0.0.0          0.0.0.0         10.8.0.1         10.8.0.2    281', '')), '192.168.1.1');
  assert.equal(S.fisicoDa(riga('', 'Interfaccia: 192.168.1.57 --- 0x9', '  Indirizzo Internet    Indirizzo fisico      Tipo', '  192.168.1.1           3c-37-12-ab-cd-ef     dinamico'), '192.168.1.1'), '3c:37:12:ab:cd:ef');
  assert.equal(S.daNetstat(riga('Statistiche interfaccia', '', '                           Ricevuti              Inviati', '', 'Byte                    1843927465       183746552', 'Pacchetti unicast          2033445         1029384')), 1843927465);
  assert.equal(S.daRouteMac('   route to: default\ndestination: default\n    gateway: 192.168.1.254\n  interface: en0\n'), '192.168.1.254');
  assert.equal(S.fisicoDa('? (192.168.1.254) at 0:1f:5b:3:aa:b on en0 ifscope [ethernet]\n', '192.168.1.254'), '00:1f:5b:03:aa:0b');
  assert.equal(S.daNetstatMac('Name  Mtu   Network       Address            Ipkts Ierrs     Ibytes    Opkts Oerrs     Obytes  Coll\nlo0   16384 <Link#1>                        9     0        900        9     0        900     0\nen0   1500  <Link#6>    a0:b1:c2:d3:e4:f5  80211     0   98765432    40123     0    7654321     0\nen0   1500  192.168.1     192.168.1.20       80211     -   98765432    40123     -    7654321     -\n'), 98765432);
  assert.equal(S.daRouteLinux('Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\nwlp2s0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0\n'), '192.168.1.1');
  assert.equal(S.segnaleLinux('Inter-| sta-|   Quality        |   Discarded packets\n face | tus | link level noise |  nwid  crypt   frag\nwlp2s0: 0000   35.  -75.  -256        0      0      0\n'), 50);

  // Il registro di chi usa il microfono: uno aperto adesso, uno chiuso di colpo, uno finito bene, uno mai partito.
  const M = 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
  const uso = (chi, inizio, fine) => [`${M}\\${chi}`, `    LastUsedTimeStart    REG_QWORD    ${inizio}`, `    LastUsedTimeStop    REG_QWORD    ${fine}`, ''];
  const registro = riga('', M, '    Value    REG_SZ    Allow', '', ...uso('Microsoft.WindowsSoundRecorder_8wekyb3d8bbwe', '0x1db5b2c1a2b3c4d', '0x1db5b2c5a2b3c4d'),
    `${M}\\NonPackaged`, '    Value    REG_SZ    Allow', '', ...uso('NonPackaged\\C:#Program Files#Zoom#bin#Zoom.exe', '0x1db5b2c1a2b3c4d', '0x0'),
    ...uso('NonPackaged\\C:#Giochi#vecchio.exe', '0x1db5b2c1a2b3c4d', '0x1db5b2c5a2b3c4d'), ...uso('NonPackaged\\C:#Mai#mai.exe', '0x0', '0x0'));
  assert.deepEqual(S.inAscolto(registro), ['C:#Program Files#Zoom#bin#Zoom.exe']);
  const processi = (...nomi) => riga(...nomi.map((n, i) => `"${n}","${1000 + i}","Console","1","120.000 K"`));
  assert.equal(S.ascolta(S.inAscolto(registro), processi('explorer.exe', 'Zoom.exe')), true);
  assert.equal(S.ascolta(S.inAscolto(registro), processi('explorer.exe')), false, 'chiuso di colpo: non è una chiamata');

  // I profili salvati: quali sono a consumo, e quali si collegano solo con una protezione vera.
  const C = require('../../src/main/services/comandiSistema.js');
  const profili = (testo, dove) => require('../../src/main/services/wifiSistema.js').interpretaProfili(C.leggiUscita(testo), dove);
  assert.deepEqual(profili(riga('FILO:protezione=WPA2PSK:Casa: 2', 'FILO:protezione=WPA3SAE:Studio', 'FILO:protezione=open:Bar', 'FILO:protezione=OWE:Treno', 'FILO:protezione=:Illeggibile',
    'FILO:protezione=WPA2PSK:Doppia', 'FILO:protezione=open:Doppia', 'FILO:consumo=Chiavetta', 'FILO:letto=1', ''), 'win32'), { consumo: ['Chiavetta'], protette: ['Casa: 2', 'Studio'] });
  const nm = (n, consumo, chiave, nome) => `| ${consumo}:${chiave}:802-11-wireless:0a1b2c3d-0000-4000-8000-00000000000${n}:${nome}`;
  assert.deepEqual(profili(['FILO:blocco=reti', nm(1, 'yes', 'wpa-psk', 'Sim\\: mia'), nm(2, 'unknown', 'sae', 'Casa'), nm(3, 'unknown', '', 'Bar'), nm(4, 'unknown', 'none', 'Vecchia'), nm(5, 'unknown', 'owe', 'Treno'), 'FILO:letto=1', ''].join('\n'), 'linux'),
    { consumo: ['Sim: mia'], protette: ['Sim: mia', 'Casa'] });
  assert.equal(profili('FILO:errore=non-detto\n', 'darwin'), null, 'non detto non vuol dire nessuna');
  // Il permesso della posizione, che decide se Filo può guardare le reti da solo.
  assert.equal(S.permessa(riga('', 'HKEY_CURRENT_USER\\Software\\…\\location', '    Value    REG_SZ    Allow', '')), true);
  assert.equal(S.permessa(riga('', 'HKEY_CURRENT_USER\\Software\\…\\location', '    Value    REG_SZ    Deny', '')), false);
});

test('lo storico dice quale rete è instabile e quale va peggio del solito, e si cancella', async () => {
  const c = casa();
  await c.passa(3600 * 2);
  assert.equal(c.regia.perLaHome('Casa').frase, '');
  c.reti.Casa = { router: 5, internet: 300 };
  await c.passa(3500);
  const h = c.regia.perLaHome('Casa');
  assert.equal(h.frase, 'Oggi più lenta del solito');
  assert.match(h.hover, /Di solito risponde in 20 ms.*adesso in 300 ms/);
  assert.equal(c.regia.comeVa('Studio').mai, true);
  const tolto = c.regia.cancella('Casa');
  assert.equal(c.regia.comeVa('Casa').mai, true);
  c.regia.rimetti(tolto);
  assert.equal(c.regia.comeVa('Casa').mai, false);
});
