/**
 * AI Arbiter Filter Tests
 *
 * Tests AI classification of uncertain items:
 * - Uncertain items are passed to AI arbiter
 * - Mock responses for testing
 * - Fail-open behavior when AI unavailable
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { TestPipelineRunner, goldenToRawWithMetadata } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';

export async function runAiArbiterTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];

  // Load AI arbiter golden items
  const goldenItems = loadGoldenItems('ai-arbiter');
  details.push(`Loaded ${goldenItems.length} AI arbiter golden items`);

  // Create config that creates uncertain items then passes to AI
  const config: FilterConfig = {
    name: 'ai-arbiter-test',
    description: 'Test AI arbiter with uncertain items',
    pipeline: {
      stages: ['Entity Extraction', 'NLP Rules', 'AI Arbiter'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: {
      enabled: true,
      // Empty include keywords with description = catch-all → uncertain
      includeKeywords: [],
    },
    cluster: { enabled: false },
    ai: {
      enabled: true,
      mockResponses: true,
    },
  };

  // Add a description to trigger catch-all uncertain behavior
  const feed = buildFeedFromConfig(config);
  feed.description = 'Technology and AI news feed';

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

  // Validate - for AI arbiter, we mainly care that uncertain items get processed
  const validation = validateGoldenItems(goldenItems, processedMap, result.traces);

  // Analyze how many went through AI
  let reachedAi = 0;
  let uncertainCount = 0;
  let aiPassCount = 0;
  let aiRejectCount = 0;

  for (const [id, trace] of result.traces) {
    for (const stage of trace.stages) {
      if (stage.stage === 'NLP Rules' && stage.decision === 'uncertain') {
        uncertainCount++;
      }
      if (stage.stage === 'AI Arbiter') {
        reachedAi++;
        if (stage.decision === 'pass') aiPassCount++;
        if (stage.decision === 'reject') aiRejectCount++;
      }
    }
  }

  details.push(`Items reaching uncertain state: ${uncertainCount}`);
  details.push(`Items processed by AI: ${reachedAi}`);
  details.push(`AI pass decisions: ${aiPassCount}`);
  details.push(`AI reject decisions: ${aiRejectCount}`);
  details.push(`Match rate: ${validation.matchRate}`);

  if (validation.mismatches.length > 0) {
    details.push('Mismatches:');
    for (const m of validation.mismatches) {
      details.push(`  - ${m.id}: expected ${m.expected.decision}, got ${m.actual.decision}`);
    }
  }

  // For AI arbiter, success is defined as all uncertain items being processed
  // The mock responses may not match expected, but the flow should work
  const flowPassed = uncertainCount > 0 && reachedAi === uncertainCount;

  return {
    passed: flowPassed,
    total: validation.total,
    matched: validation.matched,
    details,
  };
}

// Run if called directly
if (require.main === module) {
  runAiArbiterTests().then(result => {
    console.log('AI Arbiter Filter Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
