package routes

import (
	"encoding/json"
	"net/http"

	"example.com/harbor/gateway/internal/store"
)

// New wires the HTTP API described in api/openapi.yaml.
func New(db *store.DB) *http.ServeMux {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/shipments", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(db.Shipments())
	})
	mux.HandleFunc("/api/pings", func(w http.ResponseWriter, r *http.Request) {
		db.RecordPing(r.URL.Query().Get("id"))
	})
	return mux
}
