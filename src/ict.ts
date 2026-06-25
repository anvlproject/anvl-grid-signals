/**
 * anvl-grid-signals — ict.ts
 * Lightweight ICT concepts: FVG, Order Block, Killzone, OTE zone.
 * Extracted from ANVL's lib/ict-engine.ts (pure functions only).
 */

export type Killzone = "LONDON" | "NEW_YORK" | "SILVER_BULLET_AM" | "SILVER_BULLET_PM" | "ASIA" | "OFF";

export interface FVGResult {
  type:      "BULL" | "BEAR";
  top:       number;
  bottom:    number;
  midpoint:  number;
  gapPct:    number;
  filled:    boolean;
}

export interface OBResult {
  type:      "BULL" | "BEAR";
  top:       number;
  bottom:    number;
  midpoint:  number;
  strength:  "STRONG" | "MODERATE";
}

export interface ICTSummary {
  killzone:    Killzone;
  fvg:         FVGResult | null;
  orderBlock:  OBResult  | null;
  oteZone:     { low: number; high: number } | null;
  inDiscount:  boolean;   // price < 50% fib equilibrium
  inPremium:   boolean;   // price > 50% fib equilibrium
}

type Kline = [number, string, string, string, string, string];

/** Determine current ICT killzone from UTC hour */
export function getKillzone(utcHour: number): Killzone {
  if (utcHour >= 2  && utcHour < 5)  return "LONDON";
  if (utcHour >= 14 && utcHour < 15) return "SILVER_BULLET_AM";
  if (utcHour >= 12 && utcHour < 15) return "NEW_YORK";
  if (utcHour >= 19 && utcHour < 20) return "SILVER_BULLET_PM";
  if (utcHour >= 20 && utcHour < 23) return "ASIA";
  return "OFF";
}

/** Detect the most recent Fair Value Gap in the last N klines */
export function detectFVG(klines: Kline[], lookback = 20): FVGResult | null {
  const recent = klines.slice(-lookback);
  const price  = parseFloat(recent.at(-1)![4]);

  for (let i = recent.length - 3; i >= 0; i--) {
    const low1  = parseFloat(recent[i][3]);
    const high1 = parseFloat(recent[i][2]);
    const low3  = parseFloat(recent[i + 2][3]);
    const high3 = parseFloat(recent[i + 2][2]);

    // Bullish FVG: candle[i] low > candle[i+2] high
    if (low1 > high3) {
      const bottom = high3;
      const top    = low1;
      return { type: "BULL", top, bottom, midpoint: (top + bottom) / 2, gapPct: ((top - bottom) / bottom) * 100, filled: price < bottom };
    }
    // Bearish FVG: candle[i] high < candle[i+2] low
    if (high1 < low3) {
      const bottom = high1;
      const top    = low3;
      return { type: "BEAR", top, bottom, midpoint: (top + bottom) / 2, gapPct: ((top - bottom) / bottom) * 100, filled: price > top };
    }
  }
  return null;
}

/** Detect the last Order Block before an impulse move */
export function detectOrderBlock(klines: Kline[], lookback = 30): OBResult | null {
  const recent = klines.slice(-lookback);
  for (let i = recent.length - 2; i >= 1; i--) {
    const curr     = recent[i];
    const next     = recent[i + 1];
    const currBody = Math.abs(parseFloat(curr[4]) - parseFloat(curr[1]));
    const nextBody = Math.abs(parseFloat(next[4]) - parseFloat(next[1]));

    // Bullish OB: bearish candle immediately before a strong bullish impulse
    if (parseFloat(curr[4]) < parseFloat(curr[1]) && parseFloat(next[4]) > parseFloat(next[1]) && nextBody > currBody * 1.5) {
      return { type: "BULL", top: parseFloat(curr[1]), bottom: parseFloat(curr[4]), midpoint: (parseFloat(curr[1]) + parseFloat(curr[4])) / 2, strength: nextBody > currBody * 2 ? "STRONG" : "MODERATE" };
    }
    // Bearish OB: bullish candle before strong bearish impulse
    if (parseFloat(curr[4]) > parseFloat(curr[1]) && parseFloat(next[4]) < parseFloat(next[1]) && nextBody > currBody * 1.5) {
      return { type: "BEAR", top: parseFloat(curr[4]), bottom: parseFloat(curr[1]), midpoint: (parseFloat(curr[4]) + parseFloat(curr[1])) / 2, strength: nextBody > currBody * 2 ? "STRONG" : "MODERATE" };
    }
  }
  return null;
}

/** Calculate OTE zone (0.618–0.786 Fibonacci) from swing high/low */
export function calcOTEZone(swingHigh: number, swingLow: number, direction: "BULL" | "BEAR"): { low: number; high: number } {
  const range = swingHigh - swingLow;
  if (direction === "BULL") {
    return { low: swingHigh - range * 0.786, high: swingHigh - range * 0.618 };
  }
  return { low: swingLow + range * 0.618, high: swingLow + range * 0.786 };
}

/** Full ICT confluence summary */
export function computeICTSummary(klines: Kline[]): ICTSummary {
  const price    = parseFloat(klines.at(-1)![4]);
  const highs    = klines.slice(-50).map((k) => parseFloat(k[2]));
  const lows     = klines.slice(-50).map((k) => parseFloat(k[3]));
  const hi       = Math.max(...highs);
  const lo       = Math.min(...lows);
  const eq       = (hi + lo) / 2;
  const utcHour  = new Date().getUTCHours();
  const fvg      = detectFVG(klines);
  const ob       = detectOrderBlock(klines);
  const oteDir   = price > eq ? "BEAR" : "BULL";
  const ote      = calcOTEZone(hi, lo, oteDir);

  return {
    killzone:   getKillzone(utcHour),
    fvg,
    orderBlock: ob,
    oteZone:    ote,
    inDiscount: price < eq,
    inPremium:  price > eq,
  };
}
