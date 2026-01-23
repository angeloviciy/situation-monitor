/**
 * Geo Normalizer Filter Tests
 *
 * Tests location normalization and hierarchy matching:
 * - Alias expansion (SF -> San Francisco)
 * - Hierarchy lookup (San Francisco -> bay_area -> california -> usa)
 * - Location filter matching via hierarchy
 */

import { loadGoldenItems, buildFeedFromConfig } from '../config-loader';
import { runGoldenItemsWithConfigs } from '../pipeline-runner';
import { validateGoldenItems } from '../golden-validator';
import { FilterConfig } from '../types';
import { normalizeLocation, matchesLocationFilter, expandLocationFilter, getKnownLocations } from '../../../src/pipeline/geo-normalizer';

export async function runGeoNormalizerTests(): Promise<{
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}> {
  const details: string[] = [];
  let unitTestsPassed = 0;
  let unitTestsFailed = 0;

  // --- Unit Tests for normalizeLocation ---

  details.push('Running geo normalizer unit tests...');

  // Test 1: SF alias expansion
  const sf = normalizeLocation('SF');
  if (sf.canonical === 'San Francisco' && sf.id === 'san_francisco') {
    unitTestsPassed++;
    details.push(`  ✓ 'SF' normalized to '${sf.canonical}' (id: ${sf.id})`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'SF' normalized to '${sf.canonical}' (expected 'San Francisco')`);
  }

  // Test 2: San Francisco hierarchy includes bay_area
  if (sf.hierarchy.includes('bay_area') && sf.hierarchy.includes('california')) {
    unitTestsPassed++;
    details.push(`  ✓ San Francisco hierarchy includes bay_area and california`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ San Francisco hierarchy: ${sf.hierarchy.join(' -> ')}`);
  }

  // Test 3: NYC alias
  const nyc = normalizeLocation('NYC');
  if (nyc.canonical === 'New York City' && nyc.id === 'new_york_city') {
    unitTestsPassed++;
    details.push(`  ✓ 'NYC' normalized to '${nyc.canonical}'`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'NYC' normalized to '${nyc.canonical}' (expected 'New York City')`);
  }

  // Test 4: DC alias
  const dc = normalizeLocation('DC');
  if (dc.canonical === 'Washington D.C.' && dc.id === 'washington_dc') {
    unitTestsPassed++;
    details.push(`  ✓ 'DC' normalized to '${dc.canonical}'`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ 'DC' normalized to '${dc.canonical}' (expected 'Washington D.C.')`);
  }

  // Test 5: Palo Alto includes silicon_valley in hierarchy
  const paloAlto = normalizeLocation('Palo Alto');
  if (paloAlto.hierarchy.includes('silicon_valley') && paloAlto.hierarchy.includes('bay_area')) {
    unitTestsPassed++;
    details.push(`  ✓ Palo Alto hierarchy includes silicon_valley and bay_area`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Palo Alto hierarchy: ${paloAlto.hierarchy.join(' -> ')}`);
  }

  // Test 6: London hierarchy includes europe
  const london = normalizeLocation('London');
  if (london.hierarchy.includes('uk') && london.hierarchy.includes('europe')) {
    unitTestsPassed++;
    details.push(`  ✓ London hierarchy includes uk and europe`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ London hierarchy: ${london.hierarchy.join(' -> ')}`);
  }

  // Test 7: Unknown location returns self-referencing hierarchy
  const unknown = normalizeLocation('Random City');
  if (unknown.canonical === 'Random City' && unknown.hierarchy.length >= 1) {
    unitTestsPassed++;
    details.push(`  ✓ Unknown location returns self-referencing hierarchy`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Unknown location handling failed`);
  }

  // --- Tests for matchesLocationFilter ---

  details.push('');
  details.push('Testing location filter matching...');

  // Test 8: San Francisco matches bay_area filter
  const sfLocations = [normalizeLocation('San Francisco')];
  const bayAreaMatch = matchesLocationFilter(sfLocations, ['bay_area']);
  if (bayAreaMatch.matches) {
    unitTestsPassed++;
    details.push(`  ✓ San Francisco matches bay_area filter`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ San Francisco should match bay_area filter`);
  }

  // Test 9: Seattle does NOT match bay_area filter
  const seattleLocations = [normalizeLocation('Seattle')];
  const seattleBayArea = matchesLocationFilter(seattleLocations, ['bay_area']);
  if (!seattleBayArea.matches) {
    unitTestsPassed++;
    details.push(`  ✓ Seattle correctly does NOT match bay_area filter`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Seattle should NOT match bay_area filter`);
  }

  // Test 10: Mountain View matches silicon_valley filter
  const mvLocations = [normalizeLocation('Mountain View')];
  const mvMatch = matchesLocationFilter(mvLocations, ['silicon_valley']);
  if (mvMatch.matches) {
    unitTestsPassed++;
    details.push(`  ✓ Mountain View matches silicon_valley filter`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Mountain View should match silicon_valley filter`);
  }

  // Test 11: Empty filter matches all
  const emptyFilterMatch = matchesLocationFilter(sfLocations, []);
  if (emptyFilterMatch.matches) {
    unitTestsPassed++;
    details.push(`  ✓ Empty filter correctly matches all locations`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Empty filter should match all locations`);
  }

  // Test 12: Multiple locations - one match is enough
  const multiLocations = [
    normalizeLocation('Seattle'),
    normalizeLocation('San Francisco')
  ];
  const multiMatch = matchesLocationFilter(multiLocations, ['bay_area']);
  if (multiMatch.matches) {
    unitTestsPassed++;
    details.push(`  ✓ Multiple locations match when at least one is in hierarchy`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Multiple locations should match when one is in hierarchy`);
  }

  // --- Tests for expandLocationFilter ---

  details.push('');
  details.push('Testing location filter expansion...');

  // Test 13: Filter expansion includes hierarchy
  const expanded = expandLocationFilter(['san_francisco']);
  if (expanded.has('san_francisco') && expanded.has('bay_area') && expanded.has('california')) {
    unitTestsPassed++;
    details.push(`  ✓ san_francisco filter expands to include bay_area and california`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Filter expansion: ${Array.from(expanded).join(', ')}`);
  }

  // Test 14: Known locations list
  const knownLocations = getKnownLocations();
  if (knownLocations.includes('san_francisco') && knownLocations.includes('london') && knownLocations.includes('tokyo')) {
    unitTestsPassed++;
    details.push(`  ✓ Known locations list includes major cities (${knownLocations.length} total)`);
  } else {
    unitTestsFailed++;
    details.push(`  ✗ Known locations list incomplete`);
  }

  details.push(`Unit tests: ${unitTestsPassed} passed, ${unitTestsFailed} failed`);
  details.push('');

  // --- Golden Item Integration Tests ---

  details.push('Running golden item tests...');

  const geoItems = loadGoldenItems('geo-hierarchy');
  details.push(`Loaded ${geoItems.length} geo-hierarchy golden items`);

  // Base config - per-item filterConfig will override as needed
  const config: FilterConfig = {
    name: 'geo-normalizer-test',
    description: 'Test geo normalization and hierarchy matching',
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
      locations: [], // Will be overridden by per-item filterConfig
    },
    cluster: { enabled: false },
    ai: { enabled: false },
  };

  const feed = buildFeedFromConfig(config);

  // Run each golden item with its own filterConfig
  const { items: processedMap, traces } = await runGoldenItemsWithConfigs(geoItems, config, feed);

  const validation = validateGoldenItems(geoItems, processedMap, traces);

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
  runGeoNormalizerTests().then(result => {
    console.log('Geo Normalizer Test Results:');
    console.log('='.repeat(40));
    console.log(result.details.join('\n'));
    console.log('');
    console.log(result.passed ? 'PASSED' : 'FAILED');
    process.exit(result.passed ? 0 : 1);
  });
}
