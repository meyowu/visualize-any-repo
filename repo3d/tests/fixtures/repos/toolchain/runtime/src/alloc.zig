const std = @import("std");

pub fn init() void {
    _ = std.heap.page_allocator;
}
