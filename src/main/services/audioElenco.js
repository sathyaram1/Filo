// L'elenco dell'app Volume e della chat (#2406): uscite, microfoni e chi suona, dai dati letti (audioSistema.js,
// audioSchede.js). Logica pura: non legge il sistema e non lo comanda. Prove: tests/unit/audioElenco.test.mjs.
'use strict';

const { piega, scegliNome, CONTORNO } = require('./nomiDetti');
const { SUONI_DI_SISTEMA } = require('./audioSistema');

const NOME_SUONI = 'Suoni di sistema';
const VIVAVOCE = /hands-?free|vivavoce|\bhfp\b|\bhsp\b/i;

const cifre = (v) => String(v || '').toLowerCase().replace(/[^0-9a-f]/g, '');

// Il Bluetooth ha qui il nome e l'icona che ha nella sua app; gli altri il nome breve, o quello intero se due sono uguali.
function dispositivi(lista, vicini) {
  const noti = new Map((vicini || []).map((v) => [cifre(v.indirizzo), v]));
  const righe = (lista || []).map((d) => {
    const bt = d.bluetooth ? (d.indirizzo && noti.get(cifre(d.indirizzo))) || (vicini || []).find((v) => v.nome && d.nome.includes(v.nome)) : null;
    const vivavoce = !!d.bluetooth && (d.vivavoce === true || VIVAVOCE.test(d.nome));
    const breve = bt ? bt.mostrato || bt.nome : d.breve || d.nome;
    return {
      id: d.id, nome: vivavoce ? `${breve} (vivavoce)` : breve, completo: d.nome || breve, attuale: d.attuale === true,
      icona: (bt && bt.icona && bt.icona !== 'altro' ? bt.icona : d.icona) || (d.bluetooth ? 'cuffie' : 'casse'), vivavoce, bluetooth: !!d.bluetooth,
    };
  });
  const quanti = (n) => righe.filter((r) => piega(r.nome) === piega(n)).length;
  const doppi = righe.filter((r) => quanti(r.nome) > 1);
  for (const r of doppi) r.nome = r.completo;
  return unici(righe);
}

// Due righe con lo stesso nome non si distinguono né a occhio né a parole.
function unici(righe, campo = 'nome') {
  const visti = new Map();
  for (const r of righe) {
    const k = piega(r[campo]) || r[campo];
    const n = (visti.get(k) || 0) + 1;
    visti.set(k, n);
    if (n > 1) r[campo] = `${r[campo]} (${n})`;
  }
  return righe;
}

// Il nome che di una riga possono leggere il modello e il registro: una scheda ne ha uno suo (audioSchede.js).
const alModello = (x) => x.alModello || x.nome;

const maiuscola = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

function programmi(sessioni, { propri = new Set(), porta = false } = {}) {
  const gruppi = new Map();
  for (const s of sessioni || []) {
    if (propri.has(s.pid)) continue;
    if (!gruppi.has(s.id)) gruppi.set(s.id, []);
    gruppi.get(s.id).push(s);
  }
  return [...gruppi].map(([id, suoi]) => {
    const s = suoi.find((x) => x.attivo) || suoi[0];
    const sistema = id === SUONI_DI_SISTEMA;
    return {
      id, tipo: 'programma', nome: sistema ? NOME_SUONI : (suoi.find((x) => x.nome) || {}).nome || maiuscola(id),
      volume: s.volume, muto: suoi.every((x) => x.muto), attivo: suoi.some((x) => x.attivo), regolabile: s.volume != null,
      uscita: s.uscita || null, fissata: !!s.fissata, portabile: porta && !sistema, flussi: suoi.flatMap((x) => x.flussi || []),
    };
  });
}

// `arrivi`: chi è comparso prima resta sopra, da una lettura all'altra; chi se ne va perde il posto.
function costruisci({ lettura = {}, schede = [], propri, vicini = [], arrivi = new Map() } = {}) {
  const righe = unici([...programmi(lettura.sessioni, { propri, porta: lettura.porta === true }),
    ...schede.map((s) => ({ tipo: 'scheda', fissata: !!s.uscita, ...s }))]);
  for (const r of righe) r.alModello = alModello(r);
  unici(righe, 'alModello');
  for (const id of [...arrivi.keys()]) if (!righe.some((r) => r.id === id)) arrivi.delete(id);
  let ultimo = Math.max(0, ...arrivi.values());
  for (const r of righe) if (!arrivi.has(r.id)) arrivi.set(r.id, ultimo += 1);
  righe.sort((a, b) => (Number(b.attivo) - Number(a.attivo)) || (arrivi.get(a.id) - arrivi.get(b.id)));
  return { uscite: dispositivi(lettura.uscite, vicini), ingressi: dispositivi(lettura.ingressi, vicini), programmi: righe };
}

// Il volume e il muto che lascia una richiesta su un suono solo; `undefined`: non si tocca.
function nuovoVolume({ volume, muto }, q) {
  const livello = q.livello ?? (q.passo && volume != null ? Math.max(0, Math.min(100, volume + q.passo)) : undefined);
  const alza = q.livello != null || q.passo > 0;
  return { livello, muto: q.muto ?? (muto && alza && livello > 0 ? false : undefined) };
}

// «Le cuffie», «il monitor»: il tipo, quando nessun nome lo dice. Vale per uscite e microfoni.
const TIPI = [
  [/^(cuffi[ae]|cuffiette|auricolar[ei]|headphones?|headset)$/, ['cuffie', 'inEar']],
  [/^(cass[ae]|altoparlant[ei]|speakers?|computer|pc|portatile)$/, ['casse', 'cassaPiccola', 'cassaGrande', 'hifi']],
  [/^(monitor|schermo|tv|televisore|televisione|hdmi)$/, ['schermo']],
];
const tipiDi = (parole) => parole.flatMap((w) => (TIPI.find(([re]) => re.test(w)) || [null, []])[1]);

// Come è collegato, non che cos'è: restringe l'elenco, e il resto della frase sceglie lì dentro.
const SENZA_FILI = /^(bluetooth|vivavoce)$/;
function fraISenzaFili(parole, elenco, vale) {
  const detta = parole.find((w) => SENZA_FILI.test(w));
  if (!detta) return null;
  const lista = elenco.filter((x) => vale(x, detta) || piega(x.completo).split(' ').includes(detta));
  const resto = parole.filter((w) => !SENZA_FILI.test(w) && !MICROFONO.test(w));
  if (!resto.some((w) => !CONTORNO.has(w))) return scelta(lista);
  const tipi = tipiDi(resto);
  return cercaFra(resto.join(' '), lista, (x) => tipi.includes(x.icona));
}

const scelta = (r) => (r.length === 1 ? { d: r[0] } : r.length ? { candidati: r.map(alModello) } : {});

const perNomeEsatto = (chiesto, elenco) => {
  const p = piega(chiesto);
  const uguali = elenco.filter((x) => piega(x.nome) === p || piega(x.completo) === p);
  return uguali.length === 1 ? uguali[0] : null;
};
function cercaFra(chiesto, lista, diTipo) {
  const perNome = scegliNome(chiesto, lista.map((x) => x.nome));
  if (perNome.scelto) return { d: lista.find((x) => x.nome === perNome.scelto) };
  const perCompleto = scegliNome(chiesto, lista.map((x) => x.completo));
  if (perCompleto.scelto) return { d: lista.find((x) => x.completo === perCompleto.scelto) };
  const perTipo = lista.filter(diTipo);
  if (perTipo.length) return scelta(perTipo);
  return perNome.candidati ? { candidati: perNome.candidati } : {};
}

// { d } | { candidati } | {}: un'uscita detta a parole. Il vivavoce solo a chi lo chiede.
function trovaUscita(chiesto, elenco) {
  const esatta = perNomeEsatto(chiesto, elenco);
  if (esatta) return { d: esatta };
  const parole = piega(chiesto).split(' ');
  const r = fraISenzaFili(parole, parole.includes('vivavoce') ? elenco : elenco.filter((x) => !x.vivavoce),
    (x, detta) => (detta === 'vivavoce' ? x.vivavoce : x.bluetooth));
  if (r) return r;
  const tipi = tipiDi(parole);
  return cercaFra(chiesto, elenco.filter((x) => !x.vivavoce), (x) => tipi.includes(x.icona));
}

const MICROFONO = /^(microfon[oi]|mic|mics|microphones?)$/;
const DEL_COMPUTER = /^(computer|pc|portatile|notebook|laptop|intern[oi]|integrat[oi])$/;

// Un microfono detto a parole. Quello delle cuffie Bluetooth è sempre un vivavoce, quindi qui non si scarta. «Microfono»
// non dice quale: conta il resto della frase, o «il microfono delle cuffie» sarebbe quello che si chiama «Microfono».
function trovaMicrofono(chiesto, elenco) {
  const esatto = perNomeEsatto(chiesto, elenco);
  if (esatto) return { d: esatto };
  const parole = piega(chiesto).split(' ');
  const resto = parole.filter((w) => !MICROFONO.test(w));
  const detto = resto.filter((w) => !CONTORNO.has(w));
  if (!detto.length) return cercaFra(chiesto, elenco, () => false);
  const senzaFili = fraISenzaFili(parole, elenco, (x) => x.bluetooth);
  if (senzaFili) return senzaFili;
  const diCuffie = tipiDi(detto).includes('cuffie');
  const r = cercaFra(resto.join(' '), elenco, (x) => diCuffie && (x.bluetooth || ['cuffie', 'inEar'].includes(x.icona)));
  if (r.d || r.candidati) return r;
  // Un microfono che si chiama solo «Microfono» va bene a chi nomina il computer, non a chi nomina altro.
  const delComputer = detto.every((w) => DEL_COMPUTER.test(w));
  const lista = elenco.filter((x) => (delComputer ? !x.bluetooth : piega(x.nome).split(' ').some((w) => !MICROFONO.test(w))));
  const interni = lista.filter((x) => /intern|integrat|built-?in|array|macbook/i.test(x.completo));
  return cercaFra(chiesto, lista, (x) => delComputer && (!interni.length || interni.includes(x)));
}

// Il programma o la scheda detti a parole: il nome, poi il programma sul disco o il sito. Fra più d'uno vince l'unico
// che suona adesso. Prima di tutto il nome che il modello ha letto nell'elenco, ripetuto com'è.
function trovaProgramma(chiesto, elenco) {
  const letti = elenco.filter((x) => x.alModello && piega(x.alModello) === piega(chiesto));
  if (letti.length === 1) return { d: letti[0] };
  for (const campo of ['nome', 'sito', 'alModello', 'id']) {
    const adatti = elenco.filter((x) => x[campo]);
    const s = scegliNome(chiesto, adatti.map((x) => x[campo]));
    const nomi = s.scelto ? [s.scelto] : s.candidati;
    if (!nomi) continue;
    const righe = adatti.filter((x) => nomi.includes(x[campo]));
    const attivi = righe.filter((x) => x.attivo);
    return righe.length > 1 && attivi.length === 1 ? { d: attivi[0] } : scelta(righe);
  }
  return {};
}

module.exports = { costruisci, nuovoVolume, trovaUscita, trovaMicrofono, trovaProgramma, alModello, NOME_SUONI };
