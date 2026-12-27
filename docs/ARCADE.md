# SABØTAGE multiplayer

From **Play**, create a game pool or join by public listing, invite code, or
targeted lobby CALLØUT. MELTDØWN is the released SABØTAGE game in the registry.
The 1V1 and FREE 4 ALL formats are defined and enforce their respective
capacities when a compatible game is registered.

## Run and verify

- `npm run dev:play` runs the isolated local Worker and the Vite client on
  port 3000. Create a disposable development account, select MELTDØWN,
  choose **Play against bots**, take any station, and ready up.
- `npm test` includes the MELTDØWN simulation tests and a ten-account HTTP
  and WebSocket test against the real Worker handlers, using local D1 and
  Durable Object emulation.
- `npm run build:web && npm run test:arcade-ui` tests the embedded game,
  results and rematch in desktop and mobile Chromium.
- `npm run build` dry-runs the Wrangler packaging step. The existing
  GitHub Actions production workflow applies D1 migration 0006, installs
  the `ArcadeRoom` Durable Object through Wrangler migration v2 and
  publishes the Pages build.

## Runtime

The web client posts commands to the Worker under the existing authenticated
session. The Worker forwards the verified player identity to one ArcadeRoom
Durable Object per lobby. Each room checkpoints its state, advances one
simulation step per second in production, and projects a separate view for
each WebSocket audience. D1 holds invite lookup, the lobby directory, current
membership, targeted invitations and immutable match results. The existing
TournamentRoom owns the historical tournament paths.

The shared catalog defines game IDs, categories, participant counts,
matchmaking support and schemas. The server registry supplies simulation,
private projection, bot and result functions. The client registry hosts the
HUD and results presentation in the room. Game checkpoint state is opaque to
the room lifecycle.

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

Completed competitive matches update the arcade profile and role-specific
standings. Practice is excluded. The Network rewards service requires
approved event definitions and a configured adapter for this game.
