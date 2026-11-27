# Historical documentation

Current product scope, release gates and verification limits are maintained in [deployment acceptance](../DEPLOYMENT_ACCEPTANCE.md). The current product targets Indian schools and preschools, INR and Asia/Kolkata. Older Kenya, CBC, Swahili and M-Pesa designs describe a previous scope; their presence does not verify a supported deployment or board certification.

Historical documents remain at their existing paths to preserve links. Their notices take precedence over completion percentages, production-ready badges, test totals and deployment instructions in their original bodies. This includes root completion/status/scorecard reports, the parent-engagement overview and setup guides, and older accessibility/security audits. The [previous README](README_BEFORE_20261127.md) is retained here without rewriting its claims as current facts.

The root `test-results/.last-run.json` is the preserved historical failure artifact. Current Playwright checks use `tests/e2e/current` and write to `test-results/current`; neither a newer pass nor test discovery erases the historical failures. Only a completed run establishes a result for its tested revision and environment. See [the current browser instructions](../../tests/e2e/README.md).
