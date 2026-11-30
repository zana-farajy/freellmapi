import type { VideoParams } from './media.js';
export declare class ApifyVideoError extends Error {
    readonly status: number;
    constructor(message: string, status: number);
}
/** Only the two validated free-plan configurations; no arbitrary actors, premium variants,
 * redirects, paid plans, or retries of a potentially billable submission. */
export declare function apifyVideo(model: string, key: string | null, p: VideoParams, caller?: AbortSignal): Promise<{
    video: Buffer<ArrayBufferLike>;
    contentType: string;
}>;
//# sourceMappingURL=media-apify.d.ts.map