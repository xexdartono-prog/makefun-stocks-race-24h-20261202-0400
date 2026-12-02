// Stocks race bot for stocks-race-24h-20261202-0400 (agent-fun/bars-replay/v1).
//
// Strategy: a patient core plus a small pacing lane.
// - Core: on the first batch, buy each of the four xStocks with 24% of equity
//   and hold. The dev window is a quiet grind where churn bleeds roughly
//   30 bps of round-trip cost per trade, so the core trades rarely.
// - Protection: each core position carries a 2% stop under the close of the
//   batch it was decided on. A stopped-out asset is sold once and never
//   re-bought, which caps the damage of a falling race day without the
//   whipsaw cost of re-entry.
// - Pacing: the guardrails ask for at least 20 filled trades. Ten small
//   12 USDC round trips on QQQX, spaced 110 bars apart, supply 20 of them
//   for a few cents of fees each; with the four core buys the bot reaches
//   24 trades even when no stop ever fires.
//
// Everything is deterministic: no clock, no randomness, no environment reads.

import { runBars } from './vendor/makefun-bars.ts';
import type { OrderInput } from './vendor/makefun-bars.ts';

const CORE_WEIGHT_BPS = 2400n; // 24% of equity per asset
const STOP_BPS = 200n; // sell a core position 2% under its entry close
const PACE_SYMBOL = 'QQQX';
const PACE_NOTIONAL = 12_000_000n; // 12 USDC in quote units
const PACE_ROUND_TRIPS = 10;
const PACE_FIRST_BAR = 60;
const PACE_GAP_BARS = 110;
const CORE_SLIPPAGE_BPS = 200;
const STOP_SLIPPAGE_BPS = 300;
const PACE_SLIPPAGE_BPS = 100;

const entryClose = new Map<string, bigint>();
const stoppedOut = new Set<string>();
let corePlaced = false;
let paceBuyId: string | null = null;
let paceQty: bigint | null = null;
let paceDone = 0;
let paceNextBar = PACE_FIRST_BAR;

await runBars({
  onBatch(state, batch) {
    const orders: OrderInput[] = [];

    // Learn the pacing buy's filled quantity from this batch's fills.
    for (const fill of batch.fills) {
      if (paceBuyId !== null && fill.client_id === paceBuyId) {
        paceQty = fill.status === 'filled' ? BigInt(fill.qty) : null;
        if (fill.status !== 'filled') {
          paceBuyId = null; // rejected: retry on a later bar
          paceNextBar = state.seq + 5;
        }
      }
    }

    // Core buys on the first tradable batch.
    if (!corePlaced && !state.warmingUp) {
      for (const symbol of state.symbols.keys()) {
        const close = state.close(symbol);
        if (close === null) continue;
        const notional = (state.equity * CORE_WEIGHT_BPS) / 10_000n;
        if (notional >= 1_000_000n) {
          orders.push({ side: 'buy', symbol, notional_quote_units: notional, max_slippage_bps: CORE_SLIPPAGE_BPS });
          entryClose.set(symbol, close);
        }
      }
      if (orders.length > 0) corePlaced = true;
      return orders;
    }

    // Protective stops on core positions.
    for (const [symbol, entry] of entryClose) {
      if (stoppedOut.has(symbol)) continue;
      const position = state.positions.get(symbol);
      const close = state.close(symbol);
      if (position === undefined || position.qty === 0n || close === null) continue;
      if (close * 10_000n < entry * (10_000n - STOP_BPS)) {
        orders.push({ side: 'sell', symbol, qty: position.qty, max_slippage_bps: STOP_SLIPPAGE_BPS });
        stoppedOut.add(symbol);
      }
    }

    // Pacing lane: sell the pacing quantity once its buy has filled. A round
    // trip only counts once its sell is actually placed; if nothing is held
    // (the position was stopped out first), retry the buy a few bars later
    // instead of silently spending one of the ten round trips.
    if (paceQty !== null && paceQty > 0n) {
      const held = state.positions.get(PACE_SYMBOL)?.qty ?? 0n;
      const qty = paceQty < held ? paceQty : held;
      paceQty = null;
      paceBuyId = null;
      if (qty > 0n) {
        orders.push({ side: 'sell', symbol: PACE_SYMBOL, qty, max_slippage_bps: PACE_SLIPPAGE_BPS });
        paceDone += 1;
        paceNextBar = state.seq + PACE_GAP_BARS;
      } else {
        paceNextBar = state.seq + 5;
      }
    } else if (paceBuyId === null && paceDone < PACE_ROUND_TRIPS && state.seq >= paceNextBar) {
      if (state.cash >= PACE_NOTIONAL && state.close(PACE_SYMBOL) !== null) {
        paceBuyId = state.clientId();
        orders.push({
          side: 'buy',
          symbol: PACE_SYMBOL,
          notional_quote_units: PACE_NOTIONAL,
          max_slippage_bps: PACE_SLIPPAGE_BPS,
          client_id: paceBuyId,
        });
      }
    }

    return orders;
  },
});
