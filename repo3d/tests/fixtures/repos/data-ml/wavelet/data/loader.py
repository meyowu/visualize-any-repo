import duckdb


def load_batches(table: str, size: int = 256):
    con = duckdb.connect("warehouse/target/wavelet.duckdb")
    rows = con.execute("SELECT * FROM features").fetchall()
    for i in range(0, len(rows), size):
        yield rows[i:i + size]
