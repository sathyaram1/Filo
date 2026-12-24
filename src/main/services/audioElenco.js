// L'elenco dell'app Volume e della chat (#2406): uscite, microfoni e chi suona, dai dati letti (audioSistema.js,
// audioSchede.js). Logica pura: non legge il sistema e non lo comanda. Prove: tests/unit/audioElenco.test.mjs.
'use strict';

const { piega, scegliNome } = require('./nomiDetti');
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
function unici(righe) {
  const visti = new Map();
  for (const r of righe) {
    const k = piega(r.nome) || r.nome;
    const n = (visti.get(k) || 0) + 1;
    visti.set(k, n);
    if (n > 1) r.nome = `${r.nome} (${n})`;
  }
  return righe;
}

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
  for (const id of [...arrivi.keys()]) if (!righe.some((r) => r.id === id)) arrivi.delete(id);
  let ultimo = Math.max(0, ...arrivi.values());
  for (const r of righe) if (!arrivi.has(r.id)) arrivi.set(r.id, ultimo += 1);
  righe.sort((a, b) => (Number(b.attivo) - Number(a.attivo)) || (arrivi.get(a.id) - arrivi.get(b.id)));
  return { uscite: dispositivi(lettura.uscite, vicini), ingressi: dispositivi(lettura.ingressi, vicini), programmi: righe };
}

// «Le cuffie», «il monitor»: il tipo, quando nessun nome lo dice.
const TIPI = [
  [/^(cuffi[ae]|cuffiette|auricolar[ei]|headphones?)$/, ['cuffie', 'inEar']],
  [/^(cass[ae]|altoparlant[ei]|speakers?|computer|pc|portatile)$/, ['casse', 'cassaPiccola', 'cassaGrande', 'hifi']],
  [/^(monitor|schermo|tv|televisore|televisione|hdmi)$/, ['schermo']],
];

const scelta = (r) => (r.length === 1 ? { d: r[0] } : r.length ? { candidati: r.map((x) => x.nome) } : {});

// { d } | { candidati } | {}: un'uscita o un microfono detti a parole. Il vivavoce solo a chi lo chiede.
function trovaDispositivo(chiesto, elenco) {
  const p = piega(chiesto);
  const uguali = elenco.filter((x) => piega(x.nome) === p || piega(x.completo) === p);
  if (uguali.length === 1) return { d: uguali[0] };
  const lista = /vivavoce/.test(p) ? elenco : elenco.filter((x) => !x.vivavoce);
  const tipi = p.split(' ').flatMap((w) => (TIPI.find(([re]) => re.test(w)) || [null, []])[1]);
  const perNome = scegliNome(chiesto, lista.map((x) => x.nome));
  if (perNome.scelto) return { d: lista.find((x) => x.nome === perNome.scelto) };
  const perCompleto = scegliNome(chiesto, lista.map((x) => x.completo));
  if (perCompleto.scelto) return { d: lista.find((x) => x.completo === perCompleto.scelto) };
  const perTipo = lista.filter((x) => tipi.includes(x.icona));
  if (perTipo.length) return scelta(perTipo);
  return perNome.candidati ? { candidati: perNome.candidati } : {};
}

// Il programma o la scheda detti a parole: il nome, poi il programma sul disco o il sito. Fra più d'uno vince l'unico
// che suona adesso.
function trovaProgramma(chiesto, elenco) {
  for (const campo of ['nome', 'sito', 'id']) {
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

module.exports = { costruisci, trovaDispositivo, trovaProgramma, NOME_SUONI };
