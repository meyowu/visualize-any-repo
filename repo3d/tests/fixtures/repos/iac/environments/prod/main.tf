module "web_stack" {
  source       = "../../stacks/web"
  environment  = "prod"
  node_count   = 6
}
