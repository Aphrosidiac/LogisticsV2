const electron = require('electron')
console.log('electron module:', electron)
console.log('app:', electron.app)
console.log('BrowserWindow:', electron.BrowserWindow)

if (electron.app) {
    electron.app.whenReady().then(() => {
        console.log('App is ready!')
        electron.app.quit()
    })
} else {
    console.log('No app module found!')
}
