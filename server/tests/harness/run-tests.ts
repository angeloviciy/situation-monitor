#!/usr/bin/env npx tsx
/**
 * Feed Engine Test Harness
 *
 * CLI tool for validating the pipeline by running diverse content through
 * all filters and producing detailed JSON output with audit trails.
 *
 * Usage:
 *   npx tsx tests/harness/run-tests.ts [options]
 *
 * Options:
 *   --config <path>        Path to filter config JSON
 *   --feed <path>          Path to feed config JSON
 *   --sources <path>       Path to source data directory or file
 *   --output <path>        Path for JSON output file
 *   --filter <stage>       Run only specific filter (dedup|blocklist|nlp|cluster|ai)
 *   --trace <item-id>      Trace specific item through all stages
 *   --compare <configs>    Compare multiple configs (comma-separated)
 *   --run-all-configs      Run all configs in tests/data/configs/
 *   --skip-stages <stages> Skip specific stages (comma-separated)
 *   --include <keywords>   Override include keywords (comma-separated)
 *   --exclude <keywords>   Override exclude keywords (comma-separated)
 *   --locations <locs>     Override location filter (comma-separated)
 *   --verbose              Enable verbose output
 *   --help                 Show this help message
 *
 * Examples:
 *   npx tsx tests/harness/run-tests.ts
 *   npx tsx tests/harness/run-tests.ts --config strict-keywords.json
 *   npx tsx tests/harness/run-tests.ts --run-all-configs --output comparison.json
 *   npx tsx tests/harness/run-tests.ts --filter blocklist --trace golden-blocklist-001
 */

import * as path from 'path';
import {
  loadFilterConfig,
  loadFeedConfig,
  loadGoldenItems,
  loadSourceItems,
  loadAllConfigs,
  buildFeedFromConfig,
  mergeOptionsWithConfig,
} from './config-loader';
import { TestRunOptions, FilterConfig, GoldenItem } from './types';
import { runSingleConfig, runConfigComparison, findBestConfig, analyzeConfigDifferences } from './config-comparator';
import { printSummary, writeOutput } from './output-formatter';
import { RawItem } from '../../src/types';

function parseArgs(): TestRunOptions {
  const args = process.argv.slice(2);
  const options: TestRunOptions = {};

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    const nextArg = args[i + 1];

    switch (arg) {
      case '--config':
        options.configPath = nextArg;
        i++;
        break;
      case '--feed':
        options.feedPath = nextArg;
        i++;
        break;
      case '--sources':
        options.sourcesPath = nextArg;
        i++;
        break;
      case '--output':
        options.outputPath = nextArg;
        i++;
        break;
      case '--filter':
        options.filter = nextArg;
        i++;
        break;
      case '--trace':
        options.trace = nextArg;
        i++;
        break;
      case '--compare':
        options.compare = nextArg?.split(',');
        i++;
        break;
      case '--run-all-configs':
        options.runAllConfigs = true;
        break;
      case '--skip-stages':
        options.skipStages = nextArg?.split(',');
        i++;
        break;
      case '--include':
        options.includeKeywords = nextArg?.split(',');
        i++;
        break;
      case '--exclude':
        options.excludeKeywords = nextArg?.split(',');
        i++;
        break;
      case '--locations':
        options.locations = nextArg?.split(',');
        i++;
        break;
      case '--verbose':
        options.verbose = true;
        break;
      case '--help':
        printHelp();
        process.exit(0);
      default:
        if (arg.startsWith('--')) {
          console.error(`Unknown option: ${arg}`);
          printHelp();
          process.exit(1);
        }
    }
  }

  return options;
}

function printHelp(): void {
  console.log(`
Feed Engine Test Harness

Usage: npx tsx tests/harness/run-tests.ts [options]

Options:
  --config <path>        Path to filter config JSON
  --feed <path>          Path to feed config JSON
  --sources <path>       Path to source data directory or file
  --output <path>        Path for JSON output file
  --filter <stage>       Run only specific filter (dedup|blocklist|nlp|cluster|ai)
  --trace <item-id>      Trace specific item through all stages
  --compare <configs>    Compare multiple configs (comma-separated)
  --run-all-configs      Run all configs in tests/data/configs/
  --skip-stages <stages> Skip specific stages (comma-separated)
  --include <keywords>   Override include keywords (comma-separated)
  --exclude <keywords>   Override exclude keywords (comma-separated)
  --locations <locs>     Override location filter (comma-separated)
  --verbose              Enable verbose output
  --help                 Show this help message

Examples:
  # Run with default config
  npx tsx tests/harness/run-tests.ts

  # Run with specific config
  npx tsx tests/harness/run-tests.ts --config strict-keywords.json

  # Compare multiple configs
  npx tsx tests/harness/run-tests.ts --compare baseline-all-filters.json,no-dedup.json

  # Run all configs and output comparison
  npx tsx tests/harness/run-tests.ts --run-all-configs --output comparison.json

  # Trace a specific golden item
  npx tsx tests/harness/run-tests.ts --trace golden-blocklist-001 --verbose

  # Test only blocklist filter
  npx tsx tests/harness/run-tests.ts --filter blocklist
`);
}

async function main(): Promise<void> {
  const options = parseArgs();

  console.log('Feed Engine Test Harness');
  console.log('========================\n');

  try {
    // Load golden items
    const goldenCategory = options.filter ? mapFilterToCategory(options.filter) : undefined;
    const goldenItems = loadGoldenItems(goldenCategory);
    console.log(`Loaded ${goldenItems.length} golden items`);

    // Load source items
    const sourceItems = loadSourceItems(options.sourcesPath);
    console.log(`Loaded ${sourceItems.length} source items`);

    // Load base feed config if specified
    const baseFeed = options.feedPath ? loadFeedConfig(options.feedPath) : undefined;

    // Determine which configs to run
    let configs: FilterConfig[] = [];

    if (options.runAllConfigs) {
      configs = loadAllConfigs();
      console.log(`Running all ${configs.length} configs...`);
    } else if (options.compare?.length) {
      configs = options.compare.map(c => loadFilterConfig(c));
      console.log(`Comparing ${configs.length} configs...`);
    } else {
      // Single config run
      const configPath = options.configPath || 'baseline-all-filters.json';
      let config = loadFilterConfig(configPath);

      // Apply CLI overrides
      config = mergeOptionsWithConfig(options, config);

      // Apply filter-specific config
      if (options.filter) {
        config = applyFilterOnlyConfig(config, options.filter);
      }

      configs = [config];
    }

    // Run tests
    if (configs.length > 1) {
      // Multi-config comparison
      const comparison = await runConfigComparison(configs, sourceItems, goldenItems, baseFeed);

      // Print summary
      console.log('\n' + '='.repeat(60));
      console.log('Configuration Comparison');
      console.log('='.repeat(60));

      console.log(`\nInput items: ${comparison.inputItems}`);
      console.log('\nResults:');
      for (const result of comparison.results) {
        console.log(
          `  ${result.config.padEnd(25)} : ${result.passed.toString().padStart(3)} passed (${result.reductionRate.padStart(3)} reduction, ${result.goldenMatchRate.padStart(5)} golden match)`
        );
      }

      if (comparison.insights.length > 0) {
        console.log('\nInsights:');
        for (const insight of comparison.insights) {
          console.log(`  - ${insight}`);
        }
      }

      // Write output if specified
      if (options.outputPath) {
        writeOutput(comparison, options.outputPath);
      }
    } else {
      // Single config run
      const config = configs[0];
      console.log(`Running config: ${config.name}`);

      const result = await runSingleConfig(config, sourceItems, goldenItems, baseFeed);

      // Print summary
      printSummary(result.output);

      // Handle trace option
      if (options.trace) {
        printItemTrace(result.output, options.trace, options.verbose);
      }

      // Write output if specified
      if (options.outputPath) {
        writeOutput(result.output, options.outputPath);
      }
    }

    console.log('\nTest run complete.');
  } catch (error) {
    console.error('Error running tests:', error);
    process.exit(1);
  }
}

function mapFilterToCategory(filter: string): string | undefined {
  const mapping: Record<string, string> = {
    dedup: 'dedup',
    blocklist: 'blocklist',
    nlp: 'keyword',
    cluster: 'cluster',
    ai: 'ai-arbiter',
  };
  return mapping[filter];
}

function applyFilterOnlyConfig(config: FilterConfig, filter: string): FilterConfig {
  const stageMap: Record<string, string[]> = {
    dedup: ['Exact Dedup'],
    blocklist: ['Blocklist'],
    nlp: ['Entity Extraction', 'NLP Rules'],
    cluster: ['Entity Extraction', 'Clustering', 'Cluster Dedup'],
    ai: ['Entity Extraction', 'NLP Rules', 'AI Arbiter'],
  };

  const stages = stageMap[filter];
  if (!stages) {
    console.warn(`Unknown filter: ${filter}, running full pipeline`);
    return config;
  }

  return {
    ...config,
    pipeline: {
      ...config.pipeline,
      stages,
    },
  };
}

function printItemTrace(output: any, itemId: string, verbose: boolean = false): void {
  console.log('\n' + '-'.repeat(40));
  console.log(`Trace for item: ${itemId}`);
  console.log('-'.repeat(40));

  const trace = output.filterAudit?.find((t: any) => t.itemId === itemId);

  if (!trace) {
    console.log('Item not found in audit trail.');

    // Check if it's a golden item
    const goldenResult = output.goldenResults?.items?.find((g: any) => g.id === itemId);
    if (goldenResult) {
      console.log('\nGolden item result:');
      console.log(`  Expected: ${goldenResult.expected.decision} at ${goldenResult.expected.stage || 'any'}`);
      console.log(`  Actual: ${goldenResult.actual.decision} at ${goldenResult.actual.stage || 'none'}`);
      console.log(`  Match: ${goldenResult.match ? 'YES' : 'NO'}`);
    }
    return;
  }

  console.log(`Title: ${trace.title}`);
  console.log(`Final decision: ${trace.finalDecision}`);
  if (trace.finalReason) {
    console.log(`Final reason: ${trace.finalReason}`);
  }

  console.log('\nStage progression:');
  for (const stage of trace.stages) {
    const icon = stage.decision === 'pass' ? '✓' : stage.decision === 'reject' ? '✗' : '?';
    console.log(`  ${icon} ${stage.stage} (${stage.tier}): ${stage.decision}${stage.reason ? ` - ${stage.reason}` : ''}`);
  }

  if (verbose) {
    console.log('\nRaw trace data:');
    console.log(JSON.stringify(trace, null, 2));
  }
}

// Run main
main().catch(console.error);
