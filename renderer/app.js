// ============================================
// LOGISTICS DISTRIBUTION TOOL - APP.JS
// Vanilla JavaScript - No frameworks
// ============================================

// State
let sheetsData = { orders: [], drivers: [] }
let distribution = null
let adminNumbers = []
let waConnected = false

// ============================================
// INITIALIZATION
// ============================================

document.addEventListener('DOMContentLoaded', async () => {
    setupNavigation()
    setupEventListeners()
    await loadCachedData()
    setupWhatsAppListeners()
})

async function loadCachedData() {
    try {
        const cache = await window.electronAPI.getCache()
        if (cache.orders?.length) {
            sheetsData = { orders: cache.orders, drivers: cache.drivers || [] }
            updateStats()
        }
        if (cache.lastDistribution) {
            distribution = cache.lastDistribution
            renderDistribution()
        }

        const config = await window.electronAPI.getConfig()
        if (config.sheetsUrl) {
            document.getElementById('sheets-url').value = config.sheetsUrl
        }

        adminNumbers = await window.electronAPI.getAdminNumbers() || []
        renderPhoneChips()
        updateRequirements()

        const status = await window.electronAPI.getWhatsAppStatus()
        updateWAStatus(status.connected)

        await loadLogs()
    } catch (err) {
        console.error('Failed to load cached data:', err)
    }
}

// ============================================
// NAVIGATION
// ============================================

function setupNavigation() {
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            showSection(btn.dataset.section)
        })
    })
}

function showSection(sectionId) {
    document.querySelectorAll('.section').forEach(s => s.classList.remove('active'))
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'))

    document.getElementById(`section-${sectionId}`).classList.add('active')
    document.querySelector(`[data-section="${sectionId}"]`).classList.add('active')
}

// ============================================
// STATS
// ============================================

function updateStats() {
    document.getElementById('stat-orders').textContent = sheetsData.orders.length
    document.getElementById('stat-drivers').textContent = sheetsData.drivers.length

    const totalPallets = sheetsData.orders.reduce((sum, o) => sum + o.pallets, 0)
    document.getElementById('stat-pallets').textContent = totalPallets

    const zones = new Set(sheetsData.orders.map(o => o.zone))
    document.getElementById('stat-zones').textContent = zones.size
}

// ============================================
// GOOGLE SHEETS
// ============================================

function setupEventListeners() {
    // Sheets
    document.getElementById('btn-fetch').addEventListener('click', fetchSheets)

    // Distribution
    document.getElementById('btn-calculate').addEventListener('click', calculateDistribution)

    // WhatsApp
    document.getElementById('btn-connect-wa').addEventListener('click', startWhatsAppConnection)
    document.getElementById('btn-disconnect').addEventListener('click', disconnectWhatsApp)

    // Admin
    document.getElementById('btn-add-phone').addEventListener('click', addPhoneNumber)
    document.getElementById('new-phone').addEventListener('keypress', e => {
        if (e.key === 'Enter') addPhoneNumber()
    })
    document.getElementById('btn-preview').addEventListener('click', previewMessage)
    document.getElementById('btn-send').addEventListener('click', sendNotification)
    document.getElementById('btn-confirm-send').addEventListener('click', confirmAndSend)

    // Logs
    document.getElementById('btn-clear-logs').addEventListener('click', clearLogs)
}

async function fetchSheets() {
    const url = document.getElementById('sheets-url').value.trim()
    if (!url) {
        showResult('sheets-result', 'Please enter a Google Sheets URL', 'error')
        return
    }

    const btn = document.getElementById('btn-fetch')
    btn.disabled = true
    btn.textContent = '⏳ Fetching...'

    try {
        const result = await window.electronAPI.fetchSheets(url)

        if (result.success) {
            sheetsData = result.data
            updateStats()

            // Auto-calculate and show distribution
            await calculateDistribution()
            showSection('distribution')
        } else {
            showResult('sheets-result', `❌ ${result.error}`, 'error')
        }
    } catch (err) {
        showResult('sheets-result', `❌ ${err.message}`, 'error')
    } finally {
        btn.disabled = false
        btn.textContent = '📥 Fetch Data'
    }
}

function renderDataPreview() {
    const container = document.getElementById('data-preview')

    let html = `
    <div style="margin-top: 24px; display: flex; justify-content: space-between; align-items: center;">
        <h3 style="margin:0">Data Preview</h3>
        <button class="btn btn-primary" onclick="showSection('distribution'); calculateDistribution()">
             🚀 Proceed to Distribution
        </button>
    </div>
    <div class="two-columns" style="margin-top: 16px;">`

    // Orders table
    html += `<div class="driver-card" style="padding: 0; overflow: hidden; margin-bottom: 0;">
    <div style="padding: 16px 20px; border-bottom: 1px solid var(--border); background: rgba(59, 130, 246, 0.1);">
        <h3 style="margin:0; color: #60a5fa;">📦 Orders (${sheetsData.orders.length})</h3>
    </div>
    <div class="driver-table-wrapper" style="border:none; border-radius:0;">
      <table class="driver-table">
        <thead><tr><th>#</th><th>Pallets</th><th>Zone</th></tr></thead>
        <tbody>`

    sheetsData.orders.slice(0, 50).forEach(o => {
        html += `<tr>
            <td class="data-dim">${o.id}</td>
            <td><b>${o.pallets}</b></td>
            <td><span class="zone-badge">Zone ${o.zone}</span></td>
        </tr>`
    })

    if (sheetsData.orders.length > 50) {
        html += `<tr><td colspan="3" style="text-align:center;color:var(--text-secondary); padding: 12px;">... and ${sheetsData.orders.length - 50} more</td></tr>`
    }

    html += '</tbody></table></div></div>'

    // Drivers table
    html += `<div class="driver-card" style="padding: 0; overflow: hidden; margin-bottom: 0;">
    <div style="padding: 16px 20px; border-bottom: 1px solid var(--border); background: rgba(139, 92, 246, 0.1);">
        <h3 style="margin:0; color: #a78bfa;">👤 Drivers (${sheetsData.drivers.length})</h3>
    </div>
    <div class="driver-table-wrapper" style="border:none; border-radius:0;">
      <table class="driver-table">
        <thead><tr><th>Name</th><th>Identifier</th></tr></thead>
        <tbody>`

    sheetsData.drivers.forEach(d => {
        html += `<tr>
            <td style="font-weight:600">${d.name}</td>
            <td class="data-dim">${d.identifier}</td>
        </tr>`
    })

    html += '</tbody></table></div></div></div>'

    container.innerHTML = html
}

// ============================================
// DISTRIBUTION
// ============================================

async function calculateDistribution() {
    if (!sheetsData.orders.length || !sheetsData.drivers.length) {
        showResult('distribution-result', '❌ Please fetch orders and drivers first', 'error')
        return
    }

    const btn = document.getElementById('btn-calculate')
    btn.disabled = true
    btn.textContent = '⏳ Calculating...'

    try {
        const result = await window.electronAPI.calculateDistribution({
            orders: sheetsData.orders,
            drivers: sheetsData.drivers
        })

        if (result.success) {
            distribution = result.data
            renderDistribution()
            updateStats()
            updateRequirements()
        } else {
            showResult('distribution-result', `❌ ${result.error}`, 'error')
        }
    } catch (err) {
        showResult('distribution-result', `❌ ${err.message}`, 'error')
    } finally {
        btn.disabled = false
        btn.textContent = '🎲 Calculate Distribution'
    }
}

function renderDistribution() {
    if (!distribution) return

    const container = document.getElementById('distribution-result')

    // Group by Driver
    const driverGroups = {}
    distribution.distributions.forEach(d => {
        const id = d.driver.identifier || d.driver.name
        if (!driverGroups[id]) {
            driverGroups[id] = {
                driver: d.driver,
                zones: new Set(),
                orders: [],
                totalPallets: 0
            }
        }
        driverGroups[id].zones.add(d.zone)
        driverGroups[id].orders.push(...d.orders)
        driverGroups[id].totalPallets += d.totalPallets
    })

    let html = `
    <div class="distribution-header">
        <h3 style="margin:0">Distribution Results</h3>
        <div class="export-actions">
            <button class="btn-outline">⬇ CSV</button>
            <button class="btn-outline">⬇ Excel</button>
            <button class="btn-outline">⬇ JSON</button>
        </div>
    </div>
    <div class="drivers-list">`

    Object.values(driverGroups).forEach(group => {
        const zones = Array.from(group.zones).sort().join(', ')

        html += `
        <div class="driver-card">
            <div class="driver-header">
                <div class="driver-info">
                    <div class="driver-name-row">
                        <span class="driver-name">${group.driver.name}</span>
                        ${Array.from(group.zones).map(z => `<span class="zone-badge">Zone ${z}</span>`).join('')}
                    </div>
                    <div class="lorry-info">
                        <span>🚛 ${group.driver.identifier || 'No ID'}</span>
                    </div>
                </div>
                <div class="driver-stats-block">
                    <div class="stat-box">
                        <div class="stat-box-label">ORDERS</div>
                        <div class="stat-box-value">${group.orders.length}</div>
                    </div>
                    <div class="stat-box highlight">
                        <div class="stat-box-label">PALLETS</div>
                        <div class="stat-box-value">${group.totalPallets}</div>
                    </div>
                </div>
            </div>

            <div class="driver-table-wrapper">
                <table class="driver-table">
                    <thead>
                        <tr>
                            <th>Date</th>
                            <th>Pickup</th>
                            <th>Delivery</th>
                            <th>Invoice</th>
                            <th>Pallets</th>
                            <th>Zone</th>
                        </tr>
                    </thead>
                    <tbody>`

        group.orders.forEach(o => {
            // Safe access to raw data fields (case insensitive matching if needed, but assuming headers match)
            // Main.js sends 'raw' map. Let's try to match standard names.
            // Headers: DATE, PICKUP, DELIVERY, INVOICE, PALLETS, ZONE
            const raw = o.raw || {}

            // Helper to get case-insensitive property
            const get = (key) => {
                // Determine key from standard headers
                return raw[key] || raw[key.toLowerCase()] || raw[key.toUpperCase()] || '-'
            }

            // Date formatting
            let dateStr = get('DATE')
            if (dateStr && dateStr.includes('Date')) {
                // Clean up "Date(2025,0,11)" -> "11/01/2025" style if possible, or just Show simple
                // For now, let's just show it. Or try to parse if standard string.
                try {
                    // If it comes from Google Visualization JSON as "Date(y,m,d)", we might want to formatting it.
                    const matches = dateStr.match(/Date\((\d+),(\d+),(\d+)\)/)
                    if (matches) {
                        dateStr = `${matches[3].padStart(2, '0')}/${(parseInt(matches[2]) + 1).toString().padStart(2, '0')}/${matches[1]}`
                    }
                } catch (e) { }
            }

            html += `
                <tr>
                    <td class="data-dim">${dateStr}</td>
                    <td>${get('PICKUP')}</td>
                    <td>${get('DELIVERY')}</td>
                    <td class="data-dim">${get('INVOICE')}</td>
                    <td><b>${o.pallets}</b></td>
                    <td><div class="zone-circle">${o.zone.charAt(0)}</div></td>
                </tr>`
        })

        html += `
                    </tbody>
                </table>
            </div>
        </div>`
    })

    html += '</div>'

    if (distribution.unassignedDrivers?.length) {
        html += `<div class="alert alert-info" style="margin-top: 24px;">
            ⚠️ Unassigned Drivers: ${distribution.unassignedDrivers.map(d => d.name).join(', ')}
        </div>`
    }

    container.innerHTML = html
}

// ============================================
// WHATSAPP
// ============================================

function setupWhatsAppListeners() {
    window.electronAPI.onWhatsAppQR(qr => {
        document.getElementById('qr-loading').style.display = 'none'
        const qrImg = document.getElementById('qr-code')
        qrImg.src = qr
        qrImg.style.display = 'block'
    })

    window.electronAPI.onWhatsAppReady(() => {
        updateWAStatus(true)
    })

    window.electronAPI.onWhatsAppDisconnected(() => {
        updateWAStatus(false)
    })

    window.electronAPI.onWhatsAppError(err => {
        console.error('WhatsApp error:', err)
    })

    window.electronAPI.onWhatsAppAutoConnecting(() => {
        console.log('Auto-connecting to WhatsApp...')
        // Show reconnecting status if on WhatsApp section
        const waStartContainer = document.getElementById('wa-start-container')
        if (waStartContainer) {
            waStartContainer.innerHTML = '<p style="color: #25D366; text-align: center;">🔄 Reconnecting to WhatsApp session...</p>'
        }
    })
}

async function startWhatsAppConnection() {
    const btn = document.getElementById('btn-connect-wa')
    btn.disabled = true
    btn.textContent = 'Starting...'

    try {
        await window.electronAPI.connectWhatsApp()

        document.getElementById('wa-start-container').style.display = 'none'
        document.getElementById('qr-container').style.display = 'block'
        document.getElementById('wa-instructions').style.display = 'block'

    } catch (err) {
        console.error(err)
        btn.disabled = false
        btn.textContent = 'Generate QR Code'
        alert('Failed to start WhatsApp: ' + err.message)
    }
}

function updateWAStatus(connected) {
    waConnected = connected

    const indicator = document.getElementById('wa-status')
    indicator.className = 'status-indicator ' + (connected ? 'connected' : 'disconnected')
    indicator.innerHTML = `<span class="status-dot"></span><span>WhatsApp ${connected ? 'Connected' : 'Disconnected'}</span>`

    // Reset views
    document.getElementById('wa-start-container').style.display = 'none'
    document.getElementById('qr-container').style.display = 'none'
    document.getElementById('wa-connected').style.display = 'none'
    document.getElementById('wa-instructions').style.display = 'none'

    if (connected) {
        document.getElementById('wa-connected').style.display = 'block'
    } else {
        // If not connected, show start button (default state)
        document.getElementById('wa-start-container').style.display = 'block'
        document.getElementById('btn-connect-wa').disabled = false
        document.getElementById('btn-connect-wa').textContent = 'Generate QR Code'

        // Hide QR elements
        document.getElementById('qr-loading').style.display = 'block'
        document.getElementById('qr-code').style.display = 'none'
    }

    updateRequirements()
}

async function disconnectWhatsApp() {
    await window.electronAPI.logoutWhatsApp()
    updateWAStatus(false)
}

// ============================================
// ADMIN SETTINGS
// ============================================

function renderPhoneChips() {
    const container = document.getElementById('phone-chips')

    if (!adminNumbers.length) {
        container.innerHTML = '<span style="color: var(--text-secondary)">No admin numbers added</span>'
        return
    }

    container.innerHTML = adminNumbers.map(num => `
    <div class="phone-chip">
      <span>+${num}</span>
      <button onclick="removePhone('${num}')">×</button>
    </div>
  `).join('')
}

async function addPhoneNumber() {
    const input = document.getElementById('new-phone')
    const num = input.value.replace(/\D/g, '').trim()

    if (num.length < 10 || num.length > 15) {
        alert('Please enter a valid phone number (10-15 digits)')
        return
    }

    if (adminNumbers.includes(num)) {
        alert('Number already added')
        return
    }

    adminNumbers.push(num)
    await window.electronAPI.saveAdminNumbers(adminNumbers)
    input.value = ''
    renderPhoneChips()
    updateRequirements()
}

async function removePhone(num) {
    adminNumbers = adminNumbers.filter(n => n !== num)
    await window.electronAPI.saveAdminNumbers(adminNumbers)
    renderPhoneChips()
    updateRequirements()
}

function updateRequirements() {
    document.getElementById('req-wa').innerHTML = (waConnected ? '✅' : '❌') + ' WhatsApp Connected'
    document.getElementById('req-admin').innerHTML = (adminNumbers.length ? '✅' : '❌') + ' Admin Numbers Added'
    document.getElementById('req-dist').innerHTML = (distribution ? '✅' : '❌') + ' Distribution Calculated'

    const canSend = waConnected && adminNumbers.length && distribution
    document.getElementById('btn-send').disabled = !canSend
    document.getElementById('btn-preview').disabled = !distribution
}

function previewMessage() {
    if (!distribution) return

    const message = formatMessagePreview()
    document.getElementById('message-preview').textContent = message
    document.getElementById('message-preview-modal').style.display = 'flex'
}

function closeModal() {
    document.getElementById('message-preview-modal').style.display = 'none'
}

function formatMessagePreview() {
    const now = new Date()
    let msg = `📦 LOGISTICS DISTRIBUTION\n📅 ${now.toLocaleDateString()} ${now.toLocaleTimeString()}\n─────────────────\n\n`

    const summary = {}
    distribution.distributions.forEach(d => {
        if (!summary[d.driver.name]) summary[d.driver.name] = { zones: [], pallets: 0, orders: 0 }
        summary[d.driver.name].zones.push(d.zone)
        summary[d.driver.name].pallets += d.totalPallets
        summary[d.driver.name].orders += d.orders.length
    })

    Object.entries(summary).forEach(([name, s]) => {
        msg += `👤 ${name}\n   📍 ${s.zones.join(', ')}\n   📦 ${s.orders} orders | 🎯 ${s.pallets} pallets\n\n`
    })

    msg += `─────────────────\n📊 Total: ${distribution.summary.totalOrders} orders, ${distribution.summary.totalPallets} pallets`
    return msg
}

async function confirmAndSend() {
    closeModal()
    await sendNotification()
}

async function sendNotification() {
    if (!distribution || !waConnected || !adminNumbers.length) return

    const btn = document.getElementById('btn-send')
    btn.disabled = true
    btn.textContent = '⏳ Sending...'

    try {
        const result = await window.electronAPI.sendAdminNotification({ distribution })

        if (result.success) {
            showResult('send-result', `✅ Sent to ${result.results.length} admin(s)`, 'success')
        } else {
            showResult('send-result', `⚠️ ${result.error || 'Some messages failed'}`, 'error')
        }
    } catch (err) {
        showResult('send-result', `❌ ${err.message}`, 'error')
    } finally {
        btn.disabled = false
        btn.textContent = '📨 Send to All Admins'
        await loadLogs()
    }
}

// ============================================
// LOGS
// ============================================

async function loadLogs() {
    try {
        const logs = await window.electronAPI.getLogs()
        const container = document.getElementById('logs-list')

        if (!logs.length) {
            container.innerHTML = '<div style="text-align:center;padding:40px;color:var(--text-secondary)">No logs yet</div>'
            return
        }

        container.innerHTML = logs.slice(0, 50).map(log => `
      <div class="log-item">
        <div class="log-icon ${log.type}">${log.type === 'message' ? '💬' : '❌'}</div>
        <div class="log-message">${log.message}</div>
        <div class="log-time">${new Date(log.timestamp).toLocaleString()}</div>
      </div>
    `).join('')
    } catch (err) {
        console.error('Failed to load logs:', err)
    }
}

async function clearLogs() {
    await window.electronAPI.clearLogs()
    await loadLogs()
}

// ============================================
// HELPERS
// ============================================

function showResult(elementId, message, type) {
    const el = document.getElementById(elementId)
    el.innerHTML = `<div class="alert alert-${type === 'success' ? 'success' : 'error'}">${message}</div>`
}

// Make functions available globally for onclick handlers
window.showSection = showSection
window.removePhone = removePhone
window.closeModal = closeModal
