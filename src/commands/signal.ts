/**
 * anvl-grid-signals — commands/signal.ts
 * Fetch live klines from ANVL's GMGN proxy and run
 * TA + ICT analysis to generate a trading signal.
 */

import chalk from "chalk";
import ora   from "ora";
import { computeICTSummary, Killzone } from "../ict";

const BASE = "https://anvl.site";

type Kline = [number, string, string, string, string, string];

// ── TA helpers (inline to avoid dependency on npm package) ────────────────────

function closes(klines: Kline[]): number[] { return klines.map((k) => parseFloat(k[4])); }
function highs(klines:  Kline[]): number[] { return klines.map((k) => parseFloat(k[2])); }
function lows(klines:   Kline[]): number[] { return klines.map((k) => parseFloat(k[3])); }

function ema(values: number[], period: number): number {
  const k = 2 / (period + 1);
  let e = values[0];
  for (let i = 1; i < values.length; i++) e = values[i] * k + e * (1 - k);
  return e;
}

function rsi(values: number[], period = 14): number {
  if (values.length < period + 1) return 50;
  let gains = 0, losses = 0;
  for (let i = 1; i <= period; i++) {
    const d = values[i] - values[i - 1];
    if (d > 0) gains += d; else losses -= d;
  }
  let ag = gains / period, al = losses / period;
  for (let i = period + 1; i < values.length; i++) {
    const d = values[i] - values[i - 1];
    ag = (ag * (period - 1) + Math.max(0, d))  / period;
    al = (al * (period - 1) + Math.max(0, -d)) / period;
  }
  return al === 0 ? 100 : 100 - 100 / (1 + ag / al);
}

function atr(klines: Kline[], period = 14): number {
  const trs: number[] = [];
  for (let i = 1; i < klines.length; i++) {
    const h = parseFloat(klines[i][2]), l = parseFloat(klines[i][3]), pc = parseFloat(klines[i - 1][4]);
    trs.push(Math.max(h - l, Math.abs(h - pc), Math.abs(l - pc)));
  }
  return trs.slice(-period).reduce((a, b) => a + b, 0) / period;
}

// ── Kline fetch ───────────────────────────────────────────────────────────────

async function fetchKlines(address: string, interval: string, limit: number): Promise<Kline[]> {
  const url = `${BASE}/api/gmgn/kline?address=${address}&interval=${interval}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Kline fetch failed: ${res.status}`);
  const data = await res.json() as { data?: Kline[]; klines?: Kline[] } | Kline[];
  if (Array.isArray(data)) return data;
  return (data as { data?: Kline[]; klines?: Kline[] }).data ?? (data as { klines?: Kline[] }).klines ?? [];
}

// ── Signal command ────────────────────────────────────────────────────────────

const KILLZONE_COLORS: Record<Killzone, (s: string) => string> = {
  LONDON:           (s) => chalk.blue(s),
  NEW_YORK:         (s) => chalk.green(s),
  SILVER_BULLET_AM: (s) => chalk.yellow(s),
  SILVER_BULLET_PM: (s) => chalk.yellow(s),
  ASIA:             (s) => chalk.magenta(s),
  OFF:              (s) => chalk.gray(s),
};

export async function signalCommand(
  address: string,
  opts: { interval?: string; limit?: string; base?: string }
): Promise<void> {
  const interval = opts.interval ?? "1m";
  const limit    = parseInt(opts.limit ?? "200", 10);
  const spinner  = ora(`Fetching ${limit} ${interval} klines for ${address.slice(0, 10)}…`).start();

  try {
    const klines = await fetchKlines(address, interval, limit);
    if (klines.length < 50) throw new Error(`Not enough klines: got ${klines.length}, need 50+`);

    spinner.text = "Running TA + ICT analysis…";

    const price  = parseFloat(klines.at(-1)![4]);
    const c      = closes(klines);
    const e9     = ema(c, 9);
    const e21    = ema(c, 21);
    const rsiVal = rsi(c);
    const atrVal = atr(klines);
    const ict    = computeICTSummary(klines as [number, string, string, string, string, string][]);

    // Simple scoring
    let score = 0;
    const factors: string[] = [];
    if (e9 > e21)     { score += 30; factors.push("EMA 9 > 21 (bullish)"); }
    else              { score -= 30; factors.push("EMA 9 < 21 (bearish)"); }
    if (rsiVal < 40)  { score += 20; factors.push("RSI oversold"); }
    if (rsiVal > 60)  { score -= 20; factors.push("RSI overbought"); }
    if (ict.inDiscount) { score += 15; factors.push("ICT: price in discount zone"); }
    if (ict.inPremium)  { score -= 15; factors.push("ICT: price in premium zone"); }
    if (ict.fvg?.type === "BULL" && !ict.fvg.filled) { score += 20; factors.push("Unfilled bullish FVG nearby"); }
    if (ict.fvg?.type === "BEAR" && !ict.fvg.filled) { score -= 20; factors.push("Unfilled bearish FVG nearby"); }
    if (ict.orderBlock?.type === "BULL") { score += 15; factors.push("Bullish order block detected"); }
    if (ict.orderBlock?.type === "BEAR") { score -= 15; factors.push("Bearish order block detected"); }

    const direction = score >= 30 ? "LONG" : score <= -30 ? "SHORT" : "NEUTRAL";
    const dirColor  = direction === "LONG" ? chalk.green : direction === "SHORT" ? chalk.red : chalk.gray;
    const kzColor   = KILLZONE_COLORS[ict.killzone];

    // Levels
    const riskPct = 0.012;
    const risk    = price * riskPct;
    const sl      = direction === "LONG" ? price - risk : price + risk;
    const tp1     = direction === "LONG" ? price + risk * 1.5 : price - risk * 1.5;
    const tp2     = direction === "LONG" ? price + risk * 2.5 : price - risk * 2.5;
    const tp3     = direction === "LONG" ? price + risk * 4.0 : price - risk * 4.0;

    spinner.succeed(`Analysis complete — ${klines.length} klines\n`);

    const p = (n: number) => n < 0.01 ? n.toFixed(8) : n < 1 ? n.toFixed(6) : n < 100 ? n.toFixed(4) : n.toFixed(2);

    console.log(`  ${chalk.dim("Token")}        ${chalk.bold(address.slice(0, 16))}…`);
    console.log(`  ${chalk.dim("Price")}        ${chalk.white("$" + p(price))}`);
    console.log(`  ${chalk.dim("Interval")}     ${chalk.white(interval)}`);
    console.log(`  ${chalk.dim("Killzone")}     ${kzColor(ict.killzone)}`);
    console.log();
    console.log(`  ${chalk.dim("Signal")}       ${dirColor(direction)}`);
    console.log(`  ${chalk.dim("Score")}        ${chalk.white(score > 0 ? "+" + score : String(score))}`);
    console.log(`  ${chalk.dim("RSI")}          ${chalk.white(rsiVal.toFixed(1))}`);
    console.log(`  ${chalk.dim("ATR")}          ${chalk.white(p(atrVal))}`);
    console.log(`  ${chalk.dim("EMA 9/21")}     ${chalk.white(p(e9) + " / " + p(e21))}`);
    console.log();

    if (ict.fvg) {
      const fvgClr = ict.fvg.type === "BULL" ? chalk.green : chalk.red;
      console.log(`  ${chalk.dim("FVG")}          ${fvgClr(ict.fvg.type)} | ${p(ict.fvg.bottom)} → ${p(ict.fvg.top)} | ${ict.fvg.filled ? "filled" : "unfilled"}`);
    }
    if (ict.orderBlock) {
      const obClr = ict.orderBlock.type === "BULL" ? chalk.green : chalk.red;
      console.log(`  ${chalk.dim("Order Block")}  ${obClr(ict.orderBlock.type)} ${ict.orderBlock.strength} | ${p(ict.orderBlock.bottom)} → ${p(ict.orderBlock.top)}`);
    }
    if (ict.oteZone) {
      console.log(`  ${chalk.dim("OTE Zone")}     ${chalk.yellow(p(ict.oteZone.low) + " → " + p(ict.oteZone.high))}`);
    }

    if (direction !== "NEUTRAL") {
      console.log();
      console.log(`  ${chalk.dim("Entry")}        ${chalk.white("$" + p(price))}`);
      console.log(`  ${chalk.dim("SL")}           ${chalk.red("$" + p(sl))}`);
      console.log(`  ${chalk.dim("TP1  (1.5R)")} ${chalk.green("$" + p(tp1))}`);
      console.log(`  ${chalk.dim("TP2  (2.5R)")} ${chalk.green("$" + p(tp2))}`);
      console.log(`  ${chalk.dim("TP3  (4.0R)")} ${chalk.green("$" + p(tp3))}`);
    }

    console.log();
    console.log(chalk.dim("  Factors:"));
    factors.forEach((f) => console.log(chalk.dim("    · ") + chalk.white(f)));
    console.log();
    console.log(chalk.dim("  ⚠ Not financial advice. Always DYOR.\n"));
  } catch (e) {
    spinner.fail("Analysis failed");
    console.error(chalk.red("  " + (e instanceof Error ? e.message : String(e))));
    process.exit(1);
  }
}
