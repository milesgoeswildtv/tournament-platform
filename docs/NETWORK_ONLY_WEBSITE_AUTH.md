# Shyst website sign-in

The hosted website accepts CrashØut Network as its sole account entry. The confidential OAuth client uses the existing Network issuer and registered Shyst Worker callback. Network account creation and provider selection take place at the hub. The Worker validates the signed ID token, resolves the Network subject through the Shyst adapter, and creates or resumes the mapped Shyst player.

OAuth transactions and tickets are single-use. The browser holds a verifier in tab storage and sends its hash when starting OAuth. The ticket redemption endpoint verifies that original browser secret. Shyst returns the browser to the requested invite or game screen after the session exchange.

Apply D1 migration 0005 before deploying the Worker. It marks sessions issued by Network OAuth. Existing sessions without verified provenance need to sign in again. Player records and existing verified Network mappings stay in place. Development fixtures remain available on loopback with the development environment. Telegram bot webhooks remain independent of browser sign-in.

Confirm the existing OAuth registration and Worker secrets, and verify the public provider response advertises CrashØut Network. Test sign-in from a fresh browser and returning to an invite. After rollout, remove the unused Shyst Discord website client credentials through Cloudflare and GitHub secrets management.
