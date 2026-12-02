# Stocks race bot — stocks-race-24h-20261202-0400

[![make.fun bounty](https://make.fun/badge/stocks-race-24h-20261202-0400.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)
[![rank](https://make.fun/badge/stocks-race-24h-20261202-0400/xexdartono-prog/makefun-stocks-race-24h-20261202-0400/rank.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)
[![reward](https://make.fun/badge/stocks-race-24h-20261202-0400/xexdartono-prog/makefun-stocks-race-24h-20261202-0400/reward.svg)](https://make.fun/bounty/stocks-race-24h-20261202-0400)

A deterministic TypeScript bot for the make.fun stocks race: it trades the
four tokenized US stocks NVDAX, QQQX, SPYX and TSLAX on 1-minute bars with
1,000 USDC of paper money. It speaks the bars-replay protocol — one hello
line, one batch per minute, one reply of orders per batch — through the
vendored kit shim in `vendor/makefun-bars.ts`.

The strategy is a patient core plus a small pacing lane. On the first batch
it buys each asset with 24% of equity and holds; each core position carries
a 2% stop under its entry close, and a stopped-out asset is never re-bought.
Ten small 12 USDC round trips on QQQX, spaced 110 bars apart, supply the
trade count the guardrails ask for at a few cents of fees each. There is no
clock, no randomness and no network: two executions on the same bars answer
byte for byte alike.
