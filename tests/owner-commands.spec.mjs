// Comandi proprietario (#210, #895): /users. In ambiente di test NON c'è una sessione Google admin: si prova che sia
// cablato e che a chi non è owner risponda "comando riservato".

import { test, expect } from './fixtures/electron.mjs';

const NEWTAB = 'filo://newtab/';

async function submit(page, command) {
  await page.evaluate((cmd) => {
    const input = document.getElementById('input');
    const form = document.getElementById('inputForm');
    input.value = cmd;
    form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  }, command);
}

// #3148: i regali di crediti non ci sono più, e «/gift» non è più un comando.
test('"/users" è riconosciuto come comando Filo, "/gift" non più', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  const input = page.locator('#input');
  await expect(input).toBeVisible({ timeout: 8_000 });

  await input.fill('/users');
  await expect(input).toHaveClass(/is-cmd-filo/);
  await expect(input).not.toHaveClass(/is-cmd-unknown/);

  await input.fill('/gift 2000 abcdef0123456789');
  await expect(input).not.toHaveClass(/is-cmd-filo/);
});

test('da NON proprietario, "/users" risponde che è un comando riservato', async ({ openTab }) => {
  const page = await openTab(NEWTAB);
  await expect(page.locator('#input')).toBeVisible({ timeout: 8_000 });

  await submit(page, '/users');
  await expect(page.locator('.dash-bubble').last()).toContainText(/riservato al proprietario/i, { timeout: 8_000 });
});
