const express = require('express');
const amqp = require('amqplib');
const { v4: uuidv4 } = require('uuid');
const { validateOrder } = require('./orderLogic');
const idempotencyStore = require('./idempotency');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 8001;
const RABBITMQ_HOST = process.env.RABBITMQ_HOST || 'rabbitmq';
const RABBITMQ_PORT = process.env.RABBITMQ_PORT || 5672;
const RABBITMQ_USER = process.env.RABBITMQ_USER || 'guest';
const RABBITMQ_PASS = process.env.RABBITMQ_PASS || 'guest';

// Exchanges
const ORDER_EXCHANGE = 'order_events_exchange';
const PROCESSED_EXCHANGE = 'order_processed_exchange';
const FAILED_EXCHANGE = 'order_failed_exchange';
const DLX_EXCHANGE = 'order_dlx_exchange';

// Queues
const QUEUE_NAME = 'order_creation_queue';
const DLQ_NAME = 'order_creation_dlq';

// In-memory store for status (Idempotency managed effectively via idempotency module)
const orderStatusStore = new Map(); // orderId -> status (PENDING, PROCESSED, FAILED)
const MAX_RETRIES = 3;

let channel;
let connection;

async function connectRabbitMQ() {
    const amqpUrl = `amqp://${RABBITMQ_USER}:${RABBITMQ_PASS}@${RABBITMQ_HOST}:${RABBITMQ_PORT}`;
    try {
        console.log(`Connecting to RabbitMQ at ${RABBITMQ_HOST}:${RABBITMQ_PORT}...`);
        connection = await amqp.connect(amqpUrl);
        channel = await connection.createChannel();

        // 1. Setup DLX and DLQ
        // Using 'fanout' for DLX so it goes to DLQ without complex routing
        await channel.assertExchange(DLX_EXCHANGE, 'fanout', { durable: true });
        await channel.assertQueue(DLQ_NAME, { durable: true });
        await channel.bindQueue(DLQ_NAME, DLX_EXCHANGE, '');

        // 2. Setup Main Exchanges
        await channel.assertExchange(ORDER_EXCHANGE, 'topic', { durable: true });
        await channel.assertExchange(PROCESSED_EXCHANGE, 'fanout', { durable: true });
        await channel.assertExchange(FAILED_EXCHANGE, 'fanout', { durable: true });

        // 3. Setup Main Queue with DLX configuration
        await channel.assertQueue(QUEUE_NAME, {
            durable: true,
            arguments: {
                'x-dead-letter-exchange': DLX_EXCHANGE,
                // Optional: 'x-dead-letter-routing-key': 'your-dlq-routing-key' if using direct/topic
            }
        });

        // 4. Bind Main Queue
        await channel.bindQueue(QUEUE_NAME, ORDER_EXCHANGE, 'order.created');

        console.log('RabbitMQ topology setup complete. Waiting for messages...');

        // 5. Consume
        channel.consume(QUEUE_NAME, async (msg) => {
            if (msg !== null) {
                await processMessage(msg);
            }
        });
        
        connection.on('close', () => {
            console.error('RabbitMQ connection closed. Reconnecting...');
            setTimeout(connectRabbitMQ, 5000);
        });

    } catch (error) {
        console.error('Failed to connect/setup RabbitMQ:', error.message);
        setTimeout(connectRabbitMQ, 5000);
    }
}

async function processMessage(msg) {
    let orderData;
    try {
        const content = msg.content.toString();
        orderData = JSON.parse(content);
    } catch (e) {
        console.error('Malformed JSON, rejecting to DLQ');
        // REJECT false = drop (but since DLX is set, it goes to DLQ)
        // Actually, nack(false, false) sends to DLQ if x-dead-letter-exchange is set.
        channel.nack(msg, false, false); 
        return;
    }

    const { orderId, items, totalAmount } = orderData;
    
    // Idempotency: Check if already processed
    if (idempotencyStore.isProcessed(orderId)) {
        console.log(`Order ${orderId} already processed (Idempotent check). Skipping.`);
        channel.ack(msg);
        return;
    }

    // Update Status to PENDING (if not already known)
    if (!orderStatusStore.has(orderId)) {
        orderStatusStore.set(orderId, 'PENDING');
    }

    console.log(`Processing order: ${orderId}`);

    try {
        // Validation Logic
        validateOrder(orderData);

        // Simulate Processing (Delay)
        await new Promise(resolve => setTimeout(resolve, 500)); 

        // Deterministic Failure for Testing
        if (orderId.includes('fail-me')) {
            throw new Error('Simulated internal processing error (triggered by ID)');
        }

        // Simulate Random Business Error (uncomment to test failure path manually)
        // if (Math.random() < 0.1) throw new Error('Simulated internal processing error');

        // Success Event
        const processedEvent = {
            orderId,
            status: 'PROCESSED',
            processorId: 'node-processor-1',
            timestamp: new Date().toISOString()
        };

        const published = channel.publish(PROCESSED_EXCHANGE, '', Buffer.from(JSON.stringify(processedEvent)));
        
        if (published) {
            // Update State
            idempotencyStore.markProcessed(orderId);
            orderStatusStore.set(orderId, 'PROCESSED');
            
            console.log(`Order ${orderId} processed successfully.`);
            channel.ack(msg);
        } else {
            throw new Error('Failed to publish processed event');
        }

    } catch (error) {
        console.error(`Order ${orderId} failed: ${error.message}`);

        // Check for Validation Errors (Permanent Failures)
        const isValidationError = error.message.startsWith('Validation failed');
        
        // Handle Retries for Non-Validation Errors (Transient)
        const currentRetries = msg.properties.headers['x-retry-count'] || 0;

        if (!isValidationError && currentRetries < MAX_RETRIES) {
            console.log(`Transient error. Retrying order ${orderId} (${currentRetries + 1}/${MAX_RETRIES})...`);
            
            // Re-publish with incremented retry count
            channel.publish(ORDER_EXCHANGE, 'order.created', msg.content, {
                headers: {
                    'x-retry-count': currentRetries + 1
                }
            });
            
            channel.ack(msg); // Ack original message
            return;
        }
        
        // Permanent Failure or Max Retries Exceeded
        if (!isValidationError) {
            console.error(`Max retries reached for order ${orderId}. Moving to FAILED state.`);
        }
        
        const failedEvent = {
            orderId,
            status: 'FAILED',
            reason: error.message,
            errorCode: isValidationError ? 'ORDER_VALIDATION_ERROR' : 'ORDER_PROCESSING_ERROR',
            timestamp: new Date().toISOString()
        };

        // Publish failure event
        channel.publish(FAILED_EXCHANGE, '', Buffer.from(JSON.stringify(failedEvent)));

        // Update State
        // We mark it as "processed" in our idempotency set because we handled the failure gracefully.
        // We don't want to retry infinite validation errors.
        idempotencyStore.markProcessed(orderId); 
        orderStatusStore.set(orderId, 'FAILED');

        // Ack the original message because we've "handled" it (by failing it)
        channel.ack(msg);
    }
}

connectRabbitMQ();

// Health Check
app.get('/health', (req, res) => {
    if (channel) {
        res.status(200).json({ status: 'UP' });
    } else {
        res.status(503).json({ status: 'DOWN', reason: 'RabbitMQ connection not established' });
    }
});

// Status Endpoint
app.get('/orders/:orderId/status', (req, res) => {
    const { orderId } = req.params;
    const status = orderStatusStore.get(orderId);
    
    if (status) {
        res.json({ orderId, status });
    } else {
        res.status(404).json({ error: 'Order not found' });
    }
});

app.listen(PORT, () => {
    console.log(`Order Processor Service running on port ${PORT}`);
});
