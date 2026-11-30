# Provider setup

Install and sign in to OpenCode before using KernelCode. KernelCode runs the CLI you install and reuses its existing login.

Follow [OpenCode's installation guide](https://opencode.ai) for platform requirements and installation options. KernelCode requires the v2 line: install it with `curl -fsSL https://opencode.ai/v2/install | bash` or `npm i -g @opencode/cli@latest`. The unscoped `opencode-ai` npm package is v1 and is not supported. OpenCode signs in per upstream provider inside the CLI:

- [OpenCode](https://opencode.ai) - `opencode auth login`

KernelCode probes for the OpenCode CLI at startup. When the binary is missing, the model picker and the composer report that the agent is unavailable. A provider hidden from the picker is not chosen for new conversations; a blank tab saved under a hidden or missing provider moves to the next visible provider when the window opens.

Once OpenCode is installed and signed in, open a project folder in KernelCode, choose a model, and send a message. Use **Settings → Providers** to choose the default model and see the active account. The account e-mail comes from OpenCode's local credential metadata; KernelCode never reads the access token. **Mask account emails** blurs it in Settings and in the usage popover until you click it. The usage chip in the footer opens the OpenCode 5-hour, weekly, and monthly allowances, with the percentage used, the percentage remaining, and each reset countdown. For sessions on another machine, install and authenticate OpenCode on the host as described in [remote access](remote-access.md).

## How KernelCode talks to OpenCode

KernelCode supports OpenCode v2 from 2.1.0. OpenCode v1 is not supported. It checks `opencode --version` before using the CLI and, when the background service exposes `GET /api/info`, also checks the version the running service reports. A service outside the supported range is not used.

| OpenCode version | State |
| --- | --- |
| v1, and v2 below 2.1.0 | refused, with an upgrade hint |
| 2.1.0 to 2.1.3 | supported (the 2.1.0 floor), not covered by captured traffic |
| 2.1.4 | tested against real traffic (historical event variants) |
| 2.3.2 | tested against real traffic |
| 2.4.2 | tested against real traffic (current target) |
| newer than 2.4.2 | allowed, with a "newer than tested" warning in Settings |

The tested version is a single constant, `LAST_TESTED_OPENCODE_VERSION` in `src/integrations/harness/providers/opencode/opencodeProtocol.ts`. It is currently 2.4.2: captured 2.4.2 fixtures cover a live session and turn, permission/shell/question interactions, the paginated message route, the model/agent catalog and MCP status shapes, alongside the service/config shapes. The 2.3.2 fixtures cover session lifecycle/selection, and the 2.1.4 fixtures still exercise historical event variants, so a new 2.4.2-only event type still needs a fresh capture before it is handled. Versions newer than 2.4.2 show the "newer than tested" warning.

Catalog model ids have the form `opencode:<provider>/<model>`, matching the provider prefix OpenCode uses. A conversation saved before the provider prefix existed, such as `opencode:glm-5`, is repaired when exactly one provider in the live catalog offers that model. If two providers offer it, KernelCode falls back to the server default from `GET /api/model/default`. The composer shows which model the conversation will use and offers a button to save that choice; sending uses the repaired model even before you press it.

The catalog is cached for six hours. On launch the picker opens with the cached list while a refresh runs in the background. A cache written by an older KernelCode schema is discarded, and an expired cache triggers a new probe. If the probe fails, the picker keeps the cached list and the composer shows the refresh error with a retry action.

The background service password never reaches the app interface. When KernelCode finds the service, the desktop process reads the password and keeps the Basic credential in memory; every `GET /api/*` and `/api/event` call is authorized by that process. The interface only learns that the service is bound.

Two pieces of state live in OpenCode rather than in KernelCode, so they stay the same in every client of that service. Archiving a conversation also archives the OpenCode session behind it, and an archive made in the OpenCode CLI shows up in KernelCode. A permission answered with "Always allow" is stored as a rule in OpenCode; Settings → Permissions lists those rules and removes them. A conversation that never reached OpenCode has no session there, so its archive stays local to KernelCode.

Settings → Plugins & config shows what the service reads for the project: the config chain it merges, in order, with the document that wins marked, and the plugins it loaded with a check for newer versions. A plugin is added or removed through OpenCode's own config, not from that list.



## What KernelCode keeps for itself

KernelCode drives worktrees, terminals and file access itself, on purpose. The app owns the worktree list you see, its terminals belong to the app, and the files it opens are the files on disk. OpenCode exposes its own worktree, terminal, file and version-control routes for the agent to use inside a session, and those act on the same working tree. The two never store the same thing twice, so there is nothing to reconcile: the app's worktree list is the list, and the server's routes are the agent's tools.

Remote access follows the same rule. KernelCode runs the agent on another machine over its own SSH connection, described in [remote access](remote-access.md); the server's own pairing and tunnel routes are not used, because a second remote model would duplicate the one KernelCode already has.

If the picker stays generic and no models appear, install or upgrade OpenCode, run `opencode auth login`, then retry from the composer notice or reopen the model picker.

To run KernelCode from a checkout, see [building from source](building.md). Return to the [README](../README.md) for the project overview.
