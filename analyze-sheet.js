const https = require('https');

const sheetId = '1TTIG2Q4JeelKX-WrPh7e9lc4fDvWcDCJ5lZm_34OX9w';

function fetchSheet(gid) {
    return new Promise((resolve, reject) => {
        const url = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:json&gid=${gid}`;
        console.log(`Fetching GID ${gid}...`);

        https.get(url, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const match = data.match(/google\.visualization\.Query\.setResponse\(([\s\S]*)\);?$/);
                if (!match) {
                    console.log(`Failed to parse GID ${gid}. Response preview: ${data.substring(0, 50)}...`);
                    resolve(null);
                    return;
                }
                try {
                    const json = JSON.parse(match[1]);
                    resolve(json);
                } catch (e) {
                    console.error('JSON parse error:', e);
                    resolve(null);
                }
            });
        }).on('error', err => {
            console.error('Network error:', err);
            resolve(null);
        });
    });
}

async function extractGidsFromHtml() {
    console.log('Fetching spreadsheet HTML to extract GIDs...');
    return new Promise((resolve) => {
        https.get(`https://docs.google.com/spreadsheets/d/${sheetId}/edit`, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                console.log('HTML Length:', data.length);

                // Find "Driver" in content
                const indices = []; // find all occurrences
                let pos = 0;
                while ((pos = data.indexOf('Driver', pos)) !== -1) {
                    indices.push(pos);
                    pos += 6;
                }

                console.log('Found "Driver" at indices:', indices);

                for (const i of indices) {
                    const context = data.substring(Math.max(0, i - 200), Math.min(data.length, i + 200));
                    // Check common JSON patterns for sheet definitions
                    // [123456, "Driver", ...] or ["Driver", ..., "123456"]
                    // Look for numbers near it.
                    console.log(`\n--- Context at ${i} ---`);
                    console.log(context);

                    // Regex to grab numbers that might be GIDs (usually > 1000, often 9-10 digits)
                    const potentialGids = context.match(/(\d{8,})/g);
                    if (potentialGids) {
                        console.log('  Potential GIDs:', potentialGids);
                        resolve(potentialGids); // Try the first batch found near a match
                        return;
                    }
                }

                resolve(['0']);
            });
        });
    });
}

async function analyze() {
    console.log('Analyzing Sheet Structure...');

    const gids = await extractGidsFromHtml();

    // Always include 0 and 1 just in case
    gids.push('0');
    gids.push('1');

    const uniqueGids = [...new Set(gids)];

    for (const gid of uniqueGids) {
        // Skip absurdly long numbers which might be timestamps if regex failed, but GIDs can be long.
        // Usually GIDs are integer strings.

        const tab = await fetchSheet(gid);
        if (tab && tab.table) {
            console.log(`\n--- GID ${gid} ---`);
            const headers = tab.table.cols.map(c => c.label || c.id).filter(Boolean);
            console.log('Headers:', headers);

            if (headers.some(h => h.toLowerCase().includes('name') || h.toLowerCase().includes('driver'))) {
                console.log('>>> POTENTIAL DRIVERS SHEET <<<');
            } else if (headers.some(h => h.toLowerCase().includes('pallets'))) {
                console.log('>>> POTENTIAL ORDERS SHEET <<<');
            }

            if (tab.table.rows.length > 0) {
                const row1 = tab.table.rows[0].c.map(c => c ? (c.v ?? c.f) : '').join(' | ');
                console.log('Sample Row 1:', row1.substring(0, 100));
            }
        }
    }
}

analyze();
