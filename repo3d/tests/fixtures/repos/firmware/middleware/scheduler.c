#include "scheduler.h"
#include "platform/hal.h"

static task_fn tasks[8];
static unsigned periods[8];
static unsigned count;

void scheduler_add(task_fn fn, unsigned period_ms) {
    tasks[count] = fn;
    periods[count++] = period_ms;
}

void scheduler_run(void) {
    for (;;) {
        for (unsigned i = 0; i < count; i++) {
            if (hal_millis() % periods[i] == 0) tasks[i]();
        }
    }
}
