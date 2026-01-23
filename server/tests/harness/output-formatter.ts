// Format test results as JSON output

import {
  TestOutput,
  ConfigComparisonOutput,
  StageStats,
  ItemTrace,
  GoldenResult,
} from './types';
import { NormalizedItem } from '../../src/types';
import { ValidationResult } from './golden-validator';

export function formatTestOutput(
  configName: string,
  items: NormalizedItem[],
  allItems: NormalizedItem[],
  stats: StageStats[],
  goldenValidation: ValidationResult,
  traces: Map<string, ItemTrace>,
  durationMs: number,
  sources: string[]
): TestOutput {
  const totalItems = allItems.length;
  const passed = items.filter(i => i.filterDecision === 'pass').length;
  const rejected = allItems.length - items.length;
  const uncertain = items.filter(i => i.filterDecision === 'uncertain').length;

  // Build stage stats map
  const byStage: Record<string, StageStats> = {};
  for (const stat of stats) {
    byStage[stat.stage] = stat;
  }

  // Calculate reduction rate
  const reductionRate = totalItems > 0
    ? ((1 - passed / totalItems) * 100).toFixed(0) + '%'
    : '0%';

  return {
    timestamp: new Date().toISOString(),
    config: configName,
    summary: {
      totalItems,
      passed,
      rejected,
      uncertain,
      reductionRate,
      durationMs,
      byStage,
    },
    goldenResults: {
      total: goldenValidation.total,
      matched: goldenValidation.matched,
      mismatched: goldenValidation.mismatched,
      matchRate: goldenValidation.matchRate,
      items: goldenValidation.items,
      mismatches: goldenValidation.mismatches,
    },
    beforeAfter: {
      before: {
        itemCount: totalItems,
        sources,
        goodBadRatio: calculateGoodBadRatio(allItems),
      },
      after: {
        itemCount: passed,
        uniqueStories: countUniqueStories(items),
        clusteredStories: countClusteredStories(items),
      },
    },
    filterAudit: Array.from(traces.values()),
  };
}

export function formatComparisonOutput(
  results: { config: string; output: TestOutput }[],
  inputCount: number
): ConfigComparisonOutput {
  const formattedResults = results.map(r => ({
    config: r.config,
    passed: r.output.summary.passed,
    rejected: r.output.summary.rejected,
    reductionRate: r.output.summary.reductionRate,
    durationMs: r.output.summary.durationMs,
    goldenMatchRate: r.output.goldenResults.matchRate,
  }));

  // Generate insights
  const insights = generateInsights(results, inputCount);

  return {
    timestamp: new Date().toISOString(),
    inputItems: inputCount,
    results: formattedResults,
    insights,
  };
}

function calculateGoodBadRatio(items: NormalizedItem[]): string {
  // Estimate based on blocked patterns/domains
  let junkCount = 0;

  for (const item of items) {
    const title = item.title.toLowerCase();
    const isJunk = (
      title.includes('won\'t believe') ||
      title.includes('doctors hate') ||
      title === 'undefined' ||
      title === 'null' ||
      item.url.includes('clickbait') ||
      item.url.includes('viralstories') ||
      item.url.includes('seoarticles')
    );

    if (isJunk) {
      junkCount++;
    }
  }

  const goodCount = items.length - junkCount;
  const goodPct = Math.round((goodCount / items.length) * 100);
  const badPct = 100 - goodPct;

  return `${goodPct}/${badPct}`;
}

function countUniqueStories(items: NormalizedItem[]): number {
  // Count items without cluster ID + unique cluster IDs
  const clusterIds = new Set<string>();
  let noClusterCount = 0;

  for (const item of items) {
    if (item.clusterId) {
      clusterIds.add(item.clusterId);
    } else {
      noClusterCount++;
    }
  }

  return noClusterCount + clusterIds.size;
}

function countClusteredStories(items: NormalizedItem[]): number {
  const clusterIds = new Set<string>();

  for (const item of items) {
    if (item.clusterId) {
      clusterIds.add(item.clusterId);
    }
  }

  return clusterIds.size;
}

function generateInsights(
  results: { config: string; output: TestOutput }[],
  inputCount: number
): string[] {
  const insights: string[] = [];

  if (results.length < 2) {
    return insights;
  }

  // Find baseline (usually the first one or one named 'baseline')
  const baseline = results.find(r => r.config.includes('baseline')) || results[0];

  // Compare each config to baseline
  for (const result of results) {
    if (result === baseline) continue;

    const baselineReduction = parseFloat(baseline.output.summary.reductionRate);
    const thisReduction = parseFloat(result.output.summary.reductionRate);
    const diff = thisReduction - baselineReduction;

    if (Math.abs(diff) > 5) {
      if (diff > 0) {
        insights.push(
          `${result.config} filters ${diff.toFixed(0)}% more items than baseline`
        );
      } else {
        insights.push(
          `${result.config} filters ${Math.abs(diff).toFixed(0)}% fewer items than baseline`
        );
      }
    }
  }

  // Calculate stage contributions
  const baselineStats = baseline.output.summary.byStage;
  const stageContributions: { stage: string; contribution: number }[] = [];

  for (const [stage, stats] of Object.entries(baselineStats)) {
    if (stats.rejectCount > 0) {
      const contribution = (stats.rejectCount / inputCount) * 100;
      stageContributions.push({ stage, contribution });
    }
  }

  // Sort by contribution
  stageContributions.sort((a, b) => b.contribution - a.contribution);

  for (const sc of stageContributions.slice(0, 3)) {
    insights.push(
      `${sc.stage} contributes ${sc.contribution.toFixed(0)}% of total reduction`
    );
  }

  return insights;
}

export function printSummary(output: TestOutput): void {
  console.log('\n' + '='.repeat(60));
  console.log(`Test Results: ${output.config}`);
  console.log('='.repeat(60));

  console.log('\nSummary:');
  console.log(`  Total items: ${output.summary.totalItems}`);
  console.log(`  Passed: ${output.summary.passed}`);
  console.log(`  Rejected: ${output.summary.rejected}`);
  console.log(`  Reduction: ${output.summary.reductionRate}`);
  console.log(`  Duration: ${output.summary.durationMs}ms`);

  console.log('\nBy Stage:');
  for (const [stage, stats] of Object.entries(output.summary.byStage)) {
    console.log(`  ${stage}: ${stats.inputCount} → ${stats.passCount} pass, ${stats.rejectCount} reject`);
  }

  console.log('\nGolden Items:');
  console.log(`  Total: ${output.goldenResults.total}`);
  console.log(`  Matched: ${output.goldenResults.matched} (${output.goldenResults.matchRate})`);
  console.log(`  Mismatched: ${output.goldenResults.mismatched}`);

  if (output.goldenResults.mismatches.length > 0) {
    console.log('\nMismatches:');
    for (const m of output.goldenResults.mismatches.slice(0, 5)) {
      console.log(`  - ${m.id}: expected ${m.expected.decision}, got ${m.actual.decision}`);
    }
    if (output.goldenResults.mismatches.length > 5) {
      console.log(`  ... and ${output.goldenResults.mismatches.length - 5} more`);
    }
  }

  console.log('\nBefore/After:');
  console.log(`  Before: ${output.beforeAfter.before.itemCount} items from ${output.beforeAfter.before.sources.join(', ')}`);
  console.log(`  After: ${output.beforeAfter.after.itemCount} items`);

  console.log('');
}

export function writeOutput(output: TestOutput | ConfigComparisonOutput, filePath: string): void {
  const fs = require('fs');
  fs.writeFileSync(filePath, JSON.stringify(output, null, 2));
  console.log(`Output written to: ${filePath}`);
}
