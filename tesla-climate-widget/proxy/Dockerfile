# Builds Tesla's official signing proxy and runs it next to the gateway.
FROM golang:1.23 AS tesla
RUN go install github.com/teslamotors/vehicle-command/cmd/tesla-http-proxy@latest

FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=tesla /go/bin/tesla-http-proxy /usr/local/bin/
WORKDIR /app
COPY server.js start.sh ./
RUN chmod +x start.sh
ENV DATA_DIR=/data
CMD ["./start.sh"]
