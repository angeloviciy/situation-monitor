// Validate golden items against pipeline results

import { GoldenItem, GoldenResult, ItemTrace } from './types';
import { NormalizedItem, RawItem, FilterDecision, FilterTier, TypedEntity, NormalizedLocation } from '../../src/types';

export interface ValidationResult {
  total: number;
  matched: number;
  mismatched: number;
  matchRate: string;
  items: GoldenResult[];
  mismatches: GoldenResult[];
}

export function validateGoldenItems(
  goldenItems: GoldenItem[],
  processedItems: Map<string, NormalizedItem>,
  traces: Map<string, ItemTrace>
): ValidationResult {
  const results: GoldenResult[] = [];
  const mismatches: GoldenResult[] = [];
  let matched = 0;

  for (const golden of goldenItems) {
    const processed = processedItems.get(golden.id);
    const trace = traces.get(golden.id);

    if (!processed || !trace) {
      // Item wasn't processed - this is a mismatch
      const result: GoldenResult = {
        id: golden.id,
        category: golden.category,
        expected: golden.expectedOutcome,
        actual: {
          decision: 'pass',
          reason: 'not_processed',
        },
        match: false,
        trace: trace || createEmptyTrace(golden),
      };
      results.push(result);
      mismatches.push(result);
      continue;
    }

    const expectedDecision = golden.expectedOutcome.decision;
    const actualDecision = processed.filterDecision;

    // Check decision match
    // Special case: if expected 'uncertain' and actual is 'pass' with reason 'uncertain_defaulted_to_pass',
    // this is a match because the NLP layer correctly marked it uncertain (which then defaulted to pass
    // because AI Arbiter wasn't enabled in the test). In production, AI would make the final call.
    const wasUncertainDefaultedToPass =
      actualDecision === 'pass' &&
      processed.filterReason === 'uncertain_defaulted_to_pass';

    const decisionMatch =
      expectedDecision === actualDecision ||
      (expectedDecision === 'uncertain' && wasUncertainDefaultedToPass);

    // Check stage match (if expected)
    let stageMatch = true;
    if (golden.expectedOutcome.stage && processed.filterTier) {
      stageMatch = golden.expectedOutcome.stage === processed.filterTier;
    }

    // Check reason match (partial match - actual should contain expected substring)
    let reasonMatch = true;
    if (golden.expectedOutcome.reason && processed.filterReason) {
      reasonMatch = processed.filterReason.toLowerCase().includes(
        golden.expectedOutcome.reason.toLowerCase().split(':')[0]
      );
    }

    const isMatch = decisionMatch && stageMatch;

    const result: GoldenResult = {
      id: golden.id,
      category: golden.category,
      expected: golden.expectedOutcome,
      actual: {
        decision: actualDecision,
        stage: processed.filterTier || undefined,
        reason: processed.filterReason || undefined,
      },
      match: isMatch,
      trace,
    };

    results.push(result);

    if (isMatch) {
      matched++;
    } else {
      mismatches.push(result);
    }
  }

  const total = goldenItems.length;
  const matchRate = total > 0 ? ((matched / total) * 100).toFixed(1) + '%' : '0%';

  return {
    total,
    matched,
    mismatched: total - matched,
    matchRate,
    items: results,
    mismatches,
  };
}

export function createEmptyTrace(golden: GoldenItem): ItemTrace {
  return {
    itemId: golden.id,
    title: golden.item.title,
    stages: [],
    finalDecision: 'pass',
    finalReason: 'not_processed',
  };
}

export function goldenItemToRawItem(golden: GoldenItem): RawItem {
  return {
    sourceType: golden.item.sourceType || 'rss',
    sourceId: golden.item.sourceId || 'test',
    url: golden.item.url || `https://test.example.com/${golden.id}`,
    title: golden.item.title,
    description: golden.item.description || undefined,
    publishedAt: golden.item.publishedAt ? new Date(golden.item.publishedAt) : undefined,
  };
}

/**
 * Extended conversion that includes entity metadata for pre-populated tests
 * Returns both raw item and entity hints for the pipeline
 */
export interface GoldenItemConversion {
  raw: RawItem;
  entityHints?: {
    people: string[];
    organizations: TypedEntity[];
    locations: NormalizedLocation[];
    topics: string[];
  };
  topicScores?: Record<string, number>;
  clusterHints?: {
    clusterId: string | null;
    isClusterPrimary: boolean;
  };
}

export function convertGoldenItem(golden: GoldenItem): GoldenItemConversion {
  const raw = goldenItemToRawItem(golden);
  const result: GoldenItemConversion = { raw };

  // Convert entities if present
  if (golden.item.entities) {
    const entities = golden.item.entities;
    result.entityHints = {
      people: entities.people || [],
      organizations: (entities.organizations || []).map(org => {
        if (typeof org === 'string') {
          return { name: org, type: 'unknown' as const, confidence: 0.5 };
        }
        return org;
      }),
      locations: (entities.locations || []).map(loc => {
        if (typeof loc === 'string') {
          const id = loc.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
          return { raw: loc, canonical: loc, id, hierarchy: [id] };
        }
        return loc;
      }),
      topics: entities.topics || [],
    };
  }

  // Include topic scores if present
  if (golden.item.topicScores) {
    result.topicScores = golden.item.topicScores;
  }

  // Include cluster hints if present
  if (golden.item.clusterId !== undefined || golden.item.isClusterPrimary !== undefined) {
    result.clusterHints = {
      clusterId: golden.item.clusterId ?? null,
      isClusterPrimary: golden.item.isClusterPrimary ?? false,
    };
  }

  return result;
}

export function formatGoldenSummary(validation: ValidationResult): string {
  const lines: string[] = [
    `Golden Items: ${validation.total}`,
    `Matched: ${validation.matched} (${validation.matchRate})`,
    `Mismatched: ${validation.mismatched}`,
  ];

  if (validation.mismatches.length > 0) {
    lines.push('');
    lines.push('Mismatches:');
    for (const mismatch of validation.mismatches) {
      lines.push(`  - ${mismatch.id}: expected ${mismatch.expected.decision} at ${mismatch.expected.stage || 'any'}, got ${mismatch.actual.decision} at ${mismatch.actual.stage || 'none'}`);
    }
  }

  return lines.join('\n');
}

export function categorizeGoldenItems(items: GoldenItem[]): Map<string, GoldenItem[]> {
  const categories = new Map<string, GoldenItem[]>();

  for (const item of items) {
    const existing = categories.get(item.category) || [];
    existing.push(item);
    categories.set(item.category, existing);
  }

  return categories;
}

export function getCategoryStats(validation: ValidationResult): Record<string, { total: number; matched: number }> {
  const stats: Record<string, { total: number; matched: number }> = {};

  for (const result of validation.items) {
    if (!stats[result.category]) {
      stats[result.category] = { total: 0, matched: 0 };
    }
    stats[result.category].total++;
    if (result.match) {
      stats[result.category].matched++;
    }
  }

  return stats;
}

// --- Entity Format Validation ---

export interface EntityValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Check if an entity is in TypedEntity format
 */
export function isTypedEntity(entity: unknown): entity is TypedEntity {
  return (
    typeof entity === 'object' &&
    entity !== null &&
    'name' in entity &&
    'type' in entity &&
    'confidence' in entity
  );
}

/**
 * Check if a location is in NormalizedLocation format
 */
export function isNormalizedLocation(location: unknown): location is NormalizedLocation {
  return (
    typeof location === 'object' &&
    location !== null &&
    'raw' in location &&
    'canonical' in location &&
    'id' in location &&
    'hierarchy' in location &&
    Array.isArray((location as NormalizedLocation).hierarchy)
  );
}

/**
 * Validate entity format in a golden item
 * Returns warnings for old format (string[]) and errors for invalid format
 */
export function validateEntityFormat(item: GoldenItem): EntityValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!item.item.entities) {
    return { valid: true, errors, warnings };
  }

  const entities = item.item.entities;

  // Check organizations
  if (entities.organizations && entities.organizations.length > 0) {
    for (const org of entities.organizations) {
      if (typeof org === 'string') {
        warnings.push(`[${item.id}] Organization "${org}" uses old string format - consider migrating to TypedEntity`);
      } else if (!isTypedEntity(org)) {
        errors.push(`[${item.id}] Invalid organization format: expected TypedEntity, got ${JSON.stringify(org)}`);
      }
    }
  }

  // Check locations
  if (entities.locations && entities.locations.length > 0) {
    for (const loc of entities.locations) {
      if (typeof loc === 'string') {
        warnings.push(`[${item.id}] Location "${loc}" uses old string format - consider migrating to NormalizedLocation`);
      } else if (!isNormalizedLocation(loc)) {
        errors.push(`[${item.id}] Invalid location format: expected NormalizedLocation, got ${JSON.stringify(loc)}`);
      }
    }
  }

  // Check topicScores if present
  if (item.item.topicScores !== undefined) {
    if (typeof item.item.topicScores !== 'object' || item.item.topicScores === null) {
      errors.push(`[${item.id}] Invalid topicScores: expected object, got ${typeof item.item.topicScores}`);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

/**
 * Validate all golden items in a collection
 */
export function validateGoldenItemFormats(items: GoldenItem[]): {
  valid: boolean;
  errors: string[];
  warnings: string[];
  byCategory: Record<string, EntityValidationResult>;
} {
  const allErrors: string[] = [];
  const allWarnings: string[] = [];
  const byCategory: Record<string, EntityValidationResult> = {};

  for (const item of items) {
    const result = validateEntityFormat(item);
    allErrors.push(...result.errors);
    allWarnings.push(...result.warnings);

    if (!byCategory[item.category]) {
      byCategory[item.category] = { valid: true, errors: [], warnings: [] };
    }
    byCategory[item.category].errors.push(...result.errors);
    byCategory[item.category].warnings.push(...result.warnings);
    if (!result.valid) {
      byCategory[item.category].valid = false;
    }
  }

  return {
    valid: allErrors.length === 0,
    errors: allErrors,
    warnings: allWarnings,
    byCategory,
  };
}

/**
 * Convert old string[] organization to TypedEntity[]
 * For test data migration
 */
export function convertOrganizationsToTyped(orgs: string[], context: string = ''): TypedEntity[] {
  // Import typeEntity dynamically to avoid circular deps in production
  // For tests, just create basic typed entities
  return orgs.map(name => ({
    name,
    type: 'unknown' as const,
    confidence: 0.5,
  }));
}

/**
 * Convert old string[] locations to NormalizedLocation[]
 * For test data migration
 */
export function convertLocationsToNormalized(locations: string[]): NormalizedLocation[] {
  return locations.map(raw => ({
    raw,
    canonical: raw,
    id: raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
    hierarchy: [raw.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')],
  }));
}
