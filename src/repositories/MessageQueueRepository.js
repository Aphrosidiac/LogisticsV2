// ============================================
// MESSAGE QUEUE REPOSITORY
// Handles WhatsApp message queue persistence
// ============================================

class MessageQueueRepository {
    constructor(db) {
        this.db = db;
    }

    // Add message to queue
    enqueueMessage(phoneNumber, message, distributionId = null) {
        const result = this.db.execute(
            `INSERT INTO message_queue (phone_number, message, distribution_id, status, created_at)
             VALUES (?, ?, ?, 'pending', ?)`,
            [phoneNumber, message, distributionId, new Date().toISOString()]
        );
        return result.lastInsertRowid;
    }

    // Get next pending message
    getNextPendingMessage() {
        return this.db.queryOne(
            `SELECT * FROM message_queue
             WHERE status IN ('pending', 'retrying')
             AND attempts < max_attempts
             ORDER BY created_at ASC
             LIMIT 1`
        );
    }

    // Get all pending messages
    getPendingMessages(limit = 10) {
        return this.db.query(
            `SELECT * FROM message_queue
             WHERE status IN ('pending', 'retrying')
             AND attempts < max_attempts
             ORDER BY created_at ASC
             LIMIT ?`,
            [limit]
        );
    }

    // Mark message as sent
    markAsSent(messageId) {
        this.db.execute(
            `UPDATE message_queue
             SET status = 'sent', sent_at = ?
             WHERE id = ?`,
            [new Date().toISOString(), messageId]
        );
    }

    // Mark message as failed and increment attempts
    markAsFailed(messageId, errorMessage) {
        this.db.execute(
            `UPDATE message_queue
             SET status = CASE
                 WHEN attempts + 1 >= max_attempts THEN 'failed'
                 ELSE 'retrying'
             END,
             attempts = attempts + 1,
             last_attempt_at = ?,
             error_message = ?
             WHERE id = ?`,
            [new Date().toISOString(), errorMessage, messageId]
        );
    }

    // Get message history for a distribution
    getMessagesByDistribution(distributionId) {
        return this.db.query(
            `SELECT * FROM message_queue
             WHERE distribution_id = ?
             ORDER BY created_at DESC`,
            [distributionId]
        );
    }

    // Get message statistics
    getStatistics() {
        return this.db.queryOne(
            `SELECT
                COUNT(*) as total_messages,
                SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END) as sent_count,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
                SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pending_count,
                SUM(CASE WHEN status = 'retrying' THEN 1 ELSE 0 END) as retrying_count
             FROM message_queue`
        );
    }

    // Cleanup old messages
    cleanupOldMessages(daysToKeep = 90) {
        const result = this.db.execute(
            `DELETE FROM message_queue
             WHERE DATE(created_at) < DATE('now', '-${daysToKeep} days')
             AND status = 'sent'`
        );
        return result.changes;
    }

    // Get failed messages for review
    getFailedMessages(limit = 50) {
        return this.db.query(
            `SELECT * FROM message_queue
             WHERE status = 'failed'
             ORDER BY created_at DESC
             LIMIT ?`,
            [limit]
        );
    }

    // Retry a failed message
    retryMessage(messageId) {
        this.db.execute(
            `UPDATE message_queue
             SET status = 'pending', attempts = 0, error_message = NULL
             WHERE id = ?`,
            [messageId]
        );
    }
}

module.exports = MessageQueueRepository;
