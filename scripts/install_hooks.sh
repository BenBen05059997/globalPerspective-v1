#!/usr/bin/env bash
# Install local git hooks. Run once per clone: bash scripts/install_hooks.sh
set -e
cd "$(git rev-parse --show-toplevel)"
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit .githooks/pre-push scripts/hooks/docs-reminder.sh
echo "Installed:"
echo "  - pre-commit: blocks docs/config.js; runs offline style ratchets on frontend commits and check_docs/check_links/check-shared-sync on backend/doc commits"
echo "  - pre-push:   npm run verify for frontend changes except README.md files"
echo "Bypass once with --no-verify."
