# A network drive that can be cut: 127.0.0.1:PORT passed on to this computer's own SMB
# server, until the file CUT exists. Then every connection ends and new ones are turned
# away, as with a router starting again; the file removed, all is as before.
# scripts/android-bench.sh runs it for `check netdrop`.
#
#   android-cut-proxy.py PORT CUT
import os
import socket
import sys
import threading

port, cut = int(sys.argv[1]), sys.argv[2]


def is_cut():
    return os.path.exists(cut)


def pump(source, target):
    source.settimeout(0.3)
    try:
        while not is_cut():
            try:
                data = source.recv(1 << 18)
            except socket.timeout:
                continue
            if not data:
                break
            target.sendall(data)
    except OSError:
        pass
    for end in (source, target):
        try:
            end.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass


listener = socket.socket()
listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
listener.bind(("127.0.0.1", port))
listener.listen(50)
while True:
    client, _ = listener.accept()
    if is_cut():
        client.close()
        continue
    try:
        server = socket.create_connection(("127.0.0.1", 445))
    except OSError:
        client.close()
        continue
    for end in (client, server):
        end.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    threading.Thread(target=pump, args=(client, server), daemon=True).start()
    threading.Thread(target=pump, args=(server, client), daemon=True).start()
