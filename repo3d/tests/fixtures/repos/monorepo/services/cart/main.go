package main

import (
	"encoding/json"
	"net/http"

	"acme.dev/money"
)

func main() {
	http.HandleFunc("/api/cart", func(w http.ResponseWriter, r *http.Request) {
		json.NewEncoder(w).Encode(map[string]string{"total": money.Format(1999, "EUR")})
	})
	http.ListenAndServe(":8081", nil)
}
