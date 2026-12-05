from wavelet.data.loader import load_batches
from wavelet.models.cnn import WaveNet


def train(lr: float, epochs: int):
    model = WaveNet()
    for _ in range(epochs):
        for batch in load_batches("features"):
            model.step(batch, lr)
    return model
