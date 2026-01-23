/**
 * Cluster Dedup Filter Tests
 *
 * Tests cluster-based deduplication:
 * - Primary items pass through
 * - Non-primary items in clusters are rejected
 * - Items without clusters pass through
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { TestPipelineRunner, goldenToRawWithMetadata } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';

export async function runClusterDedupTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];

  // Load cluster-specific golden items
  const goldenItems = loadGoldenItems('cluster');
  details.push(`Loaded ${goldenItems.length} cluster golden items`);

  // Create config that runs cluster dedup
  const config: FilterConfig = {
    name: 'cluster-dedup-test',
    description: 'Test cluster dedup filter in isolation',
    pipeline: {
      stages: ['Cluster Dedup'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: { enabled: false },
    cluster: {
      enabled: true,
      clusterDedup: true,
    },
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
  let primaryTests = 0;
  let nonPrimaryTests = 0;
  let noClusterTests = 0;

  for (const item of validation.items) {
    const reason = item.expected.reason || '';
    if (reason.includes('cluster_primary')) primaryTests++;
    else if (reason.includes('cluster_non_primary')) nonPrimaryTests++;
    else if (reason.includes('no_cluster')) noClusterTests++;
  }

  details.push(`Primary item tests: ${primaryTests}`);
  details.push(`Non-primary item tests: ${nonPrimaryTests}`);
  details.push(`No cluster tests: ${noClusterTests}`);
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
  runClusterDedupTests().then(result => {
    console.log('Cluster Dedup Filter Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
