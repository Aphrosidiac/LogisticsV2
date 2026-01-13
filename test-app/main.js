const { app, BrowserWindow } = require('electron')

console.log('process.type:', process.type)
console.log('app:', app)

app.whenReady().then(() => {
    console.log('App ready!')
    const win = new BrowserWindow({ width: 400, height: 300 })
    win.loadURL('data:text/html,<h1>Hello Electron!</h1>')
})

app.on('window-all-closed', () => app.quit())
