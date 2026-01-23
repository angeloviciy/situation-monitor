"use strict";
// Topic Classifier - Score items against predefined topics
// Stage 3.5: Topic Classification [ENRICH]
// Runs after entity extraction, before NLP rules
// Cost: ~1ms with keyword-based scoring
Object.defineProperty(exports, "__esModule", { value: true });
exports.topicClassifier = exports.TopicClassifier = void 0;
exports.classifyTopics = classifyTopics;
exports.getTopTopics = getTopTopics;
exports.getAvailableTopics = getAvailableTopics;
// Topic definitions with weighted keyword indicators
// Each topic has multiple indicator groups with different weights
const TOPIC_KEYWORDS = {
    acquisitions: [
        { keywords: ['acquisition', 'acquired', 'buyout', 'merger', 'acquires'], weight: 1.0 },
        { keywords: ['deal', 'purchased', 'takeover', 'buys', 'buying'], weight: 0.8 },
        { keywords: ['billion', 'million', 'price', 'transaction', 'agreement'], weight: 0.3 },
    ],
    funding: [
        { keywords: ['raised', 'funding', 'series a', 'series b', 'series c', 'series d', 'seed'], weight: 1.0 },
        { keywords: ['investment', 'investors', 'valuation', 'round', 'financing'], weight: 0.8 },
        { keywords: ['venture', 'capital', 'led by', 'participated'], weight: 0.5 },
        { keywords: ['million', 'billion'], weight: 0.2 },
    ],
    earnings: [
        { keywords: ['earnings', 'quarterly', 'revenue', 'profit', 'q1', 'q2', 'q3', 'q4'], weight: 1.0 },
        { keywords: ['beat', 'missed', 'guidance', 'outlook', 'forecast'], weight: 0.8 },
        { keywords: ['shares', 'stock', 'eps', 'net income', 'operating income'], weight: 0.6 },
        { keywords: ['year-over-year', 'yoy', 'growth', 'decline'], weight: 0.4 },
    ],
    layoffs: [
        { keywords: ['layoffs', 'layoff', 'job cuts', 'workforce reduction', 'rif'], weight: 1.0 },
        { keywords: ['fired', 'downsizing', 'restructuring', 'cutting jobs'], weight: 0.9 },
        { keywords: ['employees', 'staff', 'positions', 'workers'], weight: 0.4 },
        { keywords: ['percent', '%', 'thousand'], weight: 0.2 },
    ],
    ipo: [
        { keywords: ['ipo', 'initial public offering', 'going public', 'public debut'], weight: 1.0 },
        { keywords: ['public offering', 'stock market debut', 'files to go public'], weight: 0.9 },
        { keywords: ['nasdaq', 'nyse', 'listing', 'prospectus', 's-1'], weight: 0.7 },
        { keywords: ['valuation', 'shares', 'underwriters'], weight: 0.4 },
    ],
    politics: [
        { keywords: ['election', 'vote', 'president', 'congress', 'senate', 'governor'], weight: 1.0 },
        { keywords: ['policy', 'legislation', 'bill', 'law', 'regulation', 'executive order'], weight: 0.8 },
        { keywords: ['democrat', 'republican', 'party', 'campaign', 'candidate'], weight: 0.7 },
        { keywords: ['administration', 'white house', 'capitol'], weight: 0.6 },
    ],
    tech: [
        { keywords: ['ai', 'artificial intelligence', 'machine learning', 'llm', 'gpt'], weight: 1.0 },
        { keywords: ['software', 'platform', 'technology', 'app', 'api'], weight: 0.6 },
        { keywords: ['launch', 'release', 'update', 'feature', 'version'], weight: 0.4 },
        { keywords: ['developer', 'engineering', 'cloud', 'data'], weight: 0.4 },
    ],
    cybersecurity: [
        { keywords: ['hack', 'breach', 'ransomware', 'malware', 'cyber attack'], weight: 1.0 },
        { keywords: ['vulnerability', 'exploit', 'zero-day', 'security flaw'], weight: 0.9 },
        { keywords: ['data breach', 'leaked', 'compromised', 'stolen'], weight: 0.8 },
        { keywords: ['security', 'encrypted', 'authentication'], weight: 0.4 },
    ],
    crypto: [
        { keywords: ['bitcoin', 'btc', 'ethereum', 'eth', 'cryptocurrency'], weight: 1.0 },
        { keywords: ['crypto', 'blockchain', 'web3', 'defi', 'nft'], weight: 0.9 },
        { keywords: ['wallet', 'exchange', 'token', 'mining', 'staking'], weight: 0.6 },
        { keywords: ['sec', 'regulation', 'binance', 'coinbase'], weight: 0.4 },
    ],
    climate: [
        { keywords: ['climate change', 'global warming', 'carbon', 'emissions'], weight: 1.0 },
        { keywords: ['renewable', 'solar', 'wind', 'clean energy', 'ev'], weight: 0.8 },
        { keywords: ['greenhouse', 'sustainability', 'net zero', 'esg'], weight: 0.7 },
        { keywords: ['environmental', 'pollution', 'wildfire', 'drought'], weight: 0.5 },
    ],
    geopolitics: [
        { keywords: ['war', 'invasion', 'conflict', 'military', 'troops'], weight: 1.0 },
        { keywords: ['sanctions', 'embargo', 'tariff', 'trade war'], weight: 0.9 },
        { keywords: ['nato', 'alliance', 'treaty', 'diplomacy', 'summit'], weight: 0.7 },
        { keywords: ['russia', 'china', 'ukraine', 'taiwan', 'iran'], weight: 0.5 },
    ],
    healthcare: [
        { keywords: ['vaccine', 'fda', 'drug', 'treatment', 'clinical trial'], weight: 1.0 },
        { keywords: ['hospital', 'patient', 'doctor', 'medical', 'healthcare'], weight: 0.7 },
        { keywords: ['disease', 'virus', 'pandemic', 'outbreak'], weight: 0.8 },
        { keywords: ['approval', 'therapy', 'pharmaceutical'], weight: 0.6 },
    ],
    space: [
        { keywords: ['nasa', 'spacex', 'rocket', 'satellite', 'launch'], weight: 1.0 },
        { keywords: ['orbit', 'astronaut', 'spacecraft', 'mission'], weight: 0.9 },
        { keywords: ['mars', 'moon', 'space station', 'starship'], weight: 0.8 },
        { keywords: ['starlink', 'blue origin', 'virgin galactic'], weight: 0.7 },
    ],
    bankruptcy: [
        { keywords: ['bankruptcy', 'chapter 11', 'chapter 7', 'insolvency'], weight: 1.0 },
        { keywords: ['liquidation', 'bankrupt', 'creditors', 'debt'], weight: 0.9 },
        { keywords: ['restructuring', 'default', 'collapse'], weight: 0.6 },
        { keywords: ['filing', 'court', 'protection'], weight: 0.3 },
    ],
    regulation: [
        { keywords: ['antitrust', 'monopoly', 'ftc', 'doj', 'sec'], weight: 1.0 },
        { keywords: ['lawsuit', 'sue', 'sued', 'investigation', 'probe'], weight: 0.8 },
        { keywords: ['fine', 'penalty', 'settlement', 'ruling'], weight: 0.7 },
        { keywords: ['regulation', 'compliance', 'enforcement'], weight: 0.6 },
    ],
};
/**
 * Classify text against all predefined topics
 * Returns scores normalized to 0-1 range
 */
function classifyTopics(text) {
    const lower = text.toLowerCase();
    const scores = {};
    for (const [topic, indicators] of Object.entries(TOPIC_KEYWORDS)) {
        let score = 0;
        let maxPossible = 0;
        for (const { keywords, weight } of indicators) {
            maxPossible += weight;
            const hasMatch = keywords.some(kw => lower.includes(kw));
            if (hasMatch) {
                score += weight;
            }
        }
        // Normalize to 0-1
        scores[topic] = maxPossible > 0 ? Math.round((score / maxPossible) * 100) / 100 : 0;
    }
    return scores;
}
/**
 * Get top N topics for an item
 */
function getTopTopics(scores, n = 3) {
    return Object.entries(scores)
        .filter(([, score]) => score > 0)
        .sort(([, a], [, b]) => b - a)
        .slice(0, n)
        .map(([topic, score]) => ({ topic, score }));
}
/**
 * Topic Classifier Pipeline Stage
 * Stage 3.5: Runs after entity extraction, before NLP rules
 */
class TopicClassifier {
    name = 'Topic Classification';
    tier = 'nlp'; // Uses text analysis
    type = 'enrich';
    async process(item, _context) {
        const text = `${item.title} ${item.description || ''}`;
        try {
            item.topicScores = classifyTopics(text);
        }
        catch (error) {
            console.error('[TopicClassifier] Failed to classify topics:', error);
            // Default to empty scores - fail open
            item.topicScores = {};
        }
        // Enrichment stages always pass
        return { decision: 'pass' };
    }
}
exports.TopicClassifier = TopicClassifier;
exports.topicClassifier = new TopicClassifier();
/**
 * Get all available topics for UI/documentation
 */
function getAvailableTopics() {
    return Object.entries(TOPIC_KEYWORDS).map(([id, indicators]) => ({
        id,
        label: id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' '),
        keywords: indicators.flatMap(i => i.keywords.slice(0, 3)), // Sample keywords
    }));
}
//# sourceMappingURL=topic-classifier.js.map