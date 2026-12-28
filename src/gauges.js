export function createGaugeSVG(score) {
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  // Score is 0-100.
  const dashoffset = circumference - (score / 100) * circumference;
  
  // Determine color based on score
  let color = 'var(--neutral-color)';
  if (score <= 45) color = 'var(--fear-color)';
  if (score >= 55) color = 'var(--greed-color)';

  return `
    <div class="asset-circle-wrap">
      <svg viewBox="0 0 120 120">
        <circle class="gauge-bg" cx="60" cy="60" r="${radius}"></circle>
        <circle class="gauge-value" cx="60" cy="60" r="${radius}" 
                stroke="${color}"
                stroke-dasharray="${circumference}" 
                stroke-dashoffset="${circumference}"
                data-target-offset="${dashoffset}">
        </circle>
        <g class="gauge-text-group">
          <text x="60" y="60" class="gauge-score">${score}</text>
        </g>
      </svg>
    </div>
  `;
}

export function animateGauges() {
  setTimeout(() => {
    document.querySelectorAll('.gauge-value').forEach(circle => {
      const targetOffset = circle.getAttribute('data-target-offset');
      if (targetOffset !== null) {
        circle.style.strokeDashoffset = targetOffset;
      }
    });
  }, 100);
}

export function getSentimentText(score) {
  if (score <= 25) return '<span class="fear">Extreme Fear</span>';
  if (score <= 45) return '<span class="fear">Fear</span>';
  if (score <= 54) return '<span class="neutral">Neutral</span>';
  if (score <= 75) return '<span class="greed">Greed</span>';
  return '<span class="greed">Extreme Greed</span>';
}
