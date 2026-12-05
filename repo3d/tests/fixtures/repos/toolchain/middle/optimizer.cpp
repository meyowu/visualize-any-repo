#include "optimizer.h"

namespace quill {
void optimize(Module& m) {
    // passes: inline, dead-code elimination
    verify(m);
}
}
