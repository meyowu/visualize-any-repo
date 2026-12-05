#include <stdio.h>
#include "fastgeo.h"

int main(void) {
    printf("%f\n", fastgeo_haversine(48.39, -4.49, 51.51, -0.13));
    return 0;
}
