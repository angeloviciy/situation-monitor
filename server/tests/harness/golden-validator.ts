// Validate golden items against pipeline results

import { GoldenItem, GoldenResult, ItemTrace } from './types';
import { NormalizedItem, RawItem, FilterDecision, FilterTier } from '../../src/types';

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
    const decisionMatch = expectedDecision === actualDecision;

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
    url: golden.item.url,
    title: golden.item.title,
    description: golden.item.description || undefined,
    publishedAt: golden.item.publishedAt ? new Date(golden.item.publishedAt) : undefined,
  };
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
