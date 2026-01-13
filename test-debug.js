// Force loading electron from Electron's built-in module, not node_modules
// This workaround is needed because node_modules/electron shadows the built-in

// Check if we're in an Electron environment
const isElectron = process.versions && process.versions.electron

if (!isElectron) {
    console.error('This app must be run with Electron!')
    process.exit(1)
}

// Method: temporarily remove node_modules/electron from require cache and module paths
const Module = require('module')
const path = require('path')

// Get the electron package location and remove it from paths
const electronPackage = path.join(__dirname, 'node_modules', 'electron')
const originalPaths = Module._nodeModulePaths

// Override module resolution for 'electron'
const originalResolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, isMain, options) {
    // For 'electron' request, point to a non-existent path to force built-in resolution
    if (request === 'electron') {
        // Return the built-in electron module identifier
        // Electron recognizes 'electron' as a built-in module when the npm package isn't found
        try {
            // First try to load from built-in
            return originalResolve.call(this, 'electron', null, false, options)
        } catch (e) {
            // If that fails, it means we're stuck with npm package
        }
    }
    return originalResolve.call(this, request, parent, isMain, options)
}

console.log('process.versions.electron:', process.versions.electron)

// Now try requiring electron
const electron = require('electron')
console.log('electron:', typeof electron, electron)
