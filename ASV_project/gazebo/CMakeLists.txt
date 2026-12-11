cmake_minimum_required(VERSION 3.16)
project(asv_gazebo LANGUAGES CXX)

find_package(gz-sim8 REQUIRED)
add_library(asv_gazebo SHARED plant_system.cc)
target_compile_features(asv_gazebo PRIVATE cxx_std_20)
target_link_libraries(asv_gazebo PRIVATE gz-sim8::gz-sim8)
