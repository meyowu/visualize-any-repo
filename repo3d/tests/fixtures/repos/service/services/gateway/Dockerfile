FROM golang:1.22
COPY . /src
RUN go build -o /gateway ./cmd/server
CMD ["/gateway"]
