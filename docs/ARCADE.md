# SABØTAGE multiplayer

From **Play**, browse the **Game Library**, create a game pool or join by public
listing, invite code or targeted lobby CALLØUT. Each game has a briefing with
its controls, rules, expected duration and eligible formats. The lobby chooses
one game from the host's compatible pool and opens it in the same client.

## Game audit

The nine original games already had working engines and boards on the
tournament floor. The standalone client previously had no registry entries or
runtime for those games. The arcade now connects those engines and boards to
single-game 1V1 and FREE 4 ALL lobbies, with a 20-second input window per round
and a four-second reveal. Each game keeps its original round limits, actions,
and result rules. MELTDØWN keeps its dedicated ten-seat runtime.

| Game | Arcade formats | Practice |
| --- | --- | --- |
| Guess the Color | 1V1, FREE 4 ALL | Bots |
| Zero Hour | 1V1, FREE 4 ALL | Bots |
| Trust Yourself | 1V1, FREE 4 ALL | Bots |
| Decode | 1V1, FREE 4 ALL | Human opponents |
| Suited Up | 1V1, FREE 4 ALL | Bots |
| Pressure Cooker | 1V1, FREE 4 ALL | Bots |
| Randomizer Speedrun | 1V1, FREE 4 ALL | Human opponents |
| The Flood | 1V1, FREE 4 ALL | Bots |
| Wrong Way | 1V1, FREE 4 ALL | Bots |
| MELTDØWN | SABØTAGE | Bots |

Decode and Randomizer Speedrun need solvers that can play from the public
clues and prompts. The tournament test bots can read server-side answers and
are unsuitable for practice matches.

## Run and verify

- `npm run dev:play` runs the isolated local Worker and the Vite client on
  port 3000. Create a disposable development account, select MELTDØWN,
  choose **Play against bots**, take any station, and ready up.
- `npm test` includes the MELTDØWN simulation, ten-account lobby, selected
  game synchronization and loading recovery, and complete matches for every
  original game in both formats. Integration tests use the real Worker
  handlers over HTTP and WebSocket with local D1 and Durable Object emulation.
- `npm run build:web && npm run test:arcade-ui` tests MELTDØWN on desktop and
  phone and a private Zero Hour match across two browsers, from briefing and
  invitation through results and rematch.
- `npm run build` dry-runs the Wrangler packaging step. The existing
  GitHub Actions production workflow applies D1 migration 0006, installs
  the `ArcadeRoom` Durable Object through Wrangler migration v2 and
  publishes the Pages build.

## Runtime

The web client posts commands to the Worker under the existing authenticated
session. The Worker forwards the verified player identity to one ArcadeRoom
Durable Object per lobby. Each room checkpoints its state and projects a
separate view for each WebSocket participant. The reactor simulation steps once
per second. Round-based games wake on actual deadlines, including Pressure
Cooker's private break point. D1 holds invite lookup, the lobby directory, current
membership, targeted invitations and immutable match results. The existing
TournamentRoom owns the historical tournament paths.

The shared catalog defines IDs, compatible formats, participant counts,
briefings, asset references, matchmaking support and schemas. Register a game
with its server module in `worker/src/arcade/registry.ts` and its gameplay and
score components in `web/src/arcade/registry.tsx`. The server module owns
initialization, simulation, validated actions, private projections and the
authoritative result. Its checkpoint is opaque to the room. The client
module mounts in the common workspace and receives a participant-specific
view, action callback, connectivity state and the game's result. The nine
round-based games reuse the existing `getGame` and `GAME_UI` registries.

When all seats connect and ready up, the host can launch. The selected game's
assets prepare in the connected clients before the server initializes the
match clock. The lobby returns to ready check if a client disconnects or fails
to finish loading in time.

MELTDØWN uses server-only, balanced allegiance assignments and the same
action validator for all players and bots. A sabotage effect is visible
on the target reactor during its warning and active windows. Competitors
receive their own reactor and team communications. A saboteur receives both
reactors and only their own allegiance. All four allegiances enter the
published result after completion.

Humans retain their seats through an in-progress disconnect. Disconnecting
during loading returns the room to the ready check. A disconnected host
transfers ownership to a connected participant after 30 seconds. Empty or
expired rooms are removed from the directory. A rematch retains its room
and occupied seats, resets readiness, and issues a new match ID and new
allegiances.

## Network boundaries

Production players use their established CrashØut Network session. The
existing Network CALLØUTS composer and social invitations still work as
before. Lobby-specific CALLØUTS reach the recipient’s Join Game inbox by
their SABØTAGE Player ID and accept directly into the room. The current
Network challenge contract carries a destination and message. Delivery of
room-specific invitations through the Network inbox would require a
room-aware Network contract.

Completed competitive matches update per-game and category records and
role-specific standings. Practice has separate results. Match and player IDs
make repeated archive writes idempotent. Network XP or rewards require
approved event definitions and a configured adapter for the arcade games.
