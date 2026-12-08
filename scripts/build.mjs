#!/usr/bin/env node
/**
 * Validates and verifies the ready-to-load `dist/` bundle for LearnHarness.
 * This plugin has zero runtime dependencies, so `dist/` is shipped directly.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(root, 'dist');
const manifestPath = path.join(distDir, 'manifest.json');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

if (!fs.existsSync(manifestPath)) {
  throw new Error('Missing dist/manifest.json');
}
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

if (manifest.version !== pkg.version) {
  throw new Error(`Version mismatch: package.json (${pkg.version}) !== dist/manifest.json (${manifest.version})`);
}
if (fs.existsSync(path.join(distDir, 'data'))) {
  throw new Error('dist/data must not exist in distributable output');
}
if (fs.existsSync(path.join(distDir, 'backend.cjs'))) {
  throw new Error('Retired dist/backend.cjs must not exist');
}

const requiredFiles = [
  'manifest.json',
  manifest.main,
  manifest.backend,
  manifest.styles,
  'graph-mastery.cjs',
  'assets/graph-view.js',
];

for (const rel of requiredFiles) {
  const full = path.join(distDir, rel);
  if (!fs.existsSync(full) || !fs.statSync(full).isFile()) {
    throw new Error(`Missing required dist file: dist/${rel}`);
  }
}

const jsFiles = [
  manifest.main,
  manifest.backend,
  'graph-mastery.cjs',
  'assets/graph-view.js',
];
for (const rel of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(distDir, rel)], { stdio: 'inherit' });
}

console.log(`Build OK: dist/ is ready for LearnHarness (${manifest.id}@${manifest.version}, ${requiredFiles.length} verified files).`);
