export interface Deps { env?: Record<string, string | undefined>; fetch?: typeof fetch; now?: () => number }
export declare const HORIZON_MS: number;
export declare const TOOLS: Array<{ name: string; description: string; inputSchema: object }>;
export declare function handle(req: Request, deps?: Deps): Promise<Response>;
export declare function allowedRedirect(uri: string): boolean;
export declare function status(env: Record<string, string | undefined>): { redis: boolean; qstash: boolean; keys: boolean; vapidPublicKey: string | null };
