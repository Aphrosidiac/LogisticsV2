const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('electronAPI', {
    // Sheets
    fetchSheets: (url) => ipcRenderer.invoke('sheets:fetch', url),

    // Distribution
    calculateDistribution: (data) => ipcRenderer.invoke('distribution:calculate', data),

    // WhatsApp
    connectWhatsApp: () => ipcRenderer.invoke('whatsapp:connect'),
    getWhatsAppStatus: () => ipcRenderer.invoke('whatsapp:getStatus'),
    logoutWhatsApp: () => ipcRenderer.invoke('whatsapp:logout'),
    sendWhatsAppMessage: (data) => ipcRenderer.invoke('whatsapp:sendMessage', data),

    onWhatsAppQR: (cb) => { ipcRenderer.on('whatsapp:qr', (e, qr) => cb(qr)); return () => ipcRenderer.removeAllListeners('whatsapp:qr') },
    onWhatsAppReady: (cb) => { ipcRenderer.on('whatsapp:ready', () => cb()); return () => ipcRenderer.removeAllListeners('whatsapp:ready') },
    onWhatsAppDisconnected: (cb) => { ipcRenderer.on('whatsapp:disconnected', (e, r) => cb(r)); return () => ipcRenderer.removeAllListeners('whatsapp:disconnected') },
    onWhatsAppError: (cb) => { ipcRenderer.on('whatsapp:error', (e, err) => cb(err)); return () => ipcRenderer.removeAllListeners('whatsapp:error') },
    onWhatsAppAutoConnecting: (cb) => { ipcRenderer.on('whatsapp:auto-connecting', () => cb()); return () => ipcRenderer.removeAllListeners('whatsapp:auto-connecting') },

    // Admin
    getAdminNumbers: () => ipcRenderer.invoke('admin:getNumbers'),
    saveAdminNumbers: (nums) => ipcRenderer.invoke('admin:saveNumbers', nums),
    sendAdminNotification: (data) => ipcRenderer.invoke('admin:sendNotification', data),

    // Storage
    getConfig: () => ipcRenderer.invoke('storage:getConfig'),
    getCache: () => ipcRenderer.invoke('storage:getCache'),
    getLogs: () => ipcRenderer.invoke('storage:getLogs'),
    clearLogs: () => ipcRenderer.invoke('storage:clearLogs')
})
