using Acme.Inventory.Core;

var builder = WebApplication.CreateBuilder(args);
var app = builder.Build();
app.MapGet("/api/stock/{sku}", (string sku) => Stock.Available(sku));
app.Run();
