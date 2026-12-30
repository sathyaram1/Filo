// Il globalSetup delle prove, con la radice del repo: quello comune la ricava dalla cartella della config, che qui è
// tests/banco.
import primaDellaCorsa from '../fixtures/prima-della-corsa.mjs';
import { fileURLToPath } from 'node:url';

export default function (config) {
  return primaDellaCorsa({ ...config, configFile: fileURLToPath(new URL('../../playwright.config.js', import.meta.url)) });
}
