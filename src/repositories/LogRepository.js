// ============================================
// LOG REPOSITORY
// Handles structured logging to database
// ============================================

class LogRepository {
    constructor(db) {
        this.db = db;
    }

    // Add a log entry
    log(level, category, message, details = null) {
        try {
            this.db.execute(
                `INSERT INTO logs (level, category, message, details, timestamp)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    level,
                    category,
                    message,
                    details ? JSON.stringify(details) : null,
                    new Date().toISOString()
                ]
            );
        } catch (error) {
            // Fallback to console if database logging fails
            console.error(`[${level.toUpperCase()}] [${category}]`, message);
            if (details) console.error('Details:', details);
        }
    }

    // Get recent logs
    getRecentLogs(limit = 50) {
        return this.db.query(
            `SELECT id, level, category, message, details, timestamp
             FROM logs
             ORDER BY timestamp DESC
             LIMIT ?`,
            [limit]
        );
    }

    // Get logs by level
    getLogsByLevel(level, limit = 50) {
        return this.db.query(
            `SELECT * FROM logs
             WHERE level = ?
             ORDER BY timestamp DESC
             LIMIT ?`,
            [level, limit]
        );
    }

    // Get logs by category
    getLogsByCategory(category, limit = 50) {
        return this.db.query(
            `SELECT * FROM logs
             WHERE category = ?
             ORDER BY timestamp DESC
             LIMIT ?`,
            [category, limit]
        );
    }

    // Get error logs
    getErrors(limit = 50) {
        return this.getLogsByLevel('error', limit);
    }

    // Clear old logs
    clearOldLogs(daysToKeep = 90) {
        const result = this.db.execute(
            `DELETE FROM logs
             WHERE DATE(timestamp) < DATE('now', '-${daysToKeep} days')`
        );
        return result.changes;
    }

    // Clear all logs
    clearAllLogs() {
        const result = this.db.execute('DELETE FROM logs');
        return result.changes;
    }

    // Get log count by level
    getLogStats() {
        return this.db.query(
            `SELECT level, COUNT(*) as count
             FROM logs
             GROUP BY level
             ORDER BY count DESC`
        );
    }
}

module.exports = LogRepository;
