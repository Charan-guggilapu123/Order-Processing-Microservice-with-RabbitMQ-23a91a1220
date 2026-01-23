class IdempotencyStore {
    constructor() {
        this.processedOrders = new Set();
    }

    /**
     * Checks if an order ID has already been processed.
     * @param {string} orderId 
     * @returns {boolean}
     */
    isProcessed(orderId) {
        return this.processedOrders.has(orderId);
    }

    /**
     * Marks an order ID as processed.
     * @param {string} orderId 
     */
    markProcessed(orderId) {
        this.processedOrders.add(orderId);
    }
}

module.exports = new IdempotencyStore();
