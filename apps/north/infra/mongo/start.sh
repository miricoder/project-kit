#!/bin/bash
# MongoDB refuses a keyfile it does not own with mode 400; Docker secrets are mounted read-only as root.
set -euo pipefail
install -m 400 -o 999 -g 999 /run/secrets/mongo_keyfile /tmp/mongo_keyfile
exec docker-entrypoint.sh mongod --replSet rs0 --bind_ip_all --auth --keyFile /tmp/mongo_keyfile
