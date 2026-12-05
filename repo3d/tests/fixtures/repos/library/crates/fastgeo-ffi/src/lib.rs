use fastgeo::{haversine, Point};

#[no_mangle]
pub extern "C" fn fastgeo_haversine(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    haversine(Point { lat: lat1, lon: lon1 }, Point { lat: lat2, lon: lon2 })
}
