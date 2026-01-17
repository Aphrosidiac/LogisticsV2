// ============================================
// DATABASE ABSTRACTION LAYER
// Provides ACID-compliant database operations with error handling
// ============================================

const sqlite3 = require('better-sqlite3');
const fs = require('fs');
const path = require('path');

class Database {
    constructor(dbPath) {
        this.db = null;
        this.dbPath = dbPath;
    }

    async init() {
        // Create database directory if it doesn't exist
        const dir = path.dirname(this.dbPath);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }

        // Open database connection
        this.db = new sqlite3(this.dbPath);

        // Enable Write-Ahead Logging for better concurrency
        this.db.pragma('journal_mode = WAL');

        // Enable foreign key constraints
        this.db.pragma('foreign_keys = ON');

        // Load and execute schema
        const schemaPath = path.join(__dirname, 'schema.sql');
        const schema = fs.readFileSync(schemaPath, 'utf8');
        this.db.exec(schema);

        console.log('✓ Database initialized:', this.dbPath);
        return this;
    }

    // Transaction wrapper for ACID compliance
    transaction(fn) {
        return this.db.transaction(fn);
    }

    // Safe query execution with error handling
    execute(sql, params = []) {
        try {
            return this.db.prepare(sql).run(params);
        } catch (error) {
            console.error('Database execute error:', error);
            throw new DatabaseError('Failed to execute query', { sql, error: error.message });
        }
    }

    query(sql, params = []) {
        try {
            return this.db.prepare(sql).all(params);
        } catch (error) {
            console.error('Database query error:', error);
            throw new DatabaseError('Failed to execute query', { sql, error: error.message });
        }
    }

    queryOne(sql, params = []) {
        try {
            return this.db.prepare(sql).get(params);
        } catch (error) {
            console.error('Database queryOne error:', error);
            throw new DatabaseError('Failed to execute query', { sql, error: error.message });
        }
    }

    close() {
        if (this.db) {
            this.db.close();
            this.db = null;
            console.log('✓ Database connection closed');
        }
    }
}

class DatabaseError extends Error {
    constructor(message, context) {
        super(message);
        this.name = 'DatabaseError';
        this.context = context;
    }
}

module.exports = { Database, DatabaseError };
