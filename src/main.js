import './style.css';
import { createGaugeSVG, animateGauges, getSentimentText } from './gauges.js';

let chartInstance = null;
let appData = null;

async function init() {
  try {
    const response = await fetch('./data.json');
    appData = await response.json();
    renderApp(appData);
  } catch (error) {
    document.getElementById('market-overview').innerText = 'Failed to load data. Make sure data.json exists.';
    console.error(error);
  }
}

function renderApp(data) {
  const assetsContainer = document.getElementById('assets-container');
  const marketOverview = document.getElementById('market-overview');
  const togglesContainer = document.getElementById('chart-toggles');
  
  const assetKeys = Object.keys(data);
  let totalScore = 0;
  
  assetKeys.forEach(key => {
    const asset = data[key];
    totalScore += asset.currentScore;
    
    // Create Card
    const card = document.createElement('div');
    card.className = 'asset-card';
    
    // Trend arrow
    let arrow = '<span>&minus;</span>';
    if (asset.trend === 'up') arrow = '<span style="color:var(--greed-color)">&uarr;</span>';
    if (asset.trend === 'down') arrow = '<span style="color:var(--fear-color)">&darr;</span>';

    card.innerHTML = `
      <div class="asset-name">${asset.name}</div>
      ${createGaugeSVG(asset.currentScore)}
      <div class="asset-trend">Trend: ${arrow}</div>
    `;
    assetsContainer.appendChild(card);
    
    // Create Toggle
    const toggle = document.createElement('button');
    toggle.className = 'chart-toggle-btn active';
    const dotColor = getDotColor(key);
    toggle.innerHTML = `<div class="chart-toggle-dot" style="background-color: ${dotColor}"></div>${asset.name}`;
    toggle.onclick = () => toggleDataset(key, toggle);
    togglesContainer.appendChild(toggle);
  });
  
  // Composite score
  const compositeScore = Math.round(totalScore / assetKeys.length);
  marketOverview.innerHTML = `Overall market sentiment is currently <strong>${compositeScore}</strong> (${getSentimentText(compositeScore)}).`;
  
  // Draw Chart
  drawChart(data);
  
  // Animate Gauges
  animateGauges();
}

function getDotColor(key) {
  const colors = { stocks: '#3b82f6', gold: '#eab308', bonds: '#a855f7', crypto: '#f97316' };
  return colors[key] || '#fff';
}

function drawChart(data) {
  const ctx = document.getElementById('historyChart').getContext('2d');
  
  // Find the longest history to act as labels (usually Stocks/Bonds since 2005)
  let longestHistory = [];
  Object.values(data).forEach(asset => {
    if (asset.history.length > longestHistory.length) {
      longestHistory = asset.history;
    }
  });
  
  const labels = longestHistory.map(h => h.date);
  
  const datasets = Object.keys(data).map(key => {
    const asset = data[key];
    
    const dataMap = {};
    asset.history.forEach(h => {
      dataMap[h.date] = h.score;
    });
    
    const chartData = labels.map(date => dataMap[date] !== undefined ? dataMap[date] : null);
    
    return {
      label: asset.name,
      key: key,
      data: chartData,
      borderColor: getDotColor(key),
      borderWidth: 2,
      pointRadius: 0,
      tension: 0.1,
      spanGaps: true
    };
  });

  chartInstance = new Chart(ctx, {
    type: 'line',
    data: {
      labels: labels,
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: 'rgba(0,0,0,0.8)',
          titleColor: '#fff',
          bodyColor: '#ccc',
          borderColor: 'rgba(255,255,255,0.1)',
          borderWidth: 1
        }
      },
      scales: {
        y: {
          min: 0,
          max: 100,
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: { color: '#888' }
        },
        x: {
          grid: { display: false },
          ticks: {
            color: '#888',
            maxTicksLimit: 10
          }
        }
      }
    }
  });
}

function toggleDataset(key, button) {
  const datasetIndex = chartInstance.data.datasets.findIndex(d => d.key === key);
  if (datasetIndex > -1) {
    const isHidden = chartInstance.getDatasetMeta(datasetIndex).hidden;
    chartInstance.getDatasetMeta(datasetIndex).hidden = !isHidden;
    chartInstance.update();
    button.classList.toggle('active', isHidden);
  }
}

init();
