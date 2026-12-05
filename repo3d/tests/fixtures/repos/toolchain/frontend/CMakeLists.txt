add_library(frontend lexer.cpp parser.cpp)
target_link_libraries(frontend PUBLIC ir)
