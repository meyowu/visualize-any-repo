#include "pid.h"
#include "drivers/heater.h"
#include "drivers/thermistor.h"

void pid_step(struct pid *p, float setpoint) {
    float error = setpoint - thermistor_read_c();
    p->integral += error;
    heater_set_duty(p->kp * error + p->ki * p->integral);
}
