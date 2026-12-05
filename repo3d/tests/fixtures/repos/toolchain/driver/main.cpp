#include <cstdio>
#include "frontend/parser.h"
#include "middle/optimizer.h"
#include "backend/emit.h"

int main(int argc, char** argv) {
    if (argc < 2) { std::puts("usage: quillc FILE"); return 2; }
    auto module = quill::parse_file(argv[1]);
    quill::optimize(module);
    return quill::emit_object(module, "a.out");
}
