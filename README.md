# Fear & Greed Dashboard

A dashboard that scores market sentiment from 0 (fear) to 100 (greed) for stocks, gold, crypto and bonds, with history from 2005 where data is available. The overall score is the average of the four.

The scores are my own heuristics built on Yahoo Finance data. They are not an official index and not investment advice.

## What goes into each score

| Asset | Signals |
|---|---|
| Stocks | S&P 500 price strength and momentum, VIX, equal-weight participation, junk bond and safe haven demand, sector rotation |
| Gold | Momentum, RSI, performance against stocks, dollar index, TIPS, VIX |
| Crypto | Bitcoin 30-day return and RSI, Bitcoin against Ether, volatility |
| Bonds | Long Treasury return, yield curve, credit quality, performance against stocks |

## Run it

Requires Node.js.

```bash
npm install
node scripts/fetchData.mjs   # refresh public/data.json
npm run dev
```

The data is a snapshot: run the fetch script again to update it.

## Status

The menu bar mode (`npm run start:menubar`) does not work yet: `main.cjs` mixes `import` and `require`.

Built with vanilla JavaScript, Vite and Chart.js.
