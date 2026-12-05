use fastgeo_core::{distance, Point};

#[test]
fn zero_distance() {
    let p = Point { lat: 48.0, lon: -4.5 };
    assert!(distance::great_circle(&p, &p) < 1e-6);
}
