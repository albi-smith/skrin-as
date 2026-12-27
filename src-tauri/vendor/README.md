# Patched copies of dependencies

Each folder here is a crate from crates.io with small changes, used in its
place through `[patch.crates-io]` in `src-tauri/Cargo.toml`. Remove a folder
(and its patch line) once the change is in a released version.

| Crate | Version | Change | Why |
|---|---|---|---|
| `smb-transport` (part of [smb-rs](https://github.com/afiffon/smb-rs), MIT, see its `LICENSE.md`) | 0.12.1 | `set_nodelay(true)` on the TCP socket, `src/tcp/transport.rs` | Without it every SMB request waited ~40 ms for a delayed acknowledgement: 22 MB/s instead of 368 MB/s reading a file, and a folder listing 150 times slower, on one machine. |
| | | The blocking `receive_exact` (`src/tcp/transport.rs`) and `receive` (`src/traits.rs`) keep what they have read when the receiver's 100 ms poll timeout falls inside a message | `read_exact` dropped the part already read, so the next read began inside the message ("bad magic") and the connection was lost. Happens on any link slow enough to pause mid-message (an Android emulator's did); `netshare::tests::a_slow_link_loses_nothing` makes one and fails without this. |
| | | `remote_address` asks the connected socket (the write half) before its `try_clone` duplicate, `src/tcp/transport.rs` | On Windows the duplicate can answer "not connected" (10057) for a moment right after the connect: about one address check in eight failed with the patched `smb` (#71) — `netshare::tests::address_check_accepts_smb_202_and_still_offers_smb_3`, 0 of 200 after. |
| `wry` ([tauri-apps/wry](https://github.com/tauri-apps/wry), Apache-2.0 or MIT, see its licence files; crate SHA-256 `186f9871daa55fd9c016578b810d149de58367113db7fb72b462d2323ce19514`, examples left out) | 0.55.1 | `platform_webview_version` waits for Android's main thread without a limit, `src/android/mod.rs` | It gave up after 10 s. Tauri asks this first of all at start and takes no answer for "no WebView installed": no page was ever made, and the late answer then ended the app. A device busy at start was a black screen, then the launcher (#86). `scripts/android-bench.sh check slowstart` holds the main thread for 14 s and fails without this. Remove once upstream no longer limits it. |


## SMB reconnect

The `smb` directory contains the library source, manifest, documentation and
MIT licence from [smb 0.12.1](https://crates.io/crates/smb/0.12.1)
(crate SHA-256 `b60b8c4d8566c3cf19d17837958e67acc0534e68f331e898a642f4f57e9ecc4c`).
Commit `939d2ff` is the unmodified import. The patch removes the manifest's
references to omitted integration tests and their dev dependencies, and
gates an async-only import.

A dropped reply can leave the threaded client waiting forever for the
credit it spent, even on file close. Bound credit waits by the connection
timeout. Retire the credit semaphore on failed sends or missing or invalid
replies and wake all waiters. A normal SMB status error still returns its
credits. Deliver queued replies before reporting EOF. Finish worker cleanup
even if tree disconnect failed. The companion `smb-transport` changes let
shutdown interrupt a partial TCP frame or blocked write, treat socket resets
as disconnects and recognise Windows idle polls.

From `src-tauri/vendor/smb`, run the library tests with Skrin's features
and the matching transport override.

```sh
cargo test --lib --no-default-features --features sign,encrypt,multi_threaded --config 'patch.crates-io.smb-transport.path="../smb-transport"'
```

Remove the `smb` override and these companion transport changes once a
released pair passes the credit and shutdown tests and concurrent reads
recover after a lost reply on signed SMB 2.0.2. Retain the separate TCP
latency and slow-link fixes above until upstream covers those too.

### The credits in an interim answer (INBOX 88)

A server that needs time for a request answers STATUS_PENDING first, and
grants the credits for the next requests in that answer; the final one then
grants 0 (seen on the wire from Samba 4.19.5, whose interim answer also gives
its charge as 0 and is not signed). smb-rs threw the interim answers away and
counted the final one alone, so each slow 1 MiB read cost the connection 16 of
its 128 credits for good. The ninth waited for the whole timeout and failed.

- `Worker::receive` (`connection/worker/worker_trait.rs`) hands every interim
  answer to the caller as it comes. An async ID of 0 is an ID like another, and
  a missing one is an error; it was a panic.
- `ParallelWorker` (`parallel/base.rs`) keeps the answers nobody has asked for
  yet in a queue per request. The final one overwrote the interim one before it.
- `CreditLedger` (`connection.rs`) replaces `credit_pool`. Every grant is added
  when it comes, so it also helps the requests waiting beside it. The charge is
  the one Skrin sent and is taken off once, with the final answer. A connection
  never holds more than 8192 credits, whatever the server says.
- A read of a file says which command it waits for (`resource/file.rs`), so an
  interim answer to another one gives it no credits.
- An encrypted request takes no grant from an unencrypted interim answer.
  What is checked on any message is as before.
- Without large MTU (SMB 2.0.2) there is one credit, and the final answer
  returns it, as before. A missing or mismatched final answer still retires
  the connection.

With the threads Skrin uses, nobody leaves a request half way: a reader whose
film was stopped finishes the piece in hand. In an async build a dropped
`recvo` still loses that request's final answer and its grant.

Tests: `connection/interim_tests.rs`, with the command above; the real thing is
`stream::tests::a_slow_nas_plays_one_film_after_another`. Drop this once a
released smb-rs counts interim grants and passes them.

### A refused share is told apart from a refused account (INBOX 89)

`Client::share_connect` signs in and then connects to the share, and
ACCESS_DENIED can answer either. An error of the second step now comes inside
`Error::TreeConnect` (`error.rs`, `client/smb_client.rs`), with the same text.
Drop it when upstream says which step failed.

### An unsigned reply says whether the server called it a guest's (INBOX 89)

A reply without a signature was one `InvalidMessage` text for a guest session
and for a server that signs for nobody. It is `Error::NotSigned { guest }` now
(`error.rs`, `session/channel.rs`), with the same text; `guest` is the flag in
the server's own SESSION_SETUP reply. It is refused as before.
Drop it when upstream tells the two apart.

### It says that it requires signing (INBOX 89)

A session refuses every unsigned reply, but the negotiation and SESSION_SETUP
only said "signing enabled". SambaGo, an Android server, then leaves the last
reply of the sign-in unsigned, and a right password failed. Both say "required"
now, unless `allow_unsigned_guest_access` is on (`connection.rs`,
`session/setup.rs`). Drop it when upstream asks for what it insists on.

### An IOCTL reply may leave the offset of an empty input 0 (INBOX 89)

`smb-msg` reads the output only where the input would end. SambaGo sends 0 as
the offset of an input that is not there; the reply was dropped, and the list
of shares waited 20 s and failed. `with_input_offset` (`connection/transformer.rs`)
fills the offset in for reading; the signature is checked over the bytes as they
came. Not for encrypted replies. Drop it when its test says that `smb-msg` reads
such a reply.

### A resource says what its connection negotiated (R26-05)

`ResourceHandle::conn_info()` (`src/resource.rs`) returns the negotiation of
the connection the file was opened on. Skrin sizes each file's reads from it
(`netshare::block_of`) instead of from the first connection to that server,
which a reconnect on another dialect made wrong until a restart.

### Sign-in without the server's final SPNEGO check (#44)

MikroTik RouterOS (CHR 7.25.3 reproduced) ends an NTLM sign-in with a
signed SESSION_SETUP success whose SPNEGO reply is only accept-completed:
no mechListMIC. sspi-rs then never reports the exchange complete and
`complete_authentication` failed with "SMB session setup succeeded before
SSPI authentication completed". Samba's client, libsmb2 (VLC), jcifs-ng
and SMBJ all accept this reply.

`Authenticator::complete_without_server_mic` (`src/session/authenticator.rs`),
called from `complete_authentication` (`src/session/setup.rs`), accepts it
only when all of these hold: NTLM is the only mechanism offered (so the
mechanism list has nothing to downgrade; a test decodes the offer), SSPI
holds a session key and is waiting only for the server's MIC, the final
token is exactly a NegTokenResp with accept-completed (optionally a
supportedMech) and nothing else, the session is not guest or null, and the
SUCCESS reply already passed signature or decryption checks with the
session key (`verify_plain_incoming`, `validate_setup_response`). A MIC
that is present but wrong still fails. It logs a warning when used. Proven 2026-12-18 on RouterOS CHR 7.25.3
(named read-only account, guest off): without it the real-share test fails
with the #44 error; with it the real-share and share-scan tests pass.

Drop this once sspi-rs / smb-rs accept a missing final MIC themselves
([sspi-rs #640](https://github.com/Devolutions/sspi-rs/issues/640)).
Tests: `cargo test --lib authenticator` with the command above.

## Copied whole (not on crates.io)

| Crate | From | Licence | Left out |
|---|---|---|---|
| `dca` 0.9.0 | [harletty-bridge](https://github.com/harletty/harletty-bridge) `dca/`, commit 06c769e (2026-11-27) | **LGPL-2.1-or-later** (`dca/LICENSE`, `dca/NOTICE`) | `examples/`, `tests/`, `fuzz/`, `scripts/` and the `[[example]]` entry in its Cargo.toml; the code is unchanged |
| `auro` 0.9.0 | the same, `auro/` | Apache-2.0 (`auro/LICENSE`, the repository's) | `tests/` |

Used by `src/dts_audio.rs` (the stats panel's Sound objects: DTS:X, Auro-3D).
`dca`'s LGPL text ships with the app as `LICENSE.LGPL-2.1.txt` (NOTICE.md).
To update: copy the two folders from a newer commit the same way and run
`cargo test --lib dts_audio` plus its ignored `real_dts` test on real files.

When the `smb` crate is updated, update the copy to the matching
`smb-transport` version and keep the change, or drop it if upstream has it.
