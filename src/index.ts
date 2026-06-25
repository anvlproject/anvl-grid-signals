import { Command } from "commander";
import { signalCommand } from "./commands/signal";

const program = new Command();

program
  .name("anvl-signal")
  .description("Generate trading signals using ANVL's TA + ICT engines from live GMGN kline data")
  .version("1.0.0")
  .option("--base <url>", "ANVL instance base URL", "https://anvl.site");

program
  .command("signal <address>")
  .description("Analyse a Solana token and output a LONG/SHORT/NEUTRAL signal")
  .option("-i, --interval <tf>",  "Timeframe: 1m 5m 15m 1h 4h (default: 1m)", "1m")
  .option("-n, --limit <n>",      "Number of klines to fetch (default: 200)",   "200")
  .action((address, opts, cmd) => signalCommand(address, { ...opts, base: cmd.parent.opts().base }));

program.parse(process.argv);
