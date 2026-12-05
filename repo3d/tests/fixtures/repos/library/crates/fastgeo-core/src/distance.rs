use crate::point::Point;
use fastgeo_simd::dot;

const EARTH_RADIUS_M: f64 = 6_371_008.8;

pub fn great_circle(a: &Point, b: &Point) -> f64 {
    let cos_angle = dot(&a.unit(), &b.unit()).clamp(-1.0, 1.0);
    EARTH_RADIUS_M * cos_angle.acos()
}

impl Point {
    fn unit(&self) -> [f64; 3] {
        let (la, lo) = (self.lat.to_radians(), self.lon.to_radians());
        [la.cos() * lo.cos(), la.cos() * lo.sin(), la.sin()]
    }
}
