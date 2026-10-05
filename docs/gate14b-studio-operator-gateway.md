# Studio production SSH operator gateway

This first-party identity source uses the existing Ed25519 Studio protocol. An operator
authenticates with the server's existing SSH identity and sudo/root authority. A login
page creates only a short-lived challenge. Signing requires an explicit root command
through a filesystem-protected Unix socket; anonymous loopback requests cannot sign.
Root approves a stable non-PII subject. Studio alone decides whether that subject is
registered, active and authorized, using its existing database, session and RBAC catalog.
No additional administrator or password system is introduced.

`STUDIO_OPERATOR_ACCESS=SSH_LOOPBACK` admits only the exact production contract:
Studio `http://127.0.0.1:3001`, gateway `http://127.0.0.1:3002/login`, audience
`http://127.0.0.1:3001`, and issuer `urn:answer-mystery:studio-gateway:production`.
It requires schema18 Studio, a loopback service bind, the existing production database
admission, signed identity and disabled mocks. All ordinary HTTPS production contracts
remain unchanged. This mode is for SSH-encrypted forwarding and same-server controlled
operations only; it must never be proxied to a public HTTP origin. The operator forwards
both locked ports over the authenticated SSH connection. Host and exact Origin checks,
HttpOnly/SameSite=Strict cookies, nonce matching, <=120s assertions and database replay
receipts remain enforced. Secure cookies remain required for HTTPS; the explicit SSH
loopback origin uses HttpOnly cookies inside the encrypted SSH transport.

The independent `answer_mystery_gateway` service holds the production private key in
`/etc/answer-mystery/studio-gateway/`, mode0600. The Studio service cannot read that
directory. Its verifier receives only the public key. Key ID derives from SHA256 of
public SPKI DER. The gateway has no database credentials and its signing socket is
mode0600 inside a mode0700 service runtime directory. Only the gateway identity and
root can access it. Root commands return approval metadata, never assertions. The
browser's separate random polling capability receives the assertion once, with no-store
and no-referrer headers; the existing Studio login fragment is immediately removed.
Nonce consumption is persisted as expiring SHA256-named files, so gateway restart
cannot reopen a used nonce. Assertions, polling capabilities and nonce values are not
logged. Structured gateway/Studio identity events include request ID, result and
timestamp, plus verified actor/role snapshot where applicable. Services route stdout
and stderr to the production security journal; persistence, read permissions and
retention must be verified during deployment.

Bootstrap is disabled by default in both services. Temporarily enabling the gateway's
root-controlled `bootstrap.enabled` marker permits only `owner-primary` and the separate
`approve-bootstrap` command. Studio still requires its explicit bootstrap flag, purpose,
nonce, empty registry and immutable permanent database seal. Bootstrap issues no session.
After one successful bootstrap, `seal-bootstrap` persists a gateway seal, the enable
marker is removed, and Studio's flag returns to false. The existing immutable database
seal is authoritative even after configuration changes or service restarts. Normal
login is a separate approved challenge and cannot enroll an administrator.

Deployment uses a fresh Git-object/versioned-contract artifact. It changes only Studio
and gateway services/configuration. The running Web release, schema18 journal, public
Nginx, DNS, TLS and publication remain untouched. Before bootstrap, a failure stops the
two new services and restores the previously absent Studio configuration. After success,
Owner and both seals are retained even if normal login fails. Never restore schema18 or
delete the Owner to retry bootstrap.

Relevant API references: [Node Ed25519 signing](https://nodejs.org/docs/latest-v24.x/api/crypto.html#cryptosignalgorithm-data-key-callback)
and [Node Unix socket IPC](https://nodejs.org/docs/latest-v24.x/api/net.html#ipc-support).
