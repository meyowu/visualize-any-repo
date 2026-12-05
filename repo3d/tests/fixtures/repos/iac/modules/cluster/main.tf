variable "subnet_ids" {}
variable "node_count" {}

module "registry" {
  source  = "terraform-aws-modules/ecr/aws"
  version = "~> 2.0"
}

resource "aws_eks_cluster" "this" {
  name = "acme"
  vpc_config {
    subnet_ids = var.subnet_ids
  }
}
