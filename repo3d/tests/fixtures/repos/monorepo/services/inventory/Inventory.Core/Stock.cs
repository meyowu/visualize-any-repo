namespace Acme.Inventory.Core;

public static class Stock
{
    public static int Available(string sku) => sku.Length;
}
