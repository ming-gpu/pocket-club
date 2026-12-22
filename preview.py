"""Run python3 preview.py <Mac Wi-Fi IPv4 address> for a local preview."""
import argparse
import ipaddress
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FILES = {'/', '/index.html', '/style.css', '/game.js', '/physics.js', '/draw.js', '/audio.js',
         '/sounds/mac-quack-trimmed.wav', '/sounds/duck-toy-trimmed.wav', '/sounds/puppy-bark.mp3',
         '/fonts/barlow-600.woff2', '/fonts/barlow-800.woff2', '/fonts/lobster.woff2',
         '/fonts/lobster-LICENSE.txt', '/fonts/barlow-LICENSE.txt'}

class GameHandler(SimpleHTTPRequestHandler):
    def send_head(self):
        if self.path.split('?', 1)[0] not in FILES:
            self.send_error(404)
            return None
        return super().send_head()

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('address', type=ipaddress.IPv4Address, nargs='?', default='127.0.0.1')
    address = parser.parse_args().address
    if not address.is_private or address.is_unspecified:
        parser.error('Choose a local network address.')
    with ThreadingHTTPServer((str(address), 8193),
            lambda *args: GameHandler(*args, directory=ROOT)) as server:
        print(f'Pocket Club is at http://{address}:8193/', flush=True)
        server.serve_forever()
