#include "parser.h"
#include "lexer.h"

namespace quill {
Module parse_file(const char* path) {
    Module m;
    for (auto& tok : lex(path)) m.functions.push_back(tok);
    return m;
}
}
