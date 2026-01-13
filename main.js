const { app, BrowserWindow, ipcMain, net } = require('electron')
const path = require('path')
const fs = require('fs').promises
const { fork } = require('child_process')
const { EventEmitter } = require('events')
// Validate environment
if (typeof app === 'undefined') {
    console.error('FATAL ERROR: electron app is undefined. We are still getting the path string instead of the API.')
    process.exit(1)
}

// ============================================
// STORAGE MODULE
// ============================================

let storagePath = ''

const defaults = {
    config: { sheetsUrl: '', adminNumbers: [] },
    cache: { orders: [], drivers: [], lastDistribution: null, fetchedAt: null },
    logs: []
}

async function initStorage(userDataPath) {
    storagePath = path.join(userDataPath, 'logistics-data')
    try {
        await fs.mkdir(storagePath, { recursive: true })
    } catch (error) {
        // console.error('Failed to create storage directory:', error)
    }
}

function getFilePath(filename) {
    return path.join(storagePath, filename)
}

async function loadJson(filename, defaultValue) {
    try {
        const data = await fs.readFile(getFilePath(filename), 'utf8')
        return JSON.parse(data)
    } catch {
        return defaultValue
    }
}

async function saveJson(filename, data) {
    const filePath = getFilePath(filename)
    await fs.writeFile(filePath + '.tmp', JSON.stringify(data, null, 2), 'utf8')
    await fs.rename(filePath + '.tmp', filePath)
}

const storage = {
    async loadConfig() { return await loadJson('config.json', { ...defaults.config }) },
    async saveConfig(config) {
        const existing = await this.loadConfig()
        await saveJson('config.json', { ...existing, ...config })
    },
    async loadCache() { return await loadJson('cache.json', { ...defaults.cache }) },
    async saveCache(cache) {
        const existing = await this.loadCache()
        await saveJson('cache.json', { ...existing, ...cache })
    },
    async loadLogs() { return await loadJson('logs.json', []) },
    async addLog(type, message) {
        const logs = await this.loadLogs()
        logs.unshift({ id: Date.now(), type, message, timestamp: new Date().toISOString() })
        if (logs.length > 500) logs.length = 500
        await saveJson('logs.json', logs)
    },
    async clearLogs() { await saveJson('logs.json', []) }
}

// ============================================
// WHATSAPP MANAGER
// ============================================

class WhatsAppManager extends EventEmitter {
    constructor(userDataPath) {
        super()
        this.userDataPath = userDataPath
        this.process = null
        this.connected = false
        this.status = 'disconnected'
        this.pendingRequests = new Map()
    }

    start() {
        if (this.process) return

        const processPath = path.join(__dirname, 'whatsapp-process.js')

        this.process = fork(processPath, [], {
            env: { ...process.env, USER_DATA_PATH: this.userDataPath },
            stdio: ['pipe', 'pipe', 'pipe', 'ipc']
        })

        this.process.on('message', (msg) => {
            switch (msg.type) {
                case 'qr':
                    this.status = 'awaiting_scan'
                    this.emit('qr', msg.data)
                    break
                case 'ready':
                    this.connected = true
                    this.status = 'connected'
                    this.emit('ready')
                    break
                case 'authenticated':
                    this.status = 'authenticated'
                    this.emit('authenticated')
                    break
                case 'disconnected':
                    this.connected = false
                    this.status = 'disconnected'
                    this.emit('disconnected', msg.data)
                    break
                case 'error':
                    this.emit('error', msg.data)
                    break
                case 'message_sent':
                    if (msg.requestId && this.pendingRequests.has(msg.requestId)) {
                        this.pendingRequests.get(msg.requestId).resolve(msg.data)
                        this.pendingRequests.delete(msg.requestId)
                    }
                    break
            }
        })

        this.process.on('error', (error) => {
            console.error('WhatsApp process error:', error)
            this.emit('error', error.message)
        })

        this.process.on('exit', (code) => {
            this.process = null
            this.connected = false
            this.status = 'disconnected'
            if (code !== 0) setTimeout(() => this.start(), 5000)
        })
    }

    stop() {
        if (this.process) {
            this.process.send({ type: 'stop' })
            setTimeout(() => { if (this.process) { this.process.kill(); this.process = null } }, 2000)
        }
    }

    getStatus() { return { connected: this.connected, status: this.status } }

    async logout() {
        if (this.process) {
            this.process.send({ type: 'logout' })
            this.connected = false
            this.status = 'disconnected'
        }
    }

    async sendMessage(phoneNumber, message) {
        return new Promise((resolve, reject) => {
            if (!this.process) return reject(new Error('WhatsApp not running'))
            if (!this.connected) return reject(new Error('WhatsApp not connected'))

            const requestId = Date.now().toString() + Math.random().toString(36)
            this.pendingRequests.set(requestId, { resolve, reject })
            setTimeout(() => {
                if (this.pendingRequests.has(requestId)) {
                    this.pendingRequests.delete(requestId)
                    reject(new Error('Message send timeout'))
                }
            }, 30000)
            this.process.send({ type: 'send_message', requestId, phoneNumber, message })
        })
    }
}

// ============================================
// HELPER FUNCTIONS
// ============================================

function extractSheetId(url) {
    if (!url) return null
    const match = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/)
    return match ? match[1] : null
}

function parseGoogleSheetsJson(text) {
    const match = text.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?$/)
    if (!match) throw new Error('Invalid Google Sheets response format')
    const json = JSON.parse(match[1])
    if (json.status === 'error') throw new Error(json.errors?.[0]?.message || 'API error')
    const table = json.table
    if (!table || !table.rows) return { headers: [], rows: [] }
    const headers = table.cols.map(col => col.label || col.id || '')
    const rows = table.rows.map(row => {
        const rowData = {}
        row.c.forEach((cell, i) => { rowData[headers[i]] = cell ? (cell.v ?? cell.f ?? '') : '' })
        return rowData
    })
    return { headers, rows }
}

function validateOrders(data) {
    const { headers, rows } = data
    const palletsCol = headers.findIndex(h => h.toLowerCase() === 'pallets')
    const zoneCol = headers.findIndex(h => h.toLowerCase() === 'zone')
    if (palletsCol === -1) return { error: 'Orders sheet missing PALLETS column' }
    if (zoneCol === -1) return { error: 'Orders sheet missing ZONE column' }

    const orders = []
    for (let i = 0; i < rows.length; i++) {
        let pallets = parseInt(rows[i][headers[palletsCol]], 10)
        if (isNaN(pallets)) pallets = 0 // Handle empty or bad pallet counts gracefully

        const zone = String(rows[i][headers[zoneCol]] || 'Unassigned').trim()

        // Skip completely empty rows
        if (!zone && pallets === 0) continue

        // if (pallets < 0) ... allow negative? probably not.
        orders.push({ id: i + 1, pallets, zone, raw: rows[i] })
    }
    return orders.length ? { data: orders } : { error: 'No valid orders' }
}

function validateDrivers(data) {
    const { headers, rows } = data
    const nameIdx = headers.findIndex(h => h.toLowerCase().includes('name'))
    const idIdx = headers.findIndex(h => h.toLowerCase().includes('id'))
    const drivers = []
    for (const row of rows) {
        // Headers might be A/B/C, so use index 0 for Name.
        // Also skip row if it looks like a header (Name="Driver Name")
        const name = String(row[headers[nameIdx !== -1 ? nameIdx : 0]] || '').trim()
        const id = String(row[headers[idIdx !== -1 ? idIdx : 1]] || '').trim()

        if (!name || name.toLowerCase() === 'driver name' || name.toLowerCase() === 'name') continue

        if (name) drivers.push({ name, identifier: id || name, raw: row })
    }
    return drivers.length ? { data: drivers } : { error: 'No valid drivers' }
}

function formatDistributionMessage(distribution) {
    const now = new Date()
    let msg = `📦 *LOGISTICS DISTRIBUTION*\n📅 ${now.toLocaleDateString()} ${now.toLocaleTimeString()}\n─────────────────\n\n`
    const summary = {}
    for (const d of distribution.distributions) {
        if (!summary[d.driver.name]) summary[d.driver.name] = { zones: [], pallets: 0, orders: 0 }
        summary[d.driver.name].zones.push(d.zone)
        summary[d.driver.name].pallets += d.totalPallets
        summary[d.driver.name].orders += d.orders.length
    }
    for (const [name, s] of Object.entries(summary)) {
        msg += `👤 *${name}*\n   📍 ${s.zones.join(', ')}\n   📦 ${s.orders} orders | 🎯 ${s.pallets} pallets\n\n`
    }
    msg += `─────────────────\n📊 Total: ${distribution.summary.totalOrders} orders, ${distribution.summary.totalPallets} pallets`
    return msg
}

// ============================================
// MAIN WINDOW & IPC
// ============================================

let mainWindow = null
let whatsappManager = null

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1400,
        height: 900,
        minWidth: 1100,
        minHeight: 700,
        backgroundColor: '#0f1419',
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        }
    })
    mainWindow.setMenuBarVisibility(false)
    mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'))
    mainWindow.on('closed', () => { mainWindow = null })
}

// Helper to safely register IPC handlers
function handleIPC(channel, handler) {
    try { ipcMain.removeHandler(channel) } catch (e) { }
    ipcMain.handle(channel, handler)
}

function setupIPC() {
    // Google Sheets
    handleIPC('sheets:fetch', async (e, sheetsUrl) => {
        try {
            const sheetId = extractSheetId(sheetsUrl)
            if (!sheetId) return { success: false, error: 'Invalid URL: Could not extract Sheet ID' }

            const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' }

            console.log(`DEBUG: Fetching orders for ID ${sheetId}...`)
            const ordersRes = await net.fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&gid=0`, { headers })
            if (!ordersRes.ok) throw new Error(`Orders fetch failed: ${ordersRes.status} ${ordersRes.statusText}`)

            const ordersText = await ordersRes.text()
            // console.log('DEBUG: Orders response preview:', ordersText.substring(0, 100))

            const ordersData = parseGoogleSheetsJson(ordersText)
            const orders = validateOrders(ordersData)
            if (orders.error) return { success: false, error: 'Orders Validation: ' + orders.error }

            console.log(`DEBUG: Fetching drivers...`)
            let drivers = { data: [] }
            try {
                // Correct Driver Sheet GID found: 189997645
                const driversRes = await net.fetch(`https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&gid=189997645`, { headers })
                if (driversRes.ok) {
                    const driversData = parseGoogleSheetsJson(await driversRes.text())
                    const parsedDrivers = validateDrivers(driversData)
                    if (!parsedDrivers.error) drivers = parsedDrivers
                }
            } catch (e) {
                console.log('DEBUG: Drivers sheet fetch failed, using defaults/config', e)
            }

            // Fallback: Use stored drivers if sheet failed, OR default drivers
            if (!drivers.data.length) {
                const cfg = await storage.loadConfig()
                if (cfg.manualDrivers && cfg.manualDrivers.length) {
                    drivers.data = cfg.manualDrivers
                } else {
                    // Default fallback so the app works immediately
                    drivers.data = [
                        { name: 'Driver A', identifier: 'D1', raw: [] },
                        { name: 'Driver B', identifier: 'D2', raw: [] },
                        { name: 'Driver C', identifier: 'D3', raw: [] }
                    ]
                }
            }

            await storage.saveCache({ orders: orders.data, drivers: drivers.data, fetchedAt: new Date().toISOString() })
            await storage.saveConfig({ sheetsUrl })
            return { success: true, data: { orders: orders.data, drivers: drivers.data } }
        } catch (err) {
            console.error('FETCH ERROR:', err)
            if (err.cause) console.error('FETCH ERROR CAUSE:', err.cause)
            await storage.addLog('error', `Fetch failed: ${err.message}`)
            return { success: false, error: err.message + (err.cause ? ` (${err.cause.code || err.cause})` : '') }
        }
    })

    // Distribution calculation
    handleIPC('distribution:calculate', async (e, { orders, drivers }) => {
        try {
            if (!orders?.length) return { success: false, error: 'No orders' }
            if (!drivers?.length) return { success: false, error: 'No drivers' }

            // Group by zone
            const zoneGroups = {}
            for (const o of orders) {
                if (!zoneGroups[o.zone]) zoneGroups[o.zone] = { zone: o.zone, orders: [], totalPallets: 0 }
                zoneGroups[o.zone].orders.push(o)
                zoneGroups[o.zone].totalPallets += o.pallets
            }
            const zones = Object.values(zoneGroups).sort((a, b) => b.totalPallets - a.totalPallets)

            // Shuffle drivers and assign zones by pallet balance
            const shuffled = [...drivers].sort(() => Math.random() - 0.5)
            const assignments = shuffled.map(d => ({ driver: d, zones: [], totalPallets: 0 }))

            const distributions = []
            for (const zg of zones) {
                const minDriver = assignments.reduce((min, a) => a.totalPallets < min.totalPallets ? a : min)
                minDriver.zones.push(zg.zone)
                minDriver.totalPallets += zg.totalPallets
                distributions.push({ zone: zg.zone, driver: minDriver.driver, orders: zg.orders, totalPallets: zg.totalPallets })
            }

            const result = {
                distributions,
                unassignedDrivers: assignments.filter(a => !a.zones.length).map(a => a.driver),
                timestamp: new Date().toISOString(),
                summary: {
                    totalOrders: orders.length,
                    totalPallets: orders.reduce((s, o) => s + o.pallets, 0),
                    totalZones: zones.length,
                    assignedDrivers: drivers.length - assignments.filter(a => !a.zones.length).length
                }
            }
            await storage.saveCache({ lastDistribution: result })
            return { success: true, data: result }
        } catch (err) {
            return { success: false, error: err.message }
        }
    })

    // WhatsApp
    handleIPC('whatsapp:getStatus', () => whatsappManager?.getStatus() || { connected: false, status: 'not_initialized' })
    handleIPC('whatsapp:logout', async () => { await whatsappManager?.logout(); return { success: true } })
    handleIPC('whatsapp:sendMessage', async (e, { phoneNumber, message }) => {
        try {
            if (!whatsappManager?.getStatus().connected) return { success: false, error: 'Not connected' }
            const result = await whatsappManager.sendMessage(phoneNumber, message)
            await storage.addLog('message', `Sent to ${phoneNumber}`)
            return result
        } catch (err) {
            await storage.addLog('error', `Send failed: ${err.message}`)
            return { success: false, error: err.message }
        }
    })

    // Admin
    handleIPC('admin:getNumbers', async () => (await storage.loadConfig()).adminNumbers || [])
    handleIPC('admin:saveNumbers', async (e, numbers) => {
        const cfg = await storage.loadConfig()
        cfg.adminNumbers = numbers
        await storage.saveConfig(cfg)
        return { success: true }
    })
    handleIPC('admin:sendNotification', async (e, { distribution }) => {
        try {
            if (!whatsappManager?.getStatus().connected) return { success: false, error: 'Not connected' }
            const cfg = await storage.loadConfig()
            if (!cfg.adminNumbers?.length) return { success: false, error: 'No admin numbers' }

            const message = formatDistributionMessage(distribution)
            const results = []
            for (const num of cfg.adminNumbers) {
                try {
                    const r = await whatsappManager.sendMessage(num, message)
                    results.push({ number: num, ...r })
                } catch (err) {
                    results.push({ number: num, success: false, error: err.message })
                }
            }
            return { success: results.every(r => r.success), results }
        } catch (err) {
            return { success: false, error: err.message }
        }
    })

    // Storage
    handleIPC('storage:getConfig', async () => await storage.loadConfig())
    handleIPC('storage:getCache', async () => await storage.loadCache())
    handleIPC('storage:getLogs', async () => await storage.loadLogs())
    handleIPC('storage:clearLogs', async () => { await storage.clearLogs(); return { success: true } })

    handleIPC('whatsapp:connect', async () => {
        if (!whatsappManager) initWhatsApp()
        whatsappManager.start()
        return { success: true }
    })
}

async function checkExistingWhatsAppSession() {
    const sessionPath = path.join(app.getPath('userData'), 'whatsapp-session')
    try {
        const stats = await fs.stat(sessionPath)
        if (stats.isDirectory()) {
            const files = await fs.readdir(sessionPath)
            // Check if session folder has any files (indicating a previous session)
            return files.length > 0
        }
    } catch (error) {
        // Session folder doesn't exist yet
        return false
    }
    return false
}

function initWhatsApp() {
    if (whatsappManager) return
    whatsappManager = new WhatsAppManager(app.getPath('userData'))
    whatsappManager.on('qr', qr => mainWindow?.webContents.send('whatsapp:qr', qr))
    whatsappManager.on('ready', () => mainWindow?.webContents.send('whatsapp:ready'))
    whatsappManager.on('authenticated', () => mainWindow?.webContents.send('whatsapp:authenticated'))
    whatsappManager.on('disconnected', r => mainWindow?.webContents.send('whatsapp:disconnected', r))
    whatsappManager.on('error', e => mainWindow?.webContents.send('whatsapp:error', e))
}

async function autoConnectWhatsApp() {
    // Wait a bit for window to be fully loaded
    await new Promise(resolve => setTimeout(resolve, 1000))

    const hasSession = await checkExistingWhatsAppSession()
    if (hasSession) {
        console.log('Found existing WhatsApp session, auto-connecting...')
        await storage.addLog('info', 'Auto-connecting to WhatsApp with saved session')
        whatsappManager.start()

        // Notify the renderer about auto-connect attempt
        mainWindow?.webContents.send('whatsapp:auto-connecting')
    } else {
        console.log('No existing WhatsApp session found')
    }
}

// ============================================
// APP LIFECYCLE
// ============================================

const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
    app.quit()
} else {
    app.on('second-instance', () => {
        if (mainWindow) {
            if (mainWindow.isMinimized()) mainWindow.restore()
            mainWindow.focus()
        }
    })

    app.whenReady().then(async () => {
        await initStorage(app.getPath('userData'))
        setupIPC()
        createWindow()
        initWhatsApp() // Initializes manager and event listeners
        await autoConnectWhatsApp() // Auto-connect if session exists
    })

    app.on('window-all-closed', () => {
        whatsappManager?.stop()
        app.quit()
    })
}
