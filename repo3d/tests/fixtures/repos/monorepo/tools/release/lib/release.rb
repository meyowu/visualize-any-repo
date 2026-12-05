require_relative "release/changelog"

module Release
  def self.run(argv)
    puts Changelog.since(argv.first || "HEAD~10")
  end
end
