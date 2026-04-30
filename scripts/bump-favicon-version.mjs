import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const htmlPath = path.join(rootDir, 'index.html');
const html = fs.readFileSync(htmlPath, 'utf8');

const version = Date.now().toString();
const updated = html.replace(/([?&]v=)\d+/g, `$1${version}`);

if (updated === html) {
    console.error('No favicon version query string found in index.html.');
    process.exit(1);
}

fs.writeFileSync(htmlPath, updated, 'utf8');
console.log(`Updated favicon cache-bust version to ${version}`);
