# GitHub Actions settings

What runs automatically in this repository, which settings it relies on, and why. To set up a deployment
for the first time, follow the [install guide](../README.md#deploy-from-github-actions-recommended).

- [What runs](#what-runs)
- [Secrets](#secrets)
- [Actions settings](#actions-settings)
- [Branch rule for main](#branch-rule-for-main)
- [Production environment](#production-environment)
- [Security features](#security-features)
- [Choices in the workflow files](#choices-in-the-workflow-files)

Rows marked **required** are needed for a deployment to work. The rest is hardening. Settings live in
GitHub, not in the code, so a fork doesn't copy them: set them again there.

## What runs

| Workflow | When | What it does |
| --- | --- | --- |
| CI, job *Typecheck, test, build* ([`ci.yml`](../.github/workflows/ci.yml)) | Every pull request, every push to `main`, or by hand | Audits the packages that ship, checks types, runs the tests and does a trial build |
| CI, job *Deploy to Cloudflare* (same file) | On `main` only, after the first job passes | Updates the database and deploys the app |
| CodeQL ([`codeql.yml`](../.github/workflows/codeql.yml)) | Every pull request, every push to `main`, and weekly | Scans the code and the workflows for security mistakes |
| Dependabot ([`dependabot.yml`](../.github/dependabot.yml)) | Weekly | Opens pull requests for new versions of packages and actions |

To deploy again without a code change: **Actions > CI > Run workflow**, on `main`.

## Secrets

**How:** Settings > Secrets and variables > Actions > New repository secret.

| Secret | Why |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` (**required**) | Lets the deploy job publish the Worker and update the database. Give it only the Workers permissions and D1: Edit, on one account, so a leak can't reach the rest of Cloudflare. |
| `CLOUDFLARE_ACCOUNT_ID` (**required**) | Tells the deploy job which account to use. It isn't really secret, but this keeps it out of the code. |
| `ADMIN_TOKEN` (**required**, see below) | The password for `/admin`. The deploy job passes it on to the Worker. |
| `SESSION_SECRET` (**required**, see below) | Signs join proofs and hashes IP addresses. The deploy job passes it on to the Worker. |

The last two may be left out here if you set them on the Worker yourself with `npx wrangler secret put`.
Without either, the app doesn't work.

Use secrets, never *variables*, for these values: variables are readable and show up in logs. GitHub never
shows a secret again after you save it, so to change one you overwrite it and run the workflow again.

## Actions settings

**How:** Settings > Actions > General.

| Setting | Set to | Why |
| --- | --- | --- |
| Actions permissions | Allow the owner's actions and selected others, with only **Allow actions created by GitHub** ticked | The workflows use nothing but GitHub's own actions. An unknown action added by mistake or by an attacker then doesn't run. |
| Require actions to be pinned to a full-length commit SHA | On | A version tag can be moved to malicious code, a commit hash can't. The workflows already do this; the setting keeps it that way. |
| Approval for running fork pull request workflows from contributors | Require approval for all external contributors | The repository is public, so anyone can open a pull request. Nothing from a stranger runs until you have looked at it. |
| Workflow permissions | Read repository contents and packages permissions | A workflow can't change the code unless its file asks for more. Both workflow files also say this themselves. |
| Allow GitHub Actions to create and approve pull requests | Off | No workflow needs it, and automation shouldn't approve its own changes. |

## Branch rule for main

**How:** Settings > Rules > Rulesets, one active ruleset for the default branch with an empty bypass list.

| Rule | Why |
| --- | --- |
| Restrict deletions, block force pushes | The history of what went live can't disappear. |
| Require a pull request before merging, with 0 approvals | Every merge to `main` goes live, so there is no direct push to production. Approvals are 0 because GitHub doesn't let you approve your own pull request, and there is one maintainer. |
| Require status checks to pass: **Typecheck, test, build** | A change that fails the tests can't be merged. |

If you rename that job in `ci.yml`, change the rule too. Otherwise GitHub keeps waiting for a check that no
longer exists.

## Production environment

The deploy job uses an environment called `production`. GitHub creates it on the first deploy. It gives you
the deployment history and a link to the live site.

**How:** Settings > Environments > production > Deployment branches and tags:
**Selected branches and tags**, with only `main` in the list.

**Why:** the workflow already deploys from `main` only, but a branch can contain a changed workflow. This
rule is enforced by GitHub, outside the code. It protects the secrets as well if you store the four secrets in
this environment instead of in the repository; the workflow then works without changes.

## Security features

**How:** Settings > Advanced Security.

| Setting | Set to | Why |
| --- | --- | --- |
| Private vulnerability reporting | On | Someone who finds a hole can report it without making it public. |
| Secret scanning and push protection | On | GitHub refuses a push that contains a known type of key or token. |
| Dependabot alerts | On | Warns when a package in use has a known vulnerability. |
| CodeQL default setup | Off | The repository has its own CodeQL workflow. GitHub doesn't accept its results while default setup is on. |

## Choices in the workflow files

These are in the code, so a fork gets them automatically.

| Choice | Why |
| --- | --- |
| Secrets are given per step, not to the whole job | Installing packages happens without access to any secret. |
| `npm ci --ignore-scripts` | Installs exactly what the lockfile says and doesn't run the packages' own install scripts, a common route for malicious packages. |
| `persist-credentials: false` | The GitHub token doesn't stay behind on the build machine. |
| Migrations run before the deploy | New code never meets an old database. Migrations must therefore also work with the version that is still live. |
| Only one deploy at a time, and a running one is never cancelled | A half-finished deploy could leave the database and the code out of step. |
| The deploy is skipped without Cloudflare secrets | A fork can run the tests without a Cloudflare account. |
| Dependabot waits 7 days before proposing a release | Most hijacked releases are discovered within days. |

The security reasoning as a whole is in [SECURITY.md](../SECURITY.md).
