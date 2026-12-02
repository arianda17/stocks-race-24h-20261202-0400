// Stocks Race 24h bot (v14): Buy-and-hold core (60% at start) + 40x DCA $10
// buys every 5 bars in first 200 bars, rotating through assets. Long only,
// deterministic, erasable TypeScript for Node 22.
import { BPS, runBars, type Bar, type BarsState, type BuyInput } from './vendor/makefun-bars.ts';

const DCA_AMOUNT = 10n * BigInt(10 ** 6); // 10 USDC in raw units
const MAX_SLIPPAGE_BPS = 300;
const MAX_OPEN = 4;

// 40 DCA buys at batches 5, 10, 15, ..., 200 (front-loaded, rotating)
const dcaSeqs = Array.from({ length: 40 }, (_, i) => (i + 1) * 5);

await runBars({
  onBatch(state, batch) {
    if (state.warmingUp) return [];
    const { caps, fees } = state.hello;
    const minNotional = BigInt(fees.min_notional_quote_units);
    const orders: BuyInput[] = [];
    const symbols = state.hello.symbols;
    const slots = Math.min(MAX_OPEN, symbols.length, caps.max_open_positions);

    // Core buy-and-hold: buy all symbols at start (60% of equity, reserving 40% for DCA).
    if (batch.seq === 0) {
      const targetPerSymbol = (state.equity * 6000n / 10000n) / BigInt(slots);
      const byWeight = (BigInt(caps.max_weight_bps) * state.equity) / BPS;
      let cash = state.cash;
      for (const { symbol } of symbols) {
        if (orders.length >= caps.max_orders_per_bar) break;
        let slice = targetPerSymbol;
        if (cash < slice) slice = cash;
        if (slice > byWeight) slice = byWeight;
        if (slice < minNotional || slice === 0n) break;
        orders.push({ side: 'buy', symbol, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
        cash -= slice;
      }
      return orders;
    }

    // DCA: $10 buy of next asset in rotation every 5 bars (first 200 bars).
    if (batch.seq <= 200 && dcaSeqs.includes(batch.seq) && state.cash >= DCA_AMOUNT && DCA_AMOUNT >= minNotional) {
      const idx = dcaSeqs.indexOf(batch.seq);
      const symbol = symbols[idx % symbols.length].symbol;
      orders.push({ side: 'buy', symbol, notional_quote_units: DCA_AMOUNT.toString(), max_slippage_bps: MAX_SLIPPAGE_BPS });
    }

    return orders;
  },
});
