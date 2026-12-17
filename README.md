> **Unofficial fork:** Lynxus Pro is based on the open-source [T3 Code](https://github.com/pingdotgg/t3code) project. It is not affiliated with or endorsed by T3 Tools, Inc. This fork disables product analytics, analytics identity lookup, built-in relay trace export, and official desktop updates. See [privacy behavior](docs/user/telemetry.md).

# 灵枢 Pro / Lynxus Pro

Lynxus Pro is a coding-agent interface for desktop and mobile. It is developed from the T3 Code source under the MIT license, with its own name and visual identity.

This repository provides the source. See [build from source](./docs/user/install.md#build-from-source). The desktop app includes the `lp` command.

Fresh installations use `~/.lynxus-pro`. If it does not exist, Lynxus Pro keeps using an existing `~/.t3` without moving or deleting anything. To select a different data directory, set `LYNXUS_PRO_HOME` before starting the server.

## Documentation

- [Install and first run](./docs/user/install.md)
- [Remote access from a phone or another machine](./docs/user/remote-access.md)
- [Permission modes](./docs/user/permission-modes.md)
- [Source control](./docs/user/source-control.md)
- [Connect outside agents over MCP](./docs/user/outside-agents.md)
- [FAQ](./docs/user/faq.md)

[All docs](./docs/README.md) has the full list.

The Cursor integration uses the unmodified upstream SDK under its own terms. This source snapshot does not redistribute a patched SDK. Cursor’s checkpoint-only resume is unavailable with the published SDK; sending a new message remains supported.

## License

The source code in this repository is licensed under the [MIT License](./LICENSE).

## Trademarks and forks

The MIT license covers source code, not T3 Tools, Inc.'s names or visual assets. Lynxus Pro uses its own brand and does not claim to be an official T3 Code release. See [trademark and attribution notes](./TRADEMARK.md).
