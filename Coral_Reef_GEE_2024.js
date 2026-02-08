// ===============================================================
// 🪸 CORAL REEF HABITAT & HEALTH ANALYSIS (2024)
// Sentinel-2 SR | TTL & TTD | Google Earth Engine
// ===============================================================

// ---------------- AOI ----------------
var aoi = ee.Geometry.Polygon([
  [[72.60, 10.80],
   [72.60, 10.30],
   [73.10, 10.30],
   [73.10, 10.80]]
]);

Map.centerObject(aoi, 10);
Map.addLayer(aoi, {}, 'Coral Reef Study Area');

// ---------------- Cloud Masking ----------------
function maskS2clouds(image) {
  var qa = image.select('QA60');
  var cloudBitMask = 1 << 10;
  var cirrusBitMask = 1 << 11;
  var mask = qa.bitwiseAnd(cloudBitMask).eq(0)
               .and(qa.bitwiseAnd(cirrusBitMask).eq(0));
  return image.updateMask(mask).divide(10000);
}

// ---------------- Sentinel-2 Collection ----------------
var s2 = ee.ImageCollection('COPERNICUS/S2_SR_HARMONIZED')
  .filterBounds(aoi)
  .filterDate('2024-01-01', '2024-12-31')
  .filter(ee.Filter.lt('CLOUDY_PIXEL_PERCENTAGE', 20))
  .map(maskS2clouds)
  .median()
  .clip(aoi);

// ---------------- NDWI (Shallow Water Mask) ----------------
var ndwi = s2.normalizedDifference(['B3','B8']).rename('NDWI');
Map.addLayer(ndwi, {min:-1, max:1, palette:['brown','yellow','blue']}, 'NDWI');

// ---------------- Turbidity (NDTI) ----------------
var ndti = s2.normalizedDifference(['B4','B3']).rename('NDTI');
var turbidity = ndti.multiply(100).rename('Turbidity');
Map.addLayer(turbidity, {min:-10, max:40, palette:['blue','yellow','red']}, 'Turbidity');

// ---------------- TTL ----------------
var ttl = s2.expression(
  '(B2 + B3 + B4) / 3', {
    'B2': s2.select('B2'),
    'B3': s2.select('B3'),
    'B4': s2.select('B4')
}).rename('TTL');

Map.addLayer(ttl, {
  min: 0.02,
  max: 0.25,
  palette: ['black','blue','cyan','white']
}, 'TTL');

// ---------------- TTD ----------------
var ttd = s2.expression(
  '(B8 + B11 + B12) / 3', {
    'B8': s2.select('B8'),
    'B11': s2.select('B11'),
    'B12': s2.select('B12')
}).rename('TTD');

Map.addLayer(ttd, {
  min: 0.02,
  max: 0.25,
  palette: ['white','yellow','red','black']
}, 'TTD');

// ---------------- Coral Reef Habitat Index ----------------
var crhi = s2.expression(
  '(TTL / (TTD + 0.001))', {
    'TTL': ttl,
    'TTD': ttd
}).rename('CRHI');

Map.addLayer(crhi, {
  min: 0.5,
  max: 3,
  palette: ['blue','cyan','yellow','red']
}, 'CRHI');

// ---------------- pH Proxy ----------------
var pH = s2.expression(
  '7.5 + ((B8 - B4) / (B8 + B4 + 0.001)) * 1.5', {
    'B8': s2.select('B8'),
    'B4': s2.select('B4')
}).rename('pH');

// ---------------- Statistics ----------------
var reefStats = ndwi
  .addBands(turbidity)
  .addBands(ttl)
  .addBands(ttd)
  .addBands(crhi)
  .addBands(pH)
  .reduceRegion({
    reducer: ee.Reducer.mean(),
    geometry: aoi,
    scale: 20,
    maxPixels: 1e13
  });

print('Coral Reef Summary (2024)', reefStats);

// ---------------- Classification ----------------
var reefStatus = ee.Algorithms.If(
  reefStats.getNumber('CRHI').gt(1.2)
    .and(reefStats.getNumber('Turbidity').lt(15))
    .and(reefStats.getNumber('pH').gt(7)
    .and(reefStats.getNumber('pH').lt(8.5))),
  'High Coral Reef Suitability',
  ee.Algorithms.If(
    reefStats.getNumber('CRHI').gt(0.8),
    'Moderate Coral Reef Suitability',
    'Low Coral Reef Suitability'
  )
);

print('Final Reef Assessment:', reefStatus);

// ---------------- Export ----------------
Export.image.toDrive({
  image: crhi,
  description: 'Coral_Reef_Habitat_TTL_TTD_2024',
  region: aoi,
  scale: 20,
  maxPixels: 1e13
});
