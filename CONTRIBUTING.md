# Contributing

Bug reports, independent reproductions and model-error reports are welcome. For now, open an issue with a synthetic example before proposing code. Maintainers review changes and publish releases manually. Do not send third-party code or training data without the right to share them. Preserve authorship and credit for any accepted contribution. Follow the [community guidelines](CODE_OF_CONDUCT.md). Report private issues through [Security](SECURITY.md#reporting).

## Development checks

Use Node.js 22 or newer and a clean private workspace. Run `npm test` and `python3 -B -m unittest discover -s tests -p 'test_*.py'` before submitting a change. The scoring and replay checks use the Python standard library. The integration test binds an ephemeral loopback port. In a restricted sandbox it can skip on EPERM. Verify it on a machine with local networking enabled.

The CPU code lives in `engine/`. The web worker emits real optimization events to `lab.mjs`. The loopback service and UI use `server.mjs` and `public/`. Python and MLX are optional. Keep the default CPU path dependency-free.

Use synthetic test inputs. For algorithm changes, report changes in coverage, incorrectly accepted unrelated messages and wrong routes alongside accuracy. Avoid tuning on the test split. For UI changes, check narrow screens, keyboard navigation, reduced motion and offline model export.

Add release files explicitly to `scripts/package.mjs`. Review the output of `npm run pack:source` and test a fresh extraction. Do not commit local runtime files, private logs, model weights, exported reports or access credentials. Include source and license details for new data and assets. Contributions to the original code are under the MIT license.

Test the optional request package separately with `npm ci --prefix pass --ignore-scripts --no-audit --no-fund` followed by `npm test --prefix pass`. The tests use local fixtures. Never connect a real wallet or supply live keys in CI. Run the [release checks](docs/releases.md) on a clean copy. Public checks use read-only permissions and have no release credentials.
