import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const HASH_PATTERN = /^sha256:[a-f0-9]{64}$/;
const SAFE_REFERENCE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@-]{2,511}$/;
const SOURCE_REFERENCE_PATTERN = /^\/[A-Za-z0-9][A-Za-z0-9._/@-]{1,510}$/;
const APPROVAL_FIELDS = Object.freeze([
  'id',
  'source',
  'sourcePath',
  'owner',
  'licenseProofReference',
  'sourceReference',
  'reviewStatus',
  'commercialUseApproved',
  'approvedAt',
  'approvedByReference',
  'contentHash',
  'remoteUrl',
]);

function plainRecord(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function nonEmptyText(value, maximum = 1024) {
  return (
    typeof value === 'string' &&
    value.trim() === value &&
    value.length > 0 &&
    value.length <= maximum
  );
}

function safeRepositoryPath(root, candidate) {
  if (!nonEmptyText(candidate, 512) || path.isAbsolute(candidate)) return null;
  const normalized = candidate.replaceAll('\\', '/');
  if (normalized.startsWith('/') || normalized.split('/').includes('..')) return null;
  const absolute = path.resolve(root, normalized);
  const relative = path.relative(root, absolute);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return absolute;
}

function validInstant(value) {
  if (!nonEmptyText(value, 64)) return false;
  try {
    return new Date(value).toISOString() === value;
  } catch {
    return false;
  }
}

function safeRemoteUrl(value) {
  if (!nonEmptyText(value, 2048)) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !['localhost', '127.0.0.1', '::1'].includes(hostname)
    );
  } catch {
    return false;
  }
}

function hashFile(filename) {
  return `sha256:${createHash('sha256').update(readFileSync(filename)).digest('hex')}`;
}

function issue(index, field, code) {
  return { assetIndex: index, field, code };
}

export function inspectCommercialAssetWorkflow(root) {
  const registryPath = path.join(
    root,
    'apps',
    'wechat-miniapp',
    'config',
    'commercial-asset-approvals.json',
  );
  const productionManifestPath = path.join(
    root,
    'apps',
    'wechat-miniapp',
    'config',
    'production-assets.json',
  );
  const webProductionManifestPath = path.join(
    root,
    'apps',
    'client',
    'config',
    'production-assets.json',
  );
  const issues = [];
  let registry;
  try {
    registry = JSON.parse(readFileSync(registryPath, 'utf8'));
  } catch {
    registry = null;
    issues.push(issue(-1, 'registry', 'REGISTRY_UNREADABLE'));
  }
  if (!plainRecord(registry) || registry.schemaVersion !== 1 || !Array.isArray(registry.assets)) {
    issues.push(issue(-1, 'registry', 'REGISTRY_SHAPE_INVALID'));
  }
  const records = Array.isArray(registry?.assets) ? registry.assets : [];
  const seenIds = new Set();
  const seenSources = new Set();
  const eligible = [];
  let revokedCount = 0;
  let pendingCount = 0;

  records.forEach((record, index) => {
    if (!plainRecord(record)) {
      issues.push(issue(index, 'record', 'RECORD_INVALID'));
      return;
    }
    const unknownFields = Object.keys(record).filter((field) => !APPROVAL_FIELDS.includes(field));
    if (unknownFields.length) issues.push(issue(index, unknownFields.join(','), 'UNKNOWN_FIELD'));
    const missingFields = APPROVAL_FIELDS.filter((field) => !(field in record));
    if (missingFields.length) issues.push(issue(index, missingFields.join(','), 'MISSING_FIELD'));

    if (!nonEmptyText(record.id, 128) || !SAFE_REFERENCE_PATTERN.test(record.id)) {
      issues.push(issue(index, 'id', 'INVALID_REFERENCE'));
    } else if (seenIds.has(record.id)) {
      issues.push(issue(index, 'id', 'DUPLICATE_ID'));
    } else {
      seenIds.add(record.id);
    }
    for (const field of ['source', 'owner', 'licenseProofReference']) {
      if (!nonEmptyText(record[field]) || !SAFE_REFERENCE_PATTERN.test(record[field])) {
        issues.push(issue(index, field, 'INVALID_REFERENCE'));
      }
    }
    if (
      !nonEmptyText(record.sourceReference) ||
      !SOURCE_REFERENCE_PATTERN.test(record.sourceReference)
    ) {
      issues.push(issue(index, 'sourceReference', 'INVALID_REFERENCE'));
    }
    if (nonEmptyText(record.sourceReference)) {
      if (seenSources.has(record.sourceReference)) {
        issues.push(issue(index, 'sourceReference', 'DUPLICATE_SOURCE_REFERENCE'));
      } else {
        seenSources.add(record.sourceReference);
      }
    }
    if (!['pending', 'approved', 'revoked'].includes(record.reviewStatus)) {
      issues.push(issue(index, 'reviewStatus', 'INVALID_REVIEW_STATUS'));
    }
    if (typeof record.commercialUseApproved !== 'boolean') {
      issues.push(issue(index, 'commercialUseApproved', 'INVALID_BOOLEAN'));
    }
    if (!HASH_PATTERN.test(record.contentHash ?? '')) {
      issues.push(issue(index, 'contentHash', 'INVALID_CONTENT_HASH'));
    }
    const absoluteSource = safeRepositoryPath(root, record.sourcePath);
    if (!absoluteSource || !existsSync(absoluteSource)) {
      issues.push(issue(index, 'sourcePath', 'SOURCE_FILE_MISSING'));
    }
    const actualHash =
      absoluteSource && existsSync(absoluteSource) ? hashFile(absoluteSource) : null;
    const hashMatches = actualHash !== null && actualHash === record.contentHash;
    if (actualHash !== null && !hashMatches) {
      issues.push(issue(index, 'contentHash', 'SOURCE_HASH_CHANGED'));
    }

    if (record.reviewStatus === 'pending') {
      pendingCount += 1;
      if (
        record.commercialUseApproved !== false ||
        record.approvedAt !== null ||
        record.approvedByReference !== null ||
        record.remoteUrl !== null
      ) {
        issues.push(issue(index, 'reviewStatus', 'PENDING_APPROVAL_MUST_BE_INACTIVE'));
      }
      return;
    }

    if (record.reviewStatus === 'revoked') {
      revokedCount += 1;
      return;
    }

    const approvalComplete =
      record.commercialUseApproved === true &&
      validInstant(record.approvedAt) &&
      nonEmptyText(record.approvedByReference) &&
      SAFE_REFERENCE_PATTERN.test(record.approvedByReference) &&
      safeRemoteUrl(record.remoteUrl) &&
      hashMatches;
    if (!approvalComplete) {
      issues.push(issue(index, 'approval', 'APPROVED_METADATA_INCOMPLETE_OR_STALE'));
      return;
    }
    eligible.push({
      approvalId: record.id,
      sourceReference: record.sourceReference,
      remoteUrl: record.remoteUrl,
      reviewStatus: 'approved',
      commercialUseApproved: true,
      approvedAt: record.approvedAt,
      approvedByReference: record.approvedByReference,
      owner: record.owner,
      licenseProofReference: record.licenseProofReference,
      contentHash: record.contentHash,
    });
  });

  eligible.sort((left, right) => left.sourceReference.localeCompare(right.sourceReference, 'en'));
  const expectedManifest = `${JSON.stringify(eligible, null, 2)}\n`;
  const manifestStates = [
    ['miniappProductionManifest', productionManifestPath],
    ['webProductionManifest', webProductionManifestPath],
  ].map(([field, filename]) => {
    let currentManifest = null;
    try {
      currentManifest = readFileSync(filename, 'utf8').replaceAll('\r\n', '\n');
    } catch {
      issues.push(issue(-1, field, 'PRODUCTION_MANIFEST_UNREADABLE'));
    }
    const current = currentManifest === expectedManifest;
    if (!current) issues.push(issue(-1, field, 'PRODUCTION_MANIFEST_OUT_OF_DATE'));
    return current;
  });
  const manifestCurrent = manifestStates.every(Boolean);

  return {
    registryPath,
    productionManifestPath,
    webProductionManifestPath,
    productionManifestPaths: [productionManifestPath, webProductionManifestPath],
    expectedManifest,
    status: {
      ready: issues.length === 0,
      registeredAssetCount: records.length,
      approvedProductionAssetCount: eligible.length,
      unapprovedProductionAssetCount: records.length - eligible.length,
      pendingAssetCount: pendingCount,
      revokedAssetCount: revokedCount,
      manifestCurrent,
      issues,
    },
  };
}
