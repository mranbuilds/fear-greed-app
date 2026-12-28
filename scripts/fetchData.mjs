import YahooFinance from 'yahoo-finance2';
const yahooFinance = new YahooFinance();
import fs from 'fs';
import path from 'path';

// --- DATA FETCHING ---
const TICKERS = [
  'SPY', '^VIX', 'RSP', 'HYG', 'TLT', 'LQD', 'QQQ', 'XLP',
  'GC=F', 'DX-Y.NYB', '^TIP', 'BTC-USD', 'ETH-USD', '^TNX', '^FVX'
];
const START_DATE = '2004-01-01'; // Fetch earlier to have 200-day MA by 2005
const END_DATE = new Date().toISOString().split('T')[0];

const rawData = {}; // ticker -> [ { date, close, volume }, ... ]
const dataMap = {}; // ticker -> dateString -> { close, volume }
const allDatesSet = new Set();

async function fetchAllData() {
  for (const ticker of TICKERS) {
    console.log(`Fetching ${ticker}...`);
    try {
      const res = await yahooFinance.chart(ticker, { period1: START_DATE, period2: END_DATE, interval: '1d' });
      rawData[ticker] = res.quotes || [];
      dataMap[ticker] = {};
      for (const q of rawData[ticker]) {
        if (!q.date || q.close == null) continue;
        const dStr = new Date(q.date).toISOString().split('T')[0];
        dataMap[ticker][dStr] = { close: q.close, volume: q.volume || 0 };
        allDatesSet.add(dStr);
      }
    } catch (e) {
      console.error(`Error fetching ${ticker}`, e);
      rawData[ticker] = [];
      dataMap[ticker] = {};
    }
  }
}

// --- MATH UTILITIES ---
function getHistory(ticker, date, days) {
  if (!rawData[ticker]) return [];
  const idx = rawData[ticker].findIndex(q => new Date(q.date).toISOString().split('T')[0] >= date);
  if (idx === -1) {
    // Check if date is after last available
    const lastDate = rawData[ticker].length > 0 ? new Date(rawData[ticker][rawData[ticker].length-1].date).toISOString().split('T')[0] : '';
    if (date > lastDate) {
      return rawData[ticker].slice(-days);
    }
    return [];
  }
  
  // If exact match or closest match is found
  // We want the `days` records ending at idx
  let endIdx = idx;
  if (new Date(rawData[ticker][idx].date).toISOString().split('T')[0] > date) {
    endIdx = idx - 1; // date not trading day, use previous
  }
  if (endIdx < 0) return [];
  
  const startIdx = Math.max(0, endIdx - days + 1);
  return rawData[ticker].slice(startIdx, endIdx + 1);
}

function calcMA(history, period) {
  if (history.length < period) return null;
  const slice = history.slice(-period);
  return slice.reduce((sum, h) => sum + h.close, 0) / period;
}

function calcRSI(history, period = 14) {
  if (history.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = history.length - period; i < history.length; i++) {
    const change = history[i].close - history[i-1].close;
    if (change > 0) gains += change;
    else losses -= change;
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  if (avgLoss === 0) return 100;
  let rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

function calcReturn(history, period) {
  if (history.length < period) return null;
  const current = history[history.length - 1].close;
  const past = history[history.length - period].close;
  return (current - past) / past;
}

function clamp(val, min = 0, max = 100) {
  if (isNaN(val)) return 50;
  return Math.max(min, Math.min(max, val));
}

function calcVolatility(history, isCrypto = false) {
  if (history.length < 2) return null;
  let returns = [];
  for (let i = 1; i < history.length; i++) {
    returns.push(Math.log(history[i].close / history[i-1].close));
  }
  const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
  const variance = returns.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / (returns.length - 1);
  const stddev = Math.sqrt(variance);
  const annualFactor = isCrypto ? 365 : 252;
  return stddev * Math.sqrt(annualFactor);
}

// --- ENGINE ---

function runStocksEngine(date) {
  const spy = getHistory('SPY', date, 200);
  if (spy.length < 50) return null;
  
  let score = 0;
  let weight = 0;

  // 1. Price Strength (20%) SPY 14-day
  const spy14 = calcReturn(spy, 14);
  if (spy14 !== null) {
    // +6% = 100, -6% = 0. Centered at 50. 
    // val = 50 + (spy14 / 0.06) * 50
    score += clamp(50 + (spy14 * 8.333) * 50) * 0.20;
    weight += 0.20;
  }

  // 2. VIX (20%)
  const vixHistory = getHistory('^VIX', date, 1);
  if (vixHistory.length > 0) {
    const vix = vixHistory[0].close;
    score += clamp(90 - (vix - 10) * 3.2) * 0.20;
    weight += 0.20;
  }

  // 3. Momentum (15%)
  const rsi = calcRSI(spy, 14);
  const ma50 = calcMA(spy, 50);
  if (rsi !== null && ma50 !== null) {
    const currentPrice = spy[spy.length-1].close;
    const maScore = currentPrice > ma50 ? 75 : 25; // simplified
    const momScore = (rsi * 0.7) + (maScore * 0.3);
    score += clamp(momScore) * 0.15;
    weight += 0.15;
  }

  // 4. Participation (15%) RSP vs SPY
  const rsp = getHistory('RSP', date, 14);
  if (rsp.length >= 14) {
    const rsp14 = calcReturn(rsp, 14);
    if (spy14 !== null && rsp14 !== null) {
      const diff = rsp14 - spy14; // positive is good
      // diff * 18 -> 2.8% diff = 50 points deviation
      score += clamp(50 + (diff * 18) * 50) * 0.15;
      weight += 0.15;
    }
  }

  // 5. Junk Bond Demand (10%) HYG vs TLT
  const hyg = getHistory('HYG', date, 14);
  const tlt = getHistory('TLT', date, 14);
  if (hyg.length >= 14 && tlt.length >= 14) {
    const hyg14 = calcReturn(hyg, 14);
    const tlt14 = calcReturn(tlt, 14);
    const diff = hyg14 - tlt14;
    score += clamp(50 + (diff * 15) * 50) * 0.10;
    weight += 0.10;
  }

  // 6. Safe Haven Demand (10%) TLT Inverted
  if (tlt.length >= 14) {
    const tlt14 = calcReturn(tlt, 14);
    // Rising TLT = fear. Falling = greed.
    score += clamp(50 - (tlt14 * 8) * 50) * 0.10;
    weight += 0.10;
  }

  // 7. Sector Rotation (10%) QQQ vs XLP
  const qqq = getHistory('QQQ', date, 14);
  const xlp = getHistory('XLP', date, 14);
  if (qqq.length >= 14 && xlp.length >= 14) {
    const diff = calcReturn(qqq, 14) - calcReturn(xlp, 14);
    score += clamp(50 + (diff * 5) * 50) * 0.10;
    weight += 0.10;
  }

  return weight > 0 ? (score / weight) : null;
}

function runGoldEngine(date) {
  const gld = getHistory('GC=F', date, 200); // Using Futures proxy for longer history
  if (gld.length < 50) return null;

  let score = 0;
  let weight = 0;

  // 1. Momentum (25%)
  const gld14 = calcReturn(gld, 14);
  if (gld14 !== null) {
    score += clamp(50 + (gld14 * 5) * 50) * 0.25;
    weight += 0.25;
  }

  // 2. RSI & MAs (20%)
  const rsi = calcRSI(gld, 14);
  if (rsi !== null) {
    score += clamp(rsi) * 0.20;
    weight += 0.20;
  }

  // 3. Gold vs SPY (20%)
  const spy = getHistory('SPY', date, 14);
  if (spy.length >= 14 && gld14 !== null) {
    const spy14 = calcReturn(spy, 14);
    const diff = gld14 - spy14;
    score += clamp(50 + (diff * 2.5) * 50) * 0.20;
    weight += 0.20;
  }

  // 4. Dollar Index (10%)
  const dxy = getHistory('DX-Y.NYB', date, 14);
  if (dxy.length >= 14) {
    const dxy14 = calcReturn(dxy, 14);
    // Inverted: Weak dollar = greed for gold
    score += clamp(50 - (dxy14 * 15) * 50) * 0.10;
    weight += 0.10;
  }

  // 5. Real Rates (10%)
  const tip = getHistory('^TIP', date, 1);
  if (tip.length > 0) {
    // Assuming rising TIPS ETF price = falling real yield = greed for gold
    const tip14 = calcReturn(getHistory('^TIP', date, 14), 14);
    if (tip14 !== null) {
      score += clamp(50 + (tip14 * 10) * 50) * 0.10;
      weight += 0.10;
    }
  }

  // 6. VIX (15%)
  const vixHistory = getHistory('^VIX', date, 60);
  if (vixHistory.length > 30) {
    const vix = vixHistory[vixHistory.length-1].close;
    const avg = vixHistory.reduce((s,v)=>s+v.close,0)/vixHistory.length;
    const std = Math.sqrt(vixHistory.reduce((s,v)=>s+Math.pow(v.close-avg,2),0)/vixHistory.length);
    const z = std > 0 ? (vix - avg) / std : 0;
    const vixScore = 50 + (Math.tanh(z * 0.7) * 50);
    score += clamp(vixScore) * 0.15;
    weight += 0.15;
  }

  return weight > 0 ? (score / weight) : null;
}

function runCryptoEngine(date) {
  const btc = getHistory('BTC-USD', date, 200);
  if (btc.length < 30) return null;

  let score = 0;
  let weight = 0;

  // 1. Context 30-day (30%)
  const btc30 = calcReturn(btc, 30);
  if (btc30 !== null) {
    score += clamp(50 + (btc30 * 2) * 50) * 0.30;
    weight += 0.30;
  }

  // 2. RSI (20%)
  const rsi = calcRSI(btc, 14);
  if (rsi !== null) {
    score += clamp(rsi) * 0.20;
    weight += 0.20;
  }

  // 3. Dominance BTC vs ETH (20%)
  const eth = getHistory('ETH-USD', date, 14);
  if (eth.length >= 14 && btc.length >= 14) {
    const btc14 = calcReturn(btc, 14);
    const eth14 = calcReturn(eth, 14);
    const diff = btc14 - eth14; // Negative if ETH outperforms
    // Inverted: ETH outperforming = greed
    score += clamp(50 - (diff * 3) * 50) * 0.20;
    weight += 0.20;
  }

  // 4. Volatility (15%)
  const vol = calcVolatility(getHistory('BTC-USD', date, 14), true);
  if (vol !== null) {
    // 80% = 0 fear, 25% = 100 confidence
    let volScore = 100 - ((vol - 0.25) / (0.80 - 0.25)) * 100;
    score += clamp(volScore) * 0.15;
    weight += 0.15;
  }

  // Volume trend omitted for simplicity / unreliability of Yahoo Volume for crypto

  return weight > 0 ? (score / weight) : null;
}

function runBondsEngine(date) {
  const tlt = getHistory('TLT', date, 50);
  if (tlt.length < 14) return null;

  let score = 0;
  let weight = 0;

  // 1. Duration Risk TLT 14d (30%)
  const tlt14 = calcReturn(tlt, 14);
  if (tlt14 !== null) {
    score += clamp(50 + (tlt14 * 12) * 50) * 0.30;
    weight += 0.30;
  }

  // 2. Yield Curve Shape (20%)
  const tnx = getHistory('^TNX', date, 1);
  const fvx = getHistory('^FVX', date, 1);
  if (tnx.length > 0 && fvx.length > 0) {
    const spread = (tnx[0].close - fvx[0].close) / 100; // approximation of 10y-5y spread
    score += clamp(50 + (spread * 30) * 50) * 0.20;
    weight += 0.20;
  }

  // 3. Credit Quality HYG vs LQD (20%)
  const hyg = getHistory('HYG', date, 14);
  const lqd = getHistory('LQD', date, 14);
  if (hyg.length >= 14 && lqd.length >= 14) {
    const diff = calcReturn(hyg, 14) - calcReturn(lqd, 14);
    score += clamp(50 + (diff * 20) * 50) * 0.20;
    weight += 0.20;
  }

  // 4. Bonds vs SPY (5%)
  const spy = getHistory('SPY', date, 14);
  if (spy.length >= 14 && tlt14 !== null) {
    const diff = tlt14 - calcReturn(spy, 14);
    score += clamp(50 + (diff * 8) * 50) * 0.05;
    weight += 0.05;
  }

  return weight > 0 ? (score / weight) : null;
}

async function run() {
  await fetchAllData();
  
  const dates = Array.from(allDatesSet).sort();
  // Filter dates from 2005 onwards
  const targetDates = dates.filter(d => d >= '2005-01-01');
  
  const stocksHistory = [];
  const goldHistory = [];
  const cryptoHistory = [];
  const bondsHistory = [];

  console.log(`Calculating indices for ${targetDates.length} days...`);
  
  for (const date of targetDates) {
    const s = runStocksEngine(date);
    if (s !== null) stocksHistory.push({ date, score: Math.round(s) });
    
    const g = runGoldEngine(date);
    if (g !== null) goldHistory.push({ date, score: Math.round(g) });
    
    const c = runCryptoEngine(date);
    if (c !== null) cryptoHistory.push({ date, score: Math.round(c) });
    
    const b = runBondsEngine(date);
    if (b !== null) bondsHistory.push({ date, score: Math.round(b) });
  }

  function packageAsset(name, history) {
    if (history.length === 0) return null;
    const currentScore = history[history.length - 1].score;
    const prevScore = history.length > 1 ? history[history.length - 2].score : currentScore;
    const trend = currentScore > prevScore ? 'up' : currentScore < prevScore ? 'down' : 'flat';
    return { name, currentScore, trend, history };
  }

  const finalData = {
    stocks: packageAsset('Stocks', stocksHistory),
    gold: packageAsset('Gold', goldHistory),
    crypto: packageAsset('Crypto', cryptoHistory),
    bonds: packageAsset('Bonds', bondsHistory)
  };
  
  // Remove nulls
  Object.keys(finalData).forEach(k => { if (!finalData[k]) delete finalData[k]; });

  const outputPath = path.resolve('./public/data.json');
  fs.writeFileSync(outputPath, JSON.stringify(finalData));
  console.log('Successfully wrote exact quantitative data to public/data.json');
}

run();
