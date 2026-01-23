/**
 * Dedup Filter Tests
 *
 * Tests URL + SimHash deduplication behavior:
 * - Exact URL duplicates
 * - SimHash near-duplicates
 * - Unique items pass through
 */

import { loadGoldenItems, loadFilterConfig, buildFeedFromConfig } from '../config-loader';
import { TestPipelineRunner, goldenToRawWithMetadata } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';

export async function runDedupTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];

  // Load dedup-specific golden items
  const goldenItems = loadGoldenItems('dedup');
  details.push(`Loaded ${goldenItems.length} dedup golden items`);

  // Create config that only runs dedup
  const config: FilterConfig = {
    name: 'dedup-test',
    description: 'Test dedup filter in isolation',
    pipeline: {
      stages: ['Exact Dedup'],
      dryRun: true,
    },
    dedup: {
      enabled: true,
      checkUrl: true,
      checkSimHash: true,
      simHashThreshold: 3,
    },
    blocklist: { enabled: false },
    nlp: { enabled: false },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  const feed = buildFeedFromConfig(config);

  // Convert golden items to raw items
  const rawItems = goldenItems.map(g => goldenToRawWithMetadata(g));

  // Run pipeline
  const runner = new TestPipelineRunner(config, feed);
  const result = await runner.run(rawItems);

  // Build processed map
  const processedMap = new Map();
  for (const [id, trace] of result.traces) {
    const item = result.items.find(i => i.id === id);
    if (item) {
      processedMap.set(id, item);
    } else {
      // Rejected item
      processedMap.set(id, {
        id,
        filterDecision: trace.finalDecision,
        filterReason: trace.finalReason,
        filterTier: trace.stages[trace.stages.length - 1]?.tier,
      });
    }
  }

  // Validate
  const validation = validateGoldenItems(goldenItems, processedMap, result.traces);

  // Analyze results
  let exactDupeTests = 0;
  let simhashDupeTests = 0;
  let uniqueTests = 0;

  for (const item of validation.items) {
    if (item.expected.reason?.includes('exact_url')) {
      exactDupeTests++;
    } else if (item.expected.reason?.includes('simhash')) {
      simhashDupeTests++;
    } else if (item.expected.reason?.includes('unique')) {
      uniqueTests++;
    }
  }

  details.push(`Exact URL duplicate tests: ${exactDupeTests}`);
  details.push(`SimHash duplicate tests: ${simhashDupeTests}`);
  details.push(`Unique item tests: ${uniqueTests}`);
  details.push(`Match rate: ${validation.matchRate}`);

  if (validation.mismatches.length > 0) {
    details.push('Mismatches:');
    for (const m of validation.mismatches) {
      details.push(`  - ${m.id}: expected ${m.expected.decision}, got ${m.actual.decision}`);
    }
  }

  return {
    passed: validation.mismatched === 0,
    total: validation.total,
    matched: validation.matched,
    details,
  };
}

// Run if called directly
if (require.main === module) {
  runDedupTests().then(result => {
    console.log('Dedup Filter Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
