const std = @import("std");

pub fn build(b: *std.Build) void {
    const lib = b.addStaticLibrary(.{ .name = "quillrt", .root_source_file = b.path("src/rt.zig"), .target = b.standardTargetOptions(.{}), .optimize = .ReleaseFast });
    b.installArtifact(lib);
}
