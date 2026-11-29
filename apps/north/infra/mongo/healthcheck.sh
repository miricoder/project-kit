#!/bin/bash
# Healthy once the single-node replica set is initiated (needed for multi-document transactions). Idempotent.
mongosh --quiet -u "$(cat /run/secrets/mongo_root_user)" -p "$(cat /run/secrets/mongo_root_password)" --authenticationDatabase admin --eval '
  let ok = 0;
  try { ok = rs.status().ok; } catch (e) { ok = rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] }).ok; }
  quit(ok === 1 && db.hello().isWritablePrimary ? 0 : 1);'
