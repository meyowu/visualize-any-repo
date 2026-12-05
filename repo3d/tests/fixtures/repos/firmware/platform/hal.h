#pragma once

#define HAL_PWM_HEATER 0
#define HAL_ADC_THERMISTOR 3

unsigned hal_millis(void);
void hal_pwm_write(int channel, float duty);
float hal_adc_read(int channel);
