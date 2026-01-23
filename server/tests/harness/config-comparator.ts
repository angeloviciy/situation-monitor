// Compare results across multiple filter configurations

import { RawItem, NormalizedItem, FeedConfig } from '../../src/types';
import { FilterConfig, TestOutput, ConfigComparisonOutput, GoldenItem } from './types';
import { TestPipelineRunner, goldenToRawWithMetadata, normalizeSourceItem } from './pipeline-runner';
import { validateGoldenItems, ValidationResult } from './golden-validator';
import { formatTestOutput, formatComparisonOutput } from './output-formatter';
import { buildFeedFromConfig } from './config-loader';

export interface ComparisonResult {
  config: string;
  output: TestOutput;
  items: NormalizedItem[];
}

export async function runConfigComparison(
  configs: FilterConfig[],
  sourceItems: RawItem[],
  goldenItems: GoldenItem[],
  baseFeed?: FeedConfig
): Promise<ConfigComparisonOutput> {
  const results: ComparisonResult[] = [];

  for (const config of configs) {
    console.log(`\nRunning config: ${config.name}...`);

    const result = await runSingleConfig(config, sourceItems, goldenItems, baseFeed);
    results.push(result);
  }

  return formatComparisonOutput(
    results.map(r => ({ config: r.config, output: r.output })),
    sourceItems.length + goldenItems.length
  );
}

export async function runSingleConfig(
  config: FilterConfig,
  sourceItems: RawItem[],
  goldenItems: GoldenItem[],
  baseFeed?: FeedConfig
): Promise<ComparisonResult> {
  // Build feed from config
  const feed = buildFeedFromConfig(config, baseFeed);

  // Convert golden items to raw items with metadata
  const goldenRawItems = goldenItems.map(g => goldenToRawWithMetadata(g));

  // Normalize source items to ensure dates are proper Date objects
  const normalizedSourceItems = sourceItems.map(s => normalizeSourceItem(s));

  // Combine all items
  const allRawItems = [...normalizedSourceItems, ...goldenRawItems];

  // Run pipeline
  const runner = new TestPipelineRunner(config, feed);
  const result = await runner.run(allRawItems);

  // Build processed items map for golden validation
  const processedMap = new Map<string, NormalizedItem>();
  const allProcessedItems: NormalizedItem[] = [];

  // We need to track ALL items including rejected ones for proper stats
  // The runner returns only passing items, so we reconstruct from traces
  for (const [id, trace] of result.traces) {
    // Find the item if it passed
    const item = result.items.find(i => i.id === id);
    if (item) {
      processedMap.set(id, item);
      allProcessedItems.push(item);
    } else {
      // Create a placeholder for rejected items
      const rejectedItem: NormalizedItem = {
        id,
        sourceType: 'rss',
        sourceId: 'unknown',
        url: '',
        title: trace.title,
        description: null,
        contentHash: '',
        publishedAt: null,
        fetchedAt: new Date(),
        entities: { people: [], organizations: [], locations: [], topics: [] },
        scores: { relevance: 0, urgency: 0, freshness: 0 },
        clusterId: null,
        isClusterPrimary: false,
        filterDecision: trace.finalDecision,
        filterReason: trace.finalReason || null,
        filterTier: trace.stages.length > 0 ? trace.stages[trace.stages.length - 1].tier : null,
      };
      processedMap.set(id, rejectedItem);
      allProcessedItems.push(rejectedItem);
    }
  }

  // Validate golden items
  const goldenValidation = validateGoldenItems(goldenItems, processedMap, result.traces);

  // Get unique sources
  const sources = [...new Set(sourceItems.map(i => i.sourceId))];

  // Format output
  const output = formatTestOutput(
    config.name,
    result.items,
    allProcessedItems,
    result.stats,
    goldenValidation,
    result.traces,
    result.durationMs,
    sources
  );

  return {
    config: config.name,
    output,
    items: result.items,
  };
}

export function analyzeConfigDifferences(
  results: ComparisonResult[]
): { stage: string; avgRejectRate: number; variance: number }[] {
  if (results.length < 2) {
    return [];
  }

  // Collect stats for each stage across configs
  const stageData: Map<string, number[]> = new Map();

  for (const result of results) {
    const totalInput = result.output.summary.totalItems;

    for (const [stage, stats] of Object.entries(result.output.summary.byStage)) {
      const rejectRate = totalInput > 0 ? (stats.rejectCount / totalInput) * 100 : 0;

      if (!stageData.has(stage)) {
        stageData.set(stage, []);
      }
      stageData.get(stage)!.push(rejectRate);
    }
  }

  // Calculate average and variance for each stage
  const analysis: { stage: string; avgRejectRate: number; variance: number }[] = [];

  for (const [stage, rates] of stageData) {
    if (rates.length === 0) continue;

    const avg = rates.reduce((a, b) => a + b, 0) / rates.length;
    const variance = rates.reduce((sum, r) => sum + Math.pow(r - avg, 2), 0) / rates.length;

    analysis.push({
      stage,
      avgRejectRate: Math.round(avg * 10) / 10,
      variance: Math.round(variance * 10) / 10,
    });
  }

  // Sort by average reject rate
  analysis.sort((a, b) => b.avgRejectRate - a.avgRejectRate);

  return analysis;
}

export function findBestConfig(
  results: ComparisonResult[],
  criteria: 'reduction' | 'golden-match' | 'balanced' = 'balanced'
): ComparisonResult | null {
  if (results.length === 0) {
    return null;
  }

  if (results.length === 1) {
    return results[0];
  }

  switch (criteria) {
    case 'reduction':
      // Highest reduction rate
      return results.reduce((best, curr) => {
        const bestRate = parseFloat(best.output.summary.reductionRate);
        const currRate = parseFloat(curr.output.summary.reductionRate);
        return currRate > bestRate ? curr : best;
      });

    case 'golden-match':
      // Highest golden match rate
      return results.reduce((best, curr) => {
        const bestRate = parseFloat(best.output.goldenResults.matchRate);
        const currRate = parseFloat(curr.output.goldenResults.matchRate);
        return currRate > bestRate ? curr : best;
      });

    case 'balanced':
      // Score = 0.5 * reduction + 0.5 * golden match
      return results.reduce((best, curr) => {
        const bestScore =
          parseFloat(best.output.summary.reductionRate) * 0.5 +
          parseFloat(best.output.goldenResults.matchRate) * 0.5;
        const currScore =
          parseFloat(curr.output.summary.reductionRate) * 0.5 +
          parseFloat(curr.output.goldenResults.matchRate) * 0.5;
        return currScore > bestScore ? curr : best;
      });

    default:
      return results[0];
  }
}
