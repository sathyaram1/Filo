// Il livello di autonomia nelle prove. Dove decide il guardiano e nessuno lo finge (`guardianoPassa` di chatFinta.mjs),
// Filo chiede un clic: è la regola di quando il guardiano non risponde.
export async function livelloAutonomia(app, livello) {
  await app.evaluate((_e, l) => globalThis.SN_STORAGE.updateSettings({ autonomia: { livello: l } }), livello);
}
