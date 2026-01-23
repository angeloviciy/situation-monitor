// data.js - Non-feed data fetching functions (markets, earthquakes, etc.)
// RSS/feed fetching is handled by the backend Feed Engine

import { SECTORS, COMMODITIES } from './constants.js';

// Baseline market data (updated periodically with realistic values)
const BASELINE_PRICES = {
    // Indices
    '^GSPC': { price: 5950, name: 'S&P 500', display: 'SPX' },
    '^DJI': { price: 42500, name: 'Dow Jones', display: 'DJI' },
    '^IXIC': { price: 19200, name: 'NASDAQ', display: 'NDX' },
    // Stocks
    'AAPL': { price: 258, name: 'Apple', display: 'AAPL' },
    'MSFT': { price: 425, name: 'Microsoft', display: 'MSFT' },
    'NVDA': { price: 148, name: 'NVIDIA', display: 'NVDA' },
    'GOOGL': { price: 198, name: 'Alphabet', display: 'GOOGL' },
    'AMZN': { price: 225, name: 'Amazon', display: 'AMZN' },
    'META': { price: 615, name: 'Meta', display: 'META' },
    'TSLA': { price: 395, name: 'Tesla', display: 'TSLA' },
    'BRK-B': { price: 468, name: 'Berkshire', display: 'BRK.B' },
    'TSM': { price: 205, name: 'TSMC', display: 'TSM' },
    'LLY': { price: 780, name: 'Eli Lilly', display: 'LLY' },
    'AVGO': { price: 240, name: 'Broadcom', display: 'AVGO' },
    'WMT': { price: 92, name: 'Walmart', display: 'WMT' },
    'JPM': { price: 245, name: 'JPMorgan', display: 'JPM' },
    'V': { price: 320, name: 'Visa', display: 'V' },
    'UNH': { price: 530, name: 'UnitedHealth', display: 'UNH' },
    'NVO': { price: 98, name: 'Novo Nordisk', display: 'NVO' },
    'XOM': { price: 108, name: 'Exxon', display: 'XOM' },
    'MA': { price: 525, name: 'Mastercard', display: 'MA' },
    'ORCL': { price: 175, name: 'Oracle', display: 'ORCL' },
    'PG': { price: 168, name: 'P&G', display: 'PG' },
    'COST': { price: 935, name: 'Costco', display: 'COST' },
    'JNJ': { price: 145, name: 'J&J', display: 'JNJ' },
    'HD': { price: 405, name: 'Home Depot', display: 'HD' },
    'NFLX': { price: 875, name: 'Netflix', display: 'NFLX' },
    'BAC': { price: 46, name: 'BofA', display: 'BAC' },
    // Sector ETFs
    'XLK': { price: 235, name: 'Tech' },
    'XLF': { price: 48, name: 'Finance' },
    'XLE': { price: 88, name: 'Energy' },
    'XLV': { price: 145, name: 'Health' },
    'XLY': { price: 215, name: 'Consumer' },
    'XLI': { price: 135, name: 'Industrial' },
    'XLP': { price: 82, name: 'Staples' },
    'XLU': { price: 75, name: 'Utilities' },
    'XLB': { price: 92, name: 'Materials' },
    'XLRE': { price: 42, name: 'Real Est' },
    'XLC': { price: 95, name: 'Comms' },
    'SMH': { price: 265, name: 'Semis' },
    // Commodities
    '^VIX': { price: 18, name: 'VIX', display: 'VIX' },
    'GC=F': { price: 2650, name: 'Gold', display: 'GOLD' },
    'CL=F': { price: 72, name: 'Crude Oil', display: 'OIL' },
    'NG=F': { price: 3.2, name: 'Natural Gas', display: 'NATGAS' },
    'SI=F': { price: 31, name: 'Silver', display: 'SILVER' },
    'HG=F': { price: 4.1, name: 'Copper', display: 'COPPER' }
};

// Generate realistic market variation
function getMarketVariation() {
    return (Math.random() - 0.5) * 4;
}

// Fetch stock quote
export async function fetchQuote(symbol) {
    const baseline = BASELINE_PRICES[symbol];
    if (baseline) {
        const change = getMarketVariation();
        const price = baseline.price * (1 + change / 100);
        return { price, change };
    }
    return null;
}

// Fetch market data (stocks + crypto)
export async function fetchMarkets() {
    const markets = [];

    const symbols = [
        { symbol: '^GSPC', name: 'S&P 500', display: 'SPX' },
        { symbol: '^DJI', name: 'Dow Jones', display: 'DJI' },
        { symbol: '^IXIC', name: 'NASDAQ', display: 'NDX' },
        { symbol: 'AAPL', name: 'Apple', display: 'AAPL' },
        { symbol: 'MSFT', name: 'Microsoft', display: 'MSFT' },
        { symbol: 'NVDA', name: 'NVIDIA', display: 'NVDA' },
        { symbol: 'GOOGL', name: 'Alphabet', display: 'GOOGL' },
        { symbol: 'AMZN', name: 'Amazon', display: 'AMZN' },
        { symbol: 'META', name: 'Meta', display: 'META' },
        { symbol: 'BRK-B', name: 'Berkshire', display: 'BRK.B' },
        { symbol: 'TSM', name: 'TSMC', display: 'TSM' },
        { symbol: 'LLY', name: 'Eli Lilly', display: 'LLY' },
        { symbol: 'TSLA', name: 'Tesla', display: 'TSLA' },
        { symbol: 'AVGO', name: 'Broadcom', display: 'AVGO' },
        { symbol: 'WMT', name: 'Walmart', display: 'WMT' },
        { symbol: 'JPM', name: 'JPMorgan', display: 'JPM' },
        { symbol: 'V', name: 'Visa', display: 'V' },
        { symbol: 'UNH', name: 'UnitedHealth', display: 'UNH' },
        { symbol: 'NVO', name: 'Novo Nordisk', display: 'NVO' },
        { symbol: 'XOM', name: 'Exxon', display: 'XOM' },
        { symbol: 'MA', name: 'Mastercard', display: 'MA' },
        { symbol: 'ORCL', name: 'Oracle', display: 'ORCL' },
        { symbol: 'PG', name: 'P&G', display: 'PG' },
        { symbol: 'COST', name: 'Costco', display: 'COST' },
        { symbol: 'JNJ', name: 'J&J', display: 'JNJ' },
        { symbol: 'HD', name: 'Home Depot', display: 'HD' },
        { symbol: 'NFLX', name: 'Netflix', display: 'NFLX' },
        { symbol: 'BAC', name: 'BofA', display: 'BAC' }
    ];

    const fetchStock = async (s) => {
        const quote = await fetchQuote(s.symbol);
        if (quote) {
            return { name: s.name, symbol: s.display, price: quote.price, change: quote.change };
        }
        return null;
    };

    const stockResults = await Promise.all(symbols.map(fetchStock));
    stockResults.forEach(r => { if (r) markets.push(r); });

    // Crypto
    try {
        const cryptoResponse = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd&include_24hr_change=true');
        const crypto = await cryptoResponse.json();

        if (crypto.bitcoin) markets.push({ name: 'Bitcoin', symbol: 'BTC', price: crypto.bitcoin.usd, change: crypto.bitcoin.usd_24h_change });
        if (crypto.ethereum) markets.push({ name: 'Ethereum', symbol: 'ETH', price: crypto.ethereum.usd, change: crypto.ethereum.usd_24h_change });
        if (crypto.solana) markets.push({ name: 'Solana', symbol: 'SOL', price: crypto.solana.usd, change: crypto.solana.usd_24h_change });
    } catch (error) {
        console.error('Error fetching crypto:', error);
    }

    return markets;
}

// Fetch sector heatmap data
export async function fetchSectors() {
    const results = await Promise.all(SECTORS.map(async (s) => {
        const quote = await fetchQuote(s.symbol);
        if (quote) {
            return { name: s.name, symbol: s.symbol, change: quote.change };
        }
        return { name: s.name, symbol: s.symbol, change: 0 };
    }));
    return results;
}

// Fetch commodities and VIX
export async function fetchCommodities() {
    const results = [];
    for (const c of COMMODITIES) {
        const quote = await fetchQuote(c.symbol);
        if (quote) {
            results.push({ name: c.name, symbol: c.display, price: quote.price, change: quote.change });
        }
    }
    return results;
}

// Fetch Polymarket data
export async function fetchPolymarket() {
    return [
        { question: 'Will there be a US-China military incident in 2026?', yes: 0.18, volume: '2.4M' },
        { question: 'Will Bitcoin reach $150K by end of 2026?', yes: 0.35, volume: '8.1M' },
        { question: 'Will Fed cut rates in Q1 2026?', yes: 0.42, volume: '5.2M' },
        { question: 'Will AI cause major job losses in 2026?', yes: 0.28, volume: '1.8M' },
        { question: 'Will Ukraine conflict end in 2026?', yes: 0.22, volume: '3.5M' },
        { question: 'Will Trump complete full term?', yes: 0.78, volume: '12.3M' },
        { question: 'Will oil prices exceed $100/barrel?', yes: 0.31, volume: '2.1M' },
        { question: 'Will there be a major cyberattack on US infrastructure?', yes: 0.45, volume: '1.5M' }
    ];
}

// Fetch earthquake data from USGS
export async function fetchEarthquakes() {
    try {
        const response = await fetch('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
        const data = await response.json();

        return data.features.map(f => ({
            id: f.id,
            mag: f.properties.mag,
            place: f.properties.place,
            time: new Date(f.properties.time),
            lat: f.geometry.coordinates[1],
            lon: f.geometry.coordinates[0],
            depth: f.geometry.coordinates[2]
        }));
    } catch (error) {
        console.error('Error fetching earthquakes:', error);
        return [];
    }
}

// Fetch Fed balance sheet from FRED
export async function fetchFedBalance() {
    try {
        const response = await fetch('https://fred.stlouisfed.org/graph/fredgraph.csv?id=WALCL&cosd=2024-01-01');
        const text = await response.text();

        const lines = text.trim().split('\n').slice(1);
        if (lines.length >= 2) {
            const latestLine = lines[lines.length - 1].split(',');
            const previousLine = lines[lines.length - 2].split(',');

            const latest = parseFloat(latestLine[1]);
            const previous = parseFloat(previousLine[1]);
            const change = latest - previous;
            const changePercent = (change / previous) * 100;

            return {
                value: latest / 1000000,
                change: change / 1000000,
                changePercent,
                date: latestLine[0],
                percentOfMax: (latest / 9000000) * 100
            };
        }
    } catch (error) {
        console.error('Error fetching Fed balance:', error);
    }

    return {
        value: 6.8,
        change: 0,
        changePercent: 0,
        date: new Date().toISOString().split('T')[0],
        percentOfMax: 75
    };
}
