"""Send synthetic UART packets to a bench fixture. A file output requires no board."""
import argparse
import struct
import time
from pathlib import Path

def crc8(payload):
    crc = 0
    for byte in payload:
        crc ^= byte
        for _ in range(8):
            crc = ((crc << 1) ^ (0x07 if crc & 0x80 else 0)) & 0xff
    return crc

def packet(seq, person):
    data = struct.pack('<IB', seq, person)
    return bytes([0xa5]) + data + bytes([crc8(data)])

if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    out = p.add_mutually_exclusive_group(required=True)
    out.add_argument('--file', type=Path)
    out.add_argument('--port', help='USB-UART transmitter (3.3 V TTL)')
    p.add_argument('--person', type=int, choices=(0, 1), default=1)
    p.add_argument('--count', type=int, default=10, choices=range(1, 101), metavar='1..100')
    args = p.parse_args()
    if args.file:
        with args.file.open('xb') as stream:
            for i in range(args.count):
                stream.write(packet(i, args.person))
    else:
        import serial
        with serial.Serial(args.port, 115200, write_timeout=1) as stream:
            for i in range(args.count):
                stream.write(packet(i, args.person))
                time.sleep(0.2)
