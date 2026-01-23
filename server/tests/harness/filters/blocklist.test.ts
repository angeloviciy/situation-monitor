/**
 * Blocklist Filter Tests
 *
 * Tests spam/clickbait detection:
 * - Blocked domains (31 default)
 * - Blocked title patterns (28 default)
 * - Blocked description patterns
 * - Legitimate content passes through
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { TestPipelineRunner, goldenToRawWithMetadata } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';

export async function runBlocklistTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];

  // Load blocklist-specific golden items
  const goldenItems = loadGoldenItems('blocklist');
  details.push(`Loaded ${goldenItems.length} blocklist golden items`);

  // Create config that only runs blocklist
  const config: FilterConfig = {
    name: 'blocklist-test',
    description: 'Test blocklist filter in isolation',
    pipeline: {
      stages: ['Blocklist'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: {
      enabled: true,
      useDefaults: true,
    },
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
  let domainBlockTests = 0;
  let patternBlockTests = 0;
  let legitimateTests = 0;

  for (const item of validation.items) {
    if (item.expected.reason?.includes('blocked_domain')) {
      domainBlockTests++;
    } else if (item.expected.reason?.includes('blocked_pattern')) {
      patternBlockTests++;
    } else if (item.expected.reason?.includes('legitimate')) {
      legitimateTests++;
    }
  }

  details.push(`Domain block tests: ${domainBlockTests}`);
  details.push(`Pattern block tests: ${patternBlockTests}`);
  details.push(`Legitimate content tests: ${legitimateTests}`);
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
  runBlocklistTests().then(result => {
    console.log('Blocklist Filter Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
