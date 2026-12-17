# Updating Lynxus Pro

Get the current desktop or mobile build from your organization’s internal distribution channel. Desktop builds do not check the upstream updater. Follow the [installation instructions](install.md) and use your existing data directory.

## Server updates

To match the server to a client, use **Settings → Environments** when the server offers an update. The server needs the exact archive on a configured internal mirror. To update the command line installation, use `lynxus-pro update <version>`. An administrator can supply the correct archive when a mirror is unavailable. Updating a desktop app does not replace separately installed servers.

Finish active work before restarting a background service. Use `lynxus-pro service status` to check the result. For connection problems, see [remote access](remote-access.md).
