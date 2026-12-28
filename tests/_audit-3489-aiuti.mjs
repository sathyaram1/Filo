export async function premi(app, key, modifiers = []) {
  await app.evaluate(({ BrowserWindow }, { key, modifiers }) => {
    const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito);
    const wc = win._filoTabs.tabs.find((x) => x.id === win._filoTabs.activeId).view.webContents;
    wc.focus();
    wc.sendInputEvent({ type: 'keyDown', keyCode: key, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode: key, modifiers });
  }, { key, modifiers });
}
export const copiaNegliAppunti = (app, file) => app.evaluate(async ({ clipboard, ClipboardItem, nativeImage }, f) => {
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([nativeImage.createFromPath(f).toPNG()], { type: 'image/png' }) })]);
}, file);
