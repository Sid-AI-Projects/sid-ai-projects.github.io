#!/bin/sh
set -e
# TESLA_PRIVATE_KEY = contents of the private key that matches the public key you host at
# https://<your-domain>/.well-known/appspecific/com.tesla.3p.public-key.pem
[ -n "$TESLA_PRIVATE_KEY" ] || { echo "Set TESLA_PRIVATE_KEY"; exit 1; }
umask 077
mkdir -p /tmp/k /data
printf '%s\n' "$TESLA_PRIVATE_KEY" > /tmp/k/fleet-key.pem
openssl req -x509 -nodes -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -days 3650 \
  -subj "/CN=localhost" -keyout /tmp/k/tls-key.pem -out /tmp/k/tls-cert.pem 2>/dev/null
tesla-http-proxy -tls-key /tmp/k/tls-key.pem -cert /tmp/k/tls-cert.pem -key-file /tmp/k/fleet-key.pem \
  -host 127.0.0.1 -port 4443 &
exec node server.js
