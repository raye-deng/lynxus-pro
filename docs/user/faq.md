# FAQ

## What does Lynxus Pro run?

Lynxus Pro connects a web, desktop or mobile client to a machine running coding agents. Install and sign in to the provider on that machine. Use an account or API key approved by your organization. Your provider sets usage limits and billing.

## Where do I get the app?

Use the [internal installation guide](install.md). The MIT license and upstream attribution are in [LICENSE](../../LICENSE) and [TRADEMARK.md](../../TRADEMARK.md).

## How do I use Lynxus Pro remotely?

Your agents run on the computer hosting Lynxus Pro. Use your internal network or an approved remote connection. See [remote access](remote-access.md).

## How do I use Lynxus Pro on my phone?

Ask your administrator for the internal Android package or iOS build and follow the [pairing guide](remote-access.md).

## Why does T3 Connect keep disconnecting?

If your organization uses this optional service, see [T3 Connect troubleshooting](t3-connect-troubleshooting.md). For direct connections, check the network and the host’s sharing settings.

## Can I add a bunch of accounts for one provider?

Add accounts only when your organization and provider allow it. Choose the intended account before starting work.

## Can I use an API key or OpenRouter instead of a subscription?

Check **Settings → Providers** on the connected machine. Supported authentication methods and model endpoints depend on the provider.

## Does my code go to Lynxus Pro servers?

Your selected server processes conversations and runs the agents. Their providers receive the requests needed to complete your work. Review [privacy and diagnostics](telemetry.md) for details about data storage, approved remote connections and optional exports.

## Worktrees are eating my disk. How do I clean them up?

Open **Settings → Worktrees → Cleanup** and turn on automatic worktree cleanup. You can also run it now from there. [Storage cleanup](./project-settings.md#storage-cleanup)

## Is there voice input?

Yes. On iPhone and Android, dictation uses on-device speech by default, with the option to use a paired environment. On macOS 26 or later, desktop users can choose Apple Speech directly under **On this Mac** or choose an environment. Web and other desktop users can enable dictation by choosing an environment. The transcript goes into your draft for review. See [Voice input](./voice-input.md).

## Does it work on Windows, Mac, and Linux?

See the [installation guide](install.md) for the platforms supported by the internal distribution channel.

## Why is my provider not showing up?

Almost always, the CLI is not installed or not on the `PATH` of the machine that runs the server. (Not your phone. The computer.) Log in on that machine first, like `codex login` or `claude auth login`. Still missing? Point **Binary path** at it in provider settings. Version managers love to cause this one. [Provider setup](./install.md#providers)
