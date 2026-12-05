add_library(drivers heater.c thermistor.c)
target_link_libraries(drivers platform)
