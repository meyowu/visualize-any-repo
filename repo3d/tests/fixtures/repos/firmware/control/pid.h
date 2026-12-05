#pragma once

struct pid { float kp, ki, kd, integral, last; };

void pid_step(struct pid *p, float setpoint);
