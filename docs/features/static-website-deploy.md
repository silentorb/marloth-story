# Static website deploy (CI/CD)

Deploy the Astro static site from `dist/web/` to an existing S3 bucket and invalidate CloudFront via GitHub Actions.

## Summary

On pushes to `main` (and manual dispatch), the workflow calls Tome's reusable [`deploy-static-site.yml`](https://github.com/silentorb/tome/blob/main/.github/workflows/deploy-static-site.yml). It runs `scripts/ci-build-static-site.sh`, which builds the site in the **published Tome release image** pinned by this repo's `Dockerfile` (`FROM ghcr.io/silentorb/tome:<x.y>`), offline. Then it syncs the output to S3 with full replacement and invalidates CloudFront. No Tome or Imp source is checked out. S3 and CloudFront are **already provisioned**.

## When to read this

- Changing deploy triggers, path filters, or the build script
- Bumping the Tome pin
- Configuring GitHub variables or AWS IAM for deploy
- Troubleshooting failed deploys or stale CloudFront cache

## Requirements

- **Must** build in the Tome release image pinned by `Dockerfile`, with `--network none`.
- **Must** use the same build script locally and in CI; only the image origin differs (`TOME_IMAGE`).
- **Must** deploy on relevant changes to `main` via path filters (content, `Dockerfile`, build script, workflow).
- **Must** replace bucket contents on each deploy (`aws s3 sync --delete`) and invalidate CloudFront (`/*`).
- **Must** authenticate to AWS via GitHub OIDC (no long-lived access keys).
- **May** support manual `workflow_dispatch`.

## Design rationale

The release image already carries Tome, Imp, baked dependencies and the canvas native libraries, and Tome's own CI validated it (full test suite, offline) before publishing. Building in it keeps the site independent of Tome's source layout. The `Dockerfile` `FROM` line is the standard, Dependabot-readable pin. The image is used directly (`docker run`), not built on; the `Dockerfile` exists for the pin.

A site's content format must match its pinned image. A pin bump can need a content migration in the same PR, so bump PRs aren't always plain merges.

## Behavior / pipeline

1. **Trigger:** push to `main` matching path filters, or `workflow_dispatch`. A Tome release does not redeploy this site; the Dependabot bump PR does, when merged.
2. **Build:** `scripts/ci-build-static-site.sh` reads the image from the `Dockerfile` `FROM` (or `TOME_IMAGE`), then `docker run --network none` as the image's own user, with the repo mounted read-only at `/site` and `dist/`, `data/` writable. It runs the image's `web:build --repo /site`, writing `dist/web/` and the cache `data/tome.sqlite`.
3. **Assume IAM role** via GitHub OIDC, **sync** `dist/web/` to S3 with `--delete`, **invalidate** CloudFront `/*`.

Concurrency group `deploy-static-site` with `cancel-in-progress: true`.

## Inputs / outputs / artifacts

| Input | Source |
| --- | --- |
| Site content | `content/` (git-tracked) |
| Tome release image | `Dockerfile` `FROM ghcr.io/silentorb/tome:<x.y>` |
| Deploy workflow | `silentorb/tome/.github/workflows/deploy-static-site.yml@v<x.y.z>` |

| Output | Destination |
| --- | --- |
| Static HTML | Existing S3 bucket (full replace) |
| CDN cache bust | CloudFront invalidation |

| GitHub configuration | Purpose |
| --- | --- |
| `AWS_ROLE_ARN` (variable) | IAM role for OIDC assume-role |
| `AWS_REGION` (variable) | S3 bucket region |
| `S3_BUCKET` (variable) | Existing bucket name |
| `CLOUDFRONT_DISTRIBUTION_ID` (variable) | Existing distribution ID |

The former `TOME_REF`, `IMP_REF` and `IMP_GRAPH_VIEW_REF` variables are no longer read and can be deleted.

## Quick start

### One-time AWS / GitHub wiring

**Already in place:** S3 bucket and CloudFront distribution.

**Create deploy IAM role** (if not already present):

1. Ensure IAM OIDC provider for `token.actions.githubusercontent.com` exists in the AWS account.
2. Create a role with trust policy scoped to this repo and branch:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::ACCOUNT_ID:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": "repo:silentorb/marloth-story:ref:refs/heads/main"
        }
      }
    }
  ]
}
```

3. Attach a policy granting:

- **S3:** `ListBucket`, `GetBucketLocation` on the bucket; `PutObject`, `DeleteObject`, `GetObject` on `arn:aws:s3:::BUCKET_NAME/*`
- **CloudFront:** `CreateInvalidation` on `arn:aws:cloudfront::ACCOUNT_ID:distribution/DISTRIBUTION_ID`
**Set GitHub repository variables** (Settings → Secrets and variables → Actions): `AWS_ROLE_ARN`, `AWS_REGION`, `S3_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID`.

### First deploy

Actions → **Deploy static site** → **Run workflow**.

## Configuration

| Option | Where | Default |
| --- | --- | --- |
| Tome release | `Dockerfile` `FROM` (Dependabot `docker`) | — |
| Deploy workflow version | `uses: …@v<x.y.z>` (Dependabot `github-actions`) | — |
| Image override | `TOME_IMAGE` | the pin |
| Site base path | `TOME_WEB_BASE` (legacy `MARLOTH_WEB_BASE`) | `/` |

Keep the two pins on the same Tome release.

## Verification

Reproduce CI locally (Docker required):

```bash
bun run web:build        # = bash scripts/ci-build-static-site.sh, pinned published image
```

Against local Tome / Imp working trees, from silentorb-workbench:

```bash
scripts/ci-local.sh marloth-story                # builds + validates the Tome image first
scripts/ci-local.sh marloth-story --no-upstream  # reuse an existing ghcr.io/silentorb/tome:local
```

After deploy: confirm objects in S3 and the CloudFront URL match latest `main`.

## Implementation pointers

| Piece | Path |
| --- | --- |
| Build script (local and CI) | `scripts/ci-build-static-site.sh` (`bun run web:build`) |
| Tome pin | `Dockerfile` |
| Pin updates | `.github/dependabot.yml` |
| Workflow | `.github/workflows/deploy-static-site.yml` → Tome's reusable workflow |
| Image contract | Tome [`container.md`](https://github.com/silentorb/tome/blob/main/docs/features/container.md) § Consuming the image for corpus sites |

## See also

- [`static-website.md`](https://github.com/silentorb/tome/blob/main/docs/features/static-website.md) — Astro build and output layout
