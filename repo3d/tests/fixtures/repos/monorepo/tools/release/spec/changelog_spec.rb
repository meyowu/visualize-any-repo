require "release"

RSpec.describe Release::Changelog do
  it "responds to since" do
    expect(described_class).to respond_to(:since)
  end
end
