//! Skrin: the credits of a server that answers "still working on it" first
//! (STATUS_PENDING), against a server made here on the loopback address.

use super::{Connection, ConnectionConfig, CreditLedger, Error, Guid, Unanswered};
use super::{transformer::Transformer, worker::Worker};
use crate::msg_handler::*;
use crate::sync_helpers::mpsc;
use smb_msg::{Command, EchoRequest, EchoResponse, PlainResponse, ReadFlags, ReadRequest};
use smb_transport::{SmbTransport, TcpTransport};
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::Arc;
use std::thread;
use std::time::Duration;

const PENDING: u32 = 0x0000_0103;
const REFUSED: u32 = 0xC000_009A;
const ECHO: u16 = 13;
const READ: u16 = 8;
/// What a 1 MiB read costs.
const COST: u16 = 16;
/// Every wait for credits or a reply in these tests.
const TIMEOUT: Duration = Duration::from_millis(600);

struct Server {
    socket: TcpStream,
}

#[derive(Clone, Copy, Debug)]
struct Request {
    id: u64,
    command: u16,
    charge: u16,
}

/// One answer. `async_id` set means the flag for it is set too.
#[derive(Clone, Copy)]
struct Reply {
    status: u32,
    grant: u16,
    charge: u16,
    async_id: Option<u64>,
}

impl Reply {
    fn done(grant: u16) -> Reply {
        Reply { status: 0, grant, charge: COST, async_id: None }
    }
    fn pending(id: u64, grant: u16) -> Reply {
        Reply { status: PENDING, grant, charge: COST, async_id: Some(id) }
    }
    fn after_pending(id: u64, grant: u16) -> Reply {
        Reply { async_id: Some(id), ..Reply::done(grant) }
    }
}

impl Server {
    fn frame(&mut self) -> Vec<u8> {
        self.try_frame().expect("a request")
    }

    fn try_frame(&mut self) -> std::io::Result<Vec<u8>> {
        let mut head = [0; 4];
        self.socket.read_exact(&mut head)?;
        let mut body = vec![0; u32::from_be_bytes(head) as usize];
        self.socket.read_exact(&mut body)?;
        Ok(body)
    }

    fn next(&mut self) -> Request {
        let b = self.frame();
        Request {
            id: u64::from_le_bytes(b[24..32].try_into().unwrap()),
            command: u16::from_le_bytes([b[12], b[13]]),
            charge: u16::from_le_bytes([b[6], b[7]]),
        }
    }

    /// No request may be on its way.
    fn hears_nothing(&mut self) {
        self.socket.set_read_timeout(Some(Duration::from_millis(150))).unwrap();
        assert!(self.try_frame().is_err(), "a request that had no credit");
        self.socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    }

    fn answer(&mut self, to: Request, reply: Reply) {
        let mut b = vec![0u8; 64];
        b[..4].copy_from_slice(b"\xfeSMB");
        b[4] = 64;
        b[6..8].copy_from_slice(&reply.charge.to_le_bytes());
        b[8..12].copy_from_slice(&reply.status.to_le_bytes());
        b[12..14].copy_from_slice(&to.command.to_le_bytes());
        b[14..16].copy_from_slice(&reply.grant.to_le_bytes());
        b[16] = 1 | if reply.async_id.is_some() { 2 } else { 0 };
        b[24..32].copy_from_slice(&to.id.to_le_bytes());
        b[32..40].copy_from_slice(&reply.async_id.unwrap_or(0).to_le_bytes());
        b.extend_from_slice(&match (reply.status, to.command) {
            (0, READ) => {
                let mut read = vec![17, 0, 80, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
                read.extend_from_slice(b"film");
                read
            }
            (0, _) => vec![4, 0, 0, 0],
            _ => vec![9, 0, 0, 0, 0, 0, 0, 0, 0],
        });
        self.socket.write_all(&(b.len() as u32).to_be_bytes()).unwrap();
        self.socket.write_all(&b).unwrap();
    }
}

/// A negotiated connection and the server at its other end. With `large_mtu`
/// it is SMB 2.1 and holds 128 credits, else SMB 2.0.2 with its one.
fn connected(large_mtu: bool) -> (Arc<Connection>, Server) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let config = ConnectionConfig {
        smb2_only_negotiate: true,
        timeout: Some(TIMEOUT),
        ..Default::default()
    };
    let conn = Arc::new(Connection::build("localhost", addr, Guid::generate(), config).unwrap());
    let mut transport = Box::new(TcpTransport::new(Duration::ZERO));
    transport.connect("localhost", addr).unwrap();
    let (socket, _) = listener.accept().unwrap();
    socket.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
    let mut server = Server { socket };
    let negotiating = {
        let conn = conn.clone();
        thread::spawn(move || conn._negotiate(transport, true))
    };
    let request = server.frame();
    let mut reply = [0u8; 128];
    reply[..4].copy_from_slice(b"\xfeSMB");
    reply[4] = 64;
    reply[14] = 1;
    reply[16] = 1;
    reply[24..32].copy_from_slice(&request[24..32]);
    reply[64] = 65;
    reply[66] = 1;
    let dialect: u16 = if large_mtu { 0x0210 } else { 0x0202 };
    reply[68..70].copy_from_slice(&dialect.to_le_bytes());
    reply[88] = if large_mtu { 4 } else { 0 };
    for limit in reply[92..104].chunks_mut(4) {
        limit.copy_from_slice(&(1u32 << 20).to_le_bytes());
    }
    reply[120] = 128;
    server.socket.write_all(&128u32.to_be_bytes()).unwrap();
    server.socket.write_all(&reply).unwrap();
    negotiating.join().unwrap().unwrap();
    if large_mtu {
        let first = echo(&conn);
        let to = server.next();
        assert_eq!((to.command, to.charge), (ECHO, 1));
        server.answer(to, Reply { charge: 1, ..Reply::done(128) });
        first.recv().unwrap().unwrap();
        assert_eq!(balance(&conn), (128, 128));
    }
    (conn, server)
}

/// Credits free to spend, and the pool they are part of.
fn balance(conn: &Connection) -> (usize, usize) {
    (
        conn.handler.curr_credits.available_permits(),
        conn.handler.ledger().pool as usize,
    )
}

fn on_a_thread(
    conn: &Arc<Connection>,
    msg: impl FnOnce() -> OutgoingMessage + Send + 'static,
    cmd: Command,
) -> mpsc::Receiver<crate::Result<IncomingMessage>> {
    let (done, result) = mpsc::channel();
    let conn = conn.clone();
    thread::spawn(move || {
        let options = ReceiveOptions::new().with_allow_async(true).with_cmd(Some(cmd));
        let _ = done.send(conn.handler.sendo_recvo(msg(), options));
    });
    result
}

fn echo(conn: &Arc<Connection>) -> mpsc::Receiver<crate::Result<IncomingMessage>> {
    on_a_thread(conn, || OutgoingMessage::new(EchoRequest::default().into()), Command::Echo)
}

fn read_request() -> OutgoingMessage {
    OutgoingMessage::new(
        ReadRequest {
            flags: ReadFlags::new(),
            length: 1 << 20,
            offset: 0,
            file_id: Default::default(),
            minimum_count: 1,
        }
        .into(),
    )
}

/// A 1 MiB read, on a thread of its own.
fn read(conn: &Arc<Connection>) -> mpsc::Receiver<crate::Result<IncomingMessage>> {
    on_a_thread(conn, read_request, Command::Read)
}

/// Waits until the balance is `want`; the client counts on its own thread.
fn settles(conn: &Connection, want: (usize, usize)) {
    for _ in 0..50 {
        if balance(conn) == want {
            return;
        }
        thread::sleep(Duration::from_millis(5));
    }
    assert_eq!(balance(conn), want);
}

#[test]
fn ordinary_answers_keep_the_balance() {
    let (conn, mut server) = connected(true);
    for _ in 0..20 {
        let done = read(&conn);
        let to = server.next();
        assert_eq!((to.command, to.charge), (READ, COST));
        server.answer(to, Reply::done(COST));
        done.recv().unwrap().unwrap();
        assert_eq!(balance(&conn), (128, 128));
    }
}

/// The report itself: a disk that needs time. The ninth read failed.
#[test]
fn a_pending_answer_s_credits_are_kept() {
    let (conn, mut server) = connected(true);
    for n in 1..=20 {
        let done = read(&conn);
        if n == 9 && balance(&conn).0 == 0 {
            panic!("read 9 has no credit left: {:?}", done.recv().unwrap().map(|_| ()));
        }
        let to = server.next();
        server.answer(to, Reply::pending(7, COST));
        server.answer(to, Reply::after_pending(7, 0));
        done.recv().unwrap().unwrap();
    }
    assert_eq!(balance(&conn), (128, 128));
}

/// Every message says what the request cost; it is taken off once.
#[test]
fn several_pending_answers_each_count_and_the_charge_once() {
    let (conn, mut server) = connected(true);
    for _ in 0..12 {
        let done = read(&conn);
        let to = server.next();
        for grant in [10, 0, 4] {
            server.answer(to, Reply::pending(7, grant));
        }
        server.answer(to, Reply::after_pending(7, 2));
        done.recv().unwrap().unwrap();
        assert_eq!(balance(&conn), (128, 128));
    }
}

/// The answers are all in before anyone asks for them: the last one must not
/// take the place of the ones before it.
#[test]
fn a_pending_answer_nobody_was_waiting_for_yet_is_counted() {
    let (conn, mut server) = connected(true);
    let sent = conn.handler.sendo(read_request()).unwrap();
    let to = server.next();
    server.answer(to, Reply::pending(7, 10));
    server.answer(to, Reply::pending(7, 6));
    server.answer(to, Reply::after_pending(7, 0));
    // A later request's answer: once it is in, so are the ones before it.
    let marker = echo(&conn);
    let to = server.next();
    server.answer(to, Reply { charge: 1, ..Reply::done(1) });
    marker.recv().unwrap().unwrap();
    let options = ReceiveOptions::new().with_allow_async(true).with_msg_id_filter(sent.msg_id);
    conn.handler.recvo(options).unwrap();
    assert_eq!(balance(&conn), (128, 128));
}

#[test]
fn a_refused_read_still_returns_its_credits() {
    let (conn, mut server) = connected(true);
    for _ in 0..12 {
        let done = read(&conn);
        let to = server.next();
        server.answer(to, Reply::pending(7, COST));
        server.answer(to, Reply { status: REFUSED, ..Reply::after_pending(7, 0) });
        assert!(matches!(
            done.recv().unwrap(),
            Err(Error::ReceivedErrorMessage(REFUSED, _))
        ));
        assert_eq!(balance(&conn), (128, 128));
    }
}

/// The grant counts when it comes, not when the read is over. A final answer
/// that never comes still retires the connection, as any lost reply does.
#[test]
fn a_missing_final_answer_retires_the_connection_after_the_grant() {
    let (conn, mut server) = connected(true);
    let done = read(&conn);
    let to = server.next();
    server.answer(to, Reply::pending(7, COST));
    settles(&conn, (128, 144));
    assert!(done.recv().unwrap().is_err());
    assert!(conn.handler.curr_credits.acquire_many(1).is_err());
}

#[test]
fn an_answer_with_another_async_id_retires_the_connection() {
    let (conn, mut server) = connected(true);
    let done = read(&conn);
    let to = server.next();
    server.answer(to, Reply::pending(7, COST));
    settles(&conn, (128, 144));
    server.answer(to, Reply::after_pending(8, 5));
    assert!(matches!(done.recv().unwrap(), Err(Error::InvalidArgument(_))));
    assert!(conn.handler.curr_credits.acquire_many(1).is_err());
}

/// An answer to a request that is not this one's kind gives nothing.
#[test]
fn a_pending_answer_to_another_command_gives_nothing() {
    let (conn, mut server) = connected(true);
    let done = read(&conn);
    let to = server.next();
    server.answer(Request { command: ECHO, ..to }, Reply::pending(7, COST));
    server.answer(to, Reply::after_pending(7, 0));
    done.recv().unwrap().unwrap();
    assert_eq!(balance(&conn), (112, 112));
}

/// Eight reads take all 128 credits. Their pending answers let a ninth go
/// out while they wait, and the answers come back in another order.
#[test]
fn reads_at_once_each_keep_their_own() {
    let (conn, mut server) = connected(true);
    for _ in 0..3 {
        let mut waiting: Vec<_> = (0..8).map(|_| read(&conn)).collect();
        let mut asked: Vec<_> = (0..8).map(|_| server.next()).collect();
        assert_eq!(balance(&conn).0, 0);
        for to in &asked {
            server.answer(*to, Reply::pending(to.id, COST));
        }
        settles(&conn, (128, 256));
        waiting.push(read(&conn));
        let ninth = server.next();
        server.answer(ninth, Reply::pending(ninth.id, COST));
        asked.push(ninth);
        for to in asked.iter().rev() {
            server.answer(*to, Reply::after_pending(to.id, 0));
        }
        for done in waiting {
            done.recv().unwrap().unwrap();
        }
        assert_eq!(balance(&conn), (128, 128));
    }
}

/// SMB 2.0.2 has one credit, whatever the answers say: the next request
/// waits for the final answer, not for the pending one.
#[test]
fn smb_202_keeps_its_one_credit() {
    let (conn, mut server) = connected(false);
    for _ in 0..5 {
        let first = echo(&conn);
        let to = server.next();
        let second = echo(&conn);
        server.answer(to, Reply { charge: 0, ..Reply::pending(7, 5) });
        server.hears_nothing();
        server.answer(to, Reply { charge: 0, ..Reply::after_pending(7, 0) });
        first.recv().unwrap().unwrap();
        let to = server.next();
        server.answer(to, Reply { charge: 0, ..Reply::done(1) });
        second.recv().unwrap().unwrap();
        assert_eq!(balance(&conn).0, 1);
    }
}

/// Numbers no server should send: nothing wraps, nothing panics, and the
/// connection goes on.
#[test]
fn nonsense_from_a_server_does_no_harm() {
    let (conn, mut server) = connected(true);
    for _ in 0..3 {
        let done = read(&conn);
        let to = server.next();
        for _ in 0..4 {
            server.answer(to, Reply { charge: u16::MAX, ..Reply::pending(0, u16::MAX) });
        }
        server.answer(to, Reply { charge: u16::MAX, ..Reply::after_pending(0, u16::MAX) });
        done.recv().unwrap().unwrap();
        let (free, pool) = balance(&conn);
        assert_eq!(free, pool);
        assert!((128..=8192).contains(&free), "{free}");
    }
}

/// On an encrypted request, only an encrypted pending answer is believed.
#[test]
fn an_encrypted_request_takes_no_grant_from_a_plain_answer() {
    let mut ledger = CreditLedger { pool: 128, unanswered: Default::default() };
    ledger.unanswered.insert(5, Unanswered { charge: COST, encrypted: true });
    assert_eq!(ledger.interim(5, COST, false), 0);
    assert_eq!(ledger.interim(5, COST, true), COST as usize);
    assert_eq!(ledger.finished(5, 0), 0);
    assert_eq!(ledger.pool, 128);
    // Answered already, or never asked: nothing more to give.
    assert_eq!(ledger.interim(5, COST, true), 0);
}

/// A worker that hands out the answers it was given.
#[derive(Debug)]
struct Canned(std::sync::Mutex<Vec<IncomingMessage>>);

impl Worker for Canned {
    fn start(_: Box<dyn SmbTransport>, _: Duration) -> crate::Result<Arc<Self>> {
        unreachable!()
    }
    fn stop(&self) -> crate::Result<()> {
        Ok(())
    }
    fn send(&self, _: OutgoingMessage) -> crate::Result<SendMessageResult> {
        unreachable!()
    }
    fn receive_next(&self, _: &ReceiveOptions<'_>) -> crate::Result<IncomingMessage> {
        self.0.lock().unwrap().pop().ok_or(Error::ConnectionStopped)
    }
    fn transformer(&self) -> &Transformer {
        unreachable!()
    }
}

/// This used to panic. (Reading a header off the wire always finds an ID
/// where the flag is set, so only a fault of our own could bring one here.)
#[test]
fn a_pending_answer_without_an_async_id_is_an_error() {
    let mut message = PlainResponse::new(EchoResponse::default().into());
    message.header.status = PENDING;
    message.header.flags.set_async_command(true);
    message.header.async_id = None;
    let answer = IncomingMessage::new(message, Default::default(), Default::default());
    let worker = Canned(std::sync::Mutex::new(vec![answer]));
    let options = ReceiveOptions::new().with_allow_async(true);
    assert!(matches!(
        worker.receive(&options, &|_| {}),
        Err(Error::InvalidMessage(_))
    ));
}
