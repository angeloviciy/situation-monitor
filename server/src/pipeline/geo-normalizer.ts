// Geo Normalizer - Location normalization with hierarchy
// Maps location mentions to canonical forms with geographic hierarchy
// Cost: ~50μs per location (cached lookup)

import { NormalizedLocation } from '../types';

interface LocationEntry {
  canonical: string;
  id: string;
  hierarchy: string[];
  coordinates?: { lat: number; lon: number };
}

// Location alias table with hierarchies
// Hierarchy goes from most specific to broadest (e.g., city → metro → state → country)
const LOCATION_ALIASES: Record<string, LocationEntry> = {
  // San Francisco / Bay Area
  'sf': { canonical: 'San Francisco', id: 'san_francisco', hierarchy: ['san_francisco', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.7749, lon: -122.4194 } },
  'san fran': { canonical: 'San Francisco', id: 'san_francisco', hierarchy: ['san_francisco', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.7749, lon: -122.4194 } },
  'san francisco': { canonical: 'San Francisco', id: 'san_francisco', hierarchy: ['san_francisco', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.7749, lon: -122.4194 } },
  'silicon valley': { canonical: 'Silicon Valley', id: 'silicon_valley', hierarchy: ['silicon_valley', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.3875, lon: -122.0575 } },
  'bay area': { canonical: 'Bay Area', id: 'bay_area', hierarchy: ['bay_area', 'california', 'usa'], coordinates: { lat: 37.5585, lon: -122.2711 } },
  'palo alto': { canonical: 'Palo Alto', id: 'palo_alto', hierarchy: ['palo_alto', 'silicon_valley', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.4419, lon: -122.1430 } },
  'mountain view': { canonical: 'Mountain View', id: 'mountain_view', hierarchy: ['mountain_view', 'silicon_valley', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.3861, lon: -122.0839 } },
  'san jose': { canonical: 'San Jose', id: 'san_jose', hierarchy: ['san_jose', 'silicon_valley', 'bay_area', 'california', 'usa'], coordinates: { lat: 37.3382, lon: -121.8863 } },

  // New York
  'nyc': { canonical: 'New York City', id: 'new_york_city', hierarchy: ['new_york_city', 'new_york', 'usa'], coordinates: { lat: 40.7128, lon: -74.0060 } },
  'new york city': { canonical: 'New York City', id: 'new_york_city', hierarchy: ['new_york_city', 'new_york', 'usa'], coordinates: { lat: 40.7128, lon: -74.0060 } },
  'new york': { canonical: 'New York', id: 'new_york', hierarchy: ['new_york', 'usa'], coordinates: { lat: 43.0, lon: -75.5 } },
  'manhattan': { canonical: 'Manhattan', id: 'manhattan', hierarchy: ['manhattan', 'new_york_city', 'new_york', 'usa'], coordinates: { lat: 40.7831, lon: -73.9712 } },
  'brooklyn': { canonical: 'Brooklyn', id: 'brooklyn', hierarchy: ['brooklyn', 'new_york_city', 'new_york', 'usa'], coordinates: { lat: 40.6782, lon: -73.9442 } },
  'wall street': { canonical: 'Wall Street', id: 'wall_street', hierarchy: ['wall_street', 'manhattan', 'new_york_city', 'new_york', 'usa'], coordinates: { lat: 40.7074, lon: -74.0113 } },

  // Washington D.C.
  'dc': { canonical: 'Washington D.C.', id: 'washington_dc', hierarchy: ['washington_dc', 'usa'], coordinates: { lat: 38.9072, lon: -77.0369 } },
  'washington dc': { canonical: 'Washington D.C.', id: 'washington_dc', hierarchy: ['washington_dc', 'usa'], coordinates: { lat: 38.9072, lon: -77.0369 } },
  'washington d.c.': { canonical: 'Washington D.C.', id: 'washington_dc', hierarchy: ['washington_dc', 'usa'], coordinates: { lat: 38.9072, lon: -77.0369 } },
  'the white house': { canonical: 'White House', id: 'white_house', hierarchy: ['white_house', 'washington_dc', 'usa'], coordinates: { lat: 38.8977, lon: -77.0365 } },
  'capitol hill': { canonical: 'Capitol Hill', id: 'capitol_hill', hierarchy: ['capitol_hill', 'washington_dc', 'usa'], coordinates: { lat: 38.8899, lon: -77.0091 } },
  'pentagon': { canonical: 'Pentagon', id: 'pentagon', hierarchy: ['pentagon', 'washington_dc', 'usa'], coordinates: { lat: 38.8719, lon: -77.0563 } },

  // Other US Cities
  'la': { canonical: 'Los Angeles', id: 'los_angeles', hierarchy: ['los_angeles', 'california', 'usa'], coordinates: { lat: 34.0522, lon: -118.2437 } },
  'los angeles': { canonical: 'Los Angeles', id: 'los_angeles', hierarchy: ['los_angeles', 'california', 'usa'], coordinates: { lat: 34.0522, lon: -118.2437 } },
  'hollywood': { canonical: 'Hollywood', id: 'hollywood', hierarchy: ['hollywood', 'los_angeles', 'california', 'usa'], coordinates: { lat: 34.0928, lon: -118.3287 } },
  'seattle': { canonical: 'Seattle', id: 'seattle', hierarchy: ['seattle', 'washington', 'usa'], coordinates: { lat: 47.6062, lon: -122.3321 } },
  'austin': { canonical: 'Austin', id: 'austin', hierarchy: ['austin', 'texas', 'usa'], coordinates: { lat: 30.2672, lon: -97.7431 } },
  'boston': { canonical: 'Boston', id: 'boston', hierarchy: ['boston', 'massachusetts', 'usa'], coordinates: { lat: 42.3601, lon: -71.0589 } },
  'chicago': { canonical: 'Chicago', id: 'chicago', hierarchy: ['chicago', 'illinois', 'usa'], coordinates: { lat: 41.8781, lon: -87.6298 } },
  'miami': { canonical: 'Miami', id: 'miami', hierarchy: ['miami', 'florida', 'usa'], coordinates: { lat: 25.7617, lon: -80.1918 } },
  'denver': { canonical: 'Denver', id: 'denver', hierarchy: ['denver', 'colorado', 'usa'], coordinates: { lat: 39.7392, lon: -104.9903 } },
  'atlanta': { canonical: 'Atlanta', id: 'atlanta', hierarchy: ['atlanta', 'georgia', 'usa'], coordinates: { lat: 33.7490, lon: -84.3880 } },

  // US States (partial)
  'california': { canonical: 'California', id: 'california', hierarchy: ['california', 'usa'] },
  'texas': { canonical: 'Texas', id: 'texas', hierarchy: ['texas', 'usa'] },
  'washington': { canonical: 'Washington', id: 'washington', hierarchy: ['washington', 'usa'] }, // State, not DC
  'florida': { canonical: 'Florida', id: 'florida', hierarchy: ['florida', 'usa'] },

  // Countries - Americas
  'usa': { canonical: 'United States', id: 'usa', hierarchy: ['usa'] },
  'us': { canonical: 'United States', id: 'usa', hierarchy: ['usa'] },
  'united states': { canonical: 'United States', id: 'usa', hierarchy: ['usa'] },
  'america': { canonical: 'United States', id: 'usa', hierarchy: ['usa'] },
  'canada': { canonical: 'Canada', id: 'canada', hierarchy: ['canada'] },
  'mexico': { canonical: 'Mexico', id: 'mexico', hierarchy: ['mexico'] },
  'brazil': { canonical: 'Brazil', id: 'brazil', hierarchy: ['brazil'] },

  // Countries - Europe
  'uk': { canonical: 'United Kingdom', id: 'uk', hierarchy: ['uk', 'europe'] },
  'united kingdom': { canonical: 'United Kingdom', id: 'uk', hierarchy: ['uk', 'europe'] },
  'britain': { canonical: 'United Kingdom', id: 'uk', hierarchy: ['uk', 'europe'] },
  'england': { canonical: 'England', id: 'england', hierarchy: ['england', 'uk', 'europe'] },
  'london': { canonical: 'London', id: 'london', hierarchy: ['london', 'england', 'uk', 'europe'], coordinates: { lat: 51.5074, lon: -0.1278 } },
  'france': { canonical: 'France', id: 'france', hierarchy: ['france', 'europe'] },
  'paris': { canonical: 'Paris', id: 'paris', hierarchy: ['paris', 'france', 'europe'], coordinates: { lat: 48.8566, lon: 2.3522 } },
  'germany': { canonical: 'Germany', id: 'germany', hierarchy: ['germany', 'europe'] },
  'berlin': { canonical: 'Berlin', id: 'berlin', hierarchy: ['berlin', 'germany', 'europe'], coordinates: { lat: 52.5200, lon: 13.4050 } },
  'eu': { canonical: 'European Union', id: 'eu', hierarchy: ['eu', 'europe'] },
  'europe': { canonical: 'Europe', id: 'europe', hierarchy: ['europe'] },

  // Countries - Asia
  'china': { canonical: 'China', id: 'china', hierarchy: ['china', 'asia'] },
  'beijing': { canonical: 'Beijing', id: 'beijing', hierarchy: ['beijing', 'china', 'asia'], coordinates: { lat: 39.9042, lon: 116.4074 } },
  'shanghai': { canonical: 'Shanghai', id: 'shanghai', hierarchy: ['shanghai', 'china', 'asia'], coordinates: { lat: 31.2304, lon: 121.4737 } },
  'shenzhen': { canonical: 'Shenzhen', id: 'shenzhen', hierarchy: ['shenzhen', 'china', 'asia'], coordinates: { lat: 22.5431, lon: 114.0579 } },
  'hong kong': { canonical: 'Hong Kong', id: 'hong_kong', hierarchy: ['hong_kong', 'china', 'asia'], coordinates: { lat: 22.3193, lon: 114.1694 } },
  'taiwan': { canonical: 'Taiwan', id: 'taiwan', hierarchy: ['taiwan', 'asia'] },
  'taipei': { canonical: 'Taipei', id: 'taipei', hierarchy: ['taipei', 'taiwan', 'asia'], coordinates: { lat: 25.0330, lon: 121.5654 } },
  'japan': { canonical: 'Japan', id: 'japan', hierarchy: ['japan', 'asia'] },
  'tokyo': { canonical: 'Tokyo', id: 'tokyo', hierarchy: ['tokyo', 'japan', 'asia'], coordinates: { lat: 35.6762, lon: 139.6503 } },
  'south korea': { canonical: 'South Korea', id: 'south_korea', hierarchy: ['south_korea', 'asia'] },
  'korea': { canonical: 'South Korea', id: 'south_korea', hierarchy: ['south_korea', 'asia'] },
  'seoul': { canonical: 'Seoul', id: 'seoul', hierarchy: ['seoul', 'south_korea', 'asia'], coordinates: { lat: 37.5665, lon: 126.9780 } },
  'india': { canonical: 'India', id: 'india', hierarchy: ['india', 'asia'] },
  'singapore': { canonical: 'Singapore', id: 'singapore', hierarchy: ['singapore', 'asia'], coordinates: { lat: 1.3521, lon: 103.8198 } },
  'asia': { canonical: 'Asia', id: 'asia', hierarchy: ['asia'] },

  // Middle East
  'israel': { canonical: 'Israel', id: 'israel', hierarchy: ['israel', 'middle_east'] },
  'tel aviv': { canonical: 'Tel Aviv', id: 'tel_aviv', hierarchy: ['tel_aviv', 'israel', 'middle_east'], coordinates: { lat: 32.0853, lon: 34.7818 } },
  'saudi arabia': { canonical: 'Saudi Arabia', id: 'saudi_arabia', hierarchy: ['saudi_arabia', 'middle_east'] },
  'uae': { canonical: 'UAE', id: 'uae', hierarchy: ['uae', 'middle_east'] },
  'dubai': { canonical: 'Dubai', id: 'dubai', hierarchy: ['dubai', 'uae', 'middle_east'], coordinates: { lat: 25.2048, lon: 55.2708 } },
  'iran': { canonical: 'Iran', id: 'iran', hierarchy: ['iran', 'middle_east'] },
  'middle east': { canonical: 'Middle East', id: 'middle_east', hierarchy: ['middle_east'] },

  // Russia / Ukraine
  'russia': { canonical: 'Russia', id: 'russia', hierarchy: ['russia'] },
  'moscow': { canonical: 'Moscow', id: 'moscow', hierarchy: ['moscow', 'russia'], coordinates: { lat: 55.7558, lon: 37.6173 } },
  'ukraine': { canonical: 'Ukraine', id: 'ukraine', hierarchy: ['ukraine', 'europe'] },
  'kyiv': { canonical: 'Kyiv', id: 'kyiv', hierarchy: ['kyiv', 'ukraine', 'europe'], coordinates: { lat: 50.4501, lon: 30.5234 } },
  'kiev': { canonical: 'Kyiv', id: 'kyiv', hierarchy: ['kyiv', 'ukraine', 'europe'], coordinates: { lat: 50.4501, lon: 30.5234 } },
};

// Build a reverse lookup from ID to entry for filter expansion
const ID_TO_ENTRY: Record<string, LocationEntry> = {};
for (const entry of Object.values(LOCATION_ALIASES)) {
  if (!ID_TO_ENTRY[entry.id]) {
    ID_TO_ENTRY[entry.id] = entry;
  }
}

/**
 * Normalize a raw location string to canonical form with hierarchy
 */
export function normalizeLocation(raw: string): NormalizedLocation {
  const lower = raw.toLowerCase().trim();

  // First try direct alias lookup
  const match = LOCATION_ALIASES[lower];
  if (match) {
    return {
      raw,
      canonical: match.canonical,
      id: match.id,
      hierarchy: match.hierarchy,
      coordinates: match.coordinates,
    };
  }

  // Try ID lookup (for filter expansion where IDs like 'san_francisco' are passed)
  const idMatch = ID_TO_ENTRY[lower];
  if (idMatch) {
    return {
      raw,
      canonical: idMatch.canonical,
      id: idMatch.id,
      hierarchy: idMatch.hierarchy,
      coordinates: idMatch.coordinates,
    };
  }

  // No match - return as-is with self-referencing hierarchy
  const id = lower.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return {
    raw,
    canonical: raw,
    id: id || 'unknown',
    hierarchy: [id || 'unknown'],
  };
}

/**
 * Expand location filter to include all locations in hierarchy
 * e.g., "san_francisco" expands to include "bay_area", "california", "usa"
 * This allows filtering for "Bay Area" to match articles mentioning "San Francisco"
 */
export function expandLocationFilter(locations: string[]): Set<string> {
  const expanded = new Set<string>();

  for (const loc of locations) {
    const normalized = normalizeLocation(loc);
    // Add all IDs in hierarchy (most specific to broadest)
    for (const id of normalized.hierarchy) {
      expanded.add(id);
    }
  }

  return expanded;
}

/**
 * Check if an item's locations match a location filter
 * Returns true if ANY filter location is IN the item's hierarchy
 * e.g., filter "bay_area" matches item "San Francisco" because SF's hierarchy includes bay_area
 */
export function matchesLocationFilter(
  itemLocations: NormalizedLocation[],
  filterLocations: string[]
): { matches: boolean; matchedLocation?: string; filterLocation?: string } {
  if (filterLocations.length === 0) {
    return { matches: true }; // No filter = match all
  }

  // Normalize filter locations to their IDs
  const filterIds = new Set<string>();
  for (const loc of filterLocations) {
    const normalized = normalizeLocation(loc);
    filterIds.add(normalized.id);
  }

  for (const itemLoc of itemLocations) {
    // Check if any filter location is in this item's hierarchy
    // e.g., if filter is "bay_area" and item is "San Francisco",
    // SF's hierarchy is [san_francisco, bay_area, california, usa]
    // So bay_area IS in the hierarchy → match
    for (const filterLoc of filterLocations) {
      const normalizedFilter = normalizeLocation(filterLoc);
      if (itemLoc.hierarchy.includes(normalizedFilter.id)) {
        return {
          matches: true,
          matchedLocation: itemLoc.canonical,
          filterLocation: normalizedFilter.id,
        };
      }
    }
  }

  return { matches: false };
}

/**
 * Get all known location IDs for UI/documentation
 */
export function getKnownLocations(): string[] {
  const locations = new Set<string>();
  for (const entry of Object.values(LOCATION_ALIASES)) {
    locations.add(entry.id);
  }
  return Array.from(locations).sort();
}

/**
 * Add a custom location alias at runtime
 */
export function addLocationAlias(alias: string, entry: LocationEntry): void {
  LOCATION_ALIASES[alias.toLowerCase()] = entry;
}
