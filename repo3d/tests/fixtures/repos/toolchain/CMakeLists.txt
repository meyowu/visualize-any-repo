cmake_minimum_required(VERSION 3.20)
project(quill CXX)

add_subdirectory(ir)
add_subdirectory(frontend)
add_subdirectory(middle)
add_subdirectory(backend)
add_subdirectory(driver)
