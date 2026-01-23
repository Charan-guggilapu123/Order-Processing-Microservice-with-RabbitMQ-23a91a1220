# System Architecture

## Overview

The `my-eda-order-system` is an Order Processing Microservice designed using an Event-Driven Architecture (EDA). It leverages RabbitMQ for asynchronous communication between services, ensuring decoupling and high scalability.

## Components

### 1. Order Creator Service
*   **Role**: Producer / API Gateway for Orders.
*   **Technology**: Node.js, Express.
*   **Responsibility**:
    *   Exposes a RESTful API `POST /orders`.
    *   Validates the incoming HTTP request payload basics.
    *   Generates a unique `orderId`.
    *   Publishes an `OrderCreated` event to the `order_events_exchange`.
    *   Returns `202 Accepted` to the client immediately.

### 2. RabbitMQ (Message Broker)
*   **Role**: Event Bus.
*   **Components**:
    *   `order_events_exchange` (Topic): Receives `OrderCreated` events.
    *   `order_creation_queue`: Bound to `order_events_exchange`. Holds messages for the processor.
    *   `order_creation_dlq`: Dead Letter Queue for messages that cannot be processed (e.g., malformed JSON).
    *   `order_processed_exchange` (Fanout): Broadcasts successful processing events.
    *   `order_failed_exchange` (Fanout): Broadcasts failure events.

### 3. Order Processor Service
*   **Role**: Consumer / Worker.
*   **Technology**: Node.js, Express.
*   **Responsibility**:
    *   Consumes messages from `order_creation_queue`.
    *   **Idempotency Check**: Ensures `orderId` hasn't been processed recently.
    *   **Validation**: Applies business rules (e.g., total amount > 0).
    *   **Processing**: Simulates order fulfillment.
    *   **Outcome Publishing**:
        *   Success -> Publishes to `order_processed_exchange`.
        *   Failure -> Publishes to `order_failed_exchange`.
    *   **State Management**: Maintains in-memory state of orders for status queries.
    *   Exposes `GET /orders/{orderId}/status`.

## Event Flow

1.  **Ingestion**: Client sends JSON order -> `Order Creator`.
2.  **Publishing**: `Order Creator` -> `RabbitMQ` (order.created).
3.  **Consumption**: `RabbitMQ` -> `Order Processor`.
4.  **Processing**:
    *   If **Valid**: Processor updates state to `PROCESSED` -> ACKs message -> Publishes `OrderProcessed` event.
    *   If **Invalid/Failed**: Processor updates state to `FAILED` -> ACKs message -> Publishes `OrderFailed` event.
    *   If **Malformed**: Processor REJECTS message (nack no-requeue) -> RabbitMQ routes to `order_creation_dlq`.

## Reliability Features

*   **Idempotency**: Prevents double-processing of orders.
*   **Dead Letter Queue (DLQ)**: Captures unprocessable messages ("poison pills") to prevent queue blocking.
*   **Acknowledgements**: Manual ACKs ensure messages are not lost if the processor crashes during execution.
*   **Health Checks**: Docker Compose health checks ensure dependencies (RabbitMQ) are ready before services start.
