const { validateOrder } = require('../src/orderLogic');
const idempotencyStore = require('../src/idempotency');

describe('Order Processor Logic Unit Tests', () => {
    
    describe('Validation Logic', () => {
        test('validateOrder should return true for valid order', () => {
            const validOrder = {
                items: [{ productId: '1', quantity: 1 }],
                totalAmount: 100
            };
            expect(validateOrder(validOrder)).toBe(true);
        });

        test('validateOrder should throw error if items are missing', () => {
            const invalidOrder = {
                // items missing
                totalAmount: 100
            };
            expect(() => validateOrder(invalidOrder)).toThrow('Validation failed: Missing items');
        });

        test('validateOrder should throw error if items array is empty', () => {
            const invalidOrder = {
                items: [],
                totalAmount: 100
            };
            expect(() => validateOrder(invalidOrder)).toThrow('Validation failed: Missing items');
        });

        test('validateOrder should throw error if totalAmount is invalid', () => {
            const invalidOrder = {
                items: [{ productId: '1' }],
                totalAmount: -10
            };
            expect(() => validateOrder(invalidOrder)).toThrow('Validation failed: Invalid totalAmount');
        });
    });

    describe('Idempotency Logic', () => {
        beforeEach(() => {
            // Clear store before each test
            idempotencyStore.processedOrders.clear();
        });

        test('should return false for unseen order', () => {
            expect(idempotencyStore.isProcessed('order-1')).toBe(false);
        });

        test('should return true after marking order as processed', () => {
            idempotencyStore.markProcessed('order-1');
            expect(idempotencyStore.isProcessed('order-1')).toBe(true);
        });

        test('should handle multiple orders independently', () => {
            idempotencyStore.markProcessed('order-A');
            expect(idempotencyStore.isProcessed('order-A')).toBe(true);
            expect(idempotencyStore.isProcessed('order-B')).toBe(false);
        });
    });
});
