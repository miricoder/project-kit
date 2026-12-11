// The one Vercel function for NORTH's server; vercel.json rewrites /n/*, /mcp, /oauth/* and /.well-known/* here.
import { handle } from "./_lib/core.js";

export const GET = (req) => handle(req);
export const POST = (req) => handle(req);
export const DELETE = (req) => handle(req);
