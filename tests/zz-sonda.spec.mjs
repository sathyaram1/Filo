import { test } from './fixtures/electron.mjs';

test('sonda', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, '<b></b><script>document.querySelector("b").attachShadow({mode:"open"}).innerHTML="<p>testo</p>"</script>');
  const r = await app.evaluate(async ({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    return wc.executeJavaScriptInIsolatedWorld(999, [{ code: `(()=>{const b=document.querySelector('b');const p=b.shadowRoot&&b.shadowRoot.querySelector('p');
      const out=[!!b.shadowRoot, p&&JSON.stringify(p.getBoundingClientRect()), p&&p.checkVisibility(), document.documentElement.outerHTML.slice(0,600)];
      try{const t=document.createTreeWalker(b.shadowRoot,1);out.push(String(t.nextNode()));}catch(e){out.push(String(e))} return out;})()` }]);
  });
  console.log(r);
});
