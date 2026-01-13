# Logistics Distribution Tool

A Windows desktop application built with Electron.js to automate logistics order distribution and sending WhatsApp notifications to drivers/admins.

## Features
- **Google Sheets Integration**: Fetch orders and drivers directly from a Google Sheet.
- **Auto-Distribution**: Automatically assigns zones to drivers to balance the pallet load.
- **WhatsApp Integration**: Send distribution summaries to admins via WhatsApp (requires linking device).
- **Local Storage**: Caches data and configuration locally.
- **Dark Mode UI**: Modern, clean interface.

## Installation

1. **Prerequisites**: 
   - Node.js (v18 or later) installed.
   - Google Chrome (for WhatsApp Web).

2. **Setup**:
   ```bash
   # Install dependencies
   npm install
   ```

3. **Running**:
   ```bash
   # Start the application
   npm start
   ```
   *Note: If you encounter an error about `ELECTRON_RUN_AS_NODE`, the start command in `package.json` automatically handles it.*

## Data Structure Requirements

The application expects a Google Sheet with **two tabs**:

### Tab 1: Orders (gid=0)
Must contain the following columns:
- **`PALLETS`**: Number of pallets (numeric).
- **`ZONE`**: The destination zone (text).

*Example:*
| ORDER NO | ZONE | PALLETS |
|----------|------|---------|
| 1001     | North| 5       |
| 1002     | East | 3       |

### Tab 2: Drivers (gid=1)
Must contain:
- **`Name`** or **`Driver Name`**: Name of the driver.
- **`ID`** or **`Identifier`**: Unique ID (optional, defaults to name).

*Example:*
| Driver Name | ID   |
|-------------|------|
| John Doe    | D001 |
| Jane Smith  | D002 |

## Troubleshooting

- **"Fetch Failed"**: 
  - Ensure the Google Sheet is **Public** ("Anyone with the link can view").
  - Ensure you copied the full URL.
  - Check your internet connection.

- **"WhatsApp Disconnected"**:
  - Go to the WhatsApp tab and scan the QR code again.
  - If it takes too long, click "Disconnect" and retry.

## License
Proprietary software.
