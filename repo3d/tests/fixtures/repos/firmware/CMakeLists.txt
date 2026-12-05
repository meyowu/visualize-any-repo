cmake_minimum_required(VERSION 3.20)
project(thermo C)

add_subdirectory(platform)
add_subdirectory(drivers)
add_subdirectory(middleware)
add_subdirectory(control)

add_executable(thermo app/main.c)
target_link_libraries(thermo control middleware drivers platform)
