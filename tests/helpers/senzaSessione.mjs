// Toglie a questo processo di prova la sessione che lo lancia, la firma dei commit e la rete, come fa già il lanciatore
// degli unit: vale per chi corre il file da solo con `node --test` (#1109.1, #3004, #4027). Va importato per primo; elenco e
// cartelle stanno nel lanciatore. Sentinelle: proveSenzaSessione, gitSenzaFirma, proveSenzaRete in tests/unit/.
import { IDENTITA_SESSIONE, cartelleDeiTest } from '../../scripts/run-unit-tests.mjs';
import { conBashDiGit, senzaFirma } from '../../scripts/lib/git-senza-firma.cjs';
import { chiudiRete } from '../../scripts/lib/prove-senza-rete.cjs';
import { cartellaTemporanea } from './percorsi.mjs';

for (const k of IDENTITA_SESSIONE) delete process.env[k];
Object.assign(process.env, cartelleDeiTest(cartellaTemporanea('sessione-dei-test-')));
Object.assign(process.env, conBashDiGit(senzaFirma(process.env)));
chiudiRete();
