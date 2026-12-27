# SABØTAGE design review

Start `npm run dev:web` and open `/review/index.html` to explore the review entry. The production
builds use `web/index.html` as their only entry point. The isolated review entry
demonstrates the lobby, private choice, match HUD and result reveal with local
fixtures. Stock identities, fixed outcomes and the perspective switch exist only
in that entry.

The production routes use the registered CrashØut Network sign-in flow. Account,
wallet, Exchange, radio, notifications and challenges open existing Network
surfaces. The current Network challenge composer accepts a destination, player
ID and message. Category-specific delivery needs a supported Network contract.
The current arcade Worker still serves existing invites, tournaments, room
WebSockets, standings, results and audit. Its archive predates category and role
records. Category matchmaking, new event publishing, private role assignment
and reward issuance require approved game and server contracts.

The home venue image is from the supplied visual handoff. The three arena card
illustrations are new concept art. Existing tournament audio is archived outside
the public build.
