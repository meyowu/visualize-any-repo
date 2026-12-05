const alloc = @import("alloc.zig");

export fn rt_start() void {
    alloc.init();
}
