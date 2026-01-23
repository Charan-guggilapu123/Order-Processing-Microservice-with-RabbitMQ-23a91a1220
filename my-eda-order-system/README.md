# Event-Driven Order Processing System

A robust backend microservice architecture that processes orders using an Event-Driven Architecture (EDA) with RabbitMQ as the message broker. Built with Node.js, Express, and Docker.

## Services

1.  **order-creator-service**: Accepts POST requests for new orders and publishes `OrderCreated` events.
2.  **order-processor-service**: Consumes `OrderCreated` events, validates them, simulates processing, and publishes `OrderProcessed` or `OrderFailed` events. It also acts as the query service for order status.
3.  **RabbitMQ**: The message broker handling event distribution.

## Architecture

The system follows an asynchronous event-driven pattern:

1.  Client POSTs order to `order-creator-service`.
2.  Service generates ID, returns 202 Accepted, and publishes `OrderCreated` to `order_events_exchange` (Topic).
3.  RabbitMQ routes message to `order_creation_queue`.
4.  `order-processor-service` (Consumer) picks up the message.
    *   **Validation**: Checks if items exist and amount is valid.
    *   **Idempotency**: Checks if order ID was already processed.
    *   **Processing**: Simulates work (IO/CPU).
    *   **Success**: Publishes `OrderProcessed` to `order_processed_exchange`.
    *   **Business Failure**: Publishes `OrderFailed` to `order_failed_exchange`.
    *   **System Failure/Malformed**: Unprocessable messages are routed to `order_creation_dlq` via Dead Letter Exchange.

## Prerequisites

*   Docker && Docker Compose
*   Node.js 18+ (for running tests locally)

## Setup and Running

1.  Clone the repository.
    ```bash
    git clone <repo_url>
    cd my-eda-order-system
    ```

2.  Create `.env` file from example.
    ```bash
    cp .env.example .env
    ```

3.  Start the system using Docker Compose.
    ```bash
    docker-compose up -d --build
    ```

4.  Verify services are running.
    ```bash
    docker-compose ps
    ```
    RabbitMQ Admin UI is available at `http://localhost:15672` (User: guest, Pass: guest).

## API Documentation

### Order Creator Service (`http://localhost:8000`)

**POST /orders**

Request:
```json
{
  "userId": "user-123",
  "items": [
    { "productId": "prod-1", "quantity": 1 }
  ],
  "totalAmount": 99.99,
  "currency": "USD"
}
```

Response (202 Accepted):
```json
{
  "orderId": "uuid-string",
  "status": "Accepted"
}
```

### Order Processor Service (`http://localhost:8001`)

**GET /orders/{orderId}/status**

Response (200 OK):
```json
{
  "orderId": "uuid-string",
  "status": "PROCESSED"
}
```
Status can be `PENDING`, `PROCESSED`, or `FAILED`.

## Documentation

* [Architecture Overview](ARCHITECTURE.md)
* [API Specification (OpenAPI)](docs/openapi.yaml)
* [Shared Schemas](shared-schemas/)

## Testing Error Scenarios

The system includes simulated triggers to test resilience patterns.

1.  **Transient Error Recovery (Retry)**:
    *   (Internal Simulation) The code has logic to handle simulated transient errors if enabled.
    *   The processor retries up to 3 times with exponential-like backoff (or simple headers).
    *   Status: `PROCESSED` (if eventual success) or `FAILED` (if max retries).

2.  **Processing Logic Failure (Simulated)**:
    *   Set `forceOrderId` (in request body) to start with `order-fail-me-`.
    *   The processor triggers a specific error logic.
    *   Status: `FAILED`.

3.  **Malformed Data (DLQ)**:
    *   Send invalid JSON directly to the queue (requires direct RabbitMQ publishing) or modify the producer.
    *   Message routed to `order_creation_dlq`.

## Running Tests

### Automated Testing (Recommended)
You can run the entire test suite (Unit + Integration) using the provided PowerShell script.
**Note: Docker services must be running for integration tests.**

```powershell
./run_tests.ps1
```

### Unit Tests (Manual)
Run unit tests for the processor logic locally.
```bash
cd order-processor-service
npm install
npm test
```

### Integration Tests (Manual)
Ensure the docker environment is running before running integration tests.
```bash
cd tests
npm install
npm test
```
*Note: Integration tests use `jest` and `axios`.*

## RabbitMQ Topology

*   **Exchanges**:
    *   `order_events_exchange` (Topic): Input for new orders.
    *   `order_processed_exchange` (Fanout): Output for success.
    *   `order_failed_exchange` (Fanout): Output for business failures.
    *   `order_dlx_exchange` (Fanout): Dead Letter Exchange.
*   **Queues**:
    *   `order_creation_queue`: Bound to `order_events_exchange` (key: `order.created`). Configured with DLX.
    *   `order_creation_dlq`: Bound to `order_dlx_exchange`.

## Architecture Details

For a detailed breakdown of the system architecture, including event flows, data models, and reliability patterns, please refer to the [ARCHITECTURE.md](ARCHITECTURE.md) file.

## Design Decisions

*   **Idempotency**: Implemented using an in-memory set in the processor service (`src/idempotency.js`). In production, this would use Redis.
*   **Retry Logic**: Transient errors are retried up to 3 times (using `x-retry-count` header) before moving to the Failed state.
*   **Error Handling**: Malformed JSON sends messages to DLQ. Validation errors are completely handled as business events (`OrderFailed`).
*   **Storage**: In-memory maps used for order status tracking for simplicity.
