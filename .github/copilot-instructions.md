# Copilot Instructions for Order Processing Microservice

## Project Overview
This is an Event-Driven Architecture (EDA) system for processing orders using **Node.js**, **Express**, and **RabbitMQ**, managed via **Docker Compose**.
The system consists of two main microservices:
1.  **Order Creator Service**: API Gateway/Producer (Port 8000).
2.  **Order Processor Service**: Worker/Consumer (Port 8001).

## Architecture & Data Flow
-   **Pattern**: Asynchronous messaging via RabbitMQ Topic Exchange (`order_events_exchange`).
-   **Flow**:
    1.  User `POST` to Creator Service -> Returns `202 Accepted` immediately.
    2.  Creator publishes `OrderCreated` event ({RoutingKey: `order.created`}).
    3.  Processor consumes from `order_creation_queue`.
    4.  Processor validates & updates internal state (in-memory).
    5.  Processor publishes `OrderProcessed` or `OrderFailed` events.
    6.  Status queries hit Processor Service via HTTP `GET`.

## Critical Developer Workflows

### 1. Build and Run
-   **Start System**: Always use `docker-compose up -d --build`.
-   **Hot Reload**: Not configured by default; rebuilds required for code changes unless volumes are mapped.
-   **Prerequisites**: Docker Desktop must be running.

### 2. Testing (`run_tests.ps1`)
-   **Execution**: Use the PowerShell script `run_tests.ps1` as the primary test runner.
-   **Scope**:
    -   Runs **Unit Tests** in `order-processor-service/tests`.
    -   Runs **Integration Tests** in `tests/integration.test.js`.
-   **Integration Strategy**:
    -   Tests are "Black Box" against running Docker containers.
    -   **Polling**: Integration tests use `setTimeout` loops to poll the Processor Service for status updates (async processing).
    -   **Forced Failures**: Use `forceOrderId` in payloads to trigger specific failure scenarios deterministically (e.g., in `integration.test.js`).

### 3. Debugging
-   **Logs**: Use `docker-compose logs -f <service_name>` to view application output.
-   **RabbitMQ**: Admin UI available at `http://localhost:15672` (guest/guest).

## Key Implementation Patterns

### Validation & Schemas
-   **Shared Schemas**: centralized JSON schemas in `shared-schemas/*.json`.
-   **Logic**: Business logic resides in `orderLogic.js` (Processor) but basic payload validation happens in Creator service.

### Idempotency
-   **Implementation**: In-memory `Set` in `order-processor-service/src/idempotency.js`.
-   **Constraint**: Idempotency state is lost on service restart (non-persistent). Be mindful of this when testing restarts.

### Resilience
-   **Connection Retry**: Services implement custom retry logic (5s delay) for initial RabbitMQ connection (`connectRabbitMQ` function).
-   **DLQ**: "Poison pill" messages are routed to `order_creation_dlq`.

## Coding Conventions
-   **Async/Await**: Use for all IO operations (RabbitMQ, HTTP).
-   **Environment Variables**: Defaults provided in code (e.g., `process.env.RABBITMQ_HOST || 'rabbitmq'`). Use `.env` for local overrides.
-   **Logging**: Standard `console.log`/`console.error` is sufficient; logs are captured by Docker.
-   **IDs**: Use `uuid` package for generating IDs.

## Important Files
-   `my-eda-order-system/run_tests.ps1`: Master test automation script.
-   `my-eda-order-system/docker-compose.yml`: Definition of services and networking.
-   `my-eda-order-system/tests/integration.test.js`: E2E test scenarios.
