"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.blocklist = void 0;
exports.createBlocklist = createBlocklist;
// Default blocklist configuration
// Can be extended via API or config files
exports.blocklist = {
    // Known spam, clickbait, and low-quality domains
    domains: [
        // Clickbait networks
        'clickbait.io',
        'viralstories.com',
        'buzzify.net',
        // Content farms
        'contentfarm.com',
        'articlegenerator.net',
        // Known spam
        'spam-news.com',
        'fakenewssite.com',
        // SEO spam
        'seoarticles.net',
        'keywordstuffer.com',
        // Aggregator spam (not legitimate aggregators)
        'newscopypaste.com',
        // Press release mills (often auto-generated)
        'prwire-spam.com',
    ],
    // Title/description patterns that indicate spam or clickbait
    patterns: [
        // Clickbait openers
        /won't believe/i,
        /doctors hate/i,
        /what happened next/i,
        /will shock you/i,
        /you'll never guess/i,
        /this simple trick/i,
        /one weird trick/i,
        // Listicle spam (often auto-generated)
        /^\d+\s+(ways|reasons|things|tips|secrets|facts)\s+/i,
        /^top\s+\d+\s+/i,
        // Sponsored content indicators (not ads, but disguised ads)
        /^SPONSORED:/i,
        /^\[AD\]/i,
        /^PROMOTED:/i,
        /^PARTNER CONTENT:/i,
        // Crypto/finance scam patterns
        /earn \$\d+.*per day/i,
        /make money fast/i,
        /get rich quick/i,
        /guaranteed returns/i,
        /crypto millionaire/i,
        // SEO spam patterns
        /best\s+\w+\s+in\s+\d{4}/i, // "best cameras in 2024"
        /cheap\s+\w+\s+for\s+sale/i,
        /buy\s+\w+\s+online/i,
        // Health scam patterns
        /miracle cure/i,
        /doctors don't want you to know/i,
        /big pharma hates/i,
        /cure cancer naturally/i,
        // Political spam/manipulation
        /\[BREAKING\].*\[SHOCKING\]/i,
        /EXPOSED:.*CAUGHT/i,
        // Empty or auto-generated
        /^undefined$/i,
        /^null$/i,
        /^test$/i,
        /lorem ipsum/i,
    ],
    // Known bot/automated accounts (author names)
    authors: [
        'pr-bot',
        'content-farm',
        'seo-generator',
        'auto-poster',
        'syndication-bot',
        'aggregator-bot',
    ],
};
// Function to create a custom blocklist
function createBlocklist(customConfig) {
    return {
        domains: [...exports.blocklist.domains, ...(customConfig.domains || [])],
        patterns: [...exports.blocklist.patterns, ...(customConfig.patterns || [])],
        authors: [...exports.blocklist.authors, ...(customConfig.authors || [])],
    };
}
//# sourceMappingURL=blocklist.js.map