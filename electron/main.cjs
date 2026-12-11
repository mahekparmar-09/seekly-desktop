
const { app, BrowserWindow, globalShortcut, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

// Detect whether Windows launched Seekly in hidden mode
const isHiddenStartup = process.argv.includes('--hidden');

// Enforce single instance
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  app.quit();
  process.exit(0);
}

let mainWindow = null;
const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

function showWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createSearchWindow();
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  if (!mainWindow.isVisible()) {
    mainWindow.show();
  }

  mainWindow.setAlwaysOnTop(true);
  mainWindow.focus();
  mainWindow.setAlwaysOnTop(false);

  if (mainWindow.webContents && !mainWindow.webContents.isDestroyed()) {
    mainWindow.webContents.send('window:shown');
  }
}

function hideWindow() {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
    mainWindow.hide();
  }
}

function toggleWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createSearchWindow();
    return;
  }

  if (!mainWindow.isVisible() || mainWindow.isMinimized()) {
    showWindow();
  } else {
    if (mainWindow.isFocused()) {
      hideWindow();
    } else {
      showWindow();
    }
  }
}

function createSearchWindow() {
  const iconPath = path.join(__dirname, '../assets/branding/seekly-icon.ico');

  mainWindow = new BrowserWindow({
    width: 980,
    height: 640,
    minWidth: 780,
    minHeight: 500,
    frame: false,
    transparent: false,
    backgroundColor: '#18191D',
    icon: iconPath,
    alwaysOnTop: false,
    resizable: true,
    maximizable: true,
    minimizable: true,
    show: false,
    center: true,
    hasShadow: true,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  // Load application
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const distIndexPath = path.join(__dirname, '../dist/index.html');

  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else if (fs.existsSync(distIndexPath)) {
    mainWindow.loadFile(distIndexPath);
  } else {
    mainWindow.loadURL('http://localhost:5173');
  }

  // Show automatically only when NOT launched by Windows startup
  mainWindow.once('ready-to-show', () => {
    if (!isHiddenStartup) {
      showWindow();
    }
  });

  // Maximize notification
  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('window:maximized', true);
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
      mainWindow.webContents.send('window:maximized', false);
    }
  });

  // Hide instead of closing
  mainWindow.on('close', (e) => {
    if (!app.isQuitting) {
      e.preventDefault();
      hideWindow();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Initialize IPC handlers
  try {
    const { setupIpcHandlers } = require('./ipcHandlers.cjs');
    setupIpcHandlers(mainWindow);
  } catch (err) {
    console.warn('IPC handlers initialization deferred or warning:', err.message);
  }
}

// Handle second application launch
app.on('second-instance', (event, commandLine) => {
  // Ignore duplicate Windows background startup launches
  if (commandLine && commandLine.includes('--hidden')) {
    return;
  }

  showWindow();
});

app.whenReady().then(() => {

  // ==========================================
  // WINDOWS STARTUP INTEGRATION
  // ==========================================

  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({
        openAtLogin: true,
        path: app.getPath('exe'),
        args: ['--hidden']
      });

      console.log('[Seekly] Windows startup enabled.');
    } catch (err) {
      console.error('[Seekly] Startup configuration failed:', err);
    }
  }

  // Create search window
  createSearchWindow();

  // ==========================================
  // GLOBAL KEYBOARD SHORTCUTS
  // ==========================================

  const shortcuts = ['CommandOrControl+Space', 'Alt+Space'];

  shortcuts.forEach((sc) => {
    try {
      const registered = globalShortcut.register(sc, () => {
        toggleWindow();
      });

      if (registered) {
        console.log(`[Seekly] Global shortcut ${sc} registered successfully.`);
      } else {
        console.warn(`[Seekly] Failed to register ${sc}.`);
      }
    } catch (err) {
      console.warn(`[Seekly] Error registering ${sc}:`, err.message);
    }
  });

  // ==========================================
  // WINDOW CONTROL IPC HANDLERS
  // ==========================================

  ipcMain.handle('window:hide', () => {
    hideWindow();
    return true;
  });

  ipcMain.handle('window:show', () => {
    showWindow();
    return true;
  });

  ipcMain.handle('window:toggle', () => {
    toggleWindow();
    return true;
  });

  ipcMain.handle('window:minimize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.minimize();
    }
    return true;
  });

  ipcMain.handle('window:maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMaximized()) {
        mainWindow.unmaximize();
      } else {
        mainWindow.maximize();
      }
      return mainWindow.isMaximized();
    }
    return false;
  });

  ipcMain.handle('window:isMaximized', () => {
    return mainWindow && !mainWindow.isDestroyed()
      ? mainWindow.isMaximized()
      : false;
  });

  // Application activation
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createSearchWindow();
    } else {
      showWindow();
    }
  });
});

// ==========================================
// APPLICATION LIFECYCLE
// ==========================================

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

// Keep application running in background
app.on('window-all-closed', () => {
});
