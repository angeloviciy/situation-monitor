#!/usr/bin/env npx tsx
/**
 * AI-First Pipeline Integration Test
 *
 * This test uses the REAL Claude Haiku API to validate the AI-first filtering pipeline.
 * It requires ANTHROPIC_API_KEY to be set.
 *
 * Usage:
 *   ANTHROPIC_API_KEY=sk-... npx tsx tests/harness/integration-ai-first.test.ts
 */

import 'dotenv/config';
import { pipeline } from '../../src/pipeline';
import { FeedConfig, RawItem } from '../../src/types';
import { getRedis, closeRedis } from '../../src/db/redis';

// Check for API key
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ERROR: ANTHROPIC_API_KEY environment variable is required');
  console.error('Run with: ANTHROPIC_API_KEY=sk-... npx tsx tests/harness/integration-ai-first.test.ts');
  process.exit(1);
}

// Test feed with AI-friendly description
const testFeed: FeedConfig = {
  id: 'test-ai-first',
  name: 'AI Technology News',
  description: 'News about artificial intelligence, machine learning, large language models, and AI safety. Interested in research breakthroughs, new model releases, and enterprise AI adoption. Excludes cryptocurrency and NFT content.',
  color: '#3B82F6',
  sources: [],
  filters: {
    includeKeywords: [], // Not used in AI-first pipeline
    excludeKeywords: [], // Not used in AI-first pipeline
    maxAge: 72,
  },
  display: {
    refreshInterval: 5,
    density: 'normal',
    maxItems: 50,
    clusterDedup: true,
  },
  isSystemFeed: false,
  isPinned: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

// Test items - mix of relevant and irrelevant content
const testItems: RawItem[] = [
  // Should PASS - clearly relevant to AI
  {
    sourceType: 'rss',
    sourceId: 'techcrunch',
    url: 'https://example.com/article-1',
    title: 'OpenAI releases GPT-5 with improved reasoning capabilities',
    description: 'The new model shows significant improvements in mathematical reasoning and code generation.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'arxiv',
    url: 'https://example.com/article-2',
    title: 'New research on transformer architecture efficiency',
    description: 'Researchers propose a novel attention mechanism that reduces compute requirements by 40%.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'anthropic',
    url: 'https://example.com/article-3',
    title: 'Claude demonstrates advanced tool use in enterprise settings',
    description: 'Anthropic showcases how Claude can automate complex business workflows.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'wired',
    url: 'https://example.com/article-4',
    title: 'AI safety researchers warn about rapid capability gains',
    description: 'A coalition of researchers calls for more cautious development practices.',
    publishedAt: new Date(),
  },

  // Should REJECT - not about AI
  {
    sourceType: 'rss',
    sourceId: 'espn',
    url: 'https://example.com/article-5',
    title: 'Lakers defeat Celtics in overtime thriller',
    description: 'LeBron James scores 45 points in dramatic victory.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'foodnetwork',
    url: 'https://example.com/article-6',
    title: 'Best pasta recipes for weeknight dinners',
    description: 'Quick and easy Italian dishes the whole family will love.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'cryptonews',
    url: 'https://example.com/article-7',
    title: 'Bitcoin surges past $100k amid institutional buying',
    description: 'Cryptocurrency markets rally as major funds increase positions.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'nftnews',
    url: 'https://example.com/article-8',
    title: 'New NFT collection sells out in minutes',
    description: 'Digital art marketplace sees record trading volume.',
    publishedAt: new Date(),
  },

  // EDGE CASES - ambiguous content
  {
    sourceType: 'rss',
    sourceId: 'techcrunch',
    url: 'https://example.com/article-9',
    title: 'Startup raises $50M for AI-powered crypto trading',
    description: 'The company uses machine learning to predict market movements.',
    publishedAt: new Date(),
  },
  {
    sourceType: 'rss',
    sourceId: 'reuters',
    url: 'https://example.com/article-10',
    title: 'EU proposes new regulations for technology companies',
    description: 'The legislation would affect social media platforms and cloud providers.',
    publishedAt: new Date(),
  },
];

async function runTest(): Promise<void> {
  console.log('AI-First Pipeline Integration Test');
  console.log('===================================\n');

  // Clear Redis bloom filter to ensure clean test state
  try {
    const redis = getRedis();
    await redis.del('feed_engine:content_hashes');
    console.log('[Setup] Cleared Redis bloom filter for clean test\n');
  } catch (e) {
    console.log('[Setup] Redis not available - proceeding without cleanup\n');
  }

  console.log(`Feed: ${testFeed.name}`);
  console.log(`Description: ${testFeed.description}\n`);
  console.log(`Testing ${testItems.length} items with REAL Haiku API calls...\n`);

  const startTime = Date.now();

  try {
    const result = await pipeline.process(testItems, {
      feed: testFeed,
      dryRun: true, // Don't save to database
    });

    const duration = Date.now() - startTime;

    console.log('Results');
    console.log('=======\n');

    // Print stage stats
    console.log('Pipeline Stages:');
    for (const stage of result.stats.stageStats) {
      const passRate = stage.inputCount > 0
        ? Math.round((stage.passCount / stage.inputCount) * 100)
        : 0;
      console.log(`  ${stage.stage.padEnd(20)} : ${stage.inputCount} → ${stage.passCount} pass, ${stage.rejectCount} reject (${passRate}% pass rate, ${stage.durationMs}ms)`);
    }

    console.log(`\nTotal: ${result.stats.inputCount} input → ${result.stats.outputCount} output`);
    console.log(`Reduction: ${Math.round((1 - result.stats.outputCount / result.stats.inputCount) * 100)}%`);
    console.log(`Duration: ${duration}ms`);

    // Print individual item decisions
    console.log('\n\nItem Decisions:');
    console.log('-'.repeat(80));

    // Get all items (passed and rejected) from the original test items
    for (const rawItem of testItems) {
      const processedItem = result.items.find(i => i.url === rawItem.url);
      const passed = !!processedItem;
      const icon = passed ? '✓' : '✗';
      const decision = passed ? 'PASS' : 'REJECT';

      // Truncate title for display
      const title = rawItem.title.length > 50
        ? rawItem.title.substring(0, 47) + '...'
        : rawItem.title;

      console.log(`${icon} [${decision.padEnd(6)}] ${title}`);
      if (processedItem) {
        console.log(`           Reason: ${processedItem.filterReason || 'passed all filters'}`);
      }
    }

    // Validation
    console.log('\n\nValidation:');
    console.log('-'.repeat(80));

    // Expected passes (AI-related)
    const expectedPasses = [
      'https://example.com/article-1', // GPT-5
      'https://example.com/article-2', // Transformer research
      'https://example.com/article-3', // Claude enterprise
      'https://example.com/article-4', // AI safety
    ];

    // Expected rejects (not AI-related)
    const expectedRejects = [
      'https://example.com/article-5', // Sports
      'https://example.com/article-6', // Cooking
      'https://example.com/article-7', // Bitcoin (excluded)
      'https://example.com/article-8', // NFT (excluded)
    ];

    let correctPasses = 0;
    let correctRejects = 0;

    for (const url of expectedPasses) {
      const passed = result.items.some(i => i.url === url);
      if (passed) {
        correctPasses++;
        console.log(`✓ Correctly passed: ${url.split('/').pop()}`);
      } else {
        console.log(`✗ Should have passed but rejected: ${url.split('/').pop()}`);
      }
    }

    for (const url of expectedRejects) {
      const passed = result.items.some(i => i.url === url);
      if (!passed) {
        correctRejects++;
        console.log(`✓ Correctly rejected: ${url.split('/').pop()}`);
      } else {
        console.log(`✗ Should have rejected but passed: ${url.split('/').pop()}`);
      }
    }

    const totalExpected = expectedPasses.length + expectedRejects.length;
    const totalCorrect = correctPasses + correctRejects;
    const accuracy = Math.round((totalCorrect / totalExpected) * 100);

    console.log(`\nAccuracy: ${totalCorrect}/${totalExpected} (${accuracy}%)`);

    // Edge cases (no expected outcome - just report what happened)
    console.log('\nEdge Cases (AI decides):');
    const edgeCases = [
      { url: 'https://example.com/article-9', title: 'AI-powered crypto trading' },
      { url: 'https://example.com/article-10', title: 'EU tech regulations' },
    ];

    for (const edge of edgeCases) {
      const passed = result.items.some(i => i.url === edge.url);
      console.log(`  ${passed ? '✓ PASS' : '✗ REJECT'}: ${edge.title}`);
    }

    // Final verdict
    console.log('\n' + '='.repeat(80));
    if (accuracy >= 80) {
      console.log('TEST PASSED - AI-first pipeline is working correctly');
    } else {
      console.log('TEST FAILED - AI-first pipeline needs adjustment');
    }
    console.log('='.repeat(80));

    // Cleanup
    try {
      await closeRedis();
    } catch (e) {
      // Ignore cleanup errors
    }

    process.exit(accuracy >= 80 ? 0 : 1);

  } catch (error: any) {
    console.error('\nERROR:', error.message);
    if (error.message.includes('API')) {
      console.error('\nMake sure ANTHROPIC_API_KEY is set correctly.');
    }

    // Cleanup
    try {
      await closeRedis();
    } catch (e) {
      // Ignore cleanup errors
    }

    process.exit(1);
  }
}

// Run the test
runTest();
