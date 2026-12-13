import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const root = process.cwd();
const allowedExtensions = new Set(['.css', '.html', '.js', '.json', '.md', '.mjs', '.sql', '.ts', '.tsx']);
const ignoredDirectories = new Set([
  '.git',
  '.vite',
  '.worktrees',
  'dist',
  'node_modules'
]);
const ignoredFiles = new Set([
  'scripts/check-text-health.mjs'
]);

const mojibakeFragments = [
  '�',
  '鉁',
  '馃',
  '鈹',
  '鈥',
  '鈮',
  '鐭',
  '鐢',
  '杈',
  '渚',
  '鍑',
  '闈',
  '椤',
  '浣',
  '鍔',
  '璺',
  '寮€',
  '鏋',
  '搴',
  '绯',
  '缁',
  '褰',
  '悇',
  '锛',
  '銆',
  '俙',
  '鏈',
  '鍦',
  '鍙',
  '閫',
  '鎴',
  '鎶',
  '鏁',
  '鏃',
  '妗',
  '璇',
  '绋',
  '楠',
  '绉'
];

function shouldIgnoreDirectory(path) {
  const normalized = relative(root, path).replaceAll('\\', '/');
  return ignoredDirectories.has(normalized);
}

function collectFiles(directory, files = []) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    const stats = statSync(path);
    const normalized = relative(root, path).replaceAll('\\', '/');

    if (stats.isDirectory()) {
      if (!shouldIgnoreDirectory(path)) collectFiles(path, files);
      continue;
    }

    if (allowedExtensions.has(extname(path)) && !ignoredFiles.has(normalized)) files.push(path);
  }

  return files;
}

// C0 controls other than tab/CR/LF, plus DEL. A past encoding accident
// replaced ordinary characters with these bytes in docs/STATUS.md, which
// made git treat the file as binary and silently ate letters at line ends.
// eslint-disable-next-line no-control-regex -- detecting control characters is the point
const controlCharPattern = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function findMatches(file) {
  const content = readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  const matches = [];

  lines.forEach((line, index) => {
    const fragment = mojibakeFragments.find((item) => line.includes(item));
    const control = line.match(controlCharPattern);
    const found = control ? `control U+${control[0].codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}` : fragment;
    if (found) {
      matches.push({
        file: relative(root, file).replaceAll('\\', '/'),
        line: index + 1,
        fragment: found,
        text: line.trim().slice(0, 180)
      });
    }
  });

  return matches;
}

const matches = collectFiles(root).flatMap(findMatches);

if (matches.length > 0) {
  console.error(`Text health check failed: ${matches.length} suspicious mojibake line(s) found.`);
  matches.slice(0, 120).forEach((match) => {
    console.error(`${match.file}:${match.line}: ${match.text}`);
  });
  if (matches.length > 120) {
    console.error(`...and ${matches.length - 120} more.`);
  }
  process.exit(1);
}

console.log('Text health check passed: no mojibake signatures found.');
