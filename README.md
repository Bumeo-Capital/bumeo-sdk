# @bumeo/sdk

TypeScript SDK for the Bumeo products. It runs in browsers and in Node 20 or newer, and has no runtime dependencies. The first version covers Juris staking on staking-v2: contract state, typed reads, the staker list and ready-to-send messages. Signing and sending stay in the app.

```sh
npm install @bumeo/sdk@next
```

Install `@next` until 0.0.1 is released. See [docs/api.md](docs/api.md).

## Development

```sh
npm ci
npm test                 # unit tests, no network
npm run generate:check   # generated types match schema/
npm run test:browser     # packed package through Vite and webpack in Chromium, -- --public for the public nodes
npm run test:live        # columbus-5 before the cutover, needs network
npm run test:localnet    # needs a Juris localnet, see test/localnet/staking.test.ts
```

`schema/` holds the parts of the staking-v2 schema that the SDK uses. Refresh it from a handoff bundle with `node scripts/refresh-schema.mjs <dir>`, then run `npm run generate`.

## Release

Once, before the first tag: publish the first prerelease by hand (`npm publish --tag next --access public`), because npm configures a trusted publisher on an existing package. Then set the trusted publisher to `release.yml` with the environment `npm`, give that environment required reviewers, and protect `v*` tags. npm points `latest` at the first version until 0.0.1, so install `@next` until then.

1. Set the version, for example `0.0.1-next.1`, and commit it on `main`.
2. Push the tag `v<version>`. Prereleases are published as `next`.
3. A version without a prerelease suffix is refused until `schema/source.json` names the wasm checksum of the final bundle. Run `npm run test:localnet` with that wasm first and record the run in the release notes.
