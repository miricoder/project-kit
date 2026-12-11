export declare const b64u: (buf: Uint8Array | string) => string;
export declare const unb64u: (s: string) => Buffer;
export declare function encryptPush(payload: string, p256dh: string, auth: string, opts?: { asPrivate?: Buffer; salt?: Buffer }): Buffer;
export declare function vapidAuthorization(endpoint: string, publicKey: string, privateKey: string, subject: string, nowSec: number): string;
export declare function validSubscription(s: unknown): boolean;
