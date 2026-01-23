/**
 * NLP Rules Filter Tests
 *
 * Tests keyword and location filtering:
 * - Include keyword matching (OR logic)
 * - Exclude keyword matching (reject if any match)
 * - Conflicting keywords → uncertain
 * - Location filtering with entity extraction
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { TestPipelineRunner, goldenToRawWithMetadata } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';

export async function runNlpRulesTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];

  // Load keyword and location golden items
  const keywordItems = loadGoldenItems('keyword');
  const locationItems = loadGoldenItems('location');
  const goldenItems = [...keywordItems, ...locationItems];

  details.push(`Loaded ${keywordItems.length} keyword golden items`);
  details.push(`Loaded ${locationItems.length} location golden items`);

  // Create config for NLP rules testing
  // Note: We test keywords and locations separately since they have different logic
  const keywordConfig: FilterConfig = {
    name: 'nlp-keyword-test',
    description: 'Test NLP rules filter with keywords',
    pipeline: {
      stages: ['Entity Extraction', 'NLP Rules'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: {
      enabled: true,
      includeKeywords: ['AI', 'machine learning', 'LLM', 'Claude', 'GPT'],
      excludeKeywords: ['crypto', 'NFT', 'bitcoin'],
    },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  // For location tests, we don't use include keywords so location filter is primary
  const locationConfig: FilterConfig = {
    name: 'nlp-location-test',
    description: 'Test NLP rules filter with locations',
    pipeline: {
      stages: ['Entity Extraction', 'NLP Rules'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: {
      enabled: true,
      includeKeywords: [], // Empty so location filter takes effect
      locations: ['United States', 'Washington', 'Silicon Valley', 'San Francisco'],
    },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  const config = keywordConfig; // Use keyword config as primary for combined test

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
  let includeMatchTests = 0;
  let excludeMatchTests = 0;
  let conflictTests = 0;
  let noMatchTests = 0;
  let locationMatchTests = 0;
  let locationUnclearTests = 0;

  for (const item of validation.items) {
    const reason = item.expected.reason || '';
    if (reason.includes('matches_include')) includeMatchTests++;
    else if (reason.includes('excluded_keyword')) excludeMatchTests++;
    else if (reason.includes('conflicting')) conflictTests++;
    else if (reason.includes('no_include_keyword')) noMatchTests++;
    else if (reason.includes('matches_location')) locationMatchTests++;
    else if (reason.includes('location_unclear')) locationUnclearTests++;
  }

  details.push(`Include keyword match tests: ${includeMatchTests}`);
  details.push(`Exclude keyword match tests: ${excludeMatchTests}`);
  details.push(`Conflicting keyword tests: ${conflictTests}`);
  details.push(`No match tests: ${noMatchTests}`);
  details.push(`Location match tests: ${locationMatchTests}`);
  details.push(`Location unclear tests: ${locationUnclearTests}`);
  details.push(`Match rate: ${validation.matchRate}`);

  if (validation.mismatches.length > 0) {
    details.push('Mismatches:');
    for (const m of validation.mismatches) {
      details.push(`  - ${m.id}: expected ${m.expected.decision} (${m.expected.reason}), got ${m.actual.decision} (${m.actual.reason})`);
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
  runNlpRulesTests().then(result => {
    console.log('NLP Rules Filter Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
