export async function showCart() {
  const res = await fetch("/api/cart");
  const cart = await res.json();
  console.log(cart.total);
}
