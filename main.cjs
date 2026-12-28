const { app, nativeImage } = require('electron');
const { menubar } = require('menubar');
const path = require('path');
const fs = require('fs');

app.on('ready', () => {
  // Try to determine current score for the tray icon
  let trayTitle = 'F&G';
  try {
    const dataPath = path.join(__dirname, 'public', 'data.json');
    if (fs.existsSync(dataPath)) {
      const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
      // Calculate overall composite score
      const assetKeys = Object.keys(data);
      let totalScore = 0;
      assetKeys.forEach(k => { totalScore += data[k].currentScore; });
      if (assetKeys.length > 0) {
        trayTitle = `F&G: ${Math.round(totalScore / assetKeys.length)}`;
      }
    }
  } catch (e) {
    console.error("Could not read data.json for tray title", e);
  }

  // Create an empty nativeImage for the icon (we will rely on title)
  const icon = nativeImage.createEmpty();

  const mb = menubar({
    index: `file://${path.join(__dirname, 'dist', 'index.html')}`,
    icon: icon,
    browserWindow: {
      width: 1000,
      height: 800,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    }
  });

  mb.on('ready', () => {
    console.log('Menubar app is ready.');
    mb.tray.setTitle(trayTitle);
  });
});
