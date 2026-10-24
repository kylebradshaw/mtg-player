# mtgPlayer error codes

Generated from `src/errors/registry.ts` by `pnpm docs:errors`. Do not edit by hand.

The `error` event carries `code` from this list, with its `name`, `action` and `message`.

| Code | Name | Domain | Action |
| --- | --- | --- | --- |
| [10002](10002.md) | `SETUP_SOURCE_MISSING` | Setup | `none` |
| [20000](20000.md) | `NETWORK_MANIFEST_BAD_STATUS` | Network | `none` |
| [20001](20001.md) | `NETWORK_MANIFEST_UNREACHABLE` | Network | `reload` |
| [20002](20002.md) | `NETWORK_MANIFEST_TIMEOUT` | Network | `reload` |
| [20403](20403.md) | `NETWORK_MANIFEST_FORBIDDEN` | Network | `none` |
| [20404](20404.md) | `NETWORK_MANIFEST_NOT_FOUND` | Network | `reinit` |
| [21001](21001.md) | `NETWORK_SEGMENT_RETRIES_EXHAUSTED` | Network | `reload` |
| [30001](30001.md) | `MEDIA_DECODE_FAILED` | Media | `reinit` |
| [30002](30002.md) | `MEDIA_SOURCE_NOT_SUPPORTED` | Media | `none` |
| [90001](90001.md) | `INTERNAL_UNKNOWN` | Internal | `none` |
