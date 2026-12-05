package store

import (
	"database/sql"
	"os"

	_ "github.com/lib/pq"
)

type DB struct{ conn *sql.DB }

func Open() *DB {
	conn, _ := sql.Open("postgres", os.Getenv("DATABASE_URL"))
	return &DB{conn: conn}
}

func (d *DB) Shipments() []string {
	rows, _ := d.conn.Query("SELECT id, status FROM shipments")
	defer rows.Close()
	return nil
}

func (d *DB) RecordPing(id string) {
	d.conn.Exec("INSERT INTO pings (shipment_id) VALUES ($1)", id)
}
