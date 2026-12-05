import { Button } from "@acme/ui";
import { showCart } from "./cart";

document.body.append(Button("Checkout", showCart));
