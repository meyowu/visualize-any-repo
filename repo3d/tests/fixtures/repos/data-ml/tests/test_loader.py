from wavelet.models.cnn import WaveNet


def test_step():
    assert WaveNet().step([1, 2], 0.5) == 1.0
