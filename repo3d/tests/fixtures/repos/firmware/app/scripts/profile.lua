local util = require("app.scripts.util")

local profile = {
  { hour = 6, target = 21.0 },
  { hour = 23, target = 17.5 },
}

return util.clamp_all(profile, 5, 30)
