import { NormalizedLocation } from '../types';
interface LocationEntry {
    canonical: string;
    id: string;
    hierarchy: string[];
    coordinates?: {
        lat: number;
        lon: number;
    };
}
/**
 * Normalize a raw location string to canonical form with hierarchy
 */
export declare function normalizeLocation(raw: string): NormalizedLocation;
/**
 * Expand location filter to include all locations in hierarchy
 * e.g., "san_francisco" expands to include "bay_area", "california", "usa"
 * This allows filtering for "Bay Area" to match articles mentioning "San Francisco"
 */
export declare function expandLocationFilter(locations: string[]): Set<string>;
/**
 * Check if an item's locations match a location filter
 * Returns true if any item location is in the filter's hierarchy
 */
export declare function matchesLocationFilter(itemLocations: NormalizedLocation[], filterLocations: string[]): {
    matches: boolean;
    matchedLocation?: string;
    filterLocation?: string;
};
/**
 * Get all known location IDs for UI/documentation
 */
export declare function getKnownLocations(): string[];
/**
 * Add a custom location alias at runtime
 */
export declare function addLocationAlias(alias: string, entry: LocationEntry): void;
export {};
//# sourceMappingURL=geo-normalizer.d.ts.map