#pragma once
#include <string>
#include <vector>

namespace quill {
struct Module {
    std::vector<std::string> functions;
};
bool verify(const Module& m);
}
