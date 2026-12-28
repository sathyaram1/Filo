// Quando due percorsi sono lo stesso file: su Windows e su Mac maiuscole e minuscole non fanno differenza, su Linux sì.
'use strict';

const comeSulDisco = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? String(p).toLowerCase() : String(p));
const stessoPercorso = (a, b) => comeSulDisco(a) === comeSulDisco(b);

module.exports = { comeSulDisco, stessoPercorso };
