// ============================================
// CONFIG REPOSITORY
// Handles application configuration storage
// ============================================

class ConfigRepository {
    constructor(db) {
        this.db = db;
    }

    // Get a configuration value
    get(key) {
        const row = this.db.queryOne(
            'SELECT value FROM config WHERE key = ?',
            [key]
        );
        return row ? row.value : null;
    }

    // Set a configuration value
    set(key, value) {
        this.db.execute(
            `INSERT INTO config (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = ?`,
            [key, value, new Date().toISOString(), value, new Date().toISOString()]
        );
    }

    // Get all configuration
    getAll() {
        const rows = this.db.query('SELECT key, value FROM config');
        const config = {};
        for (const row of rows) {
            config[row.key] = row.value;
        }
        return config;
    }

    // Delete a configuration key
    delete(key) {
        const result = this.db.execute('DELETE FROM config WHERE key = ?', [key]);
        return result.changes > 0;
    }

    // Get admin numbers
    getAdminNumbers() {
        const rows = this.db.query(
            'SELECT phone_number FROM admin_numbers WHERE active = 1'
        );
        return rows.map(row => row.phone_number);
    }

    // Add admin number
    addAdminNumber(phoneNumber, name = null) {
        this.db.execute(
            `INSERT INTO admin_numbers (phone_number, name, active, added_at)
             VALUES (?, ?, 1, ?)
             ON CONFLICT(phone_number) DO UPDATE SET active = 1`,
            [phoneNumber, name, new Date().toISOString()]
        );
    }

    // Remove admin number
    removeAdminNumber(phoneNumber) {
        const result = this.db.execute(
            'UPDATE admin_numbers SET active = 0 WHERE phone_number = ?',
            [phoneNumber]
        );
        return result.changes > 0;
    }

    // Get cached orders
    getCachedOrders() {
        const row = this.db.queryOne(
            'SELECT value FROM cache_entries WHERE key = ?',
            ['orders']
        );
        return row ? JSON.parse(row.value) : [];
    }

    // Set cached orders
    setCachedOrders(orders) {
        this.db.execute(
            `INSERT INTO cache_entries (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = ?`,
            ['orders', JSON.stringify(orders), new Date().toISOString(),
             JSON.stringify(orders), new Date().toISOString()]
        );
    }

    // Get cached drivers
    getCachedDrivers() {
        const row = this.db.queryOne(
            'SELECT value FROM cache_entries WHERE key = ?',
            ['drivers']
        );
        return row ? JSON.parse(row.value) : [];
    }

    // Set cached drivers
    setCachedDrivers(drivers) {
        this.db.execute(
            `INSERT INTO cache_entries (key, value, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(key) DO UPDATE SET value = ?, updated_at = ?`,
            ['drivers', JSON.stringify(drivers), new Date().toISOString(),
             JSON.stringify(drivers), new Date().toISOString()]
        );
    }
}

module.exports = ConfigRepository;
