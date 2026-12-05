variable "cidr" {}

resource "aws_vpc" "this" {
  cidr_block = var.cidr
}

output "private_subnet_ids" {
  value = []
}
