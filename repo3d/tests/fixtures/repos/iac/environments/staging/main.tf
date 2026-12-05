module "web_stack" {
  source       = "../../stacks/web"
  environment  = "staging"
  node_count   = 2
}
