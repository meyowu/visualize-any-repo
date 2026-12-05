#include "ir.h"

namespace quill {
bool verify(const Module& m) { return !m.functions.empty(); }
}
