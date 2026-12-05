#include "thermistor.h"
#include "platform/hal.h"

float thermistor_read_c(void) {
    return hal_adc_read(HAL_ADC_THERMISTOR) * 0.1f - 40.0f;
}
