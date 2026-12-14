#!/usr/bin/env node
/**
 * Catalog ingestion gate (read-only).
 *
 * Converts a Phase 1 artifact — `{ records: [...] }` or a bare array — into the
 * public catalog-item contract using the production projection
 * (`buildCatalogItem` from functions/api/[[path]].js`), validates every record
 * against the Capability Manifest schema, and reports exactly what would be
 * published: counts by kind/vault/maturity, verification status, and payload
 * size (raw + gzip).
 *
 * It never writes into the repository. Publishing derived third-party content
 * is a separate decision gated on `license_status` review.
 *
 * Usage:
 *   node scripts/catalog-ingest.mjs <input.json>
 *   node scripts/catalog-ingest.mjs <input.json> --check
 *   node scripts/catalog-ingest.mjs <input.json> --json
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import Ajv from 'ajv';
import { buildCatalogItem } from '../functions/api/[[path]].js';

const SCHEMA = JSON.parse(
  readFileSync(new URL('../schemas/capability-manifest.schema.json', import.meta.url), 'utf8')
);
const ajv = new Ajv({ allErrors: true, strict: false });
const validateManifest = ajv.compile(SCHEMA);

export function loadRecords(filePath) {
  const parsed = JSON.parse(readFileSync(filePath, 'utf8'));
  const records = Array.isArray(parsed) ? parsed : parsed?.records;
  if (!Array.isArray(records)) {
    throw new Error('Input must be an array or an object with a "records" array.');
  }
  return records;
}

export function ingestRecords(records) {
  const items = [];
  const issues = [];

  records.forEach((record, index) => {
    const recordId = record?.id || `record[${index}]`;
    if (!validateManifest(record)) {
      issues.push({
        id: recordId,
        code: 'schema_invalid',
        errors: validateManifest.errors?.map((error) => `${error.instancePath || '/'} ${error.message}`) || []
      });
      return;
    }

    try {
      const item = buildCatalogItem(record);
      items.push(item);
      if (!item.title || /^未命名/.test(item.title)) {
        issues.push({ id: recordId, code: 'title_missing' });
      }
    } catch (error) {
      issues.push({ id: recordId, code: 'projection_failed', message: error.message });
    }
  });

  const payload = JSON.stringify(items);
  const byKind = countBy(items, (item) => item.kind);
  const byVault = countBy(items, (item) => item.vault_type);
  const byMaturity = countBy(items, (item) => item.maturity || 'unspecified');
  const verification = countBy(items, (item) => item.verification?.status || 'missing');

  return {
    total: records.length,
    projected: items.length,
    issues,
    byKind,
    byVault,
    byMaturity,
    verification,
    payloadBytes: Buffer.byteLength(payload),
    payloadGzipBytes: gzipSync(Buffer.from(payload)).length,
    averageItemBytes: items.length ? Math.round(Buffer.byteLength(payload) / items.length) : 0
  };
}

function countBy(items, pick) {
  return items.reduce((acc, item) => {
    const key = pick(item) || 'unspecified';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

function formatSummary(summary, inputPath) {
  const lines = [];
  lines.push(`Catalog ingestion dry run — ${inputPath}`);
  lines.push(`records ${summary.total} · projected ${summary.projected} · issues ${summary.issues.length}`);
  lines.push(`payload ${summary.payloadBytes} B raw / ${summary.payloadGzipBytes} B gzip (avg ${summary.averageItemBytes} B/item)`);
  lines.push(`by kind: ${formatCounts(summary.byKind)}`);
  lines.push(`by vault: ${formatCounts(summary.byVault)}`);
  lines.push(`by maturity: ${formatCounts(summary.byMaturity)}`);
  lines.push(`verification: ${formatCounts(summary.verification)}`);
  if (summary.issues.length) {
    lines.push('');
    summary.issues.slice(0, 20).forEach((issue) => {
      lines.push(`- ${issue.id} [${issue.code}] ${issue.errors ? issue.errors.slice(0, 3).join('; ') : ''}`.trimEnd());
    });
    if (summary.issues.length > 20) lines.push(`… ${summary.issues.length - 20} more`);
  }
  return lines.join('\n');
}

function formatCounts(counts) {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([key, value]) => `${key} ${value}`)
    .join(', ');
}

function main(argv) {
  const args = argv.slice(2);
  const inputPath = args.find((arg) => !arg.startsWith('--'));
  if (!inputPath) {
    console.error('Usage: node scripts/catalog-ingest.mjs <input.json> [--check] [--json]');
    process.exitCode = 2;
    return;
  }

  const summary = ingestRecords(loadRecords(inputPath));
  if (args.includes('--json')) {
    console.log(JSON.stringify(summary, null, 2));
  } else {
    console.log(formatSummary(summary, inputPath));
  }

  if (args.includes('--check') && summary.issues.length > 0) {
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv);
}
