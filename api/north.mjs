// Vercel builds the north branch from the repository root; NORTH's server code lives in apps/north/api.
import { handle } from "../apps/north/api/_lib/core.js";

export const GET = (req) => handle(req);
export const POST = (req) => handle(req);
export const DELETE = (req) => handle(req);
