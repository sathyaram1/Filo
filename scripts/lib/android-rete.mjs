// La rete del telefono finto mentre una prova apre l'app vera: con la rete Filo chiederebbe un posto vero, e a ogni corsa
// ne occuperebbe uno (#4444). `adb(args)` dà { ok, uscita }, subito o con una promessa; `attendi(ms)` aspetta.

const TENTATIVI = 60;

/** Torna solo a rete spenta davvero: `svc` risponde subito, e Android la stacca dopo. */
export async function spegniLaRete({ adb, attendi, log = console.log }) {
  await adb(['shell', 'svc wifi disable; svc data disable']);
  let letto = '';
  for (let i = 0; i < TENTATIVI; i += 1) {
    letto = String((await adb(['shell', 'dumpsys connectivity | grep -i "active default network"'])).uscita || '').trim();
    if (/active default network: none/i.test(letto)) return log(`· rete del telefono spenta (letture con la rete ancora accesa: ${i})`);
    await attendi(1000);
  }
  throw new Error(`La rete del telefono non si spegne, e Filo chiederebbe un posto vero: la prova si ferma prima di aprirla.\n${letto || 'Android non dice se è accesa.'}`);
}

/** Prima si toglie Filo: è la casa, resta viva, e appena torna la rete chiederebbe il posto. */
export async function riaccendiLaRete({ adb, pacchetto }) {
  await adb(['uninstall', pacchetto]);
  await adb(['shell', 'svc wifi enable; svc data enable']);
}
