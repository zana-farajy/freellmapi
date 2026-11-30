import type { Db } from '../db/types.js';
export type CustomMediaModality = 'image' | 'audio' | 'transcription' | 'search' | 'decision';
export interface CustomMediaEntry {
    modelId: string;
    displayName: string | null;
    modality: CustomMediaModality;
    quotaLabel?: string;
}
export interface RegisteredCustomMediaModel {
    modelDbId: number;
    model: string;
    modality: CustomMediaModality;
    created: boolean;
}
/**
 * Upsert one media model row against an ALREADY-resolved endpoint key, inside
 * the caller's transaction. A model already on this endpoint keeps its key;
 * the same model on another endpoint gets a separate row.
 */
export declare function registerCustomMediaModel(db: Db, keyId: number, entry: CustomMediaEntry): RegisteredCustomMediaModel;
//# sourceMappingURL=custom-media-register.d.ts.map