// @vitest-environment node
/**
 * Contract test for .github/workflows/release.yml (and the release dry-run
 * job in ci.yml).
 *
 * The release workflow is the only thing allowed to publish GitHub releases
 * (never `gh release create` by hand), so its security-relevant shape is
 * pinned here with plain string/regex checks (no YAML library): trigger,
 * least-privilege checkout, job-level write scopes only on publish, SHA-pinned
 * actions, the gate running BEFORE publishing (full audit on high, lint, tsc,
 * unit tests, build, E2E, tag == package.json), the assets (dist tarball +
 * CycloneDX SBOM + SHA256SUMS), the no-.env / no-source-map assertions,
 * attestation, --verify-tag, the "vX.Y.Z — summary" title style, CHANGELOG
 * notes, and that ci.yml dry-runs the same asset steps on every PR.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const release = readFileSync(
  path.resolve(import.meta.dirname, "..", ".github", "workflows", "release.yml"),
  "utf8",
);
const ci = readFileSync(
  path.resolve(import.meta.dirname, "..", ".github", "workflows", "ci.yml"),
  "utf8",
);

describe("release workflow contract", () => {
  it("triggers only on v* tags", () => {
    expect(release).toMatch(/on:\s*\n\s*push:\s*\n\s*tags:\s*\["v\*"\]/);
  });

  it("keeps workflow-level permissions read-only and grants write scopes only at job level", () => {
    expect(release).toMatch(/^permissions:\s*\n\s*contents: read\s*$/m);
    const job = release.split("  release:")[1];
    expect(job).toMatch(
      /permissions:\s*\n\s*contents: write\s*\n\s*id-token: write\s*\n\s*attestations: write/,
    );
  });

  it("pins every action to a full SHA and does not persist credentials", () => {
    const uses = [...release.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref, `action ${ref} must be SHA-pinned`).toMatch(/@[0-9a-f]{40}/);
    }
    expect(release).toContain("persist-credentials: false");
  });

  it("runs the full audit gate on high before building or publishing", () => {
    expect(release).toContain("npm audit --audit-level=high");
    expect(release).not.toMatch(/npm audit[^\n]*--omit=dev/);
    const publishAt = release.indexOf('gh release create "$RELEASE_TAG"');
    expect(publishAt).toBeGreaterThan(0);
    expect(release.indexOf("npm audit")).toBeLessThan(release.indexOf("npm run build"));
    expect(release.indexOf("npm audit")).toBeLessThan(publishAt);
  });

  it("gates on lint, types, unit tests, build and the E2E suite before publishing", () => {
    const publishAt = release.indexOf('gh release create "$RELEASE_TAG"');
    for (const step of [
      "npm run lint",
      "npm run check",
      "npm test",
      "npm run build",
      "npm run test:e2e",
    ]) {
      expect(release).toContain(step);
      expect(release.indexOf(step)).toBeLessThan(publishAt);
    }
  });

  it("asserts package.json version equals the tag", () => {
    expect(release).toMatch(/version="\$\{RELEASE_TAG#v\}"/);
    expect(release).toMatch(/package\.json"\)\.version !== process\.argv\[1\]/);
  });

  it("builds the dist tarball, a CycloneDX SBOM and SHA256SUMS, and verifies the checksums", () => {
    expect(release).toContain('tar -czf "release/tabletamer-${RELEASE_TAG}.tar.gz" dist');
    expect(release).toContain("--sbom-format=cyclonedx");
    expect(release).toContain('sha256sum "tabletamer-${RELEASE_TAG}.tar.gz"');
    expect(release).toContain("sha256sum -c SHA256SUMS");
  });

  it("asserts the tarball contains no .env files and no source maps", () => {
    expect(release).toMatch(/tar -tzf[\s\S]*grep -E '\(\^\|\/\)\\\.env'/);
    expect(release).toMatch(/tar -tzf[\s\S]*grep -E '\\\.map\$'/);
  });

  it("attests the assets and publishes with --verify-tag, the vX.Y.Z — summary title, CHANGELOG notes", () => {
    expect(release).toContain("actions/attest@");
    expect(release).toContain("gh release create");
    expect(release).toContain("--verify-tag");
    expect(release).toContain('--title "${RELEASE_TAG} — ${RELEASE_SUMMARY}"');
    // The summary must really reach the publish step (a GITHUB_ENV name that
    // differs from the one read leaves the title as "vX.Y.Z — ").
    expect(release).toContain('echo "RELEASE_SUMMARY=${summary}" >> "$GITHUB_ENV"');
    expect(release.indexOf("RELEASE_SUMMARY=")).toBeLessThan(release.indexOf("npm run build"));
    expect(release).toContain("--notes-file release-notes.md");
    expect(release).toMatch(/awk[\s\S]*heading="## \[\$version\]"[\s\S]*CHANGELOG\.md/);
  });

  it("installs without lifecycle scripts in the job that holds write scopes", () => {
    expect(release).toContain("npm ci --no-audit --no-fund --ignore-scripts");
    expect(release).not.toMatch(/run: npm ci\s*$/m);
  });

  it("has a short title summary for the current package.json version", () => {
    const changelog = readFileSync(path.resolve(import.meta.dirname, "..", "CHANGELOG.md"), "utf8");
    const { version } = JSON.parse(
      readFileSync(path.resolve(import.meta.dirname, "..", "package.json"), "utf8"),
    ) as { version: string };
    const lines = changelog.split("\n");
    const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
    expect(start, `CHANGELOG has no ## [${version}] section`).toBeGreaterThanOrEqual(0);
    const first = lines.slice(start + 1).find((l) => l.trim() !== "") ?? "";
    expect(first.startsWith("## ")).toBe(false);
    expect(first.replace(/\.$/, "").length).toBeGreaterThan(0);
    expect(first.replace(/\.$/, "").length).toBeLessThanOrEqual(72);
  });

  it("never widens the gate to ignore failures", () => {
    expect(release).not.toMatch(/npm (audit|test)[^\n]*--force/);
    expect(release).not.toContain("continue-on-error: true");
  });
});

describe("ci.yml contract", () => {
  it("fails the security job on high over the full dependency graph", () => {
    const start = ci.indexOf("  security:");
    const end = ci.indexOf("  release-dry-run:");
    expect(start).toBeGreaterThanOrEqual(0);
    const securityJob = ci.slice(start, end === -1 ? undefined : end);
    expect(securityJob).toContain("npm audit --audit-level=high");
    expect(securityJob).not.toMatch(/--omit=dev/);
    expect(securityJob).not.toContain("continue-on-error: true");
  });

  it("dry-runs the release asset steps on every PR (no upload, no write scopes)", () => {
    expect(ci).toContain("release-dry-run:");
    const dryRun = ci.split("  release-dry-run:")[1];
    expect(dryRun).toContain('tar -czf "release/tabletamer-${RELEASE_TAG}.tar.gz" dist');
    expect(dryRun).toContain("--sbom-format=cyclonedx");
    expect(dryRun).toContain("sha256sum -c SHA256SUMS");
    expect(dryRun).toContain("Release notes and title from CHANGELOG");
    expect(dryRun).not.toContain("gh release create");
    expect(dryRun).not.toMatch(/contents: write/);
  });

  it("pins every action in ci.yml to a full SHA without persisting credentials", () => {
    const uses = [...ci.matchAll(/uses: (\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref, `action ${ref} must be SHA-pinned`).toMatch(/@[0-9a-f]{40}/);
    }
    expect(ci).toContain("persist-credentials: false");
  });
});
