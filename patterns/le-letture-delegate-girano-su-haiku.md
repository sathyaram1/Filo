# Le letture delegate girano su Haiku

[← Tutti i pattern](../PATTERNS.md)

**Regola.** Una lettura o una ricerca delegata va al sotto-agente `lettore` (`.claude/agents/lettore.md`): Haiku, sola
lettura. Il giudizio resta a chi lo lancia. Il brief da dare a ogni lettura sta in CLAUDE.md § Il contesto si paga a
ogni turno: i ruoli ci rimandano e non lo copiano (#2124).

**Perché.** Su dieci esplorazioni vere (#2122) Haiku ha risposto giusto dieci volte su dieci, come Opus e Sonnet, a
0,009 $ l'una contro 0,28 $ e 0,12 $.

**Quando.** Si cerca dove sta una cosa o quali file toccano una regola. Con `CLAUDE_CODE_SUBAGENT_MODEL_FORCE=1`
nell'ambiente il modello scritto nella definizione non vale: toglierla è un passo dell'owner. Sopra i 100.000 token il
listino di Haiku sale di cinque volte: la domanda si divide.
