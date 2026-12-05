local M = {}

function M.clamp_all(rows, lo, hi)
  for _, r in ipairs(rows) do
    r.target = math.max(lo, math.min(hi, r.target))
  end
  return rows
end

return M
