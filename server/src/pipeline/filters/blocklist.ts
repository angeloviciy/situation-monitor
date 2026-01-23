import { NormalizedItem, FilterResult, FilterStage, FilterContext, FilterTier, BlocklistConfig } from '../../types';
import { blocklist as defaultBlocklist } from '../../config/blocklist';

// Stage 2: Blocklist [FILTER]
// Purpose: Remove spam, clickbait, and known-bad sources before expensive processing
// Cost: ~10μs | Expected rejection: 5-10%

export class BlocklistFilter implements FilterStage {
  name = 'Blocklist';
  tier: FilterTier = 'blocklist';
  type: 'filter' = 'filter';

  private blocklist: BlocklistConfig;

  constructor(blocklist?: BlocklistConfig) {
    this.blocklist = blocklist || defaultBlocklist;
  }

  async process(item: NormalizedItem, _context: FilterContext): Promise<FilterResult> {
    // Check 1: Blocked domains
    try {
      const domain = new URL(item.url).hostname.toLowerCase();
      const baseDomain = this.extractBaseDomain(domain);

      if (this.blocklist.domains.some(d => domain.includes(d) || baseDomain.includes(d))) {
        return {
          decision: 'reject',
          reason: `blocked_domain:${domain}`,
        };
      }
    } catch {
      // Invalid URL - let other filters handle it
    }

    // Check 2: Blocked title patterns
    const title = item.title.toLowerCase();
    for (const pattern of this.blocklist.patterns) {
      if (pattern.test(title)) {
        return {
          decision: 'reject',
          reason: 'blocked_pattern',
        };
      }
    }

    // Check 3: Blocked description patterns (if description exists)
    if (item.description) {
      const description = item.description.toLowerCase();
      for (const pattern of this.blocklist.patterns) {
        if (pattern.test(description)) {
          return {
            decision: 'reject',
            reason: 'blocked_pattern_description',
          };
        }
      }
    }

    return { decision: 'pass' };
  }

  private extractBaseDomain(hostname: string): string {
    // Extract base domain (e.g., "example.com" from "www.sub.example.com")
    const parts = hostname.split('.');
    if (parts.length >= 2) {
      return parts.slice(-2).join('.');
    }
    return hostname;
  }

  // Method to add temporary blocks during runtime
  addDomain(domain: string): void {
    if (!this.blocklist.domains.includes(domain)) {
      this.blocklist.domains.push(domain);
    }
  }

  addPattern(pattern: RegExp): void {
    this.blocklist.patterns.push(pattern);
  }
}

export const blocklistFilter = new BlocklistFilter();
