variable "environment" {}
variable "node_count" {}

module "aws" {
  source = "../../providers/aws"
}

module "network" {
  source = "../../modules/network"
  cidr   = "10.0.0.0/16"
}

module "cluster" {
  source     = "../../modules/cluster"
  subnet_ids = module.network.private_subnet_ids
  node_count = var.node_count
}
