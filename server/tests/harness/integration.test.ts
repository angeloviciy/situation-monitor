#!/usr/bin/env npx tsx
/**
 * Integration Test
 *
 * Full pipeline test with 500+ items (80% good, 20% junk mix)
 * Validates the complete filtering process and golden item behavior.
 */

import * as path from 'path';
import {
  loadFilterConfig,
  loadFeedConfig,
  loadGoldenItems,
  loadSourceItems,
  buildFeedFromConfig,
} from './config-loader';
import { runSingleConfig } from './config-comparator';
import { printSummary, writeOutput } from './output-formatter';

async function runIntegrationTest(): Promise<void> {
  console.log('Feed Engine Integration Test');
  console.log('============================\n');

  // Load baseline config
  const config = loadFilterConfig('baseline-all-filters.json');
  console.log(`Using config: ${config.name}`);

  // Load test feed
  const baseFeed = loadFeedConfig('test-feed-config.json');
  console.log(`Using feed: ${baseFeed.name}`);

  // Load all golden items
  const goldenItems = loadGoldenItems();
  console.log(`Loaded ${goldenItems.length} golden items`);

  // Load source items
  const sourceItems = loadSourceItems();
  console.log(`Loaded ${sourceItems.length} source items`);

  // Generate additional synthetic items to reach 500+
  const syntheticItems = generateSyntheticItems(500 - sourceItems.length - goldenItems.length);
  console.log(`Generated ${syntheticItems.length} synthetic items`);

  // Combine all source items
  const allSourceItems = [...sourceItems, ...syntheticItems];
  console.log(`Total input items: ${allSourceItems.length + goldenItems.length}`);

  // Calculate junk ratio
  const junkCount = countJunkItems([...allSourceItems, ...goldenItems.map(g => ({
    sourceType: g.item.sourceType || 'rss' as const,
    sourceId: g.item.sourceId || 'test',
    url: g.item.url,
    title: g.item.title,
    description: g.item.description,
  }))]);
  const junkRatio = ((junkCount / (allSourceItems.length + goldenItems.length)) * 100).toFixed(0);
  console.log(`Junk content ratio: ${junkRatio}%`);

  // Run pipeline
  console.log('\nRunning pipeline...');
  const result = await runSingleConfig(config, allSourceItems, goldenItems, baseFeed);

  // Print summary
  printSummary(result.output);

  // Validate results
  const reductionRate = parseFloat(result.output.summary.reductionRate);
  const goldenMatchRate = parseFloat(result.output.goldenResults.matchRate);

  console.log('\n' + '='.repeat(40));
  console.log('Integration Test Validation');
  console.log('='.repeat(40));

  const checks: { name: string; passed: boolean; message: string }[] = [];

  // Check 1: Reduction rate should be 60-95%
  checks.push({
    name: 'Reduction Rate',
    passed: reductionRate >= 60 && reductionRate <= 95,
    message: `${reductionRate}% (expected 60-95%)`,
  });

  // Check 2: Golden match rate should be >= 85%
  checks.push({
    name: 'Golden Match Rate',
    passed: goldenMatchRate >= 85,
    message: `${goldenMatchRate}% (expected >= 85%)`,
  });

  // Check 3: Final item count should be 50-150
  const finalCount = result.output.summary.passed;
  checks.push({
    name: 'Final Item Count',
    passed: finalCount >= 30 && finalCount <= 200,
    message: `${finalCount} items (expected 30-200)`,
  });

  // Check 4: All filter stages should have run
  const stageNames = Object.keys(result.output.summary.byStage);
  const expectedStages = ['Exact Dedup', 'Blocklist', 'Entity Extraction', 'NLP Rules'];
  const hasAllStages = expectedStages.every(s => stageNames.includes(s));
  checks.push({
    name: 'All Stages Ran',
    passed: hasAllStages,
    message: hasAllStages ? 'Yes' : `Missing: ${expectedStages.filter(s => !stageNames.includes(s)).join(', ')}`,
  });

  // Print check results
  let allPassed = true;
  for (const check of checks) {
    const icon = check.passed ? '✓' : '✗';
    console.log(`${icon} ${check.name}: ${check.message}`);
    if (!check.passed) allPassed = false;
  }

  // Write output
  const outputPath = path.join(__dirname, '..', 'data', 'integration-results.json');
  writeOutput(result.output, outputPath);

  console.log('\n' + (allPassed ? 'Integration test PASSED!' : 'Integration test FAILED!'));
  process.exit(allPassed ? 0 : 1);
}

function generateSyntheticItems(count: number): any[] {
  if (count <= 0) return [];

  const items: any[] = [];
  const sources = ['techcrunch', 'arstechnica', 'wired', 'theverge', 'hackernews'];
  const goodTitles = [
    'New AI model achieves state-of-the-art results',
    'Machine learning breakthrough in natural language processing',
    'LLM-powered code generation improves developer productivity',
    'Claude demonstrates advanced reasoning capabilities',
    'GPT-based system revolutionizes customer support',
    'Neural network architecture reduces training costs',
    'Deep learning model predicts protein structures',
    'AI startup raises funding for enterprise solutions',
  ];
  const junkTitles = [
    "You Won't Believe What This AI Can Do!",
    'Doctors Hate This One Simple Trick',
    'Earn $1000 Per Day With AI Trading',
    'SPONSORED: Best AI Tools Review',
    '[BREAKING][SHOCKING] Tech CEO EXPOSED',
    'Miracle AI Cure Discovered',
    'undefined',
    'Buy Cheap Software Online Now',
  ];

  for (let i = 0; i < count; i++) {
    // 80% good, 20% junk
    const isJunk = Math.random() < 0.2;
    const titles = isJunk ? junkTitles : goodTitles;
    const title = titles[Math.floor(Math.random() * titles.length)];

    items.push({
      sourceType: 'rss',
      sourceId: sources[Math.floor(Math.random() * sources.length)],
      url: `https://example.com/article/${Date.now()}-${i}`,
      title,
      description: `This is a ${isJunk ? 'junk' : 'legitimate'} article about technology and AI.`,
      publishedAt: new Date(Date.now() - Math.random() * 72 * 60 * 60 * 1000).toISOString(),
    });
  }

  return items;
}

function countJunkItems(items: any[]): number {
  let count = 0;
  const junkPatterns = [
    /won't believe/i,
    /doctors hate/i,
    /earn \$/i,
    /sponsored/i,
    /\[breaking\].*\[shocking\]/i,
    /miracle/i,
    /^undefined$/i,
    /buy cheap/i,
    /viralstories/i,
    /clickbait/i,
    /seoarticles/i,
  ];

  for (const item of items) {
    const title = item.title || '';
    const url = item.url || '';

    for (const pattern of junkPatterns) {
      if (pattern.test(title) || pattern.test(url)) {
        count++;
        break;
      }
    }
  }

  return count;
}

// Run
runIntegrationTest().catch(error => {
  console.error('Integration test failed with error:', error);
  process.exit(1);
});
