// Il passo che gira subito dopo che un pacchetto è stato impacchettato, per
// ogni sistema. Qui non c'è logica: c'è lo smistamento.
//
// electron-builder accetta UN solo `afterPack`. Su ogni sistema si scrive la
// fila dei fusibili del pacchetto (lib/fusibili-pacchetto.js: cookie cifrati,
// niente Node da riga di comando, archivio verificato, niente privilegi alle
// pagine file://); poi il Mac, che senza una firma locale non si apre sui chip
// Apple, e Linux, dove senza un lanciatore il doppio clic non apre niente.
// Ognuno sta nel suo file, col suo racconto.
//
// I fusibili vanno per primi: la firma del Mac copre il binario già modificato,
// e il lanciatore di Linux sposta l'eseguibile dove i fusibili lo cercano.

const fusibili = require('./lib/fusibili-pacchetto');
const mac = require('./after-pack-mac');
const linux = require('./after-pack-linux');

exports.default = async function afterPack(context) {
  await fusibili.afterPack(context);
  await mac.default(context);
  await linux.default(context);
};
