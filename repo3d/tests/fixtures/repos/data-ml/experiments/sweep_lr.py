from wavelet.train.loop import train

if __name__ == "__main__":
    for lr in (1e-4, 3e-4, 1e-3):
        train(lr=lr, epochs=3)
