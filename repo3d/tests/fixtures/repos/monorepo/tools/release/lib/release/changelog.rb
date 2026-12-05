module Release
  module Changelog
    def self.since(ref)
      `git log --oneline #{ref}..HEAD`
    end
  end
end
