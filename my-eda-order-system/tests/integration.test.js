const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

const CREATOR_URL = 'http://localhost:8000';
const PROCESSOR_URL = 'http://localhost:8001';

describe('Order System Integration Test', () => {
    
    // Increased timeout to allow for network delays and processing time
    jest.setTimeout(30000);

    test('should create and process an order successfully', async () => {
        const orderPayload = {
            userId: uuidv4(),
            items: [
                { productId: 'prod-123', quantity: 2 },
                { productId: 'prod-456', quantity: 1 }
            ],
            totalAmount: 150.00,
            currency: 'USD'
        };

        // 1. Send Order to Creator Service
        console.log('Sending order...');
        let response;
        try {
            response = await axios.post(`${CREATOR_URL}/orders`, orderPayload);
        } catch (error) {
            console.error('Creator service might be down or rejected request:', error.message);
            throw error;
        }

        expect(response.status).toBe(202);
        const { orderId } = response.data;
        expect(orderId).toBeDefined();
        console.log(`Order sent. ID: ${orderId}`);

        // 2. Poll Processor Service for Status
        let status = 'PENDING';
        let retries = 15;
        
        while (retries > 0 && status === 'PENDING') {
            await new Promise(r => setTimeout(r, 1000)); // Wait 1 sec
            
            try {
                const statusRes = await axios.get(`${PROCESSOR_URL}/orders/${orderId}/status`);
                status = statusRes.data.status;
                console.log(`Current status: ${status}`);
            } catch (err) {
                // If 404, it might not be picked up yet or just starting
                console.log('Checking status... (404/Error pending)');
            }

            if (status === 'PROCESSED' || status === 'FAILED') break;
            retries--;
        }

        expect(status).toBe('PROCESSED');
    });

    test('should handle invalid orders (Validation Failure)', async () => {
        // Invalid Payload (missing items)
        const invalidPayload = {
            userId: uuidv4(),
            items: [], 
            totalAmount: 100
        };

        // The creator service has basic validation that should catch this immediately
        try {
            await axios.post(`${CREATOR_URL}/orders`, invalidPayload);
        } catch (error) {
            expect(error.response.status).toBe(400); // Expect Bad Request from Creator
        }
    });

    test('should handle processing failure (Simulated Error)', async () => {
        const failOrderPayload = {
            userId: uuidv4(),
            items: [{ productId: 'test', quantity: 1 }],
            totalAmount: 100,
            forceOrderId: `order-fail-me-${uuidv4()}` 
        };

        const response = await axios.post(`${CREATOR_URL}/orders`, failOrderPayload);
        const { orderId } = response.data;
        
        let status = 'PENDING';
        let retries = 10;
        while (retries > 0 && status === 'PENDING') {
            await new Promise(r => setTimeout(r, 1000));
            try {
                const res = await axios.get(`${PROCESSOR_URL}/orders/${orderId}/status`);
                status = res.data.status;
            } catch (e) {}
            if (status !== 'PENDING') break;
            retries--;
        }

        expect(status).toBe('FAILED');
    });
});
