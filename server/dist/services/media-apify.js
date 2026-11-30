import { setTimeout as sleep } from 'node:timers/promises';
import { proxyFetch } from '../lib/proxy.js';
import { APIFY_ORIGIN } from '../providers/apify.js';
const routes = new Map([
    ['lightricks/ltx-2-fast', { actor: 'pnda~ltx-video-generator', duration: 6, cap: 1.22 }],
    ['kwaivgi/kling-v2.5-turbo-pro', { actor: 'pnda~kling-video-generator', duration: 5, cap: 1.77 }],
]);
export class ApifyVideoError extends Error {
    status;
    constructor(message, status) {
        super(message);
        this.status = status;
    }
}
const fail = (message, status = 502) => { throw new ApifyVideoError(message, status); };
const opaqueId = (value) => typeof value === 'string' && /^[A-Za-z0-9]{1,64}$/.test(value);
async function bytes(r, cap) {
    if (!r.body || Number(r.headers.get('content-length')) > cap) {
        await r.body?.cancel();
        return fail('Missing or oversized Apify response');
    }
    const reader = r.body.getReader(), chunks = [];
    let length = 0;
    try {
        for (;;) {
            const part = await reader.read();
            if (part.done)
                break;
            length += part.value.length;
            if (length > cap) {
                await reader.cancel();
                return fail('Oversized Apify response');
            }
            chunks.push(Buffer.from(part.value));
        }
        return Buffer.concat(chunks, length);
    }
    finally {
        reader.releaseLock();
    }
}
/** Only the two validated free-plan configurations; no arbitrary actors, premium variants,
 * redirects, paid plans, or retries of a potentially billable submission. */
export async function apifyVideo(model, key, p, caller) {
    const route = routes.get(model);
    if (!route)
        return fail('Unknown free Apify video model', 400);
    if (!key)
        return fail('Apify token required', 401);
    if (p.image !== undefined || p.seed !== undefined || p.audio !== undefined ||
        (p.duration !== undefined && p.duration !== route.duration) ||
        (p.aspectRatio !== undefined && p.aspectRatio !== '16:9')) {
        return fail('Unsupported option for this free Apify video configuration', 400);
    }
    const timeout = AbortSignal.timeout(330_000), signal = caller ? AbortSignal.any([caller, timeout]) : timeout;
    async function call(path, body) {
        signal.throwIfAborted();
        const r = await proxyFetch(APIFY_ORIGIN + path, {
            method: body ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined, signal, redirect: 'error',
        }, 'apify', 'video', 45_000);
        if (!r.ok) {
            await r.body?.cancel();
            return fail('Apify returned HTTP ' + r.status, r.status);
        }
        return r;
    }
    async function json(path, body) {
        return JSON.parse((await bytes(await call(path, body), 512 * 1024)).toString('utf8'));
    }
    const [me, limits] = await Promise.all([
        json('/v2/users/me'),
        json('/v2/users/me/limits'),
    ]);
    const cap = limits.data?.limits?.maxMonthlyUsageUsd, used = limits.data?.current?.monthlyUsageUsd;
    const plan = me.data?.plan;
    if ((typeof plan === 'string' ? plan : plan?.id ?? plan?.name)?.toUpperCase() !== 'FREE' || me.data?.isPaying !== false ||
        typeof cap !== 'number' || !Number.isFinite(cap) || cap <= 0 || cap > 5 ||
        typeof used !== 'number' || !Number.isFinite(used) || used < 0 || cap - used < route.cap)
        return fail('Apify requires enough included credit on a hard-capped Free account', 429);
    const args = { model, prompt: p.prompt, duration: route.duration, ...(p.aspectRatio ? { aspectRatio: p.aspectRatio } : {}),
        ...(route.duration === 6 ? { resolution: '1080p' } : {}), optimizePrompt: false, qualityScore: false };
    let job = (await json('/v2/acts/' + route.actor +
        '/runs?timeout=300&maxTotalChargeUsd=' + route.cap + '&permissionLevel=LIMITED_PERMISSIONS', args)).data;
    const runId = job?.id;
    if (!opaqueId(runId))
        return fail('Invalid Apify run ID');
    while (job?.status === 'RUNNING' || job?.status === 'READY') {
        await sleep(3000, undefined, { signal });
        job = (await json('/v2/actor-runs/' + runId)).data;
        if (job?.id !== runId)
            return fail('Mismatched Apify run');
    }
    if (job?.status !== 'SUCCEEDED' || !opaqueId(job.defaultDatasetId) || !opaqueId(job.defaultKeyValueStoreId))
        return fail('Apify video job did not complete');
    const rows = await json('/v2/datasets/' + job.defaultDatasetId + '/items?limit=1&clean=1');
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (row?.status === 'free-plan-limit')
        return fail('Apify free video allowance reached', 429);
    if (row?.success !== true || row.freePlan !== true || row.model !== model || row.durationSeconds !== route.duration || typeof row.videoUrl !== 'string')
        return fail('Missing or substituted Apify video result');
    const expected = '/v2/key-value-stores/' + job.defaultKeyValueStoreId + '/records/';
    // Reconstruct the request on the fixed API origin. Never attach a token to an actor-supplied URL.
    const url = URL.canParse(row.videoUrl) ? new URL(row.videoUrl) : undefined;
    if (!url || url.origin !== APIFY_ORIGIN || url.username || url.password || !url.pathname.startsWith(expected))
        return fail('Invalid Apify video location');
    const record = url.pathname.slice(expected.length);
    if (!/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,127}$/.test(record) || record.includes('..'))
        return fail('Invalid Apify video record');
    const video = await bytes(await call(expected + record), 64 * 1024 * 1024);
    if (video.length < 24 || video.toString('ascii', 4, 8) !== 'ftyp')
        return fail('Invalid Apify MP4');
    return { video, contentType: 'video/mp4' };
}
//# sourceMappingURL=media-apify.js.map