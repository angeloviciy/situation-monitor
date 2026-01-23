"use strict";
// Query Expander - Synonym expansion for semantic filtering
// Expands user keywords with related terms to increase recall
// Cost: ~10μs per query (lookup table based)
Object.defineProperty(exports, "__esModule", { value: true });
exports.expandKeywords = expandKeywords;
exports.getSynonymGroups = getSynonymGroups;
exports.addSynonymGroup = addSynonymGroup;
// Synonym dictionary - bidirectional expansion
// If user searches for any term in a group, all terms in that group are matched
const SYNONYMS = {
    // Business events
    acquisition: ['acquisition', 'buyout', 'merger', 'takeover', 'purchased', 'acquired', 'buys', 'acquires'],
    ipo: ['ipo', 'initial public offering', 'going public', 'public offering', 'debut'],
    funding: ['funding', 'raised', 'series a', 'series b', 'series c', 'seed round', 'investment', 'fundraise', 'venture capital', 'vc'],
    layoffs: ['layoffs', 'layoff', 'job cuts', 'downsizing', 'workforce reduction', 'fired', 'laid off', 'restructuring', 'rif'],
    earnings: ['earnings', 'quarterly results', 'revenue', 'profit', 'financial results', 'q1', 'q2', 'q3', 'q4'],
    bankruptcy: ['bankruptcy', 'chapter 11', 'insolvency', 'liquidation', 'bankrupt'],
    // Geopolitics
    war: ['war', 'conflict', 'invasion', 'military action', 'hostilities', 'combat', 'warfare'],
    sanctions: ['sanctions', 'embargo', 'trade restrictions', 'economic penalties', 'tariffs'],
    election: ['election', 'vote', 'ballot', 'referendum', 'polls', 'primary', 'caucus'],
    protest: ['protest', 'demonstration', 'rally', 'march', 'civil unrest', 'riot'],
    // Tech
    ai: ['ai', 'artificial intelligence', 'machine learning', 'ml', 'deep learning', 'neural network', 'llm', 'gpt', 'chatgpt'],
    startup: ['startup', 'start-up', 'tech company', 'unicorn', 'founded', 'launches'],
    cybersecurity: ['cybersecurity', 'cyber attack', 'hack', 'breach', 'ransomware', 'malware', 'data breach', 'security'],
    cloud: ['cloud', 'aws', 'azure', 'gcp', 'cloud computing', 'saas', 'iaas', 'paas'],
    // Markets
    stock: ['stock', 'shares', 'equity', 'market', 'nasdaq', 'nyse', 's&p', 'dow'],
    crypto: ['crypto', 'cryptocurrency', 'bitcoin', 'btc', 'ethereum', 'eth', 'blockchain', 'web3'],
    // Science
    climate: ['climate', 'global warming', 'climate change', 'carbon', 'emissions', 'greenhouse'],
    space: ['space', 'nasa', 'spacex', 'rocket', 'satellite', 'orbit', 'launch', 'astronaut'],
};
// Build reverse lookup for O(1) synonym group finding
const termToGroup = new Map();
for (const [_key, synonyms] of Object.entries(SYNONYMS)) {
    for (const term of synonyms) {
        const lower = term.toLowerCase();
        // Each term maps to its entire synonym group
        termToGroup.set(lower, synonyms);
    }
}
/**
 * Expand a list of keywords with their synonyms
 * @param keywords - Original user keywords
 * @returns Expanded set of keywords including synonyms
 */
function expandKeywords(keywords) {
    const expanded = new Set();
    for (const keyword of keywords) {
        const lower = keyword.toLowerCase();
        expanded.add(keyword); // Always include original
        // Check if keyword matches any synonym group
        const synonymGroup = termToGroup.get(lower);
        if (synonymGroup) {
            for (const synonym of synonymGroup) {
                expanded.add(synonym);
            }
        }
        // Also check for partial matches (e.g., "acquisitions" should match "acquisition")
        for (const [term, group] of termToGroup) {
            if (lower.includes(term) || term.includes(lower)) {
                for (const synonym of group) {
                    expanded.add(synonym);
                }
            }
        }
    }
    return Array.from(expanded);
}
/**
 * Get all available synonym groups for UI/documentation
 */
function getSynonymGroups() {
    return { ...SYNONYMS };
}
/**
 * Add a custom synonym group at runtime
 */
function addSynonymGroup(key, terms) {
    SYNONYMS[key] = terms;
    for (const term of terms) {
        termToGroup.set(term.toLowerCase(), terms);
    }
}
//# sourceMappingURL=query-expander.js.map