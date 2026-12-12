"""Read a Pi Camera and send a local person-detection flag to PD6 through a 3.3 V USB-UART."""
import argparse
import contextlib
import time

from send_vision_fixture import packet


def transmit(camera, detector, stream, period=0.2, count=None):
    """A failed capture stops packets so the receiver's timeout can take effect."""
    sequence = 0
    while count is None or sequence < count:
        started = time.monotonic()
        frame = camera.capture_array()
        if frame is None or frame.size == 0:
            raise RuntimeError("Camera did not return a frame")
        locations, _ = detector.detectMultiScale(frame, winStride=(8, 8), padding=(8, 8), scale=1.05)
        frame_packet = packet(sequence & 0xffffffff, int(len(locations) > 0))
        if stream.write(frame_packet) != len(frame_packet):
            raise OSError("Incomplete UART packet")
        sequence += 1
        time.sleep(max(0, period - (time.monotonic() - started)))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", required=True, help="3.3 V TTL transmitter, for example /dev/ttyUSB0")
    parser.add_argument("--count", type=int, help="Stop after this many packets")
    args = parser.parse_args()
    if args.count is not None and args.count < 1:
        parser.error("--count must be positive")

    import cv2
    from picamera2 import Picamera2
    import serial

    detector = cv2.HOGDescriptor()
    detector.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
    with contextlib.closing(Picamera2()) as camera, serial.Serial(args.port, 115200, write_timeout=1) as stream:
        camera.configure(camera.create_preview_configuration(main={"size": (320, 240), "format": "RGB888"}))
        camera.start()
        try:
            transmit(camera, detector, stream, count=args.count)
        finally:
            camera.stop()


if __name__ == "__main__":
    main()
