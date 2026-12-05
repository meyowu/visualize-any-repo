package main

import (
	"log"
	"net/http"

	"example.com/harbor/gateway/internal/routes"
	"example.com/harbor/gateway/internal/store"
)

func main() {
	db := store.Open()
	mux := routes.New(db)
	log.Fatal(http.ListenAndServe(":8080", mux))
}
