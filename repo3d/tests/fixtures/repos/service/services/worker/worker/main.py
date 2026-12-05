import time

from worker.poll import poll_carriers


def run():
    while True:
        poll_carriers()
        time.sleep(60)


if __name__ == "__main__":
    run()
