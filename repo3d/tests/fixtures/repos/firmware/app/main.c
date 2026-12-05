#include "control/pid.h"
#include "middleware/scheduler.h"

static struct pid loop = { .kp = 2.0f, .ki = 0.1f, .kd = 0.0f };

static void control_task(void) { pid_step(&loop, 21.5f); }

int main(void) {
    scheduler_add(control_task, 100);
    scheduler_run();
    return 0;
}
