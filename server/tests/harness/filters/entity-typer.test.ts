/**
 * Entity Typer Filter Tests
 *
 * Tests entity classification:
 * - Known entity classification (startups, enterprises, government, media)
 * - Context-based inference for unknown entities
 * - Entity type filtering
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { runGoldenItemsWithConfigs } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';
import { typeEntity, typeEntities, hasEntityType, filterByType } from '../../../src/pipeline/entity-typer';

export async function runEntityTyperTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];
  let unitTestsPassed = 0;
  let unitTestsFailed = 0;

  // --- Unit Tests for typeEntity ---

  details.push('Running entity typer unit tests...');

  // Test 1: Known startups
  const stripe = typeEntity('Stripe', '');
  if (stripe.type === 'startup' && stripe.confidence >= 0.9) {
    unitTestsPassed++;
    details.push(`  ✓ Stripe classified as startup (confidence: ${stripe.confidence})`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Stripe classified as ${stripe.type} (expected startup)`);
  }

  const openai = typeEntity('OpenAI', '');
  if (openai.type === 'startup') {
    unitTestsPassed++;
    details.push(`  ✓ OpenAI classified as startup`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ OpenAI classified as ${openai.type} (expected startup)`);
  }

  const anthropic = typeEntity('Anthropic', '');
  if (anthropic.type === 'startup') {
    unitTestsPassed++;
    details.push(`  ✓ Anthropic classified as startup`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Anthropic classified as ${anthropic.type} (expected startup)`);
  }

  // Test 2: Known enterprises
  const google = typeEntity('Google', '');
  if (google.type === 'enterprise' && google.confidence >= 0.9) {
    unitTestsPassed++;
    details.push(`  ✓ Google classified as enterprise (confidence: ${google.confidence})`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Google classified as ${google.type} (expected enterprise)`);
  }

  const microsoft = typeEntity('Microsoft', '');
  if (microsoft.type === 'enterprise') {
    unitTestsPassed++;
    details.push(`  ✓ Microsoft classified as enterprise`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Microsoft classified as ${microsoft.type} (expected enterprise)`);
  }

  const apple = typeEntity('Apple', '');
  if (apple.type === 'enterprise') {
    unitTestsPassed++;
    details.push(`  ✓ Apple classified as enterprise`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Apple classified as ${apple.type} (expected enterprise)`);
  }

  // Test 3: Known government entities
  const pentagon = typeEntity('Pentagon', '');
  if (pentagon.type === 'government' && pentagon.confidence >= 0.9) {
    unitTestsPassed++;
    details.push(`  ✓ Pentagon classified as government (confidence: ${pentagon.confidence})`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Pentagon classified as ${pentagon.type} (expected government)`);
  }

  const fbi = typeEntity('FBI', '');
  if (fbi.type === 'government') {
    unitTestsPassed++;
    details.push(`  ✓ FBI classified as government`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ FBI classified as ${fbi.type} (expected government)`);
  }

  const fed = typeEntity('Federal Reserve', '');
  if (fed.type === 'government') {
    unitTestsPassed++;
    details.push(`  ✓ Federal Reserve classified as government`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Federal Reserve classified as ${fed.type} (expected government)`);
  }

  // Test 4: Known media entities
  const reuters = typeEntity('Reuters', '');
  if (reuters.type === 'media' && reuters.confidence >= 0.9) {
    unitTestsPassed++;
    details.push(`  ✓ Reuters classified as media (confidence: ${reuters.confidence})`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Reuters classified as ${reuters.type} (expected media)`);
  }

  const bbc = typeEntity('BBC', '');
  if (bbc.type === 'media') {
    unitTestsPassed++;
    details.push(`  ✓ BBC classified as media`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ BBC classified as ${bbc.type} (expected media)`);
  }

  // Test 5: Context-based inference for unknown entities
  const unknownStartup = typeEntity('Acme Corp', 'Acme Corp raised $10M in Series A funding from Y Combinator');
  if (unknownStartup.type === 'startup' && unknownStartup.confidence >= 0.6) {
    unitTestsPassed++;
    details.push(`  ✓ Unknown entity with funding context classified as startup (confidence: ${unknownStartup.confidence})`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Unknown entity classified as ${unknownStartup.type} (expected startup from context)`);
  }

  const unknownGov = typeEntity('Ministry of Tech', 'The Ministry of Tech announced new government regulation');
  if (unknownGov.type === 'government') {
    unitTestsPassed++;
    details.push(`  ✓ Unknown entity with government context classified as government`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Unknown entity classified as ${unknownGov.type} (expected government from context)`);
  }

  // Test 6: Helper functions
  const testEntities = typeEntities(['Google', 'Stripe', 'Pentagon'], '');
  if (testEntities.length === 3) {
    unitTestsPassed++;
    details.push(`  ✓ typeEntities correctly processes multiple entities`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ typeEntities returned ${testEntities.length} entities (expected 3)`);
  }

  const typedEntities = [
    { name: 'Stripe', type: 'startup' as const, confidence: 0.95 },
    { name: 'Google', type: 'enterprise' as const, confidence: 0.95 },
  ];
  const hasStartup = hasEntityType(typedEntities, ['startup']);
  if (hasStartup) {
    unitTestsPassed++;
    details.push(`  ✓ hasEntityType correctly detects startup`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ hasEntityType failed to detect startup`);
  }

  const filtered = filterByType(typedEntities, ['startup']);
  if (filtered.length === 1 && filtered[0].name === 'Stripe') {
    unitTestsPassed++;
    details.push(`  ✓ filterByType correctly filters to startups only`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ filterByType returned unexpected results`);
  }

  details.push(`Unit tests: ${unitTestsPassed} passed, ${unitTestsFailed} failed`);
  details.push('');

  // --- Golden Item Integration Tests ---

  details.push('Running golden item tests...');

  const entityTypeItems = loadGoldenItems('entity-type');
  details.push(`Loaded ${entityTypeItems.length} entity-type golden items`);

  // Base config - per-item filterConfig will override as needed
  const config: FilterConfig = {
    name: 'entity-typer-test',
    description: 'Test entity type classification filter',
    pipeline: {
      stages: ['Entity Extraction', 'NLP Rules'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: {
      enabled: true,
      includeKeywords: [],
      excludeKeywords: [],
      entityTypes: [], // Will be overridden by per-item filterConfig
    },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  const feed = buildFeedFromConfig(config);

  // Run each golden item with its own filterConfig
  const { items: processedMap, traces } = await runGoldenItemsWithConfigs(entityTypeItems, config, feed);

  const validation = validateGoldenItems(entityTypeItems, processedMap, traces);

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
  runEntityTyperTests().then(result => {
    console.log('Entity Typer Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
