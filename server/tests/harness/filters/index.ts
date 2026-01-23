/**
 * Filter Test Module Exports
 *
 * Run all filter tests or individual ones
 */

export { runDedupTests } from './dedup.test';
export { runBlocklistTests } from './blocklist.test';
export { runNlpRulesTests } from './nlp-rules.test';
export { runClusterDedupTests } from './cluster-dedup.test';
export { runAiArbiterTests } from './ai-arbiter.test';

export interface FilterTestResult {
  filter: string;
  passed: boolean;
  total: number;
  matched: number;
  details: string[];
}

export async function runAllFilterTests(): Promise<FilterTestResult[]> {
  const results: FilterTestResult[] = [];

  console.log('Running all filter tests...\n');

  // Dedup tests
  console.log('Running dedup tests...');
  const dedupResult = await require('./dedup.test').runDedupTests();
  results.push({ filter: 'dedup', ...dedupResult });

  // Blocklist tests
  console.log('Running blocklist tests...');
  const blocklistResult = await require('./blocklist.test').runBlocklistTests();
  results.push({ filter: 'blocklist', ...blocklistResult });

  // NLP rules tests
  console.log('Running NLP rules tests...');
  const nlpResult = await require('./nlp-rules.test').runNlpRulesTests();
  results.push({ filter: 'nlp-rules', ...nlpResult });

  // Cluster dedup tests
  console.log('Running cluster dedup tests...');
  const clusterResult = await require('./cluster-dedup.test').runClusterDedupTests();
  results.push({ filter: 'cluster-dedup', ...clusterResult });

  // AI arbiter tests
  console.log('Running AI arbiter tests...');
  const aiResult = await require('./ai-arbiter.test').runAiArbiterTests();
  results.push({ filter: 'ai-arbiter', ...aiResult });

  return results;
}

// Run if called directly
if (require.main === module) {
  runAllFilterTests().then(results => {
    console.log('\n' + '='.repeat(60));
    console.log('Filter Test Summary');
    console.log('='.repeat(60));

    let allPassed = true;
    for (const result of results) {
      const status = result.passed ? '✓ PASS' : '✗ FAIL';
      console.log(`${status} ${result.filter}: ${result.matched}/${result.total} matched`);
      if (!result.passed) allPassed = false;
    }

    console.log('');
    console.log(allPassed ? 'All tests passed!' : 'Some tests failed.');
    process.exit(allPassed ? 0 : 1);
  });
}
