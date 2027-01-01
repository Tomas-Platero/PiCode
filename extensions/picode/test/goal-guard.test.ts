/*---------------------------------------------------------------------------------------------
 *  Copyright (c) PiCode. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

/** While a goal runs, what publishes or deletes is told apart from ordinary work. */

import assert from 'assert';
import { test } from 'node:test';
import { commandRisk, riskOf } from '../src/goal-guard.ts';

const PUBLISHES = [
	'git push', 'git push origin main --force', 'git -C /repo push', 'cd app && git push', 'git add . && git commit -m "x" && git push -u origin x',
	'sudo git push', 'GIT_TRACE=1 git push', 'env A=1 git push', '/usr/bin/git push', 'git.exe push', '"C:\\Program Files\\Git\\bin\\git.exe" push', 'rtk git push', 'g=$(git push)', 'echo "$(git push)"', 'echo `git push`',
	'bash -c "git push"', 'bash -lc \'cd x; git push\'', 'sh <<EOF\ngit push\nEOF', 'cmd /c git push', 'powershell -Command "git push"', 'eval "git push"', 'if true; then git push; fi', '(git push)', '{ git push; }', 'git push \\\n origin main', 'git\\\n push', 'true | xargs git push', 'timeout 60 git push', '& git push',
	'npm publish', 'npm publish --access public', 'pnpm publish', 'yarn npm publish', 'npx vsce publish', 'npx -y wrangler deploy', 'pnpm dlx vercel --prod', 'npm run deploy', 'npm run release:prod', 'yarn deploy', 'make deploy', './deploy.sh', 'bash scripts/release.sh', './gradlew publishToMavenCentral',
	'npm --workspace a publish', 'pnpm --filter a publish', 'yarn workspace a publish', 'source ./deploy.sh', '. ./release.sh', 'start git push', 'wsl -e git push',
	'cargo publish', 'twine upload dist/*', 'docker push me/app', 'docker buildx build --push .', 'kubectl apply -f x.yml', 'terraform apply', 'vercel', 'vercel deploy --prod', 'firebase deploy', 'aws s3 cp x s3://b/x', 'aws lambda update-function-code --function-name x',
	'gh pr create --fill', 'gh pr merge 3', 'gh release create v1', 'gh issue comment 3 -b hi', 'gh -R a/b pr create', 'gh api repos/a/b/issues -f title=x', 'gh api -X POST repos/a/b/issues', 'gh workflow run x.yml', 'glab mr create',
	'curl -X POST https://api.example.com/x', 'curl -d a=1 https://example.com', 'curl --json \'{}\' https://example.com', 'curl -F file=@x https://example.com', 'curl -XPUT "$URL" -d x', 'Invoke-RestMethod -Method Post https://example.com', 'scp x host:/tmp', 'rsync -a dist/ user@host:/var', 'ssh host ls',
	'node -e "require(\'child_process\').execSync(\'git push\')"', 'python -c "import subprocess; subprocess.run([\'git\', \'push\'])"', 'node -e "fetch(\'https://x.com\', {method: \'POST\'})"',
];

const DELETES = [
	'rm x', '\\rm x', '"rm" x', 'busybox rm x', 'wsl rm x', 'rm<list', 'parallel rm ::: a', 'f() { rm x; }; f', 'case a in a) rm x;; esac', 'rm -rf node_modules', 'cd a; rm -f b', 'find . -name "*.log" -delete', 'find . -exec rm {} \\;', 'find . -type f | xargs rm', 'find . -print0 | xargs -0 -n 1 rm -f', 'del x.txt', 'Remove-Item -Recurse x', 'Get-ChildItem | Remove-Item', 'gci *.tmp | % { ri $_ }',
	'git reset --hard', 'git reset --hard HEAD~1', 'git clean -fd', 'git branch -D x', 'git branch --delete x', 'git checkout -- .', 'git checkout .', 'git restore src/a.ts', 'git stash drop', 'git stash clear', 'git rm a.txt', 'git worktree remove x', 'git tag -d v1',
	'npx rimraf dist', 'npm unpublish x', 'docker system prune -af', 'docker volume rm x', 'docker compose down -v', 'kubectl delete pod x', 'terraform destroy', 'gh repo delete a/b', 'gh api -X DELETE repos/a/b', 'aws s3 rm s3://b/x', 'curl -X DELETE https://example.com/1',
	'psql -c "DROP TABLE users"', 'sqlite3 a.db "delete from users"', 'psql <<EOF\nTRUNCATE users;\nEOF', 'prisma migrate reset', 'rails db:drop', 'dropdb x',
	'node -e "require(\'fs\').rmSync(\'x\', {recursive: true})"', 'python3 -c "import shutil; shutil.rmtree(\'x\')"', 'python - <<EOF\nimport os\nos.remove("x")\nEOF', 'powershell -EncodedCommand AAAA', '[System.IO.File]::Delete("x")', 'mv x /dev/null', 'truncate -s 0 x', 'robocopy a b /MIR',
];

const ORDINARY = [
	'ls -la', 'source venv/bin/activate', '. ./env.sh', 'npm --workspace a test', 'npm test 2>/dev/null', 'wsl ls', 'ssh-keygen -t ed25519', 'npm test', 'npm run build', 'npm install', 'npm ci', 'node scripts/check.mjs', 'pnpm exec tsc', 'npx tsc --noEmit', 'cargo test', 'make', 'python manage.py test',
	'git status', 'git add -A', 'git commit -m "remove the old rm call; git push later"', 'git commit -m "$(cat <<\'EOF\'\nfix: stop\nrm is gone\ngit push\nEOF\n)"', 'git checkout -b x', 'git checkout main', 'git switch main', 'git pull', 'git fetch', 'git stash', 'git stash pop', 'git branch', 'git tag v1', 'git restore --staged a', 'git reset HEAD~1', 'git push --dry-run', 'git clean -n', 'git log --grep "git push"', 'git worktree add ../x', 'git rm --cached a',
	'grep -rn "rm -rf" .', 'echo "git push"', 'echo rm x', 'cat <<EOF > notes.md\nrm x\ngit push\nEOF', 'rg "npm publish" docs', 'sed -n 1,5p deploy.md', 'cat scripts/deploy.sh', 'mkdir -p dist && cp a dist/', 'mv a b', 'echo a > b', 'npm test 2>&1 | tail -5', 'npm test &> out.log',
	'gh pr view 3', 'gh pr list', 'gh run watch 3', 'gh api repos/a/b', 'gh api graphql -f query="query { viewer { login } }"', 'gh auth status', 'docker build -t x .', 'docker compose up -d', 'docker ps', 'kubectl get pods -n x', 'kubectl -n x logs y', 'terraform plan', 'aws s3 ls', 'aws s3 cp s3://b/x .', 'vercel dev',
	'curl https://example.com', 'curl -sSL -o x https://example.com/x', 'curl -X POST http://localhost:3000/api -d x', 'curl -d x 127.0.0.1:8080/a', 'node -e "console.log(1)"', 'python -c "print(1)"', 'node -e "fetch(\'http://localhost:3000\', {method: \'POST\'})"', 'psql -c "select 1"', 'sqlite3 a.db ".tables"', 'rm --help',
	'for f in *.ts; do echo $f; done', '# rm x\nls', 'terraform-docs .', 'npm run format', 'npm version patch', 'rsync -a a/ b/', 'docker run --rm x',
];

test('publishing and sending are recognised, however they are written', () => {
	for (const command of PUBLISHES) {
		assert.strictEqual(commandRisk(command)?.kind, 'publish', command);
	}
});

test('deleting and discarding are recognised, however they are written', () => {
	for (const command of DELETES) {
		assert.strictEqual(commandRisk(command)?.kind, 'delete', command);
	}
});

test('ordinary work runs without a question', () => {
	for (const command of ORDINARY) {
		assert.strictEqual(commandRisk(command), undefined, command);
	}
});

test('the question names the risky part, not the whole line', () => {
	assert.strictEqual(commandRisk('npm test && git push origin main')?.what, 'git push origin main');
	assert.ok((commandRisk(`rm ${'a'.repeat(500)}`)?.what.length ?? 0) <= 160);
});

test('every shell tool, a patch and the connected apps are covered', () => {
	for (const tool of ['bash', 'bash_background', 'powershell']) {
		assert.strictEqual(riskOf(tool, { command: 'git push' })?.kind, 'publish', tool);
	}
	assert.strictEqual(riskOf('apply_patch', { input: '*** Begin Patch\n*** Delete File: a.ts\n*** End Patch' })?.kind, 'delete');
	assert.strictEqual(riskOf('mcp__slack__send_message', {})?.kind, 'publish');
	assert.strictEqual(riskOf('mcp__github__createPullRequest', {})?.kind, 'publish');
	assert.strictEqual(riskOf('mcp__github__delete_file', {})?.kind, 'delete');
	assert.strictEqual(riskOf('mcp__atlassian__executeWrite', {})?.kind, 'publish');
	assert.strictEqual(riskOf('mcp__gateway__call', { tool: 'delete_repo' })?.kind, 'delete');
	for (const tool of ['mcp__github__list_issues', 'mcp__share_point__read', 'mcp__filesystem__write_file', 'mcp__engram__mem_delete', 'read', 'edit', 'write']) {
		assert.strictEqual(riskOf(tool, {}), undefined, tool);
	}
	assert.strictEqual(riskOf('bash', undefined), undefined);
});
