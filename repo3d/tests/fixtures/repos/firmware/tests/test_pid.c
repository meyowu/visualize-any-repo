#include "control/pid.h"
#include <assert.h>

int main(void) {
    struct pid p = {0};
    pid_step(&p, 20.0f);
    assert(p.integral != 0.0f);
    return 0;
}
