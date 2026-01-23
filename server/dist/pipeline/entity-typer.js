"use strict";
// Entity Typer - Classify organizations into subtypes
// Uses rule-based classification with known entity lists and contextual indicators
// Cost: ~0.1ms per entity
Object.defineProperty(exports, "__esModule", { value: true });
exports.typeEntity = typeEntity;
exports.typeEntities = typeEntities;
exports.filterByType = filterByType;
exports.hasEntityType = hasEntityType;
exports.getKnownEntities = getKnownEntities;
// Known entity lists for high-confidence classification
const KNOWN_STARTUPS = new Set([
    // AI/ML
    'openai', 'anthropic', 'mistral', 'cohere', 'hugging face', 'stability ai', 'midjourney',
    'perplexity', 'inflection', 'adept', 'character.ai', 'runway', 'jasper', 'copy.ai',
    // Fintech
    'stripe', 'plaid', 'brex', 'ramp', 'mercury', 'rippling', 'gusto', 'deel', 'remote',
    'wise', 'revolut', 'robinhood', 'coinbase', 'kraken', 'gemini', 'ftx', 'binance',
    // Dev tools / Infrastructure
    'vercel', 'netlify', 'railway', 'render', 'fly.io', 'planetscale', 'supabase', 'neon',
    'linear', 'notion', 'figma', 'miro', 'loom', 'calendly', 'airtable', 'retool', 'webflow',
    // Enterprise SaaS
    'databricks', 'snowflake', 'datadog', 'hashicorp', 'gitlab', 'confluent', 'elastic',
    'mongodb', 'cockroach labs', 'timescale', 'clickhouse', 'dbt labs',
    // Consumer
    'discord', 'tiktok', 'bytedance', 'snap', 'pinterest', 'reddit', 'spotify',
    'airbnb', 'doordash', 'instacart', 'uber', 'lyft', 'grab', 'gojek',
    // Health / Biotech
    'tempus', 'flatiron health', 'veeva', 'moderna', 'biontech',
    // Other notable
    'spacex', 'anduril', 'palantir', 'scale ai', 'shield ai', 'relativity space',
]);
const KNOWN_ENTERPRISES = new Set([
    // Big Tech
    'google', 'alphabet', 'microsoft', 'apple', 'amazon', 'meta', 'facebook', 'nvidia',
    'amd', 'intel', 'qualcomm', 'broadcom', 'cisco', 'ibm', 'oracle', 'sap', 'vmware',
    // Enterprise software
    'salesforce', 'adobe', 'intuit', 'workday', 'servicenow', 'atlassian', 'autodesk',
    'splunk', 'palo alto networks', 'crowdstrike', 'fortinet', 'zscaler',
    // Finance
    'jpmorgan', 'jp morgan', 'goldman sachs', 'morgan stanley', 'bank of america',
    'citigroup', 'wells fargo', 'blackrock', 'vanguard', 'fidelity', 'charles schwab',
    'visa', 'mastercard', 'american express', 'paypal',
    // Industrial / Defense
    'boeing', 'lockheed martin', 'raytheon', 'northrop grumman', 'general dynamics',
    'general electric', 'ge', 'honeywell', '3m', 'caterpillar', 'deere',
    // Telecom / Media
    'att', 'at&t', 'verizon', 't-mobile', 'comcast', 'disney', 'netflix', 'warner bros',
    // Retail / Consumer
    'walmart', 'target', 'costco', 'home depot', 'lowes', "mcdonald's", 'starbucks',
    'coca-cola', 'pepsico', 'procter & gamble', 'p&g', 'unilever', 'nestle',
    // Auto
    'tesla', 'ford', 'gm', 'general motors', 'toyota', 'volkswagen', 'bmw', 'mercedes',
    // Pharma
    'pfizer', 'johnson & johnson', 'j&j', 'merck', 'abbvie', 'bristol-myers', 'eli lilly',
]);
const KNOWN_GOVERNMENT = new Set([
    // US Federal
    'white house', 'congress', 'senate', 'house of representatives', 'supreme court',
    'department of defense', 'dod', 'pentagon', 'department of state', 'state department',
    'department of justice', 'doj', 'fbi', 'cia', 'nsa', 'dhs', 'homeland security',
    'federal reserve', 'fed', 'treasury department', 'sec', 'ftc', 'fcc', 'fda', 'epa',
    'nasa', 'usda', 'department of energy', 'doe', 'department of education',
    // International
    'united nations', 'un', 'nato', 'european union', 'eu', 'european commission',
    'world bank', 'imf', 'wto', 'who', 'world health organization',
    'european central bank', 'ecb', 'bank of england', 'boe',
    // Foreign governments
    'kremlin', 'chinese communist party', 'ccp', 'politburo',
]);
const KNOWN_MEDIA = new Set([
    // News
    'reuters', 'associated press', 'ap', 'afp', 'bloomberg', 'wall street journal', 'wsj',
    'new york times', 'nyt', 'washington post', 'financial times', 'ft', 'economist',
    'bbc', 'cnn', 'fox news', 'msnbc', 'nbc', 'abc', 'cbs', 'npr', 'pbs',
    'guardian', 'telegraph', 'times', 'le monde', 'der spiegel',
    // Tech media
    'techcrunch', 'the verge', 'wired', 'ars technica', 'engadget', 'cnet',
    'the information', 'axios', 'protocol', 'semafor', '404 media',
]);
const KNOWN_NONPROFIT = new Set([
    // Think tanks
    'brookings', 'cato institute', 'heritage foundation', 'rand corporation', 'rand',
    'council on foreign relations', 'cfr', 'carnegie endowment', 'atlantic council',
    // Research
    'openresearch', 'allen institute', 'mozilla foundation', 'linux foundation',
    'apache foundation', 'wikimedia', 'wikipedia', 'internet archive',
    // Advocacy
    'eff', 'electronic frontier foundation', 'aclu', 'human rights watch',
    'amnesty international', 'red cross', 'unicef', 'gates foundation',
]);
// Contextual indicators for type inference
const STARTUP_INDICATORS = [
    'startup', 'start-up', 'founded', 'co-founded', 'series a', 'series b', 'series c',
    'series d', 'seed round', 'raised', 'funding', 'y combinator', 'yc', 'techstars',
    '500 startups', 'accelerator', 'incubator', 'unicorn', 'valuation', 'venture',
    'backed by', 'investors', 'pre-seed', 'angel round',
];
const ENTERPRISE_INDICATORS = [
    'inc.', 'inc', 'corp.', 'corp', 'corporation', 'incorporated', 'llc', 'ltd',
    'fortune 500', 'fortune 100', 'enterprise', 'nasdaq:', 'nyse:', 'stock',
    'quarterly earnings', 'market cap', 'dividend', 'shareholder',
];
const GOVERNMENT_INDICATORS = [
    'government', 'federal', 'ministry', 'department of', 'agency', 'administration',
    'bureau', 'commission', 'council', 'authority', 'regulatory', 'legislature',
    'parliament', 'congress', 'senate', 'elected', 'official', 'diplomat',
];
const MEDIA_INDICATORS = [
    'news', 'newspaper', 'media', 'journalist', 'reporter', 'correspondent',
    'editor', 'publication', 'magazine', 'broadcasting', 'network',
];
const NONPROFIT_INDICATORS = [
    'nonprofit', 'non-profit', 'foundation', 'institute', 'charity', 'ngo',
    'organization', 'association', 'society', 'trust', 'endowment',
];
/**
 * Classify an organization entity into a type
 * @param name - Entity name
 * @param context - Surrounding text context for inference
 * @returns Typed entity with classification and confidence
 */
function typeEntity(name, context) {
    const nameLower = name.toLowerCase().trim();
    const contextLower = context.toLowerCase();
    // Check known lists first (highest confidence)
    if (KNOWN_STARTUPS.has(nameLower)) {
        return { name, type: 'startup', confidence: 0.95 };
    }
    if (KNOWN_ENTERPRISES.has(nameLower)) {
        return { name, type: 'enterprise', confidence: 0.95 };
    }
    if (KNOWN_GOVERNMENT.has(nameLower)) {
        return { name, type: 'government', confidence: 0.95 };
    }
    if (KNOWN_MEDIA.has(nameLower)) {
        return { name, type: 'media', confidence: 0.95 };
    }
    if (KNOWN_NONPROFIT.has(nameLower)) {
        return { name, type: 'nonprofit', confidence: 0.95 };
    }
    // Check context for indicators
    const startupScore = countIndicators(contextLower, STARTUP_INDICATORS);
    const enterpriseScore = countIndicators(contextLower, ENTERPRISE_INDICATORS);
    const govtScore = countIndicators(contextLower, GOVERNMENT_INDICATORS);
    const mediaScore = countIndicators(contextLower, MEDIA_INDICATORS);
    const nonprofitScore = countIndicators(contextLower, NONPROFIT_INDICATORS);
    const scores = [
        { type: 'startup', score: startupScore },
        { type: 'enterprise', score: enterpriseScore },
        { type: 'government', score: govtScore },
        { type: 'media', score: mediaScore },
        { type: 'nonprofit', score: nonprofitScore },
    ];
    // Find highest scoring type
    const best = scores.reduce((a, b) => a.score > b.score ? a : b);
    if (best.score >= 2) {
        // Strong signal
        return { name, type: best.type, confidence: 0.8 };
    }
    if (best.score === 1) {
        // Weak signal
        return { name, type: best.type, confidence: 0.6 };
    }
    // No clear signal
    return { name, type: 'unknown', confidence: 0.5 };
}
function countIndicators(text, indicators) {
    let count = 0;
    for (const indicator of indicators) {
        if (text.includes(indicator)) {
            count++;
        }
    }
    return count;
}
/**
 * Classify multiple organizations at once
 */
function typeEntities(names, context) {
    return names.map(name => typeEntity(name, context));
}
/**
 * Filter typed entities by type
 */
function filterByType(entities, types) {
    const typeSet = new Set(types);
    return entities.filter(e => typeSet.has(e.type));
}
/**
 * Check if entities include any of the specified types
 */
function hasEntityType(entities, types) {
    const typeSet = new Set(types);
    return entities.some(e => typeSet.has(e.type));
}
/**
 * Get all known entity lists for UI/documentation
 */
function getKnownEntities() {
    return {
        startups: Array.from(KNOWN_STARTUPS).sort(),
        enterprises: Array.from(KNOWN_ENTERPRISES).sort(),
        government: Array.from(KNOWN_GOVERNMENT).sort(),
        media: Array.from(KNOWN_MEDIA).sort(),
        nonprofit: Array.from(KNOWN_NONPROFIT).sort(),
    };
}
//# sourceMappingURL=entity-typer.js.map