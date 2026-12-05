#include "emit.h"
#include <cstdlib>
#include <fstream>

namespace quill {
int emit_object(const Module& m, const char* out) {
    std::ofstream asm_file("out.s");
    asm_file << "call rt_start\n";
    for (auto& f : m.functions) asm_file << f << ":\n";
    return std::system("cc out.s runtime/zig-out/lib/libquillrt.a -o a.out");
}
}
