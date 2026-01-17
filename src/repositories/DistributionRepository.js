// ============================================
// DISTRIBUTION REPOSITORY
// Handles persistence and querying of distribution history
// ============================================

class DistributionRepository {
    constructor(db) {
        this.db = db;
    }

    // Save complete distribution with transaction (ACID compliance)
    saveDistribution(distribution) {
        return this.db.transaction(() => {
            // Insert main distribution record
            const result = this.db.execute(
                `INSERT INTO distributions (timestamp, total_orders, total_pallets, total_zones, assigned_drivers, distribution_json)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [
                    distribution.timestamp,
                    distribution.summary?.totalOrders || 0,
                    distribution.summary?.totalPallets || 0,
                    distribution.summary?.totalZones || 0,
                    distribution.summary?.assignedDrivers || 0,
                    JSON.stringify(distribution)
                ]
            );

            const distributionId = result.lastInsertRowid;

            // Insert assignment details for querying
            if (distribution.distributions && Array.isArray(distribution.distributions)) {
                for (const assignment of distribution.distributions) {
                    this.db.execute(
                        `INSERT INTO distribution_assignments
                         (distribution_id, driver_name, driver_identifier, zone, order_count, total_pallets, orders_json)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            distributionId,
                            assignment.driver?.name || '',
                            assignment.driver?.identifier || '',
                            assignment.zone || '',
                            assignment.orders?.length || 0,
                            assignment.totalPallets || 0,
                            JSON.stringify(assignment.orders || [])
                        ]
                    );
                }
            }

            return distributionId;
        })();
    }

    // Get distribution by ID
    getDistribution(id) {
        const row = this.db.queryOne(
            'SELECT * FROM distributions WHERE id = ?',
            [id]
        );

        if (!row) return null;

        return {
            id: row.id,
            ...JSON.parse(row.distribution_json),
            created_at: row.created_at
        };
    }

    // Get all distributions with pagination
    getAllDistributions(limit = 50, offset = 0) {
        return this.db.query(
            `SELECT id, timestamp, total_orders, total_pallets, total_zones, assigned_drivers, created_at
             FROM distributions
             ORDER BY timestamp DESC
             LIMIT ? OFFSET ?`,
            [limit, offset]
        );
    }

    // Get distributions by date range
    getDistributionsByDateRange(startDate, endDate) {
        return this.db.query(
            `SELECT * FROM distributions
             WHERE DATE(timestamp) BETWEEN DATE(?) AND DATE(?)
             ORDER BY timestamp DESC`,
            [startDate, endDate]
        );
    }

    // Get last distribution
    getLastDistribution() {
        const row = this.db.queryOne(
            'SELECT * FROM distributions ORDER BY timestamp DESC LIMIT 1'
        );

        if (!row) return null;
        return JSON.parse(row.distribution_json);
    }

    // Get distribution history for a specific driver
    getDriverHistory(driverName, limit = 20) {
        return this.db.query(
            `SELECT d.id, d.timestamp, da.zone, da.order_count, da.total_pallets
             FROM distribution_assignments da
             JOIN distributions d ON da.distribution_id = d.id
             WHERE da.driver_name = ?
             ORDER BY d.timestamp DESC
             LIMIT ?`,
            [driverName, limit]
        );
    }

    // Get distribution statistics
    getStatistics(days = 30) {
        return this.db.queryOne(
            `SELECT
                COUNT(*) as total_distributions,
                SUM(total_orders) as total_orders_distributed,
                SUM(total_pallets) as total_pallets_distributed,
                AVG(total_pallets) as avg_pallets_per_distribution
             FROM distributions
             WHERE DATE(timestamp) >= DATE('now', '-${days} days')`
        );
    }

    // Get count of distributions
    getDistributionCount() {
        const result = this.db.queryOne('SELECT COUNT(*) as count FROM distributions');
        return result?.count || 0;
    }

    // Delete old distributions (cleanup)
    deleteOldDistributions(daysToKeep = 365) {
        const result = this.db.execute(
            `DELETE FROM distributions
             WHERE DATE(timestamp) < DATE('now', '-${daysToKeep} days')`
        );
        return result.changes;
    }
}

module.exports = DistributionRepository;
