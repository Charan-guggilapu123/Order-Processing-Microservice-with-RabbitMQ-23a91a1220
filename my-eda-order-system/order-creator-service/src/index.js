const express = require('express');
const amqp = require('amqplib');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 8000;
const RABBITMQ_HOST = process.env.RABBITMQ_HOST || 'rabbitmq';
const RABBITMQ_PORT = process.env.RABBITMQ_PORT || 5672;
const RABBITMQ_USER = process.env.RABBITMQ_USER || 'guest';
const RABBITMQ_PASS = process.env.RABBITMQ_PASS || 'guest';
const EXCHANGE_NAME = 'order_events_exchange';
const ROUTING_KEY = 'order.created';

let channel;
let connection;

async function connectRabbitMQ() {
    const amqpUrl = `amqp://${RABBITMQ_USER}:${RABBITMQ_PASS}@${RABBITMQ_HOST}:${RABBITMQ_PORT}`;
    try {
        console.log(`Connecting to RabbitMQ at ${RABBITMQ_HOST}:${RABBITMQ_PORT}...`);
        connection = await amqp.connect(amqpUrl);
        channel = await connection.createChannel();
        
        await channel.assertExchange(EXCHANGE_NAME, 'topic', { durable: true });
        
        console.log('Connected to RabbitMQ and exchange asserted.');
        
        connection.on('close', () => {
            console.error('RabbitMQ connection closed. Reconnecting...');
            setTimeout(connectRabbitMQ, 5000);
        });
        
    } catch (error) {
        console.error('Failed to connect to RabbitMQ:', error.message);
        setTimeout(connectRabbitMQ, 5000);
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

// Create Order Endpoint
app.post('/orders', async (req, res) => {
    if (!channel) {
        return res.status(503).json({ error: 'Service Unavailable (Broker connection pending)' });
    }

    const { userId, items, totalAmount, currency, forceOrderId } = req.body;

    // Basic Validation
    if (!userId || !items || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ error: 'Invalid order payload' });
    }

    // Use forceOrderId if provided (for testing), otherwise generate new UUID
    const orderId = forceOrderId || uuidv4();
    const orderEvent = {
        orderId,
        userId,
        items,
        totalAmount: totalAmount || 0,
        currency: currency || 'USD',
        timestamp: new Date().toISOString()
    };

    try {
        const msg = JSON.stringify(orderEvent);
        const sent = channel.publish(EXCHANGE_NAME, ROUTING_KEY, Buffer.from(msg));
        
        if (sent) {
            console.log(`[x] Sent OrderCreated event for ${orderId}`);
            res.status(202).json({
                message: 'Order received and being processed',
                orderId: orderId,
                status: 'ACCEPTED'
            });
        } else {
            console.error('Buffer full, message failed to send immediately');
             res.status(500).json({ error: 'Internal Queue Error' });
        }

    } catch (error) {
        console.error('Error publishing message:', error);
        res.status(500).json({ error: 'Internal Server Error' });
    }
});

app.listen(PORT, () => {
    console.log(`Order Creator Service running on port ${PORT}`);
});
