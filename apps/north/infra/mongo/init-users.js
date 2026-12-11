// Runs once on first start. One least-privilege user per environment: readWrite on its own
// databases only. No access to admin, other apps (e.g. pankra) or other NORTH environments.
const env = process.env.NORTH_ENV || "prod";
const pwd = require("fs").readFileSync("/run/secrets/north_app_password", "utf8").trim();
db.getSiblingDB("admin").createUser({
  user: `north_app_${env}`, pwd,
  roles: [{ role: "readWrite", db: `north_${env}` }, { role: "readWrite", db: `north_${env}_ops` }],
});
