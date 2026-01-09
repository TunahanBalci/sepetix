# Sepetix

A comprehensive, *almost* production level microservices-based e-commerce application built with Node.js, Express, and React. This project demonstrates a scalable architecture using modern technologies and best practices.

## Technologies Used

-   **Backend**: Node.js, Express.js (9 distinct microservices)
-   **Frontend**: React.js with custom libraries
-   **API Gateway**: Tyk API Gateway
-   **Database**: PostgreSQL (Each service manages its own database)
-   **Message Broker**: Apache Kafka (with Zookeeper)
-   **Caching**: Redis
-   **File Storage**: NFS (Network File System) for image sharing
-   **Containerization**: Docker, Docker Compose
-   **Testing**: Jest (Unit and Integration tests for each service)

## Architecture Overview

The system is composed of the following microservices, all accessible through the Tyk API Gateway.

| Service | Port | Description |
| :--- | :--- | :--- |
| **API Gateway** | 8080 | Entry point for all requests |
| **Frontend** | 3000 | Client-side application |
| **Auth Service** | 3001 | Authentication and Authorization |
| **Cart Service** | 3002 | Shopping cart management |
| **Item Service** | 3003 | Product catalog and management |
| **Order Service** | 3004 | Order processing and history |
| **Review Service** | 3005 | Product reviews and ratings |
| **Saved Service** | 3006 | Wishlist / Saved items functionalities |
| **Store Service** | 3007 | Store/Merchant management |
| **User Service** | 3008 | User profile and account management |
| **Upload Service** | 3800 | File upload handler (uses NFS) |

## Prerequisites

Before running the application, ensure you have the following installed:

-   **Docker** and **Docker Compose**
-   **Node.js** (for local development)

### NFS Configuration
This project uses NFS for sharing images between the Upload Service and Frontend.
Ensure the directory `/mnt/nfs_share` exists on your host machine or update the `docker-compose.yml` volume mappings to point to a valid local directory.

```bash
# Example: Create the directory if it doesn't exist
sudo mkdir -p /mnt/nfs_share
sudo chmod 777 /mnt/nfs_share
```

## Configuration

Two main `.env` files are required: a root-level `.env` for Docker Compose orchestration and individual service configurations (handled via `docker-compose` environment variables, but can be overridden)

### Root `.env` Setup
Create a `.env` file in the root directory:

```ini
# Gateway Configuration
GW_SECRET=your_gateway_secret
GW_CONFIG_PATH=./api-gateway/tyk.standalone.conf

# Authentication
JWT_SECRET=your_jwt_secret
JWT_SOURCE=header
AUTH_SERVICE_URL=http://auth-service:3001

# Service URLs (for Gateway)
CART_SERVICE_URL=http://cart-service:3002
ITEM_SERVICE_URL=http://item-service:3003
ORDER_SERVICE_URL=http://order-service:3004
REVIEW_SERVICE_URL=http://review-service:3005
SAVED_SERVICE_URL=http://saved-service:3006
STORE_SERVICE_URL=http://store-service:3007
USER_SERVICE_URL=http://user-service:3008

# PostgreSQL Databases
PG_DATABASE_AUTH=auth_db
PG_USER_AUTH=auth_user
PG_PASSWORD_AUTH=auth_pass

PG_DATABASE_CART=cart_db
PG_USER_CART=cart_user
PG_PASSWORD_CART=cart_pass

PG_DATABASE_ITEM=item_db
PG_USER_ITEM=item_user
PG_PASSWORD_ITEM=item_pass

PG_DATABASE_ORDER=order_db
PG_USER_ORDER=order_user
PG_PASSWORD_ORDER=order_pass

PG_DATABASE_REVIEW=review_db
PG_USER_REVIEW=review_user
PG_PASSWORD_REVIEW=review_pass

PG_DATABASE_SAVED=saved_db
PG_USER_SAVED=saved_user
PG_PASSWORD_SAVED=saved_pass

PG_DATABASE_STORE=store_db
PG_USER_STORE=store_user
PG_PASSWORD_STORE=store_pass

PG_DATABASE_USER=user_db
PG_USER_USER=user_user
PG_PASSWORD_USER=user_pass
```

### Service-level `.env` (Sample)
Each service can have its own `.env` for local development. Example for **Auth Service**:

```ini
PORT=3001
PG_HOST=localhost
PG_PORT=5432
PG_DATABASE=auth_db
PG_USER=auth_user
PG_PASSWORD=auth_pass
JWT_SECRET=your_jwt_secret
TYK_GW_SECRET=your_gateway_secret
TYK_API_URL=http://localhost:8080/tyk
KAFKA_BROKER=localhost:9092
KAFKA_CLIENT_ID=auth-service
```

## Setup & Run Instructions

1.  **Clone the repository:**
    ```bash
    git clone <repository_url>
    cd sepetix
    ```

2.  **Create the NFS directory:**
    Ensure `/mnt/nfs_share` exists as described in Prerequisites.

3.  **Setup Environment Variables:**
    Create the `.env` file in the root directory using the sample provided above.

4.  **Start the Application:**
    Use Docker Compose to build and start all services.

    ```bash
    docker-compose up --build -d
    ```

5.  **Verify Status:**
    Check if all containers are running:
    ```bash
    docker-compose ps
    ```

6.  **Access the Application:**
    -   **Frontend:** [http://localhost:3000](http://localhost:3000)
    -   **API Gateway:** [http://localhost:8080](http://localhost:8080)
    -   **Kafka UI:** [http://localhost:8081](http://localhost:8081)

## Testing

Each microservice includes its own suite of unit and integration tests via Jest. To run tests for a specific service (e.g., Order Service):

```bash
cd services/order
npm install
npm test
```
