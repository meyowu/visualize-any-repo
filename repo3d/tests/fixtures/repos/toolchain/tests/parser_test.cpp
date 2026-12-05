#include "frontend/parser.h"
#include <cassert>

int main() {
    assert(!quill::parse_file("x").functions.empty());
}
