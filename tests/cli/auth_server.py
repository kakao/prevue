import io
import secrets
from pathlib import Path

from launcher import auth


def register(server, directory):
    folder = auth.session(Path(directory), server.server_port, "test")
    auth.write(folder.parent / str(server.server_port), folder.name)
    server.key = (folder / "cli").read_text()


class SignedHandler:
    def parse_request(self):
        if not super().parse_request():
            return False
        nonce = self.headers.get("X-Prevue-Challenge")
        if not nonce:
            self.close_connection = True
            return True
        token = secrets.token_hex(32)
        self.issued = (self.command, self.path, token)
        proof = auth.sign(self.server.key, f"hello\n{self.server.server_port}\n{nonce}\n{token}")
        self.close_connection = False
        self.send_response(200)
        self.send_header("Connection", "keep-alive")
        self.send_header("Content-Length", "129")
        self.end_headers()
        self.wfile.write(f"{token}:{proof}".encode())
        return False

    def send_response(self, code, message=None):
        super().send_response(code, message)
        self.code = code

    def end_headers(self):
        proof = self.headers.get("X-Prevue-Proof")
        if not proof:
            return super().end_headers()
        self.challenge = proof.split(":")[0]
        self.output, self.wfile = self.wfile, io.BytesIO()

    def finish(self):
        if hasattr(self, "output"):
            body = self.wfile.getvalue()
            self.wfile = self.output
            self.send_header("X-Prevue-Reply", auth.sign(self.server.key, f"response\n{self.challenge}\n{self.code}\n", body))
            try:
                super().end_headers()
                self.wfile.write(body)
            except OSError:
                pass
        super().finish()
