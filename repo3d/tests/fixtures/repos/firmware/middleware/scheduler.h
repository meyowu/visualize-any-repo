#pragma once

typedef void (*task_fn)(void);

void scheduler_add(task_fn fn, unsigned period_ms);
void scheduler_run(void);
