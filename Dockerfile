# The Tome release this site builds with. scripts/ci-build-static-site.sh runs
# web:build in this image; Dependabot bumps the tag. A bump can need a content
# migration in the same change (content format must match the image).
FROM ghcr.io/silentorb/tome:0.12
