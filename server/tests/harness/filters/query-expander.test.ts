/**
 * Query Expander Filter Tests
 *
 * Tests synonym expansion for semantic filtering:
 * - Keyword synonym expansion
 * - Bidirectional synonym matching
 * - Article matching with expanded keywords
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { runGoldenItemsWithConfigs } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';
import { expandKeywords, getSynonymGroups, addSynonymGroup } from '../../../src/pipeline/query-expander';

export async function runQueryExpanderTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];
  let unitTestsPassed = 0;
  let unitTestsFailed = 0;

  // --- Unit Tests for expandKeywords ---

  details.push('Running query expander unit tests...');

  // Test 1: Acquisition expands to include synonyms
  const acqExpanded = expandKeywords(['acquisition']);
  if (acqExpanded.includes('acquisition') && acqExpanded.includes('merger') && acqExpanded.includes('buyout') && acqExpanded.includes('takeover')) {
    unitTestsPassed++;
    details.push(`  ✓ 'acquisition' expands to include merger, buyout, takeover (${acqExpanded.length} terms)`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'acquisition' expansion missing synonyms: ${acqExpanded.join(', ')}`);
  }

  // Test 2: Bidirectional - merger also expands to acquisition
  const mergerExpanded = expandKeywords(['merger']);
  if (mergerExpanded.includes('acquisition') && mergerExpanded.includes('merger')) {
    unitTestsPassed++;
    details.push(`  ✓ 'merger' bidirectionally expands to include acquisition`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'merger' expansion missing acquisition: ${mergerExpanded.join(', ')}`);
  }

  // Test 3: Funding expands to include related terms
  const fundingExpanded = expandKeywords(['funding']);
  if (fundingExpanded.includes('funding') && fundingExpanded.includes('raised') && fundingExpanded.includes('series a')) {
    unitTestsPassed++;
    details.push(`  ✓ 'funding' expands to include raised, series a (${fundingExpanded.length} terms)`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'funding' expansion missing synonyms: ${fundingExpanded.join(', ')}`);
  }

  // Test 4: AI expands to include related terms
  const aiExpanded = expandKeywords(['ai']);
  if (aiExpanded.includes('ai') && aiExpanded.includes('artificial intelligence') && aiExpanded.includes('machine learning')) {
    unitTestsPassed++;
    details.push(`  ✓ 'ai' expands to include artificial intelligence, machine learning`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'ai' expansion missing synonyms: ${aiExpanded.join(', ')}`);
  }

  // Test 5: Layoffs expansion
  const layoffsExpanded = expandKeywords(['layoffs']);
  if (layoffsExpanded.includes('layoffs') && layoffsExpanded.includes('job cuts') && layoffsExpanded.includes('downsizing')) {
    unitTestsPassed++;
    details.push(`  ✓ 'layoffs' expands to include job cuts, downsizing`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'layoffs' expansion: ${layoffsExpanded.join(', ')}`);
  }

  // Test 6: Multiple keywords expand independently
  const multiExpanded = expandKeywords(['acquisition', 'funding']);
  const hasAcqTerms = multiExpanded.includes('merger') && multiExpanded.includes('buyout');
  const hasFundTerms = multiExpanded.includes('raised') && multiExpanded.includes('series a');
  if (hasAcqTerms && hasFundTerms) {
    unitTestsPassed++;
    details.push(`  ✓ Multiple keywords expand independently (${multiExpanded.length} terms total)`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Multiple keyword expansion incomplete`);
  }

  // Test 7: Unknown keyword passes through unchanged
  const unknownExpanded = expandKeywords(['xyznonexistent']);
  if (unknownExpanded.includes('xyznonexistent') && unknownExpanded.length === 1) {
    unitTestsPassed++;
    details.push(`  ✓ Unknown keyword passes through unchanged`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Unknown keyword handling: ${unknownExpanded.join(', ')}`);
  }

  // Test 8: Partial match expansion (acquisitions matches acquisition)
  const pluralExpanded = expandKeywords(['acquisitions']);
  if (pluralExpanded.includes('merger') && pluralExpanded.includes('buyout')) {
    unitTestsPassed++;
    details.push(`  ✓ 'acquisitions' (plural) expands via partial match`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'acquisitions' partial match failed: ${pluralExpanded.join(', ')}`);
  }

  // Test 9: getSynonymGroups returns all groups
  const groups = getSynonymGroups();
  if (groups.acquisition && groups.funding && groups.ai && groups.layoffs) {
    unitTestsPassed++;
    details.push(`  ✓ getSynonymGroups returns expected groups (${Object.keys(groups).length} total)`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ getSynonymGroups missing expected groups`);
  }

  // Test 10: Crypto expansion
  const cryptoExpanded = expandKeywords(['crypto']);
  if (cryptoExpanded.includes('bitcoin') && cryptoExpanded.includes('cryptocurrency') && cryptoExpanded.includes('blockchain')) {
    unitTestsPassed++;
    details.push(`  ✓ 'crypto' expands to include bitcoin, cryptocurrency, blockchain`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'crypto' expansion: ${cryptoExpanded.join(', ')}`);
  }

  // Test 11: IPO expansion
  const ipoExpanded = expandKeywords(['ipo']);
  if (ipoExpanded.includes('initial public offering') && ipoExpanded.includes('going public')) {
    unitTestsPassed++;
    details.push(`  ✓ 'ipo' expands to include initial public offering, going public`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'ipo' expansion: ${ipoExpanded.join(', ')}`);
  }

  // Test 12: War/conflict expansion
  const warExpanded = expandKeywords(['war']);
  if (warExpanded.includes('conflict') && warExpanded.includes('invasion') && warExpanded.includes('military action')) {
    unitTestsPassed++;
    details.push(`  ✓ 'war' expands to include conflict, invasion, military action`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'war' expansion: ${warExpanded.join(', ')}`);
  }

  details.push(`Unit tests: ${unitTestsPassed} passed, ${unitTestsFailed} failed`);
  details.push('');

  // --- Golden Item Integration Tests ---

  details.push('Running golden item tests with synonym expansion...');

  // Test semantic-combo items which rely on synonym matching
  const semanticItems = loadGoldenItems('semantic-combo');
  details.push(`Loaded ${semanticItems.length} semantic-combo golden items`);

  // Base config - per-item filterConfig will override as needed
  const config: FilterConfig = {
    name: 'query-expander-test',
    description: 'Test synonym expansion in keyword matching',
    pipeline: {
      stages: ['Entity Extraction', 'NLP Rules'],
      dryRun: true,
    },
    dedup: { enabled: false },
    blocklist: { enabled: false },
    nlp: {
      enabled: true,
      includeKeywords: [], // Will be overridden by per-item filterConfig
      excludeKeywords: [],
    },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  const feed = buildFeedFromConfig(config);

  // Run each golden item with its own filterConfig
  const { items: processedMap, traces } = await runGoldenItemsWithConfigs(semanticItems, config, feed);

  const validation = validateGoldenItems(semanticItems, processedMap, traces);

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
  runQueryExpanderTests().then(result => {
    console.log('Query Expander Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
