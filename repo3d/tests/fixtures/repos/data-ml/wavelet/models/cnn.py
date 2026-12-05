class WaveNet:
    def __init__(self, channels: int = 16):
        self.channels = channels

    def step(self, batch, lr):
        return len(batch) * lr
