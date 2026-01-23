# Event-Driven Order Processing System

A robust backend microservice architecture that processes orders using an Event-Driven Architecture (EDA) with RabbitMQ as the message broker. Built with **Node.js, Express, and Docker**.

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

## Running the Application

1.  Clone the repository.
2.  Navigate to the project root: `cd my-eda-order-system`
3.  Start the services:
    ```bash
    docker-compose up --build -d
    ```
4.  Use `docker ps` to verify that `rabbitmq`, `order-creator-service`, and `order-processor-service` are running.

## Running Tests

1.  Ensure the application is running via Docker Compose (for integration tests).
2.  Run the test script (Windows PowerShell):
    ```powershell
    ./run_tests.ps1
    ```
    This will run both **Unit Tests** (msg validation logic) and **Integration Tests** (end-to-end flow).
    
    Or manually:
    *   **Unit Tests**: `cd order-processor-service && npm install && npm test`
    *   **Integration Tests**: `cd tests && npm install && npm test`

## API Documentation

### Create Order
*   **Endpoint**: `POST /orders`
*   **URL**: `http://localhost:8000/orders`
*   **Body**:
    ```json
    {
      "userId": "user-123",
      "items": [{ "productId": "p-1", "quantity": 1 }],
      "totalAmount": 50,
      "currency": "USD"
    }
    ```
*   **Success Response**: `202 Accepted`

### Get Order Status
*   **Endpoint**: `GET /orders/{orderId}/status`
*   **URL**: `http://localhost:8001/orders/{orderId}/status`
*   **Success Response**: `200 OK`
    ```json
    {
      "orderId": "uuid...",
      "status": "PROCESSED"
    }
    ```

## Simulating Failures

To test the failure handling and Dead Letter Queue logic, you can force a processing error by extracting the logic from `order-processor-service/src/index.js` or sending a request with a specific "fail-me" pattern if enabled in the test suite. 

The current implementation includes a trigger: if the `orderId` contains the string `fail-me`, the processor will throw an exception, resulting in an `OrderFailed` event and `FAILED` status.
