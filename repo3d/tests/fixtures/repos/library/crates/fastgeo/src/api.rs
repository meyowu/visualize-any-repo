use fastgeo_core::distance;
use fastgeo_core::Point;

/// Great-circle distance in metres.
pub fn haversine(a: Point, b: Point) -> f64 {
    distance::great_circle(&a, &b)
}
