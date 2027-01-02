// Come va la rete, a parole, per chi lo chiede in chat (#4309): al modello quando la domanda è sulla rete
// (letturaComputer.js), e da sola quando Internet manca e il modello non può rispondere.
'use strict';

const R = () => globalThis.SN_RETE_MIGLIORE;
const Comandi = () => require('./comandiSistema');
const ATTESA_ELENCO_MS = 8000;

const PERCHE_MAI = {
  hotspot: 'Filo non ci passa da solo: è l\'hotspot di un telefono', consumo: 'Filo non ci passa da solo: è a consumo', aperta: 'Filo non ci passa da solo: è aperta',
};
const DA_DIRE = 'Di\' prima la causa, poi cosa ha fatto Filo o cosa può fare. Le misure mancanti non si sanno: non inventarle.';

// Le reti in vista adesso, se leggerle non chiede un permesso all'utente.
async function elencoAdesso() {
  if (!(await Comandi().precaricabile('wifi'))) return [];
  let fermo = null;
  const tetto = new Promise((r) => { fermo = setTimeout(() => r(null), ATTESA_ELENCO_MS); });
  const r = await Promise.race([Comandi().comanda({ cosa: 'wifi', elenca: true }), tetto]).catch(() => null);
  clearTimeout(fermo);
  return r && r.ok ? r.elenco : [];
}

/** { righe, nomi }: le prime sono parole di Filo, in `nomi` ci sono nomi di reti, scelti da chi le gestisce. */
async function leggi() {
  const elenco = await elencoAdesso();
  const d = await require('./reteMiglioreHome').perLaChat(elenco);
  if (!d) return { righe: [], nomi: [] };
  const righe = [];
  const nomi = [];
  const g = d.guasto;
  if (d.inUso) {
    righe.push(g ? `La rete in uso va male da ${g.da}. ${g.frase}.` : d.bene ? `La rete in uso adesso risponde${d.bene.ms !== null ? ` in ${Math.round(d.bene.ms)} millesimi di secondo` : ''}.` : 'La rete in uso non è ancora stata misurata.');
  }
  righe.push(!d.possibile ? 'Su questo computer Filo non cambia rete da solo: il sistema non gli dice quali reti ci sono intorno.'
    : d.attivo && d.daPermettere ? 'Filo non può ancora cambiare rete da solo: non ha mai letto quali reti ci sono intorno, e Windows può chiedere il permesso all\'utente. Basta aprire una volta l\'app Wi-Fi della home, o «Permetti» in Preferenze, Rete Wi-Fi.'
    : d.attivo ? 'Filo passa da solo a una rete conosciuta migliore quando quella in uso va male (Preferenze, «Passa da solo alla rete migliore»).'
      : 'Il cambio da solo è spento (Preferenze, «Passa da solo alla rete migliore»).');
  if (d.sceltaAMano) righe.push('Questa rete l\'ha scelta l\'utente: Filo non la cambia finché risponde.');
  if (d.inChiamata) righe.push('Il microfono è in uso: Filo non cambia una rete lenta durante una chiamata. Se l\'utente si lamenta e ce n\'è una migliore, diglielo e avvertilo che la chiamata si interrompe un attimo: cambia solo dopo il suo sì.');
  if (d.tornaA) nomi.push(`La rete di prima, a cui si può tornare: ${d.nomeDi(d.tornaA)}`);
  for (const c of d.cambi) nomi.push(`Cambio fatto da Filo, ${globalThis.SN_FILO_STATE.oraAssoluta(c.ora)}: ${c.testo}`);
  for (const r of d.reti) {
    const x = elenco.find((e) => e.nome === r.rete) || {};
    const { rete, adesso, mai, ...misure } = r;
    const perche = PERCHE_MAI[R().vietata(x, R().vuoto())] || (x.evitata ? 'Filo non ci passa da solo: l\'ha chiesto l\'utente' : '');
    nomi.push([`${d.nomeDi(rete)}${rete === d.inUso ? ' (in uso)' : ''}`, x.segnale != null ? `segnale ${x.segnale}%` : '', adesso || '',
      mai ? 'mai provata da Filo' : Object.entries(misure).filter(([, v]) => v !== '–').map(([k, v]) => `${k.toLowerCase()} ${v}`).join(', '), perche].filter(Boolean).join('; '));
  }
  righe.push(DA_DIRE);
  return { righe, nomi };
}

/** La diagnosi senza modello: di chi è il guasto e cosa fa Filo. '' se non sa niente di più di «sei offline». */
function senzaInternet() {
  const M = globalThis.SN_RETE_MIGLIORE_MAIN;
  const g = M && M.regia();
  const d = g && g.perLaChat([]);
  const causa = d && d.guasto && { linea: 'Internet non arriva: il Wi-Fi funziona, è ferma la linea.', muta: 'la rete Wi-Fi non risponde più.',
    nomi: 'i siti non si aprono: il Wi-Fi funziona, ma il router non trova i loro indirizzi.' }[d.guasto.adesso];
  if (!causa) return '';
  const poi = g.staPerCambiare() ? ' Sto per passare a un\'altra rete: poi riprova.'
    : d.guasto.fermo === 'scelta' ? ' Questa rete l\'hai scelta tu: se ne hai un\'altra, cambiala dall\'app Wi-Fi della home.'
      : !d.attivo || d.guasto.fermo !== 'nessuna' ? '' : !d.vede ? ' Se ne hai un\'altra, cambiala dall\'app Wi-Fi della home.'
        : ' Qui non vedo un\'altra rete conosciuta che vada meglio.';
  return causa + poi;
}

module.exports = { leggi, senzaInternet };
