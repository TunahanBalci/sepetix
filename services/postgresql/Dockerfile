FROM postgres:17-alpine

ENV POSTGRES_DB=postgres
ENV POSTGRES_USER=postgres
ENV POSTGRES_PASSWORD=sepetix_postgres_2024

RUN mkdir -p /docker-entrypoint-initdb.d/sql

COPY setup-all.sh /docker-entrypoint-initdb.d/01-setup-all.sh
COPY sql/ /docker-entrypoint-initdb.d/sql/

RUN chmod +x /docker-entrypoint-initdb.d/01-setup-all.sh

EXPOSE 5432


