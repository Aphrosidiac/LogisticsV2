// ============================================
// ERROR HANDLING FRAMEWORK
// Custom error classes with proper context and logging
// ============================================

class AppError extends Error {
    constructor(message, options = {}) {
        super(message);
        this.name = this.constructor.name;
        this.statusCode = options.statusCode || 500;
        this.isOperational = options.isOperational !== false;
        this.context = options.context || {};
        this.category = options.category || 'system';
        Error.captureStackTrace(this, this.constructor);
    }
}

class DatabaseError extends AppError {
    constructor(message, context) {
        super(message, { statusCode: 500, context, category: 'database' });
    }
}

class ValidationError extends AppError {
    constructor(message, context) {
        super(message, { statusCode: 400, context, category: 'validation' });
    }
}

class WhatsAppError extends AppError {
    constructor(message, context) {
        super(message, { statusCode: 503, context, category: 'whatsapp' });
    }
}

class SheetsError extends AppError {
    constructor(message, context) {
        super(message, { statusCode: 502, context, category: 'sheets' });
    }
}

// Error handler with logging
async function handleError(error, logRepository) {
    const isOperational = error.isOperational !== undefined ? error.isOperational : false;

    // Log error to database if repository available
    if (logRepository) {
        try {
            await logRepository.log('error', error.category || 'system', error.message, {
                stack: error.stack,
                context: error.context,
                isOperational
            });
        } catch (logError) {
            console.error('Failed to log error to database:', logError);
        }
    }

    // Log to console
    console.error(`[${error.category || 'ERROR'}]`, error.message);
    if (error.context && Object.keys(error.context).length > 0) {
        console.error('Context:', error.context);
    }

    // For non-operational errors, we might want to restart or alert
    if (!isOperational) {
        console.error('CRITICAL ERROR - Non-operational error occurred');
        console.error(error.stack);
    }

    return {
        success: false,
        error: error.message,
        category: error.category,
        isOperational
    };
}

module.exports = {
    AppError,
    DatabaseError,
    ValidationError,
    WhatsAppError,
    SheetsError,
    handleError
};
