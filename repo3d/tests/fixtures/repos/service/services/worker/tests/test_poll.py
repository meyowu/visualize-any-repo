from worker.poll import poll_carriers


def test_importable():
    assert callable(poll_carriers)
