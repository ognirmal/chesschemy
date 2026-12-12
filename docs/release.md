# Release Guide

This package is prepared for npm publishing under the public package name
`chesschemy`.

## Prerequisites

1. Confirm you are logged in to npm:

   ```sh
   npm whoami
   ```

2. Confirm the package version has not already been published:

   ```sh
   npm view chesschemy version
   ```

3. Confirm the working tree is clean:

   ```sh
   git status --short
   ```

## Verify the Package

Run the full local gate:

```sh
npm run prepublishOnly
```

Inspect the package contents:

```sh
npm run pack:dry-run
```

Run a registry publish simulation:

```sh
npm run publish:dry-run
```

## Documentation Checklist

Before a release that changes behavior or public API, review:

- `README.md` quick start and guide links.
- `docs/public-api.md` for simple API changes.
- `docs/advanced-api.md` for new, renamed, or removed full API exports.
- `docs/getting-started.md` for standard game flow changes.
- `docs/custom-pieces.md` for custom piece behavior changes.
- `docs/abilities.md` for active, passive, triggered, status, or effect behavior changes.
- `docs/security.md` if trust boundaries, validation, or serialization changed.
- `examples/*.ts` to confirm examples use public package exports.
- `CHANGELOG.md` for user-facing release notes.

## Publish

Prefer the Publish workflow on GitHub. It sends prerelease versions such as
`1.0.0-beta.1` to the `beta` tag. When publishing by hand, add `--tag beta` for a
prerelease:

```sh
npm publish
```

After publishing, confirm the registry version:

```sh
npm view chesschemy version
```
