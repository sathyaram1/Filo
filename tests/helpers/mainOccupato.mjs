// Un modulo che il main carica da un suo timer e che resta a metà per `ms`: la prova che legge i suoi exports in quel
// tempo deve trovarli interi (#2945). Usato da tests/fixture-evaluate-contesto.spec.mjs e dalla sua gemella condivisa.

export function caricaModuloLento(app, ms) {
  return app.evaluate(({ app: a }, durata) => {
    const rq = process.mainModule.require;
    const file = rq('node:path').join(a.getPath('userData'), `modulo-lento-${Date.now()}.js`);
    rq('node:fs').writeFileSync(file, `const fine = Date.now() + ${durata};\nwhile (Date.now() < fine) { /* a metà */ }\nmodule.exports = { pronto: () => true };\n`);
    setTimeout(() => rq(file), 50);
    return file;
  }, ms);
}

export function exportsDelModulo(app, file) {
  return app.evaluate((_e, f) => typeof process.mainModule.require(f).pronto, file);
}
