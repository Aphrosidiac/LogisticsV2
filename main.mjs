import { app, BrowserWindow, ipcMain } from 'electron'
import { fileURLToPath } from 'url'
import path from 'path'
import fs from 'fs/promises'
import { EventEmitter } from 'events'
import { fork } from 'child_process'
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Simple Electron test - no dependencies on node_modules/electron
console.log('Starting Electron test (ESM)...')
console.log('process.versions:', JSON.stringify(process.versions, null, 2))
console.log('process.type:', process.type)

// Try to load electron
console.log('app object:', app)

if (!app) {
    console.log('ERROR: app is undefined')
    process.exit(1)
}

// ... rest of code needs minor tweaks for ESM if any ...


console.log('Successfully got app and BrowserWindow!')

app.whenReady().then(() => {
    console.log('App ready!')
    const win = new BrowserWindow({
        width: 800,
        height: 600
    })
    win.loadFile('renderer/index.html')
})

app.on('window-all-closed', () => {
    app.quit()
})
