import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { execFileSync } from 'child_process';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { conventionalMessagesWithCommitsToChangesets } from './index.js';

const originalCwd = process.cwd();
let tmpRoot: string;
let repoDir: string;
let uiKitCommit: string;
let regexMetaCommit: string;
let quotedPathCommit: string;

const git = (args: string[], cwd = repoDir) => execFileSync('git', args, { cwd, stdio: 'pipe' }).toString().trim();

beforeAll(() => {
  tmpRoot = realpathSync(mkdtempSync(join(tmpdir(), 'changeset-cc-prefix-')));
  const originDir = join(tmpRoot, 'origin.git');
  repoDir = join(tmpRoot, 'repo');

  git(['init', '--bare', originDir], tmpRoot);
  git(['clone', originDir, repoDir], tmpRoot);
  git(['config', 'user.email', 'test@example.com']);
  git(['config', 'user.name', 'Test']);
  git(['config', 'core.quotePath', 'true']);
  git(['checkout', '-b', 'main']);

  mkdirSync(join(repoDir, '.changeset'), { recursive: true });
  mkdirSync(join(repoDir, 'packages/ui'), { recursive: true });
  mkdirSync(join(repoDir, 'packages/ui-kit'), { recursive: true });
  mkdirSync(join(repoDir, 'packages/v1.0'), { recursive: true });
  mkdirSync(join(repoDir, 'packages/v1x0'), { recursive: true });
  writeFileSync(join(repoDir, 'package.json'), '{"private":true}\n');
  writeFileSync(join(repoDir, 'pnpm-workspace.yaml'), 'packages:\n  - "packages/*"\n');
  writeFileSync(join(repoDir, '.changeset/config.json'), '{"baseBranch":"main"}\n');
  writeFileSync(join(repoDir, 'packages/ui/package.json'), '{"name":"@demo/ui","version":"1.0.0"}\n');
  writeFileSync(join(repoDir, 'packages/ui-kit/package.json'), '{"name":"@demo/ui-kit","version":"1.0.0"}\n');
  writeFileSync(join(repoDir, 'packages/v1.0/package.json'), '{"name":"@demo/v1-dot-0","version":"1.0.0"}\n');
  writeFileSync(join(repoDir, 'packages/v1x0/package.json'), '{"name":"@demo/v1x0","version":"1.0.0"}\n');
  git(['add', '.']);
  git(['commit', '-m', 'chore: init']);
  git(['push', '-u', 'origin', 'main']);

  git(['checkout', '-b', 'feat/ui-kit']);
  writeFileSync(join(repoDir, 'packages/ui-kit/index.js'), 'export const x = 1;\n');
  git(['add', 'packages/ui-kit/index.js']);
  git(['commit', '-m', 'fix(ui-kit): handle empty list']);
  uiKitCommit = git(['rev-parse', 'HEAD']);

  writeFileSync(join(repoDir, 'packages/v1x0/index.js'), 'export const y = 2;\n');
  git(['add', 'packages/v1x0/index.js']);
  git(['commit', '-m', 'fix(v1x0): handle empty list']);
  regexMetaCommit = git(['rev-parse', 'HEAD']);

  const quotedFile = 'packages/ui-kit/中文名.js';
  writeFileSync(join(repoDir, quotedFile), 'export const z = 3;\n');
  git(['add', quotedFile]);
  git(['commit', '-m', 'fix(ui-kit): support quoted paths']);
  quotedPathCommit = git(['rev-parse', 'HEAD']);

  process.chdir(repoDir);
});

afterAll(() => {
  process.chdir(originalCwd);
  rmSync(tmpRoot, { recursive: true, force: true });
});

const packages = () => [
  { dir: join(repoDir, 'packages/ui'), packageJson: { name: '@demo/ui' } },
  { dir: join(repoDir, 'packages/ui-kit'), packageJson: { name: '@demo/ui-kit' } },
  { dir: join(repoDir, 'packages/v1.0'), packageJson: { name: '@demo/v1-dot-0' } },
  { dir: join(repoDir, 'packages/v1x0'), packageJson: { name: '@demo/v1x0' } },
];

describe('conventional-messages-with-commits-to-changesets package matching', () => {
  it('does not include a package whose directory is only a path prefix of the changed directory', () => {
    const result = conventionalMessagesWithCommitsToChangesets(
      [{ changelogMessage: 'fix(ui-kit): handle empty list', commitHashes: [uiKitCommit] }],
      { packages: packages() },
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.releases).toEqual([{ name: '@demo/ui-kit', type: 'patch' }]);
  });

  it('treats regex metacharacters in package directories literally', () => {
    const result = conventionalMessagesWithCommitsToChangesets(
      [{ changelogMessage: 'fix(v1x0): handle empty list', commitHashes: [regexMetaCommit] }],
      { packages: packages() },
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.releases).toEqual([{ name: '@demo/v1x0', type: 'patch' }]);
  });

  it('handles Git-quoted filenames (core.quotePath) before checking path boundaries', () => {
    const result = conventionalMessagesWithCommitsToChangesets(
      [{ changelogMessage: 'fix(ui-kit): support quoted paths', commitHashes: [quotedPathCommit] }],
      { packages: packages() },
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.releases).toEqual([{ name: '@demo/ui-kit', type: 'patch' }]);
  });
});
