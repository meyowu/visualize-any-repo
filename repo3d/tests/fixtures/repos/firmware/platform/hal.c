#include "hal.h"

static volatile unsigned ticks;

unsigned hal_millis(void) { return ticks; }
void hal_pwm_write(int channel, float duty) { (void)channel; (void)duty; }
float hal_adc_read(int channel) { (void)channel; return 615.0f; }
