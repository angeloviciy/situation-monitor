/**
 * Topic Classifier Filter Tests
 *
 * Tests topic classification scoring:
 * - Accurate topic scoring for different content types
 * - Topic threshold filtering
 * - Multi-topic detection
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { runGoldenItemsWithConfigs } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';
import { classifyTopics, getTopTopics } from '../../../src/pipeline/topic-classifier';

export async function runTopicClassifierTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];
  let unitTestsPassed = 0;
  let unitTestsFailed = 0;

  // --- Unit Tests for classifyTopics ---

  details.push('Running topic classification unit tests...');

  // Test 1: Acquisition article scores high on acquisitions topic
  const acqText = "Company X acquired by Y for $1B in major merger deal";
  const acqScores = classifyTopics(acqText);
  if (acqScores.acquisitions > 0.5) {
    unitTestsPassed++;
    details.push(`  ✓ Acquisition text scores ${acqScores.acquisitions.toFixed(2)} on acquisitions`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Acquisition text scores ${acqScores.acquisitions.toFixed(2)} on acquisitions (expected > 0.5)`);
  }

  // Test 2: Funding article scores high on funding topic
  const fundingText = "Startup raises $50M in Series B funding round from investors";
  const fundingScores = classifyTopics(fundingText);
  if (fundingScores.funding > 0.5) {
    unitTestsPassed++;
    details.push(`  ✓ Funding text scores ${fundingScores.funding.toFixed(2)} on funding`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Funding text scores ${fundingScores.funding.toFixed(2)} on funding (expected > 0.5)`);
  }

  // Test 3: Earnings article scores high on earnings topic
  const earningsText = "Tesla quarterly earnings beat expectations with strong Q4 revenue and profit";
  const earningsScores = classifyTopics(earningsText);
  if (earningsScores.earnings > 0.5) {
    unitTestsPassed++;
    details.push(`  ✓ Earnings text scores ${earningsScores.earnings.toFixed(2)} on earnings`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Earnings text scores ${earningsScores.earnings.toFixed(2)} on earnings (expected > 0.5)`);
  }

  // Test 4: Layoffs article scores high on layoffs topic
  const layoffsText = "Tech company announces 500 layoffs in restructuring, cutting jobs and downsizing workforce";
  const layoffsScores = classifyTopics(layoffsText);
  if (layoffsScores.layoffs > 0.5) {
    unitTestsPassed++;
    details.push(`  ✓ Layoffs text scores ${layoffsScores.layoffs.toFixed(2)} on layoffs`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Layoffs text scores ${layoffsScores.layoffs.toFixed(2)} on layoffs (expected > 0.5)`);
  }

  // Test 5: IPO article scores high on IPO topic
  const ipoText = "Startup files for IPO, plans initial public offering at $5B valuation";
  const ipoScores = classifyTopics(ipoText);
  if (ipoScores.ipo > 0.5) {
    unitTestsPassed++;
    details.push(`  ✓ IPO text scores ${ipoScores.ipo.toFixed(2)} on IPO`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ IPO text scores ${ipoScores.ipo.toFixed(2)} on IPO (expected > 0.5)`);
  }

  // Test 6: Generic tech article should NOT score high on acquisitions
  const genericText = "New iPhone features announced at Apple event showcase improved camera";
  const genericScores = classifyTopics(genericText);
  if (genericScores.acquisitions < 0.3) {
    unitTestsPassed++;
    details.push(`  ✓ Generic tech text scores ${genericScores.acquisitions.toFixed(2)} on acquisitions (correctly low)`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Generic tech text scores ${genericScores.acquisitions.toFixed(2)} on acquisitions (expected < 0.3)`);
  }

  // Test 7: getTopTopics returns ranked topics
  const topTopics = getTopTopics(acqScores, 3);
  if (topTopics.length > 0 && topTopics[0].topic === 'acquisitions') {
    unitTestsPassed++;
    details.push(`  ✓ getTopTopics correctly identifies acquisitions as top topic`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ getTopTopics failed to identify acquisitions as top topic`);
  }

  details.push(`Unit tests: ${unitTestsPassed} passed, ${unitTestsFailed} failed`);
  details.push('');

  // --- Golden Item Integration Tests ---

  details.push('Running golden item tests...');

  const topicItems = loadGoldenItems('topic');
  details.push(`Loaded ${topicItems.length} topic golden items`);

  // Base config - per-item filterConfig will override as needed
  const config: FilterConfig = {
    name: 'topic-classifier-test',
    description: 'Test topic classification filter',
    pipeline: {
      stages: ['Entity Extraction', 'Topic Classification', 'NLP Rules'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: {
      enabled: true,
      includeKeywords: [],
      excludeKeywords: [],
      topics: [], // Will be overridden by per-item filterConfig
    },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  const feed = buildFeedFromConfig(config);

  // Run each golden item with its own filterConfig
  const { items: processedMap, traces } = await runGoldenItemsWithConfigs(topicItems, config, feed);

  const validation = validateGoldenItems(topicItems, processedMap, traces);

  details.push(`Golden items: ${validation.total}`);
  details.push(`Matched: ${validation.matched} (${validation.matchRate})`);

  if (validation.mismatches.length > 0) {
    details.push('Mismatches:');
    for (const m of validation.mismatches) {
      details.push(`  - ${m.id}: expected ${m.expected.decision} (${m.expected.reason}), got ${m.actual.decision} (${m.actual.reason})`);
    }
  }

  const totalTests = unitTestsPassed + unitTestsFailed + validation.total;
  const totalMatched = unitTestsPassed + validation.matched;

  return {
    passed: unitTestsFailed === 0 && validation.mismatched === 0,
    total: totalTests,
    matched: totalMatched,
    details,
  };
}

// Run if called directly
if (require.main === module) {
  runTopicClassifierTests().then(result => {
    console.log('Topic Classifier Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
