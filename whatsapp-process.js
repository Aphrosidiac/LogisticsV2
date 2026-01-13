/**
 * WhatsApp Process - Runs isolated from Electron main process
 */
const { Client, LocalAuth } = require('whatsapp-web.js')
const qrcode = require('qrcode')
const path = require('path')

const userDataPath = process.env.USER_DATA_PATH || '.'
const sessionPath = path.join(userDataPath, 'whatsapp-session')

let client = null

async function initClient() {
    client = new Client({
        authStrategy: new LocalAuth({ dataPath: sessionPath }),
        puppeteer: {
            headless: true,
            args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
        }
    })

    client.on('qr', async (qr) => {
        try {
            const qrDataUrl = await qrcode.toDataURL(qr, { width: 256, margin: 2 })
            process.send({ type: 'qr', data: qrDataUrl })
        } catch (e) {
            process.send({ type: 'error', data: 'Failed to generate QR' })
        }
    })

    client.on('ready', () => process.send({ type: 'ready' }))
    client.on('authenticated', () => process.send({ type: 'authenticated' }))
    client.on('auth_failure', (msg) => process.send({ type: 'error', data: `Auth failed: ${msg}` }))
    client.on('disconnected', (reason) => process.send({ type: 'disconnected', data: reason }))

    try {
        await client.initialize()
    } catch (err) {
        process.send({ type: 'error', data: `Init failed: ${err.message}` })
    }
}

async function sendMessage(requestId, phoneNumber, message) {
    try {
        if (!client) throw new Error('Client not initialized')
        let num = phoneNumber.replace(/[^0-9]/g, '')
        if (!num.includes('@')) num += '@c.us'

        const isRegistered = await client.isRegisteredUser(num)
        if (!isRegistered) throw new Error(`${phoneNumber} not on WhatsApp`)

        await client.sendMessage(num, message)
        process.send({ type: 'message_sent', requestId, data: { success: true } })
    } catch (err) {
        process.send({ type: 'message_sent', requestId, data: { success: false, error: err.message } })
    }
}

process.on('message', async (msg) => {
    switch (msg.type) {
        case 'send_message': await sendMessage(msg.requestId, msg.phoneNumber, msg.message); break
        case 'logout': if (client) await client.logout(); break
        case 'stop': if (client) await client.destroy(); process.exit(0); break
    }
})

process.on('uncaughtException', (e) => process.send({ type: 'error', data: `Error: ${e.message}` }))
process.on('unhandledRejection', (r) => process.send({ type: 'error', data: `Rejection: ${r}` }))

initClient()
