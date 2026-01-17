-- ============================================
-- LOGISTICS DISTRIBUTION TOOL - DATABASE SCHEMA
-- ============================================

-- Configuration table
CREATE TABLE IF NOT EXISTS config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Distribution history (PRIMARY FEATURE)
CREATE TABLE IF NOT EXISTS distributions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    timestamp TEXT NOT NULL,
    total_orders INTEGER NOT NULL,
    total_pallets INTEGER NOT NULL,
    total_zones INTEGER NOT NULL,
    assigned_drivers INTEGER NOT NULL,
    distribution_json TEXT NOT NULL, -- Full distribution object as JSON
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Distribution details (normalized for querying)
CREATE TABLE IF NOT EXISTS distribution_assignments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    distribution_id INTEGER NOT NULL,
    driver_name TEXT NOT NULL,
    driver_identifier TEXT,
    zone TEXT NOT NULL,
    order_count INTEGER NOT NULL,
    total_pallets INTEGER NOT NULL,
    orders_json TEXT NOT NULL, -- Array of orders for this assignment
    FOREIGN KEY (distribution_id) REFERENCES distributions(id) ON DELETE CASCADE
);

-- WhatsApp message queue
CREATE TABLE IF NOT EXISTS message_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    phone_number TEXT NOT NULL,
    message TEXT NOT NULL,
    status TEXT DEFAULT 'pending', -- pending, sent, failed, retrying
    attempts INTEGER DEFAULT 0,
    max_attempts INTEGER DEFAULT 3,
    last_attempt_at TEXT,
    sent_at TEXT,
    error_message TEXT,
    distribution_id INTEGER, -- Link to distribution if applicable
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (distribution_id) REFERENCES distributions(id) ON DELETE SET NULL
);

-- Logs table (structured logging)
CREATE TABLE IF NOT EXISTS logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    level TEXT NOT NULL, -- info, warning, error, debug
    category TEXT NOT NULL, -- sheets, whatsapp, distribution, system
    message TEXT NOT NULL,
    details TEXT, -- JSON with additional context
    timestamp TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Cached data (orders/drivers from last fetch)
CREATE TABLE IF NOT EXISTS cache_entries (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    expires_at TEXT,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Admin phone numbers
CREATE TABLE IF NOT EXISTS admin_numbers (
    phone_number TEXT PRIMARY KEY,
    name TEXT,
    active INTEGER DEFAULT 1,
    added_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_distributions_timestamp ON distributions(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_message_queue_status ON message_queue(status, created_at);
CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON logs(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_distribution_assignments_dist_id ON distribution_assignments(distribution_id);
CREATE INDEX IF NOT EXISTS idx_distribution_assignments_driver ON distribution_assignments(driver_name);
