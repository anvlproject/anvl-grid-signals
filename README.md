# anvl-grid-signals

CLI tool that generates trading signals from live Solana token data using ANVL's TA + ICT engine combination.

Fetches live klines via ANVL's GMGN proxy — **no API keys required**.

## Install

```bash
npm install -g anvl-grid-signals
```

Or run without installing:

```bash
npx anvl-grid-signals signal <TOKEN_ADDRESS>
```

## Usage

```bash
# Analyse BONK on 1m timeframe
anvl-signal signal DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263

# Output:
#   Token        DezXAZ8z7PnrnRJjz3…
#   Price        $0.00002341
#   Interval     1m
#   Killzone     NEW_YORK
#
#   Signal       LONG
#   Score        +65
#   RSI          38.4
#   ATR          0.00000018
#   EMA 9/21     0.00002350 / 0.00002280
#
#   FVG          BULL | 0.00002290 → 0.00002310 | unfilled
#   Order Block  BULL STRONG | 0.00002260 → 0.00002295
#   OTE Zone     0.00002300 → 0.00002320
#
#   Entry        $0.00002341
#   SL           $0.00002060
#   TP1 (1.5R)   $0.00002623
#   TP2 (2.5R)   $0.00002904
#   TP3 (4.0R)   $0.00003342
```

## Options

| Flag | Description | Default |
|------|-------------|---------|
| `-i, --interval <tf>` | Timeframe: `1m` `5m` `15m` `1h` `4h` | `1m` |
| `-n, --limit <n>` | Number of klines to fetch | `200` |
| `--base <url>` | Custom ANVL instance | `https://anvl.site` |

## Engines Used

The signal combines two engines extracted from ANVL's Grid Bot:

**TA Engine** — EMA cross (9/21), RSI, ATR. Classic trend-following indicators with a composite scoring system.

**ICT Engine** — Fair Value Gap detection, Order Block identification, OTE Zone (0.618–0.786 Fibonacci), Killzone timing (London, New York, Silver Bullet sessions), and Premium/Discount zone classification.

## Disclaimer

> This tool is for educational and informational purposes only. It is not financial advice. Always do your own research before making any trading decisions.

## License

MIT — [github.com/anvlproject](https://github.com/anvlproject)
