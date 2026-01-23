import { RawItem, NormalizedItem } from '../types';
export declare function computeSimHash(text: string): string;
export declare function hammingDistance(hash1: string, hash2: string): number;
export declare function areNearDuplicates(hash1: string, hash2: string, threshold?: number): boolean;
export declare class Normalizer {
    normalize(raw: RawItem): NormalizedItem;
    normalizeMany(rawItems: RawItem[]): NormalizedItem[];
    private calculateFreshness;
}
export declare const normalizer: Normalizer;
//# sourceMappingURL=normalizer.d.ts.map