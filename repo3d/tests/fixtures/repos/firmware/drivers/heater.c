#include "heater.h"
#include "platform/hal.h"

void heater_set_duty(float duty) {
    hal_pwm_write(HAL_PWM_HEATER, duty < 0 ? 0 : duty);
}
